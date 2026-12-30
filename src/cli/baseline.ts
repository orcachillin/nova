import "dotenv/config";
import { MikroORM } from "@mikro-orm/postgresql";
import DatabaseConfig from "../core/database/mikro-orm.config.js";

/**
 * Marks existing migrations as already applied without running them.
 *
 * Needed when a database was created with `schema:update` (or predates the
 * migration files): the tables exist, but `mikro_orm_migrations` is empty, so
 * `migration:up` starts from the first migration and fails on duplicate
 * tables. Baselining records them as done so future migrations apply normally.
 *
 *   npm run db:baseline                      # mark every pending migration
 *   npm run db:baseline -- --until <name>    # stop after this one
 *   npm run db:baseline -- --dry             # show what would be recorded
 *
 * Use `--until` when the database is only partly up to date: baseline the
 * migrations it already reflects, then let `db:up` apply the rest.
 */

async function main() {
    const args = process.argv.slice(2);
    const dry = args.includes("--dry");

    const untilIndex = args.indexOf("--until");
    const until = untilIndex >= 0 ? args[untilIndex + 1] : undefined;

    if (untilIndex >= 0 && !until) {
        throw new Error("--until needs a migration name, e.g. --until Migration20261214033845_TicketNumbers");
    }

    const orm = await MikroORM.init(DatabaseConfig);
    const migrator = orm.getMigrator();
    let pending = await migrator.getPendingMigrations();

    if (until) {
        const stop = pending.findIndex((migration) => migration.name === until);
        if (stop === -1) {
            const names = pending.map((m) => m.name).join(", ");
            throw new Error(`No pending migration named ${until}. Pending: ${names || "(none)"}`);
        }
        // include the named migration, drop everything after it
        pending = pending.slice(0, stop + 1);
    }

    if (pending.length === 0) {
        console.log("Nothing to baseline, every migration is already recorded.");
        await orm.close(true);
        return;
    }

    const names = pending.map((migration) => migration.name);

    if (dry) {
        console.log(`Would record ${names.length} migration(s) as applied:`);
        for (const name of names) console.log(`  ${name}`);
        await orm.close(true);
        return;
    }

    // insert straight into the migration table so nothing is executed
    for (const name of names) {
        await orm.em.getConnection().execute(
            `insert into "mikro_orm_migrations" ("name", "executed_at") values (?, now())
             on conflict do nothing`,
            [name]
        );
    }

    console.log(`Recorded ${names.length} migration(s) as applied:`);
    for (const name of names) console.log(`  ${name}`);

    const remaining = await migrator.getPendingMigrations();
    if (remaining.length > 0) {
        console.log(`\n${remaining.length} migration(s) still pending. Run \`npm run db:up\`.`);
        for (const migration of remaining) console.log(`  ${migration.name}`);
    }

    await orm.close(true);
}

main().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
});
