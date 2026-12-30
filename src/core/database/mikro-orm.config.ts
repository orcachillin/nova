import "dotenv/config"
import type { Options } from "@mikro-orm/core";
import { FileCacheAdapter } from "@mikro-orm/core";
import { PostgreSqlDriver } from "@mikro-orm/postgresql";
import { resolve } from "path";

/**
 * The CLI and the runtime both use this config. Entities use `defineEntity`
 * schemas, so no reflection or decorator metadata is needed at runtime; the
 * compiled schemas under `dist/modules/**\/entities` are the source of truth.
 * Run `npm run build` before any `npm run db:*` command.
 */
export const DatabaseConfig: Options<PostgreSqlDriver> = {
    entities: [resolve("./dist/modules/**/entities/*.js")],

    driver: PostgreSqlDriver,
    host: process.env.DB_HOST || "localhost",
    port: process.env.DB_PORT ? parseInt(process.env.DB_PORT) : 5432,
    dbName: process.env.DB_NAME || "nova",
    // DB_PASS is what the rest of the bot uses, DB_PASSWORD is the mikro-orm
    // convention. Accept either so a copied .env just works.
    user: process.env.DB_USER || "postgres",
    password: process.env.DB_PASS || process.env.DB_PASSWORD || "postgres",

    debug: process.env.DB_DEBUG === "true",
    verbose: process.env.DB_DEBUG === "true",

    metadataCache: {
        enabled: false,
    },

    migrations: {
        path: resolve("./dist/migrations"),
        pathTs: resolve("./src/migrations"),
        glob: "!(*.d).{js,ts}",
        emit: "ts",
        fileName: (className: string) => className,
        transactional: true,
        // keep the schema snapshot stable no matter what DB_NAME is set to
        snapshotName: ".snapshot",
    },
};

export default DatabaseConfig;
