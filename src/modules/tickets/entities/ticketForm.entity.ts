import { defineEntity, p } from "@mikro-orm/core";
import type { FormQuestion } from "../questions.js";

export class TicketForm {
    /** Short random id, used in button and modal custom ids. */
    id!: string;
    guildId!: string;
    name!: string;
    description!: string | null;
    questions!: FormQuestion[];
    createdAt!: Date;
    updatedAt!: Date;
}

export const TicketFormSchema = defineEntity({
    class: TicketForm,
    properties: {
        id: p.string().primary(),
        guildId: p.string().index(),
        name: p.string(),
        description: p.text().nullable(),
        questions: p.json<FormQuestion[]>(),
        createdAt: p.datetime().onCreate(() => new Date()),
        updatedAt: p.datetime().onCreate(() => new Date()).onUpdate(() => new Date()),
    },
    uniques: [{ properties: ["guildId", "name"] }],
});
