import {
  ButtonInteraction,
  ButtonStyle,
  Colors,
  EmbedBuilder,
  MessageFlags,
  ModalSubmitInteraction,
  SeparatorSpacingSize,
  StringSelectMenuInteraction,
  type ChatInputCommandInteraction,
  type GuildTextBasedChannel,
  type Message,
} from "discord.js";
import { bot, db } from "../../core/index.js";
import Module from "../../core/base/module.js";
import {
  BUTTON_STYLES,
  draftFromContainer,
  dropEmptyRows,
  formatColor,
  parseColor,
  type Draft,
  type DraftButton,
  type DraftItem,
} from "./draft.js";
import { IDS, MODAL_HANDLERS, MODALS, editorPayload, previewPayload, styleName } from "./editor.js";
import { customIdPrefix } from "../../core/utils/customId.js";
import { OPEN_BUTTON_PREFIX } from "../tickets/panel.js";
import { TicketPanel } from "../tickets/entities/ticketPanel.entity.js";

const MAX_ITEMS = 40;
/** Discord allows at most five buttons in one action row. */
const MAX_BUTTONS_PER_ROW = 5;

export default class ComponentsModule extends Module {
  private static sessions: Map<string, Draft> = new Map();
  private registered = false;

  constructor() {
    super({
      name: "components",
      description: "Build and edit components v2 messages.",
    });
  }

  public static getComponentsModule(): ComponentsModule {
    return bot.moduleLoader.getModule("components") as ComponentsModule;
  }

  private static key(guildId: string, userId: string) {
    return `${guildId}:${userId}`;
  }

  override async onLoad(): Promise<boolean> {
    if (this.registered) return true;
    this.registered = true;

    bot.buttonManager.registerButton(IDS.addText, (i) => this.handleAddText(i));
    bot.buttonManager.registerButton(IDS.addSection, (i) => this.handleAddSection(i));
    bot.buttonManager.registerButton(IDS.addSeparator, (i) => this.handleAddSeparator(i));
    bot.buttonManager.registerButton(IDS.addGallery, (i) => this.handleAddGallery(i));
    bot.buttonManager.registerButton(IDS.addFile, (i) => this.handleAddFile(i));
    bot.buttonManager.registerButton(IDS.addRow, (i) => this.handleAddRow(i));
    bot.buttonManager.registerButton(IDS.addButton, (i) => this.handleAddButton(i));
    bot.buttonManager.registerButton(IDS.accent, (i) => this.handleAccent(i));
    bot.buttonManager.registerButton(IDS.preview, (i) => this.handlePreview(i));
    bot.buttonManager.registerButton(IDS.save, (i) => this.handleSave(i));
    bot.buttonManager.registerButton(IDS.cancel, (i) => this.handleCancel(i));
    bot.buttonManager.registerButton(IDS.edit, (i) => this.handleEdit(i));
    bot.buttonManager.registerButton(IDS.delete, (i) => this.handleDelete(i));
    bot.buttonManager.registerButton(IDS.up, (i) => this.handleMove(i, -1));
    bot.buttonManager.registerButton(IDS.down, (i) => this.handleMove(i, 1));
    bot.buttonManager.registerButton(IDS.clear, (i) => this.handleClear(i));

    bot.selectMenuManager.registerMenu(IDS.select, (i) => this.handleSelect(i));

    bot.modalManager.registerModal(customIdPrefix(IDS.modal.text), (i) => this.handleTextModal(i));
    bot.modalManager.registerModal(customIdPrefix(IDS.modal.section), (i) => this.handleSectionModal(i));
    bot.modalManager.registerModal(customIdPrefix(IDS.modal.gallery), (i) => this.handleGalleryModal(i));
    bot.modalManager.registerModal(customIdPrefix(IDS.modal.file), (i) => this.handleFileModal(i));
    bot.modalManager.registerModal(customIdPrefix(IDS.modal.button), (i) => this.handleButtonModal(i));
    bot.modalManager.registerModal(customIdPrefix(IDS.modal.accent), (i) => this.handleAccentModal(i));
    bot.modalManager.registerModal(customIdPrefix(IDS.modal.item), (i) => this.handleItemModal(i));

    return true;
  }

  override async onUnload(): Promise<boolean> {
    const buttons = [
      IDS.addText, IDS.addSection, IDS.addSeparator, IDS.addGallery, IDS.addFile,
      IDS.addRow, IDS.addButton, IDS.accent, IDS.preview, IDS.save, IDS.cancel,
      IDS.edit, IDS.delete, IDS.up, IDS.down, IDS.clear,
    ];

    for (const id of buttons) bot.buttonManager.unregisterButton(id);
    bot.selectMenuManager.unregisterMenu(IDS.select);

    for (const id of MODAL_HANDLERS) bot.modalManager.unregisterModal(id);

    ComponentsModule.sessions.clear();
    this.registered = false;

    return true;
  }

  // ---- sessions ---------------------------------------------------------

  private getSession(interaction: {
    guildId: string | null;
    user: { id: string };
  }): Draft | undefined {
    if (!interaction.guildId) return undefined;
    return ComponentsModule.sessions.get(
      ComponentsModule.key(interaction.guildId, interaction.user.id)
    );
  }

  private async requireSession(
    interaction: ButtonInteraction | StringSelectMenuInteraction | ModalSubmitInteraction
  ): Promise<Draft | undefined> {
    const draft = this.getSession(interaction);
    if (draft) return draft;

    const payload = {
      embeds: [
        new EmbedBuilder()
          .setTitle("Session expired")
          .setDescription("Run `/components create` to start a new message.")
          .setColor(Colors.Red),
      ],
      components: [],
      ephemeral: true,
    };

    if (interaction.deferred || interaction.replied) await interaction.followUp(payload);
    else await interaction.reply(payload);

    return undefined;
  }

  private async refresh(
    interaction: ButtonInteraction | StringSelectMenuInteraction | ModalSubmitInteraction,
    draft: Draft
  ) {
    // modal submits can update the message the modal was opened from, but
    // discord.js doesn't expose it in the typings
    const update = (interaction as unknown as {
      update: (options: unknown) => Promise<unknown>;
    }).update;

    if (typeof update === "function") {
      await update.call(interaction, editorPayload(draft));
      return;
    }

    await interaction.reply({ ...editorPayload(draft), ephemeral: true });
  }

  /** Entry point used by the /components command. */
  public async startSession(
    interaction: ChatInputCommandInteraction,
    options: { channelId: string; messageId?: string }
  ) {
    if (!interaction.guildId) {
      await interaction.reply({
        content: "This command only works in a server.",
        ephemeral: true,
      });
      return;
    }

    const draft: Draft = {
      guildId: interaction.guildId,
      userId: interaction.user.id,
      channelId: options.channelId,
      targetMessageId: options.messageId,
      items: [],
    };

    if (options.messageId) {
      const message = await this.fetchTargetMessage(draft).catch(() => null);
      if (!message) {
        await interaction.reply({
          content: "Couldn't find that message in the channel.",
          ephemeral: true,
        });
        return;
      }

      if (!message.flags.has(MessageFlags.IsComponentsV2)) {
        await interaction.reply({
          content: "That message isn't a components v2 message, so it can't be edited here.",
          ephemeral: true,
        });
        return;
      }

      if (message.author.id !== bot.client.user?.id) {
        await interaction.reply({
          content: "I can only edit messages that I sent.",
          ephemeral: true,
        });
        return;
      }

      const container = message.components
        .map((component) => component.toJSON())
        .find((component) => component.type === 17);

      if (!container) {
        await interaction.reply({
          content: "That message has no container to edit.",
          ephemeral: true,
        });
        return;
      }

      const parsed = draftFromContainer(container as any);
      draft.items = parsed.items;
      draft.accentColor = parsed.accentColor;
      draft.status = parsed.skipped > 0
        ? `Loaded with ${parsed.skipped} unsupported component${parsed.skipped === 1 ? "" : "s"} skipped.`
        : "Loaded existing message.";
    }

    ComponentsModule.sessions.set(
      ComponentsModule.key(draft.guildId, draft.userId),
      draft
    );

    await interaction.reply({
      ...editorPayload(draft),
      ephemeral: true,
    });
  }

  private async fetchTargetMessage(draft: Draft): Promise<Message | null> {
    const channel = await bot.client.channels.fetch(draft.channelId).catch(() => null);
    if (!channel || !channel.isTextBased() || channel.isDMBased()) return null;
    if (!draft.targetMessageId) return null;

    return channel.messages.fetch(draft.targetMessageId).catch(() => null);
  }

  // ---- buttons ----------------------------------------------------------

  private async handleAddText(interaction: ButtonInteraction) {
    if (!(await this.requireSession(interaction))) return;
    await interaction.showModal(MODALS.text());
  }

  private async handleAddSection(interaction: ButtonInteraction) {
    if (!(await this.requireSession(interaction))) return;
    await interaction.showModal(MODALS.section());
  }

  private async handleAddGallery(interaction: ButtonInteraction) {
    if (!(await this.requireSession(interaction))) return;
    await interaction.showModal(MODALS.gallery());
  }

  private async handleAddFile(interaction: ButtonInteraction) {
    if (!(await this.requireSession(interaction))) return;
    await interaction.showModal(MODALS.file());
  }

  private async handleAddButton(interaction: ButtonInteraction) {
    if (!(await this.requireSession(interaction))) return;
    await interaction.showModal(MODALS.button());
  }

  private async handleAddRow(interaction: ButtonInteraction) {
    const draft = await this.requireSession(interaction);
    if (!draft) return;

    if (!this.checkCapacity(interaction, draft)) return;

    draft.items.push({ type: "row", buttons: [] });
    draft.selected = draft.items.length - 1;
    draft.status = "Row added. Use Button to fill it.";

    await this.refresh(interaction, draft);
  }

  /**
   * A new button goes into the selected row if there is room, otherwise the
   * last row with space, otherwise a brand new row. Without this, buttons
   * could only ever be appended to one row at a time.
   */
  private rowForNewButton(draft: Draft) {
    const selected = draft.selected !== undefined ? draft.items[draft.selected] : undefined;

    if (selected?.type === "row" && selected.buttons.length < MAX_BUTTONS_PER_ROW) {
      return selected;
    }

    for (let index = draft.items.length - 1; index >= 0; index--) {
      const item = draft.items[index];
      if (item.type === "row" && item.buttons.length < MAX_BUTTONS_PER_ROW) return item;
    }

    const row: DraftItem = { type: "row", buttons: [] };
    draft.items.push(row);
    return row;
  }

  private async handleAccent(interaction: ButtonInteraction) {
    const draft = await this.requireSession(interaction);
    if (!draft) return;
    await interaction.showModal(MODALS.accent(draft.accentColor));
  }

  private async handleAddSeparator(interaction: ButtonInteraction) {
    const draft = await this.requireSession(interaction);
    if (!draft) return;

    if (!this.checkCapacity(interaction, draft)) return;

    draft.items.push({
      type: "separator",
      divider: true,
      spacing: SeparatorSpacingSize.Small,
    });

    await this.refresh(interaction, draft);
  }

  private async handleSelect(interaction: StringSelectMenuInteraction) {
    const draft = await this.requireSession(interaction);
    if (!draft) return;

    const index = Number(interaction.values[0]);
    if (!Number.isInteger(index) || !draft.items[index]) {
      await interaction.reply({ content: "That component no longer exists.", ephemeral: true });
      return;
    }

    draft.selected = index;
    await this.refresh(interaction, draft);
  }

  private async handleEdit(interaction: ButtonInteraction) {
    const draft = await this.requireSession(interaction);
    if (!draft) return;

    if (draft.selected === undefined) {
      await interaction.reply({ content: "Select a component first.", ephemeral: true });
      return;
    }

    try {
      await interaction.showModal(MODALS.item(draft));
    } catch {
      await interaction.reply({ content: "Couldn't open the editor.", ephemeral: true });
    }
  }

  private async handleDelete(interaction: ButtonInteraction) {
    const draft = await this.requireSession(interaction);
    if (!draft) return;

    if (draft.selected === undefined) {
      await interaction.reply({ content: "Select a component first.", ephemeral: true });
      return;
    }

    draft.items.splice(draft.selected, 1);
    draft.selected = undefined;

    await this.refresh(interaction, draft);
  }

  private async handleMove(interaction: ButtonInteraction, delta: number) {
    const draft = await this.requireSession(interaction);
    if (!draft) return;

    const from = draft.selected;
    if (from === undefined) {
      await interaction.reply({ content: "Select a component first.", ephemeral: true });
      return;
    }

    const to = from + delta;
    if (to < 0 || to >= draft.items.length) {
      await interaction.reply({ content: "Can't move it any further.", ephemeral: true });
      return;
    }

    const [item] = draft.items.splice(from, 1);
    draft.items.splice(to, 0, item);
    draft.selected = to;

    await this.refresh(interaction, draft);
  }

  private async handleClear(interaction: ButtonInteraction) {
    const draft = await this.requireSession(interaction);
    if (!draft) return;

    draft.items = [];
    draft.selected = undefined;
    draft.status = "Cleared all components.";

    await this.refresh(interaction, draft);
  }

  private async handlePreview(interaction: ButtonInteraction) {
    const draft = await this.requireSession(interaction);
    if (!draft) return;

    if (draft.items.length === 0) {
      await interaction.reply({ content: "Nothing to preview yet.", ephemeral: true });
      return;
    }

    const onlyEmptyRows = draft.items.every(
      (item) => item.type === "row" && item.buttons.length === 0
    );

    if (onlyEmptyRows) {
      await interaction.reply({
        content: "Those rows are empty, add a button before previewing.",
        ephemeral: true,
      });
      return;
    }

    await interaction.reply({
      ...previewPayload(draft),
      flags: MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral,
    });
  }

  private async handleSave(interaction: ButtonInteraction) {
    const draft = await this.requireSession(interaction);
    if (!draft) return;

    // empty rows can't be sent, so they are dropped rather than failing the save
    const removed = dropEmptyRows(draft);

    if (draft.items.length === 0) {
      await interaction.reply({ content: "Add at least one component first.", ephemeral: true });
      return;
    }

    const channel = await bot.client.channels.fetch(draft.channelId).catch(() => null);
    if (!channel || !channel.isTextBased() || channel.isDMBased()) {
      await interaction.reply({ content: "The target channel is no longer available.", ephemeral: true });
      return;
    }

    try {
      if (draft.targetMessageId) {
        const message = await this.fetchTargetMessage(draft);
        if (!message) throw new Error("message missing");

        await message.edit(previewPayload(draft));
        draft.status = "Saved edits to the message.";
      } else {
        const sent = await (channel as GuildTextBasedChannel).send(previewPayload(draft));
        draft.targetMessageId = sent.id;
        draft.status = `Sent to <#${draft.channelId}>.`;
      }

      const warning = await this.panelWarning(draft);
      if (warning) draft.status = warning;
      else if (removed > 0) draft.status = `${draft.status} Dropped ${removed} empty row${removed === 1 ? "" : "s"}.`;
    } catch {
      draft.status = "Save failed. Check the bot's permissions.";
    }

    await this.refresh(interaction, draft);
  }

  /**
   * Ticket panels are driven by their open button, so warn when a save leaves
   * that button out. The message is still saved: the author may be replacing
   * it with something else on purpose.
   */
  private async panelWarning(draft: Draft): Promise<string | undefined> {
    if (!draft.targetMessageId || !db.available) return undefined;

    const panel = await db.em
      .findOne(TicketPanel, { messageId: draft.targetMessageId })
      .catch(() => null);

    if (!panel) return undefined;

    const hasOpenButton = draft.items.some(
      (item) =>
        item.type === "row" &&
        item.buttons.some((button) => button.customId?.startsWith(OPEN_BUTTON_PREFIX))
    );

    return hasOpenButton
      ? undefined
      : "Saved, but the ticket open button is gone, so this panel won't open tickets anymore.";
  }

  private async handleCancel(interaction: ButtonInteraction) {
    const draft = this.getSession(interaction);
    if (draft) {
      ComponentsModule.sessions.delete(
        ComponentsModule.key(draft.guildId, draft.userId)
      );
    }

    await interaction.update({
      embeds: [
        new EmbedBuilder()
          .setTitle("Session closed")
          .setDescription("Nothing else was changed.")
          .setColor(Colors.DarkGrey),
      ],
      components: [],
    });
  }

  private checkCapacity(
    interaction: ButtonInteraction,
    draft: Draft
  ): boolean {
    if (draft.items.length < MAX_ITEMS) return true;

    interaction
      .reply({
        content: `You've hit the limit of ${MAX_ITEMS} components for one message.`,
        ephemeral: true,
      })
      .catch(() => null);

    return false;
  }

  // ---- modals -----------------------------------------------------------

  private async handleTextModal(interaction: ModalSubmitInteraction) {
    const draft = await this.requireSession(interaction);
    if (!draft) return;

    const content = interaction.fields.getTextInputValue("content").trim();
    if (!content) {
      await this.refresh(interaction, draft);
      return;
    }

    if (draft.items.length >= MAX_ITEMS) {
      await this.refresh(interaction, draft);
      return;
    }

    draft.items.push({ type: "text", content });
    await this.refresh(interaction, draft);
  }

  private async handleSectionModal(interaction: ModalSubmitInteraction) {
    const draft = await this.requireSession(interaction);
    if (!draft) return;

    const content = interaction.fields.getTextInputValue("content").trim();
    const thumbnailUrl = interaction.fields.getTextInputValue("thumbnail").trim() || undefined;

    if (!content || draft.items.length >= MAX_ITEMS) {
      await this.refresh(interaction, draft);
      return;
    }

    draft.items.push({ type: "section", content, thumbnailUrl });
    await this.refresh(interaction, draft);
  }

  private async handleGalleryModal(interaction: ModalSubmitInteraction) {
    const draft = await this.requireSession(interaction);
    if (!draft) return;

    const urls = this.parseUrls(interaction.fields.getTextInputValue("urls"));
    if (urls.length === 0 || draft.items.length >= MAX_ITEMS) {
      await this.refresh(interaction, draft);
      return;
    }

    draft.items.push({ type: "gallery", urls });
    await this.refresh(interaction, draft);
  }

  private async handleFileModal(interaction: ModalSubmitInteraction) {
    const draft = await this.requireSession(interaction);
    if (!draft) return;

    const url = interaction.fields.getTextInputValue("url").trim();
    const spoiler = this.parseBoolean(interaction.fields.getTextInputValue("spoiler"));

    if (!url || draft.items.length >= MAX_ITEMS) {
      await this.refresh(interaction, draft);
      return;
    }

    draft.items.push({ type: "file", url, spoiler });
    await this.refresh(interaction, draft);
  }

  private async handleButtonModal(interaction: ModalSubmitInteraction) {
    const draft = await this.requireSession(interaction);
    if (!draft) return;

    const label = interaction.fields.getTextInputValue("label").trim();
    const styleKey = interaction.fields.getTextInputValue("style").trim().toLowerCase();
    const customId = interaction.fields.getTextInputValue("custom_id").trim();
    const url = interaction.fields.getTextInputValue("url").trim();

    const style = BUTTON_STYLES[styleKey] ?? ButtonStyle.Secondary;

    if (!label) {
      await this.refresh(interaction, draft);
      return;
    }

    const button: DraftButton =
      style === ButtonStyle.Link
        ? { label, style, url }
        : { label, style, customId: customId || `nova:components:${Date.now()}` };

    if (style === ButtonStyle.Link && !url) {
      draft.status = "Link buttons need a URL.";
      await this.refresh(interaction, draft);
      return;
    }

    if (draft.items.length >= MAX_ITEMS && !this.rowForNewButtonHasSpace(draft)) {
      draft.status = `You've hit the limit of ${MAX_ITEMS} components.`;
      await this.refresh(interaction, draft);
      return;
    }

    const row = this.rowForNewButton(draft);
    row.buttons.push(button);
    draft.selected = draft.items.indexOf(row);
    draft.status = `Added "${label}" to row ${draft.selected + 1}.`;

    await this.refresh(interaction, draft);
  }

  /** True when an existing row can take another button without adding an item. */
  private rowForNewButtonHasSpace(draft: Draft): boolean {
    return draft.items.some(
      (item) => item.type === "row" && item.buttons.length < MAX_BUTTONS_PER_ROW
    );
  }

  private async handleAccentModal(interaction: ModalSubmitInteraction) {
    const draft = await this.requireSession(interaction);
    if (!draft) return;

    const raw = interaction.fields.getTextInputValue("color");

    try {
      draft.accentColor = parseColor(raw);
      draft.status = `Accent set to ${formatColor(draft.accentColor)}.`;
    } catch (error) {
      draft.status = error instanceof Error ? error.message : "Invalid color.";
    }

    await this.refresh(interaction, draft);
  }

  private async handleItemModal(interaction: ModalSubmitInteraction) {
    const draft = await this.requireSession(interaction);
    if (!draft) return;

    const index = draft.selected;
    const item = index === undefined ? undefined : draft.items[index];

    if (!item) {
      draft.status = "That component no longer exists.";
      await this.refresh(interaction, draft);
      return;
    }

    const field = (id: string) => {
      try {
        return interaction.fields.getTextInputValue(id).trim();
      } catch {
        return "";
      }
    };

    let replacement: DraftItem | null = item;

    switch (item.type) {
      case "text": {
        const content = field("content");
        if (content) replacement = { type: "text", content };
        break;
      }

      case "separator":
        replacement = {
          type: "separator",
          divider: this.parseBoolean(field("divider")),
          spacing:
            field("spacing").toLowerCase() === "large"
              ? SeparatorSpacingSize.Large
              : SeparatorSpacingSize.Small,
        };
        break;

      case "section": {
        const content = field("content");
        const thumbnailUrl = field("thumbnail") || undefined;
        if (content) replacement = { type: "section", content, thumbnailUrl };
        break;
      }

      case "gallery": {
        const urls = this.parseUrls(field("urls"));
        if (urls.length > 0) replacement = { type: "gallery", urls };
        break;
      }

      case "file": {
        const url = field("url");
        if (url) replacement = { type: "file", url, spoiler: this.parseBoolean(field("spoiler")) };
        break;
      }

      case "row": {
        const buttons = field("buttons")
          .split("\n")
          .map((line) => line.split("|").map((part) => part.trim()))
          .filter((parts) => parts[0])
          .slice(0, MAX_BUTTONS_PER_ROW)
          .map((parts) => {
            const style = BUTTON_STYLES[(parts[1] ?? "").toLowerCase()] ?? ButtonStyle.Secondary;
            return style === ButtonStyle.Link
              ? { label: parts[0], style, url: parts[2] }
              : { label: parts[0], style, customId: parts[2] || `nova:components:${Date.now()}` };
          });

        // clearing every line removes the row instead of leaving an empty one
        replacement = buttons.length > 0 ? { type: "row", buttons } : null;
        break;
      }
    }

    if (replacement === null) {
      draft.items.splice(index!, 1);
      draft.selected = undefined;
      draft.status = `Removed component ${index! + 1}.`;
    } else {
      draft.items[index!] = replacement;
      draft.status = `Updated component ${index! + 1}.`;
    }

    await this.refresh(interaction, draft);
  }

  // ---- helpers ----------------------------------------------------------

  private parseUrls(value: string): string[] {
    return value
      .split(/\s*\n\s*/)
      .map((url) => url.trim())
      .filter(Boolean)
      .slice(0, 10);
  }

  private parseBoolean(value: string): boolean {
    return ["true", "yes", "1", "on"].includes(value.trim().toLowerCase());
  }
}
