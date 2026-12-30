import { ChannelType, PermissionFlagsBits } from "discord.js";
import SlashCommandBuilder from "../../../core/loaders/objects/customSlashCommandBuilder.js";
import ComponentsModule from "../index.js";

const Command = new SlashCommandBuilder()
    .setName("components")
    .setDescription("Build and edit components v2 messages.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setDMPermission(false)
    .addSubcommand((subcommand) =>
        subcommand
            .setName("create")
            .setDescription("Start building a new components v2 message.")
            .addChannelOption((option) =>
                option
                    .setName("channel")
                    .setDescription("Where to send the finished message.")
                    .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
                    .setRequired(true)
            )
            .setFunction(async (interaction) => {
                const channel = interaction.options.getChannel("channel", true);

                await ComponentsModule.getComponentsModule().startSession(interaction, {
                    channelId: channel.id,
                });
            })
    )
    .addSubcommand((subcommand) =>
        subcommand
            .setName("edit")
            .setDescription("Edit an existing components v2 message.")
            .addStringOption((option) =>
                option
                    .setName("message_id")
                    .setDescription("The id of the message to edit.")
                    .setRequired(true)
            )
            .addChannelOption((option) =>
                option
                    .setName("channel")
                    .setDescription("The channel the message is in, defaults to this one.")
                    .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
            )
            .setFunction(async (interaction) => {
                const messageId = interaction.options.getString("message_id", true);
                const channel = interaction.options.getChannel("channel") ?? interaction.channel;

                if (
                    !channel ||
                    (channel.type !== ChannelType.GuildText &&
                        channel.type !== ChannelType.GuildAnnouncement)
                ) {
                    await interaction.reply({
                        content: "That channel can't hold components v2 messages.",
                        ephemeral: true,
                    });
                    return;
                }

                await ComponentsModule.getComponentsModule().startSession(interaction, {
                    channelId: channel.id,
                    messageId,
                });
            })
    );

export default Command;
