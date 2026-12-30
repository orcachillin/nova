import { Migration } from '@mikro-orm/migrations';

export class Migration20261214031552_Tickets extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create table "ticket" ("thread_id" varchar(255) not null, "guild_id" varchar(255) not null, "channel_id" varchar(255) not null, "user_id" varchar(255) not null, "panel_id" varchar(255) null, "form_id" varchar(255) null, "status" varchar(255) not null, "created_at" timestamptz not null, "closed_at" timestamptz null, "closed_by" varchar(255) null, constraint "ticket_pkey" primary key ("thread_id"));`);
    this.addSql(`create index "ticket_guild_id_index" on "ticket" ("guild_id");`);
    this.addSql(`create index "ticket_user_id_index" on "ticket" ("user_id");`);

    this.addSql(`create table "ticket_form" ("id" varchar(255) not null, "guild_id" varchar(255) not null, "name" varchar(255) not null, "description" text null, "questions" jsonb not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, constraint "ticket_form_pkey" primary key ("id"));`);
    this.addSql(`create index "ticket_form_guild_id_index" on "ticket_form" ("guild_id");`);
    this.addSql(`alter table "ticket_form" add constraint "ticket_form_guild_id_name_unique" unique ("guild_id", "name");`);

    this.addSql(`create table "ticket_panel" ("id" varchar(255) not null, "guild_id" varchar(255) not null, "channel_id" varchar(255) not null, "message_id" varchar(255) not null, "form_id" varchar(255) null, "staff_role_id" varchar(255) null, "title" varchar(255) not null, "description" text null, "created_at" timestamptz not null, constraint "ticket_panel_pkey" primary key ("id"));`);
    this.addSql(`create index "ticket_panel_guild_id_index" on "ticket_panel" ("guild_id");`);
    this.addSql(`alter table "ticket_panel" add constraint "ticket_panel_guild_id_channel_id_unique" unique ("guild_id", "channel_id");`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "ticket" cascade;`);

    this.addSql(`drop table if exists "ticket_form" cascade;`);

    this.addSql(`drop table if exists "ticket_panel" cascade;`);
  }

}
