import { defineEntity, p } from "@mikro-orm/core";

export enum LogChannelType {
    Message,
    Member,
}

export class LogChannel {
    channelId!: string;
    guildId!: string;
    type!: LogChannelType;
}

export const LogChannelSchema = defineEntity({
    class: LogChannel,
    properties: {
        channelId: p.string().primary(),
        guildId: p.string(),
        type: p.enum(() => LogChannelType),
    },
});
