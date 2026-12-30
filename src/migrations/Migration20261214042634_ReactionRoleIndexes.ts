import { Migration } from '@mikro-orm/migrations';

export class Migration20261214042634_ReactionRoleIndexes extends Migration {

  override async up(): Promise<void> {
    // default so existing rows get a value before the column is tightened
    this.addSql(`alter table "reaction_role" add column "created_at" timestamptz not null default now();`);
    this.addSql(`alter table "reaction_role" alter column "created_at" drop default;`);

    this.addSql(`create index "reaction_role_guild_id_index" on "reaction_role" ("guild_id");`);
    this.addSql(`create index "reaction_role_message_id_index" on "reaction_role" ("message_id");`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop index "reaction_role_guild_id_index";`);
    this.addSql(`drop index "reaction_role_message_id_index";`);
    this.addSql(`alter table "reaction_role" drop column "created_at";`);
  }

}
