import { defineEntity, p } from "@mikro-orm/core";

export class AutoRole {
    roleId!: string;
    guildId!: string;
}

export const AutoRoleSchema = defineEntity({
    class: AutoRole,
    properties: {
        roleId: p.string().primary(),
        guildId: p.string(),
    },
});
