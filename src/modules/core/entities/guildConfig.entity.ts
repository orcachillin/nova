import { defineEntity, p } from "@mikro-orm/core";

export class GuildConfig {
    id!: string;
    guildId!: string;
    key!: string;
    value!: string;

    constructor(guildId: string, key: string, value: string) {
        this.guildId = guildId;
        this.key = key;
        this.value = value;
    }
}

export const GuildConfigSchema = defineEntity({
    class: GuildConfig,
    properties: {
        id: p.string().primary().onCreate(
            () => Math.random().toString(36).substring(2, 15) + Date.now().toString(36)
        ),
        guildId: p.string().index(),
        key: p.string().index(),
        value: p.string(),
    },
});
