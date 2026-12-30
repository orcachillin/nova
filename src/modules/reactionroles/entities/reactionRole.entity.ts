import { defineEntity, p } from "@mikro-orm/core";

/**
 * What reacting does.
 *
 * - Add:    reacting grants the role, removing the reaction leaves it
 * - Remove: reacting takes the role away
 * - Toggle: reacting grants it, removing the reaction takes it back
 */
export enum ReactionRoleType {
    Add,
    Remove,
    Toggle,
}

export const REACTION_ROLE_TYPES = {
    add: ReactionRoleType.Add,
    remove: ReactionRoleType.Remove,
    toggle: ReactionRoleType.Toggle,
} as const;

export type ReactionRoleMode = keyof typeof REACTION_ROLE_TYPES;

/** Stored in the database as the enum, shown in commands as the name. */
export function reactionRoleModeName(type: ReactionRoleType): ReactionRoleMode {
    return (Object.keys(REACTION_ROLE_TYPES) as ReactionRoleMode[]).find(
        (key) => REACTION_ROLE_TYPES[key] === type
    ) ?? "toggle";
}

export default class ReactionRole {
    /** `${messageId}-${emojiKey}` */
    id!: string;
    guildId!: string;
    channelId!: string;
    messageId!: string;
    /** Canonical emoji key, see `emoji.ts`. */
    emoji!: string;
    roleId!: string;
    type!: ReactionRoleType;
    createdAt!: Date;

    constructor(
        guildId: string,
        channelId: string,
        messageId: string,
        roleId: string,
        emoji: string,
        type: ReactionRoleType
    ) {
        this.guildId = guildId;
        this.channelId = channelId;
        this.messageId = messageId;
        this.roleId = roleId;
        this.emoji = emoji;
        this.type = type;
    }

    /**
     * Builds a reaction role with its id already set, so it can be looked up
     * before it is persisted. `id` is deliberately not assigned in the
     * constructor: MikroORM samples the class to infer column defaults, and a
     * constructor assignment would turn into a bogus `default` on the column.
     */
    public static create(
        guildId: string,
        channelId: string,
        messageId: string,
        roleId: string,
        emoji: string,
        type: ReactionRoleType
    ): ReactionRole {
        const reactionRole = new ReactionRole(guildId, channelId, messageId, roleId, emoji, type);
        reactionRole.id = ReactionRole.buildId(messageId, emoji);
        return reactionRole;
    }

    public static buildId(messageId: string, emoji: string) {
        return `${messageId}-${emoji}`;
    }

    /** True when reacting should grant the role. */
    public grantsOnReact(): boolean {
        return this.type === ReactionRoleType.Add || this.type === ReactionRoleType.Toggle;
    }

    /** True when reacting should take the role away. */
    public revokesOnReact(): boolean {
        return this.type === ReactionRoleType.Remove;
    }

    /** True when removing the reaction should take the role back. */
    public revokesOnUnreact(): boolean {
        return this.type === ReactionRoleType.Toggle;
    }

    /** True when removing the reaction should hand the role out. */
    public grantsOnUnreact(): boolean {
        return false;
    }

    /**
     * True when the member's reaction should be cleared after it is handled.
     *
     * Toggle roles keep the reaction, since removing it is what takes the role
     * back. Add and remove roles are one-shot, so the reaction is cleared to
     * leave the message tidy and let the same person click again.
     */
    public clearsReaction(): boolean {
        return this.type !== ReactionRoleType.Toggle;
    }
}

export const ReactionRoleSchema = defineEntity({
    class: ReactionRole,
    properties: {
        id: p.string().primary().onCreate((entity: ReactionRole) =>
            ReactionRole.buildId(entity.messageId, entity.emoji)
        ),
        guildId: p.string().index(),
        channelId: p.string(),
        messageId: p.string().index(),
        emoji: p.string(),
        roleId: p.string(),
        type: p.enum(() => ReactionRoleType),
        createdAt: p.datetime().onCreate(() => new Date()),
    },
});
