import {
  ChannelType,
  Colors,
  EmbedBuilder,
  type ButtonInteraction,
  type ChatInputCommandInteraction,
  type ModalSubmitInteraction,
  type NewsChannel,
  type StringSelectMenuInteraction,
  type TextChannel,
} from "discord.js";
import { bot, db } from "../../core/index.js";
import Module from "../../core/base/module.js";
import { TicketForm } from "./entities/ticketForm.entity.js";
import { TicketPanel } from "./entities/ticketPanel.entity.js";
import { IDS, MODAL_HANDLERS, MODALS, builderPayload, type FormDraft } from "./editor.js";
import { panelPayload, formModalBase, formModalId, openButtonId } from "./panel.js";
import { customIdPrefix } from "../../core/utils/customId.js";
import {
  buildFormModal,
  clampLabel,
  clampPlaceholder,
  collectAnswers,
  newQuestionId,
  MAX_QUESTIONS,
  type FormQuestion,
} from "./questions.js";
import { createTicket, type TicketAnswer } from "./tickets.js";

function sessionKey(guildId: string, userId: string) {
  return `${guildId}:${userId}`;
}

export default class TicketsModule extends Module {
  private static drafts: Map<string, FormDraft> = new Map();
  private registered = false;

  constructor() {
    super({
      name: "tickets",
      description: "Private-thread support tickets with configurable question forms.",
    });
  }

  public static getTicketsModule(): TicketsModule {
    return bot.moduleLoader.getModule("tickets") as TicketsModule;
  }

  override async onLoad(): Promise<boolean> {
    if (this.registered) return true;
    this.registered = true;

    bot.buttonManager.registerButton(IDS.add, (i) => this.handleAdd(i));
    bot.buttonManager.registerButton(IDS.edit, (i) => this.handleEdit(i));
    bot.buttonManager.registerButton(IDS.up, (i) => this.handleMove(i, -1));
    bot.buttonManager.registerButton(IDS.down, (i) => this.handleMove(i, 1));
    bot.buttonManager.registerButton(IDS.delete, (i) => this.handleDelete(i));
    bot.buttonManager.registerButton(IDS.clear, (i) => this.handleClear(i));
    bot.buttonManager.registerButton(IDS.preview, (i) => this.handlePreview(i));
    bot.buttonManager.registerButton(IDS.save, (i) => this.handleSave(i));
    bot.buttonManager.registerButton(IDS.cancel, (i) => this.handleCancel(i));

    bot.selectMenuManager.registerMenu(IDS.select, (i) => this.handleSelect(i));

    bot.modalManager.registerModal(customIdPrefix(IDS.modal.add), (i) => this.handleQuestionModal(i, "add"));
    bot.modalManager.registerModal(customIdPrefix(IDS.modal.edit), (i) => this.handleQuestionModal(i, "edit"));
    bot.modalManager.registerModal(customIdPrefix(IDS.previewModal), (i) => this.handlePreviewSubmit(i));

    // panels are persisted, so their per-panel handlers are rebuilt on boot
    await this.loadPanels();

    return true;
  }

  override async onUnload(): Promise<boolean> {
    for (const id of [IDS.add, IDS.edit, IDS.up, IDS.down, IDS.delete, IDS.clear, IDS.preview, IDS.save, IDS.cancel]) {
      bot.buttonManager.unregisterButton(id);
    }

    bot.selectMenuManager.unregisterMenu(IDS.select);
    for (const id of MODAL_HANDLERS) bot.modalManager.unregisterModal(id);

    TicketsModule.drafts.clear();
    this.registered = false;

    return true;
  }

  // ---- panels -----------------------------------------------------------

  private async loadPanels() {
    if (!db.available) {
      this.logger.warn("Database unavailable, ticket panels will not respond until a restart.");
      return;
    }

    const em = db.em;
    const panels = await em.find(TicketPanel, {});
    for (const panel of panels) this.registerPanel(panel.id);

    this.logger.log(`Registered ${panels.length} ticket panel${panels.length === 1 ? "" : "s"}.`);
  }

  private registerPanel(panelId: string) {
    bot.buttonManager.registerButton(openButtonId(panelId), (i) =>
      this.handleOpenButton(i, panelId)
    );
    bot.modalManager.registerModal(customIdPrefix(formModalBase(panelId)), (i) =>
      this.handleFormSubmit(i, panelId)
    );
  }

  private unregisterPanel(panelId: string) {
    bot.buttonManager.unregisterButton(openButtonId(panelId));
    bot.modalManager.unregisterModal(customIdPrefix(formModalBase(panelId)));
  }

  /** Creates or updates the panel for a channel and posts its message. */
  public async createPanel(
    interaction: ChatInputCommandInteraction,
    options: {
      channel: TextChannel | NewsChannel;
      title: string;
      description?: string;
      formName?: string;
      staffRoleId?: string;
    }
  ) {
    if (!db.available) {
      await interaction.reply({ content: "The database is unavailable.", ephemeral: true });
      return;
    }

    const em = db.em;
    const { channel } = options;

    let form: TicketForm | null = null;
    if (options.formName) {
      form = await em.findOne(TicketForm, {
        guildId: interaction.guildId!,
        name: options.formName,
      });

      if (!form) {
        await interaction.reply({
          content: `No form named \`${options.formName}\`. Use \`/ticketadmin form list\`.`,
          ephemeral: true,
        });
        return;
      }
    }

    let panel = await em.findOne(TicketPanel, {
      guildId: interaction.guildId!,
      channelId: channel.id,
    });

    const isNew = !panel;
    if (!panel) {
      panel = new TicketPanel();
      panel.id = newQuestionId();
      panel.guildId = interaction.guildId!;
      panel.channelId = channel.id;
      panel.createdAt = new Date();
    }

    panel.title = options.title;
    panel.description = options.description ?? null;
    panel.formId = form?.id ?? null;
    panel.staffRoleId = options.staffRoleId ?? null;

    const payload = panelPayload(panel, Boolean(form));

    if (isNew) {
      const message = await channel.send(payload);
      panel.messageId = message.id;
      em.persist(panel);
    } else {
      const message = await channel.messages.fetch(panel.messageId).catch(() => null);
      if (message) await message.edit(payload);
      else {
        const replacement = await channel.send(payload);
        panel.messageId = replacement.id;
      }
    }

    await em.flush();
    this.registerPanel(panel.id);

    await interaction.reply({
      content: isNew
        ? `Panel created in ${channel.toString()}.`
        : `Panel in ${channel.toString()} updated.`,
      ephemeral: true,
    });
  }

  /**
   * Opens the components v2 editor on an existing panel message, so the panel
   * text and buttons can be changed without touching the database row. The
   * panel keeps working as long as its open button survives the edit.
   */
  public async editPanel(interaction: ChatInputCommandInteraction, channelId: string) {
    if (!db.available) {
      await interaction.reply({ content: "The database is unavailable.", ephemeral: true });
      return;
    }

    const panel = await db.em.findOne(TicketPanel, {
      guildId: interaction.guildId!,
      channelId,
    });

    if (!panel) {
      await interaction.reply({
        content: "There is no panel in that channel.",
        ephemeral: true,
      });
      return;
    }

    // imported lazily so the two modules don't load each other eagerly
    const { default: ComponentsModule } = await import("../components/index.js");
    const editor = ComponentsModule.getComponentsModule();

    if (!editor) {
      await interaction.reply({
        content: "The components module isn't loaded, so the editor is unavailable.",
        ephemeral: true,
      });
      return;
    }

    await editor.startSession(interaction, {
      channelId,
      messageId: panel.messageId,
    });
  }

  public async deletePanel(interaction: ChatInputCommandInteraction, channelId: string) {
    if (!db.available) {
      await interaction.reply({ content: "The database is unavailable.", ephemeral: true });
      return;
    }

    const em = db.em;
    const panel = await em.findOne(TicketPanel, {
      guildId: interaction.guildId!,
      channelId,
    });

    if (!panel) {
      await interaction.reply({ content: "There is no panel in that channel.", ephemeral: true });
      return;
    }

    const channel = await bot.client.channels.fetch(channelId).catch(() => null);
    if (channel && channel.isTextBased() && !channel.isDMBased()) {
      const message = await channel.messages.fetch(panel.messageId).catch(() => null);
      await message?.delete().catch(() => null);
    }

    this.unregisterPanel(panel.id);
    await em.removeAndFlush(panel);

    await interaction.reply({ content: "Panel deleted.", ephemeral: true });
  }

  private async handleOpenButton(interaction: ButtonInteraction, panelId: string) {
    if (!db.available) {
      await interaction.reply({ content: "The database is unavailable.", ephemeral: true });
      return;
    }

    const em = db.em;
    const panel = await em.findOne(TicketPanel, { id: panelId });
    if (!panel) {
      await interaction.reply({ content: "This panel is no longer configured.", ephemeral: true });
      return;
    }

    const channel = interaction.channel;
    if (
      !channel ||
      (channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildAnnouncement)
    ) {
      await interaction.reply({ content: "Tickets can only be opened from a text channel.", ephemeral: true });
      return;
    }

    const form = panel.formId
      ? await em.findOne(TicketForm, { id: panel.formId })
      : null;

    if (form && form.questions.length > 0) {
      await interaction.showModal(
        buildFormModal(formModalId(panelId), form.name, form.questions)
      );
      return;
    }

    await interaction.deferReply({ ephemeral: true });
    await this.openTicket(interaction, panel, channel, []);
  }

  private async handleFormSubmit(interaction: ModalSubmitInteraction, panelId: string) {
    if (!db.available) {
      await interaction.reply({ content: "The database is unavailable.", ephemeral: true });
      return;
    }

    const em = db.em;
    const panel = await em.findOne(TicketPanel, { id: panelId });
    const form = panel?.formId ? await em.findOne(TicketForm, { id: panel.formId }) : null;

    if (!panel || !form) {
      await interaction.reply({ content: "This panel is no longer configured.", ephemeral: true });
      return;
    }

    const channel = interaction.channel;
    if (
      !channel ||
      (channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildAnnouncement)
    ) {
      await interaction.reply({ content: "Tickets can only be opened from a text channel.", ephemeral: true });
      return;
    }

    const answers = collectAnswers(form.questions, (id) =>
      interaction.fields.getTextInputValue(id)
    );

    await interaction.deferReply({ ephemeral: true });
    await this.openTicket(interaction, panel, channel, answers);
  }

  private async openTicket(
    interaction: ButtonInteraction | ModalSubmitInteraction,
    panel: TicketPanel,
    channel: TextChannel | NewsChannel,
    answers: TicketAnswer[]
  ) {
    try {
      const { thread } = await createTicket({
        panel,
        channel,
        user: interaction.user,
        answers,
      });

      await interaction.editReply({
        content: `Your ticket is open: ${thread.toString()}`,
      });
    } catch (error) {
      this.logger.error("Failed to open ticket", error);
      await interaction.editReply({
        content: "Couldn't open a ticket. Check that I can create private threads here.",
      });
    }
  }

  // ---- form builder -----------------------------------------------------

  public async startBuilder(
    interaction: ChatInputCommandInteraction,
    options: { name: string; description?: string; form?: TicketForm | null }
  ) {
    if (!interaction.guildId) {
      await interaction.reply({ content: "This command only works in a server.", ephemeral: true });
      return;
    }

    const draft: FormDraft = {
      guildId: interaction.guildId,
      userId: interaction.user.id,
      formId: options.form?.id,
      name: options.form?.name ?? options.name,
      description: options.form?.description ?? options.description ?? "",
      questions: options.form ? [...options.form.questions] : [],
      status: options.form ? "Loaded existing form." : undefined,
    };

    TicketsModule.drafts.set(sessionKey(draft.guildId, draft.userId), draft);

    await interaction.reply({ ...builderPayload(draft), ephemeral: true });
  }

  private getDraft(interaction: {
    guildId: string | null;
    user: { id: string };
  }): FormDraft | undefined {
    if (!interaction.guildId) return undefined;
    return TicketsModule.drafts.get(sessionKey(interaction.guildId, interaction.user.id));
  }

  private async requireDraft(
    interaction: ButtonInteraction | StringSelectMenuInteraction | ModalSubmitInteraction
  ): Promise<FormDraft | undefined> {
    const draft = this.getDraft(interaction);
    if (draft) return draft;

    const payload = {
      embeds: [
        new EmbedBuilder()
          .setTitle("Session expired")
          .setDescription("Run `/ticketadmin form create` or `/ticketadmin form edit` to start again.")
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
    draft: FormDraft
  ) {
    const update = (interaction as unknown as { update: (options: unknown) => Promise<unknown> }).update;

    if (typeof update === "function") {
      await update.call(interaction, builderPayload(draft));
      return;
    }

    await interaction.reply({ ...builderPayload(draft), ephemeral: true });
  }

  private async handleAdd(interaction: ButtonInteraction) {
    const draft = await this.requireDraft(interaction);
    if (!draft) return;

    if (draft.questions.length >= MAX_QUESTIONS) {
      await interaction.reply({
        content: `A form can hold at most ${MAX_QUESTIONS} questions.`,
        ephemeral: true,
      });
      return;
    }

    await interaction.showModal(MODALS.addQuestion());
  }

  private async handleEdit(interaction: ButtonInteraction) {
    const draft = await this.requireDraft(interaction);
    if (!draft) return;

    const question = draft.selected === undefined ? undefined : draft.questions[draft.selected];
    if (!question) {
      await interaction.reply({ content: "Select a question first.", ephemeral: true });
      return;
    }

    await interaction.showModal(MODALS.editQuestion(question));
  }

  private async handleSelect(interaction: StringSelectMenuInteraction) {
    const draft = await this.requireDraft(interaction);
    if (!draft) return;

    const index = Number(interaction.values[0]);
    if (!Number.isInteger(index) || !draft.questions[index]) {
      await interaction.reply({ content: "That question no longer exists.", ephemeral: true });
      return;
    }

    draft.selected = index;
    await this.refresh(interaction, draft);
  }

  private async handleMove(interaction: ButtonInteraction, delta: number) {
    const draft = await this.requireDraft(interaction);
    if (!draft) return;

    const from = draft.selected;
    if (from === undefined) {
      await interaction.reply({ content: "Select a question first.", ephemeral: true });
      return;
    }

    const to = from + delta;
    if (to < 0 || to >= draft.questions.length) {
      await interaction.reply({ content: "Can't move it any further.", ephemeral: true });
      return;
    }

    const [question] = draft.questions.splice(from, 1);
    draft.questions.splice(to, 0, question);
    draft.selected = to;

    await this.refresh(interaction, draft);
  }

  private async handleDelete(interaction: ButtonInteraction) {
    const draft = await this.requireDraft(interaction);
    if (!draft) return;

    if (draft.selected === undefined) {
      await interaction.reply({ content: "Select a question first.", ephemeral: true });
      return;
    }

    draft.questions.splice(draft.selected, 1);
    draft.selected = undefined;
    draft.status = "Question removed.";

    await this.refresh(interaction, draft);
  }

  private async handleClear(interaction: ButtonInteraction) {
    const draft = await this.requireDraft(interaction);
    if (!draft) return;

    draft.questions = [];
    draft.selected = undefined;
    draft.status = "Cleared all questions.";

    await this.refresh(interaction, draft);
  }

  private async handlePreview(interaction: ButtonInteraction) {
    const draft = await this.requireDraft(interaction);
    if (!draft) return;

    if (draft.questions.length === 0) {
      await interaction.reply({ content: "Add a question first.", ephemeral: true });
      return;
    }

    await interaction.showModal(MODALS.preview(draft));
  }

  private async handleSave(interaction: ButtonInteraction) {
    const draft = await this.requireDraft(interaction);
    if (!draft) return;

    if (draft.questions.length === 0) {
      await interaction.reply({ content: "Add at least one question first.", ephemeral: true });
      return;
    }

    if (!db.available) {
      await interaction.reply({ content: "The database is unavailable.", ephemeral: true });
      return;
    }

    const em = db.em;
    let form = draft.formId ? await em.findOne(TicketForm, { id: draft.formId }) : null;

    if (!form) {
      form = new TicketForm();
      form.id = newQuestionId();
      form.guildId = draft.guildId;
      form.createdAt = new Date();
      em.persist(form);
    }

    form.name = draft.name;
    form.description = draft.description || null;
    form.questions = draft.questions;

    try {
      await em.flush();
      draft.formId = form.id;
      draft.status = "Saved.";
    } catch {
      em.clear();
      draft.status = `Couldn't save, is there already a form named \`${draft.name}\`?`;
    }

    await this.refresh(interaction, draft);
  }

  private async handleCancel(interaction: ButtonInteraction) {
    const draft = this.getDraft(interaction);
    if (draft) TicketsModule.drafts.delete(sessionKey(draft.guildId, draft.userId));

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

  private async handleQuestionModal(interaction: ModalSubmitInteraction, mode: "add" | "edit") {
    const draft = await this.requireDraft(interaction);
    if (!draft) return;

    const field = (id: string) => {
      try {
        return interaction.fields.getTextInputValue(id).trim();
      } catch {
        return "";
      }
    };

    const label = field("label");
    if (!label) {
      draft.status = "A question needs text.";
      await this.refresh(interaction, draft);
      return;
    }

    const maxLength = Number(field("maxLength"));
    const question: FormQuestion = {
      id: mode === "edit" && draft.selected !== undefined
        ? draft.questions[draft.selected]?.id ?? newQuestionId()
        : newQuestionId(),
      label: clampLabel(label),
      placeholder: clampPlaceholder(field("placeholder")),
      style: field("style").toLowerCase() === "paragraph" ? "paragraph" : "short",
      required: !["false", "no", "0", "off"].includes(field("required").toLowerCase()),
      maxLength: Number.isFinite(maxLength) && maxLength > 0 ? maxLength : undefined,
    };

    if (mode === "edit" && draft.selected !== undefined) {
      draft.questions[draft.selected] = question;
      draft.status = `Updated question ${draft.selected + 1}.`;
    } else if (draft.questions.length < MAX_QUESTIONS) {
      draft.questions.push(question);
      draft.status = "Question added.";
    }

    await this.refresh(interaction, draft);
  }

  private async handlePreviewSubmit(interaction: ModalSubmitInteraction) {
    await interaction.reply({
      content:
        "That was a preview, nothing was submitted. Press **Save** on the builder to keep this form.",
      ephemeral: true,
    });
  }
}
