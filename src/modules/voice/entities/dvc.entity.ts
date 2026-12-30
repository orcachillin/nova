import { defineEntity, p } from "@mikro-orm/core";

export class Dvc {
    channelId!: string;
}

export const DvcSchema = defineEntity({
    class: Dvc,
    properties: {
        channelId: p.string().primary(),
    },
});
