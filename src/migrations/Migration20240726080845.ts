import { Migration } from '@mikro-orm/migrations';

/**
 * Splits the old dvc_channel table into dvc and dvc_lobby.
 *
 * Written with `if exists` / `if not exists` so it can run against a database
 * that already has some of these tables, which is common for installs that
 * were created with `schema:update` before migrations existed.
 */
export class Migration20240726080845 extends Migration {

  async up(): Promise<void> {
    this.addSql('create table if not exists "dvc" ("channel_id" varchar(255) not null, constraint "dvc_pkey" primary key ("channel_id"));');

    this.addSql('create table if not exists "dvc_lobby" ("channel_id" varchar(255) not null, "guild_id" varchar(255) not null, constraint "dvc_lobby_pkey" primary key ("channel_id"));');

    this.addSql('drop table if exists "dvc_channel" cascade;');
  }

  async down(): Promise<void> {
    this.addSql('create table if not exists "dvc_channel" ("channel_id" varchar(255) not null default null, "guild_id" varchar(255) not null default null, constraint "dvc_channel_pkey" primary key ("channel_id"));');

    this.addSql('drop table if exists "dvc" cascade;');

    this.addSql('drop table if exists "dvc_lobby" cascade;');
  }

}
