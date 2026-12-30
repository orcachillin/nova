import { defineEntity, p } from "@mikro-orm/core";

export type TicketStatus = "open" | "closed";

export class Ticket {
    /** The private thread id. */
    threadId!: string;
    guildId!: string;
    /** Channel the thread lives in. */
    channelId!: string;
    /** Who opened the ticket. */
    userId!: string;
    panelId!: string | null;
    formId!: string | null;
    /** Per-guild sequence number, shown in the thread name. */
    number!: number;
    status!: TicketStatus;
    createdAt!: Date;
    closedAt!: Date | null;
    closedBy!: string | null;
}

export const TicketSchema = defineEntity({
    class: Ticket,
    properties: {
        threadId: p.string().primary(),
        guildId: p.string().index(),
        channelId: p.string(),
        userId: p.string().index(),
        panelId: p.string().nullable(),
        formId: p.string().nullable(),
        number: p.integer(),
        status: p.string(),
        createdAt: p.datetime().onCreate(() => new Date()),
        closedAt: p.datetime().nullable(),
        closedBy: p.string().nullable(),
    },
});
