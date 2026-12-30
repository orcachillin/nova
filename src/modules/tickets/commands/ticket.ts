import { PermissionFlagsBits } from "discord.js";
import SlashCommandBuilder from "../../../core/loaders/objects/customSlashCommandBuilder.js";
import { db } from "../../../core/index.js";
import { closeTicket, findTicket, reopenTicket } from "../tickets.js";
import EmbedUtil from "../../util/util/embed.js";
import { formatTicketNumber } from "../naming.js";

async function getTicket(interaction: {
  channel: { id: string; isThread?: () => boolean } | null;
}) {
  if (!interaction.channel || !interaction.channel.isThread?.()) return null;
  if (!db.available) return null;
  return findTicket(interaction.channel.id);
}

function canManage(
  interaction: { memberPermissions: { has: (permission: bigint) => boolean } | null },
  ownerId: string,
  userId: string
) {
  if (ownerId === userId) return true;
  return interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels) ?? false;
}

const Command = new SlashCommandBuilder()
  .setName("ticket")
  .setDescription("Manage your support ticket.")
  .setDMPermission(false)
  .addSubcommand((subcommand) =>
    subcommand
      .setName("close")
      .setDescription("Close this ticket and archive the thread.")
      .setFunction(async (interaction) => {
        const ticket = await getTicket(interaction);

        if (!ticket) {
          await interaction.reply({
            embeds: [
              EmbedUtil.errorEmbed(interaction.guild).setDescription(
                "This isn't a ticket thread."
              ),
            ],
            ephemeral: true,
          });
          return;
        }

        if (!canManage(interaction, ticket.userId, interaction.user.id)) {
          await interaction.reply({
            embeds: [
              EmbedUtil.errorEmbed(interaction.guild).setDescription(
                "Only the ticket opener or staff can close this."
              ),
            ],
            ephemeral: true,
          });
          return;
        }

        await interaction.reply({
          embeds: [
            EmbedUtil.successEmbed(interaction.guild).setDescription(
              `Ticket closed by ${interaction.user.toString()}.`
            ),
          ],
        });

        await closeTicket(interaction.channel as any, interaction.user.id);
      })
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("reopen")
      .setDescription("Reopen a closed ticket thread.")
      .setFunction(async (interaction) => {
        const ticket = await getTicket(interaction);

        if (!ticket) {
          await interaction.reply({
            embeds: [
              EmbedUtil.errorEmbed(interaction.guild).setDescription(
                "This isn't a ticket thread."
              ),
            ],
            ephemeral: true,
          });
          return;
        }

        if (!canManage(interaction, ticket.userId, interaction.user.id)) {
          await interaction.reply({
            embeds: [
              EmbedUtil.errorEmbed(interaction.guild).setDescription(
                "Only the ticket opener or staff can reopen this."
              ),
            ],
            ephemeral: true,
          });
          return;
        }

        await reopenTicket(interaction.channel as any);

        await interaction.reply({
          embeds: [
            EmbedUtil.successEmbed(interaction.guild).setDescription("Ticket reopened."),
          ],
        });
      })
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("add")
      .setDescription("Add someone to this ticket.")
      .addUserOption((option) =>
        option.setName("user").setDescription("Who to add.").setRequired(true)
      )
      .setFunction(async (interaction) => {
        const ticket = await getTicket(interaction);
        const user = interaction.options.getUser("user", true);

        if (!ticket) {
          await interaction.reply({
            embeds: [
              EmbedUtil.errorEmbed(interaction.guild).setDescription(
                "This isn't a ticket thread."
              ),
            ],
            ephemeral: true,
          });
          return;
        }

        if (!canManage(interaction, ticket.userId, interaction.user.id)) {
          await interaction.reply({
            embeds: [
              EmbedUtil.errorEmbed(interaction.guild).setDescription(
                "Only the ticket opener or staff can add people."
              ),
            ],
            ephemeral: true,
          });
          return;
        }

        try {
          await (interaction.channel as any).members.add(user.id, `Added by ${interaction.user.tag}`);
        } catch {
          await interaction.reply({
            embeds: [
              EmbedUtil.errorEmbed(interaction.guild).setDescription(
                "Couldn't add that user to the thread."
              ),
            ],
            ephemeral: true,
          });
          return;
        }

        await interaction.reply({
          embeds: [
            EmbedUtil.successEmbed(interaction.guild).setDescription(
              `${user.toString()} was added to the ticket.`
            ),
          ],
        });
      })
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("remove")
      .setDescription("Remove someone from this ticket.")
      .addUserOption((option) =>
        option.setName("user").setDescription("Who to remove.").setRequired(true)
      )
      .setFunction(async (interaction) => {
        const ticket = await getTicket(interaction);
        const user = interaction.options.getUser("user", true);

        if (!ticket) {
          await interaction.reply({
            embeds: [
              EmbedUtil.errorEmbed(interaction.guild).setDescription(
                "This isn't a ticket thread."
              ),
            ],
            ephemeral: true,
          });
          return;
        }

        if (!canManage(interaction, ticket.userId, interaction.user.id)) {
          await interaction.reply({
            embeds: [
              EmbedUtil.errorEmbed(interaction.guild).setDescription(
                "Only the ticket opener or staff can remove people."
              ),
            ],
            ephemeral: true,
          });
          return;
        }

        if (user.id === ticket.userId) {
          await interaction.reply({
            embeds: [
              EmbedUtil.errorEmbed(interaction.guild).setDescription(
                "The ticket opener can't be removed, close the ticket instead."
              ),
            ],
            ephemeral: true,
          });
          return;
        }

        try {
          await (interaction.channel as any).members.remove(user.id, `Removed by ${interaction.user.tag}`);
        } catch {
          await interaction.reply({
            embeds: [
              EmbedUtil.errorEmbed(interaction.guild).setDescription(
                "Couldn't remove that user from the thread."
              ),
            ],
            ephemeral: true,
          });
          return;
        }

        await interaction.reply({
          embeds: [
            EmbedUtil.successEmbed(interaction.guild).setDescription(
              `${user.toString()} was removed from the ticket.`
            ),
          ],
        });
      })
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("info")
      .setDescription("Show details about this ticket.")
      .setFunction(async (interaction) => {
        const ticket = await getTicket(interaction);

        if (!ticket) {
          await interaction.reply({
            embeds: [
              EmbedUtil.errorEmbed(interaction.guild).setDescription(
                "This isn't a ticket thread."
              ),
            ],
            ephemeral: true,
          });
          return;
        }

        await interaction.reply({
          embeds: [
            EmbedUtil.baseEmbed(interaction.guild)
              .setTitle("Ticket")
              .addFields(
                { name: "Number", value: formatTicketNumber(ticket.number), inline: true },
                { name: "Opened by", value: `<@${ticket.userId}>`, inline: true },
                { name: "Status", value: ticket.status, inline: true },
                { name: "Form", value: ticket.formId ? `\`${ticket.formId}\`` : "none", inline: true },
                {
                  name: "Opened",
                  value: `<t:${Math.floor(ticket.createdAt.getTime() / 1000)}:R>`,
                  inline: true,
                },
                ...(ticket.closedAt
                  ? [
                      {
                        name: "Closed",
                        value: `<t:${Math.floor(ticket.closedAt.getTime() / 1000)}:R>${
                          ticket.closedBy ? ` by <@${ticket.closedBy}>` : ""
                        }`,
                        inline: true,
                      },
                    ]
                  : [])
              ),
          ],
          ephemeral: true,
        });
      })
  );

export default Command;
