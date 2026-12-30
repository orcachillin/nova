import { Migration } from '@mikro-orm/migrations';

/**
 * Brings a database up to the schema the current entities describe.
 *
 * `Migration20240726080845` only covers the dvc tables; the roles, logging,
 * colors, core and reaction role tables were added to the entities without a
 * matching migration, so they are created here. `if not exists` keeps this
 * safe for databases that already have some of them.
 */
export class Migration20261214022205_SyncSchema extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table if not exists "auto_role" ("role_id" varchar(255) not null, "guild_id" varchar(255) not null, constraint "auto_role_pkey" primary key ("role_id"));`);

    this.addSql(`create table if not exists "log_channel" ("channel_id" varchar(255) not null, "guild_id" varchar(255) not null, "type" smallint not null, constraint "log_channel_pkey" primary key ("channel_id"));`);

    this.addSql(`create table if not exists "role_picker_role" ("role_id" varchar(255) not null, "guild_id" varchar(255) not null, "name" varchar(255) not null, "description" varchar(255) not null, "emoji" varchar(255) not null, "order" int not null, constraint "role_picker_role_pkey" primary key ("role_id"));`);

    this.addSql(`create table if not exists "color_role" ("role_id" varchar(255) not null, "guild_id" varchar(255) not null, constraint "color_role_pkey" primary key ("role_id"));`);
    this.addSql(`create index if not exists "color_role_guild_id_index" on "color_role" ("guild_id");`);

    this.addSql(`create table if not exists "guild_config" ("id" varchar(255) not null, "guild_id" varchar(255) not null, "key" varchar(255) not null, "value" varchar(255) not null, constraint "guild_config_pkey" primary key ("id"));`);
    this.addSql(`create index if not exists "guild_config_guild_id_index" on "guild_config" ("guild_id");`);
    this.addSql(`create index if not exists "guild_config_key_index" on "guild_config" ("key");`);

    this.addSql(`create table if not exists "reaction_role" ("id" varchar(255) not null, "guild_id" varchar(255) not null, "channel_id" varchar(255) not null, "message_id" varchar(255) not null, "emoji" varchar(255) not null, "role_id" varchar(255) not null, "type" smallint not null, constraint "reaction_role_pkey" primary key ("id"));`);

    this.addSql(`drop table if exists "demo_entity" cascade;`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "reaction_role" cascade;`);

    this.addSql(`drop table if exists "guild_config" cascade;`);

    this.addSql(`drop table if exists "color_role" cascade;`);

    this.addSql(`drop table if exists "role_picker_role" cascade;`);

    this.addSql(`drop table if exists "log_channel" cascade;`);

    this.addSql(`drop table if exists "auto_role" cascade;`);
  }

}
