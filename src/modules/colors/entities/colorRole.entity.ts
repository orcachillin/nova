import { defineEntity, p } from "@mikro-orm/core";

export default class ColorRole {
    roleId!: string;
    guildId!: string;

    constructor(guildId: string, roleId: string) {
        this.guildId = guildId;
        this.roleId = roleId;
    }
}

export const ColorRoleSchema = defineEntity({
    class: ColorRole,
    properties: {
        roleId: p.string().primary(),
        guildId: p.string().index(),
    },
});
