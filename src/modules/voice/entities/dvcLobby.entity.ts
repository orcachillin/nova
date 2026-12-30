import { defineEntity, p } from "@mikro-orm/core";

export class DvcLobby {
    channelId!: string;
    guildId!: string;
}

export const DvcLobbySchema = defineEntity({
    class: DvcLobby,
    properties: {
        channelId: p.string().primary(),
        guildId: p.string(),
    },
});
