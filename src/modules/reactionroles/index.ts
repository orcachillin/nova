import {
    Events,
    PermissionFlagsBits,
    type Guild,
    type MessageReaction,
    type PartialMessageReaction,
    type PartialUser,
    type Role,
    type User,
} from "discord.js";
import { bot, db } from "../../core/index.js";
import Module from "../../core/base/module.js";
import ReactionRole from "./entities/reactionRole.entity.js";
import { emojiKeyFromReaction } from "./emoji.js";

export default class ReactionRolesModule extends Module {
    /** Only warn about the missing permission once per process. */
    private warnedAboutManageMessages = false;

    constructor() {
        super({
            name: "reactionroles",
            description: "Hand out roles when members react to a message.",
        });
    }

    public static getReactionRolesModule(): ReactionRolesModule {
        return bot.moduleLoader.getModule("reactionroles") as ReactionRolesModule;
    }

    override async onLoad(): Promise<boolean> {
        bot.client.on(Events.MessageReactionAdd, (reaction, user) => {
            this.handleReaction(reaction, user, true).catch((err) =>
                this.logger.error("Failed to handle reaction add", err)
            );
        });

        bot.client.on(Events.MessageReactionRemove, (reaction, user) => {
            this.handleReaction(reaction, user, false).catch((err) =>
                this.logger.error("Failed to handle reaction remove", err)
            );
        });

        return true;
    }

    private async handleReaction(
        reaction: MessageReaction | PartialMessageReaction,
        user: User | PartialUser,
        adding: boolean
    ) {
        if (user.bot) return;
        if (!db.available) return;

        // reactions on old messages arrive as partials
        const fullReaction = reaction.partial ? await reaction.fetch().catch(() => null) : reaction;
        if (!fullReaction) return;

        const message = fullReaction.message.partial
            ? await fullReaction.message.fetch().catch(() => null)
            : fullReaction.message;
        if (!message) return;

        const guild = message.guild;
        if (!guild) return;

        const key = emojiKeyFromReaction(fullReaction.emoji);
        if (!key) return;

        const reactionRole = await db.em
            .findOne(ReactionRole, { id: ReactionRole.buildId(message.id, key) })
            .catch(() => null);

        if (!reactionRole) return;

        // add/toggle grant on react, remove revokes on react, only toggle
        // reacts to the reaction being taken away
        let shouldHaveRole: boolean;
        if (adding) {
            if (!reactionRole.grantsOnReact() && !reactionRole.revokesOnReact()) return;
            shouldHaveRole = reactionRole.grantsOnReact();
        } else {
            if (!reactionRole.revokesOnUnreact() && !reactionRole.grantsOnUnreact()) return;
            shouldHaveRole = reactionRole.grantsOnUnreact();
        }

        const problem = this.roleProblem(guild, reactionRole.roleId);
        if (problem) {
            this.logger.warn(`Skipping reaction role on ${message.id}: ${problem}`);
            return;
        }

        const member = await guild.members.fetch(user.id).catch(() => null);
        if (!member) return;

        const hasRole = member.roles.resolve(reactionRole.roleId) !== null;

        if (shouldHaveRole !== hasRole) {
            if (shouldHaveRole) {
                await member.roles
                    .add(reactionRole.roleId, `Reaction role on ${message.id}`)
                    .catch((err) => this.logger.warn(`Couldn't add role ${reactionRole.roleId}`, err));
            } else {
                await member.roles
                    .remove(reactionRole.roleId, `Reaction removed on ${message.id}`)
                    .catch((err) => this.logger.warn(`Couldn't remove role ${reactionRole.roleId}`, err));
            }
        }

        // one-shot roles clear the reaction so the message stays tidy and the
        // member can click again; toggle keeps it because un-reacting is what
        // takes the role back
        if (adding && reactionRole.clearsReaction()) {
            await this.clearReaction(fullReaction, user.id);
        }
    }

    /**
     * Removes a member's reaction. Discord requires Manage Messages to remove
     * someone else's reaction, so a missing permission is reported once rather
     * than failing silently on every click.
     */
    private async clearReaction(reaction: MessageReaction, userId: string) {
        const me = reaction.message.guild?.members.me;

        if (me && !me.permissions.has(PermissionFlagsBits.ManageMessages)) {
            if (!this.warnedAboutManageMessages) {
                this.warnedAboutManageMessages = true;
                this.logger.warn(
                    "Can't clear reaction role reactions without the Manage Messages permission; " +
                    "members will have to remove their reaction themselves."
                );
            }
            return;
        }

        await reaction.users
            .remove(userId)
            .catch((err) => this.logger.debug("Couldn't remove reaction", err));
    }

    /**
     * Returns a reason the bot can't manage `roleId`, or null when it can.
     * Checked before touching a member so a bad config fails quietly and
     * predictably instead of throwing on every reaction.
     */
    public roleProblem(guild: Guild, roleId: string): string | null {
        const me = guild.members.me;
        if (!me) return "The bot is not in this server.";

        if (!me.permissions.has(PermissionFlagsBits.ManageRoles)) {
            return "The bot is missing the Manage Roles permission.";
        }

        const role: Role | undefined = guild.roles.cache.get(roleId) ?? undefined;
        if (!role) return "That role no longer exists.";
        if (role.managed) return `${role.name} is managed by an integration and can't be assigned.`;
        if (role.position >= me.roles.highest.position) {
            return `${role.name} is above the bot's highest role.`;
        }

        return null;
    }

    /** Looks up every reaction role on a message. */
    public async forMessage(messageId: string): Promise<ReactionRole[]> {
        if (!db.available) return [];
        return db.em.find(ReactionRole, { messageId });
    }
}
