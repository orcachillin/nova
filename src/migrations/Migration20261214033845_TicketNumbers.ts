import { Migration } from '@mikro-orm/migrations';

export class Migration20261214033845_TicketNumbers extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table "ticket_counter" ("guild_id" varchar(255) not null, "last_number" int not null default 0, constraint "ticket_counter_pkey" primary key ("guild_id"));`);

    // nullable first so existing rows survive, then backfilled and tightened
    this.addSql(`alter table "ticket" add column "number" int null;`);

    // number any tickets that predate this migration, ordered per guild
    this.addSql(`with numbered as (
        select "thread_id", row_number() over (partition by "guild_id" order by "created_at", "thread_id") as rn
        from "ticket"
      )
      update "ticket" set "number" = numbered.rn from numbered
      where "ticket"."thread_id" = numbered."thread_id";`);

    this.addSql(`update "ticket" set "number" = 0 where "number" is null;`);
    this.addSql(`alter table "ticket" alter column "number" set not null;`);

    // start each guild's counter above whatever it already has
    this.addSql(`insert into "ticket_counter" ("guild_id", "last_number")
      select "guild_id", max("number") from "ticket" group by "guild_id"
      on conflict ("guild_id") do update set "last_number" = greatest("ticket_counter"."last_number", excluded."last_number");`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "ticket_counter" cascade;`);

    this.addSql(`alter table "ticket" drop column "number";`);
  }

}
