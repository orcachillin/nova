import { defineEntity, p } from "@mikro-orm/core";

/**
 * Per-guild ticket numbering. Incremented with a single upsert so two people
 * opening tickets at the same time can't get the same number.
 */
export class TicketCounter {
    guildId!: string;
    lastNumber!: number;
}

export const TicketCounterSchema = defineEntity({
    class: TicketCounter,
    properties: {
        guildId: p.string().primary(),
        lastNumber: p.integer().default(0),
    },
});
