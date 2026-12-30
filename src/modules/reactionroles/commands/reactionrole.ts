import {
  ChannelType,
  PermissionFlagsBits,
  type GuildBasedChannel,
  type Message,
  type TextBasedChannel,
} from "discord.js";
import SlashCommandBuilder from "../../../core/loaders/objects/customSlashCommandBuilder.js";
import LanguageLoader from "../../../core/loaders/languageLoader.js";
import { db } from "../../../core/index.js";
import EmbedUtil from "../../util/util/embed.js";
import { t } from "i18next";
import ReactionRole, {
  REACTION_ROLE_TYPES,
  ReactionRoleType,
  reactionRoleModeName,
  type ReactionRoleMode,
} from "../entities/reactionRole.entity.js";
import ReactionRolesModule from "../index.js";
import { emojiForReaction, formatEmoji, parseEmojiInput } from "../emoji.js";

/** Accepts a message id or a message link. */
function parseMessageId(input: string): string | null {
  const link = input.match(/\/channels\/\d+\/(\d+)\/(\d+)/);
  if (link) return link[2];

  const id = input.trim();
  return /^\d{15,25}$/.test(id) ? id : null;
}

function channelFrom(interaction: {
  guild: { channels: { cache: Map<string, unknown> } } | null;
}, id: string): TextBasedChannel | null {
  const channel = interaction.guild?.channels.cache.get(id) as GuildBasedChannel | undefined;
  if (!channel || !channel.isTextBased() || channel.isDMBased()) return null;
  return channel as TextBasedChannel;
}

async function fetchMessage(
  channel: TextBasedChannel | null,
  messageId: string
): Promise<Message | null> {
  if (!channel) return null;
  return channel.messages.fetch(messageId).catch(() => null);
}

const Command = new SlashCommandBuilder()
  .setName("reactionrole")
  .setDescription("Hand out roles when members react to a message.")
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
  .setDMPermission(false)
  .addSubcommand((subcommand) =>
    subcommand
      .setName("add")
      .setDescription("Bind an emoji on a message to a role.")
      .addChannelOption((option) =>
        option
          .setName("channel")
          .setDescription("The channel the message is in.")
          .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
          .setRequired(true)
      )
      .addStringOption((option) =>
        option
          .setName("message")
          .setDescription("Message id or message link.")
          .setRequired(true)
      )
      .addStringOption((option) =>
        option
          .setName("emoji")
          .setDescription("The emoji to react with.")
          .setRequired(true)
      )
      .addRoleOption((option) =>
        option.setName("role").setDescription("The role to hand out.").setRequired(true)
      )
      .addStringOption((option) =>
        option
          .setName("mode")
          .setDescription("toggle: react gives and unreact takes. add: only gives.")
          .addChoices(
            ...LanguageLoader.getChoiceLocalizations<ReactionRoleMode>(
              "reactionroles:commands.reactionrole.add.options.mode",
              ["toggle", "add", "remove"]
            )
          )
      )
      .setFunction(async (interaction) => {
        if (!db.available) {
          await interaction.reply({
            embeds: [EmbedUtil.errorEmbed(interaction.guild).setDescription(t("reactionroles:errors.noDatabase"))],
            ephemeral: true,
          });
          return;
        }

        const channel = channelFrom(interaction, interaction.options.getChannel("channel", true).id);
        const rawMessage = interaction.options.getString("message", true);
        const rawEmoji = interaction.options.getString("emoji", true);
        const role = interaction.options.getRole("role", true);
        const mode = (interaction.options.getString("mode") ?? "toggle") as ReactionRoleMode;

        const messageId = parseMessageId(rawMessage);
        if (!messageId) {
          await interaction.reply({
            embeds: [
              EmbedUtil.errorEmbed(interaction.guild).setDescription(
                t("reactionroles:errors.badMessage")
              ),
            ],
            ephemeral: true,
          });
          return;
        }

        const emojiKey = parseEmojiInput(rawEmoji);
        if (!emojiKey) {
          await interaction.reply({
            embeds: [
              EmbedUtil.errorEmbed(interaction.guild).setDescription(
                t("reactionroles:errors.badEmoji")
              ),
            ],
            ephemeral: true,
          });
          return;
        }

        const message = await fetchMessage(channel, messageId);
        if (!message) {
          await interaction.reply({
            embeds: [
              EmbedUtil.errorEmbed(interaction.guild).setDescription(
                t("reactionroles:errors.messageNotFound", { channel: `<#${channel?.id}>` })
              ),
            ],
            ephemeral: true,
          });
          return;
        }

        const problem = ReactionRolesModule.getReactionRolesModule().roleProblem(
          interaction.guild!,
          role.id
        );
        if (problem) {
          await interaction.reply({
            embeds: [EmbedUtil.errorEmbed(interaction.guild).setDescription(problem)],
            ephemeral: true,
          });
          return;
        }

        const em = db.em;
        const type = REACTION_ROLE_TYPES[mode] ?? ReactionRoleType.Toggle;
        const id = ReactionRole.buildId(messageId, emojiKey);

        const existing = await em.findOne(ReactionRole, { id });
        if (existing) {
          existing.roleId = role.id;
          existing.type = type;
          existing.channelId = channel!.id;
          await em.flush();
        } else {
          await em.persistAndFlush(
            ReactionRole.create(
              interaction.guildId!,
              channel!.id,
              messageId,
              role.id,
              emojiKey,
              type
            )
          );
        }

        // react so members can actually click it
        const reaction = await message.react(emojiForReaction(emojiKey)).catch(() => null);
        if (!reaction) {
          await interaction.reply({
            embeds: [
              EmbedUtil.errorEmbed(interaction.guild).setDescription(
                t("reactionroles:errors.cannotReact")
              ),
            ],
            ephemeral: true,
          });
          return;
        }

        await interaction.reply({
          embeds: [
            EmbedUtil.successEmbed(interaction.guild).setDescription(
              t("reactionroles:commands.reactionrole.add.success", {
                emoji: formatEmoji(emojiKey),
                role: role.toString(),
                mode,
                existing: existing ? "updated" : "created",
              })
            ),
          ],
          ephemeral: true,
        });

        // one-shot modes clear the member's reaction, which needs Manage Messages
        if (type !== ReactionRoleType.Toggle) {
          const me = interaction.guild?.members.me;
          if (me && !me.permissions.has(PermissionFlagsBits.ManageMessages)) {
            await interaction.followUp({
              embeds: [
                EmbedUtil.errorEmbed(interaction.guild).setDescription(
                  t("reactionroles:errors.noManageMessages")
                ),
              ],
              ephemeral: true,
            });
          }
        }
      })
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("remove")
      .setDescription("Remove the reaction role bound to an emoji.")
      .addChannelOption((option) =>
        option
          .setName("channel")
          .setDescription("The channel the message is in.")
          .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
          .setRequired(true)
      )
      .addStringOption((option) =>
        option
          .setName("message")
          .setDescription("Message id or message link.")
          .setRequired(true)
      )
      .addStringOption((option) =>
        option
          .setName("emoji")
          .setDescription("The emoji to unbind.")
          .setRequired(true)
      )
      .setFunction(async (interaction) => {
        if (!db.available) {
          await interaction.reply({
            embeds: [EmbedUtil.errorEmbed(interaction.guild).setDescription(t("reactionroles:errors.noDatabase"))],
            ephemeral: true,
          });
          return;
        }

        const channel = channelFrom(interaction, interaction.options.getChannel("channel", true).id);
        const messageId = parseMessageId(interaction.options.getString("message", true));
        const emojiKey = parseEmojiInput(interaction.options.getString("emoji", true));

        if (!messageId || !emojiKey) {
          await interaction.reply({
            embeds: [
              EmbedUtil.errorEmbed(interaction.guild).setDescription(
                messageId ? t("reactionroles:errors.badEmoji") : t("reactionroles:errors.badMessage")
              ),
            ],
            ephemeral: true,
          });
          return;
        }

        const em = db.em;
        const id = ReactionRole.buildId(messageId, emojiKey);
        const existing = await em.findOne(ReactionRole, { id });

        if (!existing) {
          await interaction.reply({
            embeds: [
              EmbedUtil.errorEmbed(interaction.guild).setDescription(
                t("reactionroles:errors.notFound")
              ),
            ],
            ephemeral: true,
          });
          return;
        }

        await em.removeAndFlush(existing);

        // best effort: drop the bot's reaction so the option disappears
        const message = await fetchMessage(channel, messageId);
        const reaction = message?.reactions.cache.find(
          (r) => (r.emoji.id ? `${r.emoji.name}:${r.emoji.id}` : r.emoji.name) === emojiKey
        );
        await reaction?.users.remove(message!.client.user!.id).catch(() => null);

        await interaction.reply({
          embeds: [
            EmbedUtil.successEmbed(interaction.guild).setDescription(
              t("reactionroles:commands.reactionrole.remove.success", {
                emoji: formatEmoji(emojiKey),
              })
            ),
          ],
          ephemeral: true,
        });
      })
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("list")
      .setDescription("List the reaction roles on a message.")
      .addChannelOption((option) =>
        option
          .setName("channel")
          .setDescription("The channel the message is in.")
          .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
          .setRequired(true)
      )
      .addStringOption((option) =>
        option
          .setName("message")
          .setDescription("Message id or message link.")
          .setRequired(true)
      )
      .setFunction(async (interaction) => {
        const messageId = parseMessageId(interaction.options.getString("message", true));

        if (!messageId) {
          await interaction.reply({
            embeds: [
              EmbedUtil.errorEmbed(interaction.guild).setDescription(
                t("reactionroles:errors.badMessage")
              ),
            ],
            ephemeral: true,
          });
          return;
        }

        const reactionRoles = await ReactionRolesModule.getReactionRolesModule().forMessage(
          messageId
        );

        await interaction.reply({
          embeds: [
            EmbedUtil.baseEmbed(interaction.guild)
              .setTitle(t("reactionroles:commands.reactionrole.list.title"))
              .setDescription(
                reactionRoles.length === 0
                  ? t("reactionroles:commands.reactionrole.list.empty")
                  : reactionRoles
                      .map(
                        (rr) =>
                          `${formatEmoji(rr.emoji)} → <@&${rr.roleId}> *(${reactionRoleModeName(
                            rr.type
                          )})*`
                      )
                      .join("\n")
              ),
          ],
          ephemeral: true,
        });
      })
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("clear")
      .setDescription("Remove every reaction role from a message.")
      .addChannelOption((option) =>
        option
          .setName("channel")
          .setDescription("The channel the message is in.")
          .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
          .setRequired(true)
      )
      .addStringOption((option) =>
        option
          .setName("message")
          .setDescription("Message id or message link.")
          .setRequired(true)
      )
      .setFunction(async (interaction) => {
        if (!db.available) {
          await interaction.reply({
            embeds: [EmbedUtil.errorEmbed(interaction.guild).setDescription(t("reactionroles:errors.noDatabase"))],
            ephemeral: true,
          });
          return;
        }

        const messageId = parseMessageId(interaction.options.getString("message", true));
        if (!messageId) {
          await interaction.reply({
            embeds: [
              EmbedUtil.errorEmbed(interaction.guild).setDescription(
                t("reactionroles:errors.badMessage")
              ),
            ],
            ephemeral: true,
          });
          return;
        }

        const em = db.em;
        const reactionRoles = await em.find(ReactionRole, {
          messageId,
          guildId: interaction.guildId!,
        });

        if (reactionRoles.length === 0) {
          await interaction.reply({
            embeds: [
              EmbedUtil.errorEmbed(interaction.guild).setDescription(
                t("reactionroles:errors.notFound")
              ),
            ],
            ephemeral: true,
          });
          return;
        }

        await em.removeAndFlush(reactionRoles);

        await interaction.reply({
          embeds: [
            EmbedUtil.successEmbed(interaction.guild).setDescription(
              t("reactionroles:commands.reactionrole.clear.success", {
                count: reactionRoles.length,
              })
            ),
          ],
          ephemeral: true,
        });
      })
  );

export default Command;
