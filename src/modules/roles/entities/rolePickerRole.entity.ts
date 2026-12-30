import { defineEntity, p } from "@mikro-orm/core";

export class RolePickerRole {
    roleId!: string;
    guildId!: string;
    name!: string;
    description!: string;
    emoji!: string;
    order!: number;
}

export const RolePickerRoleSchema = defineEntity({
    class: RolePickerRole,
    properties: {
        roleId: p.string().primary(),
        guildId: p.string(),
        name: p.string(),
        description: p.string(),
        emoji: p.string(),
        order: p.integer(),
    },
});
