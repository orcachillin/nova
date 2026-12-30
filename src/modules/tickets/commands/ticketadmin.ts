import { ChannelType, PermissionFlagsBits } from "discord.js";
import SlashCommandBuilder from "../../../core/loaders/objects/customSlashCommandBuilder.js";
import { db } from "../../../core/index.js";
import { TicketForm } from "../entities/ticketForm.entity.js";
import TicketsModule from "../index.js";
import EmbedUtil from "../../util/util/embed.js";

const Command = new SlashCommandBuilder()
  .setName("ticketadmin")
  .setDescription("Configure ticket panels and question forms.")
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .setDMPermission(false)
  .addSubcommandGroup((group) =>
    group
      .setName("panel")
      .setDescription("Manage the ticket panel message.")
      .addSubcommand((subcommand) =>
        subcommand
          .setName("create")
          .setDescription("Create or update the ticket panel in a channel.")
          .addChannelOption((option) =>
            option
              .setName("channel")
              .setDescription("Where the panel lives.")
              .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
              .setRequired(true)
          )
          .addStringOption((option) =>
            option
              .setName("title")
              .setDescription("Heading on the panel.")
              .setRequired(true)
              .setMaxLength(80)
          )
          .addStringOption((option) =>
            option
              .setName("description")
              .setDescription("Text under the heading.")
              .setMaxLength(1000)
          )
          .addStringOption((option) =>
            option
              .setName("form")
              .setDescription("Form to ask when someone opens a ticket.")
          )
          .addRoleOption((option) =>
            option
              .setName("staffrole")
              .setDescription("Role pinged in every new ticket.")
          )
          .setFunction(async (interaction) => {
            const channel = interaction.options.getChannel("channel", true);
            const title = interaction.options.getString("title", true);
            const description = interaction.options.getString("description") ?? undefined;
            const formName = interaction.options.getString("form") ?? undefined;
            const staffRole = interaction.options.getRole("staffrole");

            await TicketsModule.getTicketsModule().createPanel(interaction, {
              channel: channel as any,
              title,
              description,
              formName,
              staffRoleId: staffRole?.id,
            });
          })
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("edit")
          .setDescription("Edit the panel message with the components editor.")
          .addChannelOption((option) =>
            option
              .setName("channel")
              .setDescription("The channel holding the panel.")
              .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
              .setRequired(true)
          )
          .setFunction(async (interaction) => {
            const channel = interaction.options.getChannel("channel", true);
            await TicketsModule.getTicketsModule().editPanel(interaction, channel.id);
          })
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("delete")
          .setDescription("Remove the ticket panel from a channel.")
          .addChannelOption((option) =>
            option
              .setName("channel")
              .setDescription("The channel holding the panel.")
              .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
              .setRequired(true)
          )
          .setFunction(async (interaction) => {
            const channel = interaction.options.getChannel("channel", true);
            await TicketsModule.getTicketsModule().deletePanel(interaction, channel.id);
          })
      )
  )
  .addSubcommandGroup((group) =>
    group
      .setName("form")
      .setDescription("Manage the question forms panels can use.")
      .addSubcommand((subcommand) =>
        subcommand
          .setName("create")
          .setDescription("Build a new question form.")
          .addStringOption((option) =>
            option
              .setName("name")
              .setDescription("Name shown in the ticket modal.")
              .setRequired(true)
              .setMaxLength(45)
          )
          .addStringOption((option) =>
            option
              .setName("description")
              .setDescription("Optional note shown in the builder.")
              .setMaxLength(500)
          )
          .setFunction(async (interaction) => {
            const name = interaction.options.getString("name", true);
            const description = interaction.options.getString("description") ?? undefined;

            if (db.available) {
              const existing = await db.em.findOne(TicketForm, {
                guildId: interaction.guildId!,
                name,
              });

              if (existing) {
                await interaction.reply({
                  embeds: [
                    EmbedUtil.errorEmbed(interaction.guild).setDescription(
                      `A form named \`${name}\` already exists. Use \`/ticketadmin form edit\`.`
                    ),
                  ],
                  ephemeral: true,
                });
                return;
              }
            }

            await TicketsModule.getTicketsModule().startBuilder(interaction, {
              name,
              description,
            });
          })
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("edit")
          .setDescription("Edit an existing question form.")
          .addStringOption((option) =>
            option
              .setName("name")
              .setDescription("The form to edit.")
              .setRequired(true)
              .setAutocomplete(async (interaction, text) => {
                if (!db.available || !interaction.guildId) return [];

                const forms = await db.em.find(TicketForm, { guildId: interaction.guildId });
                return forms
                  .filter((form) => form.name.toLowerCase().includes(text.toLowerCase()))
                  .slice(0, 25)
                  .map((form) => ({ name: form.name, value: form.name }));
              })
          )
          .setFunction(async (interaction) => {
            const name = interaction.options.getString("name", true);

            if (!db.available) {
              await interaction.reply({
                embeds: [
                  EmbedUtil.errorEmbed(interaction.guild).setDescription(
                    "The database is unavailable."
                  ),
                ],
                ephemeral: true,
              });
              return;
            }

            const form = await db.em.findOne(TicketForm, {
              guildId: interaction.guildId!,
              name,
            });

            if (!form) {
              await interaction.reply({
                embeds: [
                  EmbedUtil.errorEmbed(interaction.guild).setDescription(
                    `No form named \`${name}\`.`
                  ),
                ],
                ephemeral: true,
              });
              return;
            }

            await TicketsModule.getTicketsModule().startBuilder(interaction, {
              name,
              form,
            });
          })
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("delete")
          .setDescription("Delete a question form.")
          .addStringOption((option) =>
            option
              .setName("name")
              .setDescription("The form to delete.")
              .setRequired(true)
              .setAutocomplete(async (interaction, text) => {
                if (!db.available || !interaction.guildId) return [];

                const forms = await db.em.find(TicketForm, { guildId: interaction.guildId });
                return forms
                  .filter((form) => form.name.toLowerCase().includes(text.toLowerCase()))
                  .slice(0, 25)
                  .map((form) => ({ name: form.name, value: form.name }));
              })
          )
          .setFunction(async (interaction) => {
            const name = interaction.options.getString("name", true);

            if (!db.available) {
              await interaction.reply({
                embeds: [
                  EmbedUtil.errorEmbed(interaction.guild).setDescription(
                    "The database is unavailable."
                  ),
                ],
                ephemeral: true,
              });
              return;
            }

            const em = db.em;
            const form = await em.findOne(TicketForm, {
              guildId: interaction.guildId!,
              name,
            });

            if (!form) {
              await interaction.reply({
                embeds: [
                  EmbedUtil.errorEmbed(interaction.guild).setDescription(
                    `No form named \`${name}\`.`
                  ),
                ],
                ephemeral: true,
              });
              return;
            }

            await em.removeAndFlush(form);

            await interaction.reply({
              embeds: [
                EmbedUtil.successEmbed(interaction.guild).setDescription(
                  `Deleted form \`${name}\`. Panels using it will open plain tickets until you pick another.`
                ),
              ],
              ephemeral: true,
            });
          })
      )
      .addSubcommand((subcommand) =>
        subcommand
          .setName("list")
          .setDescription("List the forms in this server.")
          .setFunction(async (interaction) => {
            if (!db.available) {
              await interaction.reply({
                embeds: [
                  EmbedUtil.errorEmbed(interaction.guild).setDescription(
                    "The database is unavailable."
                  ),
                ],
                ephemeral: true,
              });
              return;
            }

            const forms = await db.em.find(TicketForm, { guildId: interaction.guildId! });

            await interaction.reply({
              embeds: [
                EmbedUtil.baseEmbed(interaction.guild)
                  .setTitle("Ticket forms")
                  .setDescription(
                    forms.length === 0
                      ? "No forms yet. Create one with `/ticketadmin form create`."
                      : forms
                          .map(
                            (form) =>
                              `**${form.name}** — ${form.questions.length} question${
                                form.questions.length === 1 ? "" : "s"
                              }`
                          )
                          .join("\n")
                  ),
              ],
              ephemeral: true,
            });
          })
      )
  );

export default Command;
