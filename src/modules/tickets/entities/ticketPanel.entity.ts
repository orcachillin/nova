import { defineEntity, p } from "@mikro-orm/core";

export class TicketPanel {
    /** Short random id, used in button and modal custom ids. */
    id!: string;
    guildId!: string;
    channelId!: string;
    messageId!: string;
    /** Form shown when the panel button is pressed, if any. */
    formId!: string | null;
    /** Role pinged in new tickets. */
    staffRoleId!: string | null;
    title!: string;
    description!: string | null;
    createdAt!: Date;
}

export const TicketPanelSchema = defineEntity({
    class: TicketPanel,
    properties: {
        id: p.string().primary(),
        guildId: p.string().index(),
        channelId: p.string(),
        messageId: p.string(),
        formId: p.string().nullable(),
        staffRoleId: p.string().nullable(),
        title: p.string(),
        description: p.text().nullable(),
        createdAt: p.datetime().onCreate(() => new Date()),
    },
    uniques: [{ properties: ["guildId", "channelId"] }],
});
