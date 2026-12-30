import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Colors,
  EmbedBuilder,
  ModalBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  TextInputBuilder,
  TextInputStyle,
  type MessageActionRowComponentBuilder,
} from "discord.js";
import { customIdPrefix, uniqueCustomId } from "../../core/utils/customId.js";
import {
  MAX_QUESTIONS,
  buildFormModal,
  describeQuestion,
  type FormQuestion,
} from "./questions.js";

/** In-memory state for one person editing one form. */
export interface FormDraft {
  guildId: string;
  userId: string;
  /** Set when editing an existing form, undefined for a new one. */
  formId?: string;
  name: string;
  description: string;
  questions: FormQuestion[];
  selected?: number;
  status?: string;
}

export const IDS = {
  add: "nova:tickets:builder:add",
  edit: "nova:tickets:builder:edit",
  up: "nova:tickets:builder:up",
  down: "nova:tickets:builder:down",
  delete: "nova:tickets:builder:delete",
  clear: "nova:tickets:builder:clear",
  preview: "nova:tickets:builder:preview",
  save: "nova:tickets:builder:save",
  cancel: "nova:tickets:builder:cancel",
  select: "nova:tickets:builder:select",
  modal: {
    add: "nova:tickets:builder:modal:add",
    edit: "nova:tickets:builder:modal:edit",
  },
  /** Submitted when previewing, so the real submit handler stays clean. */
  previewModal: "nova:tickets:builder:modal:preview",
} as const;

/** Registration keys for the tickets builder modals. */
export const MODAL_HANDLERS = [
  customIdPrefix(IDS.modal.add),
  customIdPrefix(IDS.modal.edit),
  customIdPrefix(IDS.previewModal),
];

function textInput(
  customId: string,
  label: string,
  style: TextInputStyle,
  required = true,
  value?: string
) {
  const input = new TextInputBuilder()
    .setCustomId(customId)
    .setLabel(label)
    .setStyle(style)
    .setRequired(required);

  if (value !== undefined) input.setValue(value);
  return input;
}

function modal(baseId: string, title: string, ...rows: TextInputBuilder[]) {
  return new ModalBuilder()
    .setCustomId(uniqueCustomId(baseId))
    .setTitle(title)
    .addComponents(
      ...rows.map((input) => new ActionRowBuilder<TextInputBuilder>().addComponents(input))
    );
}

/** The form builder panel, refreshed after every change. */
export function builderPayload(draft: FormDraft) {
  const embed = new EmbedBuilder()
    .setTitle(`Form: ${draft.name}`)
    .setColor(draft.formId ? Colors.Blue : Colors.Green)
    .setDescription(
      draft.questions.length === 0
        ? "No questions yet. Add one below."
        : draft.questions.map((question, index) => describeQuestion(question, index)).join("\n")
    )
    .addFields(
      { name: "Questions", value: `${draft.questions.length}/${MAX_QUESTIONS}`, inline: true },
      { name: "Status", value: draft.formId ? "saved" : "new", inline: true }
    );

  if (draft.description) embed.addFields({ name: "Description", value: draft.description });
  if (draft.status) embed.setFooter({ text: draft.status });

  const rows: ActionRowBuilder<MessageActionRowComponentBuilder>[] = [];

  rows.push(
    new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(IDS.add)
        .setLabel("Add question")
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(draft.questions.length >= MAX_QUESTIONS),
      new ButtonBuilder()
        .setCustomId(IDS.preview)
        .setLabel("Preview")
        .setStyle(ButtonStyle.Primary)
        .setDisabled(draft.questions.length === 0),
      new ButtonBuilder().setCustomId(IDS.save).setLabel("Save").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(IDS.cancel).setLabel("Cancel").setStyle(ButtonStyle.Danger)
    )
  );

  if (draft.questions.length > 0) {
    const options = draft.questions.map((question, index) =>
      new StringSelectMenuOptionBuilder()
        .setLabel(`${index + 1}. ${question.label}`.slice(0, 100))
        .setValue(String(index))
        .setDescription(
          `${question.style} · ${question.required ? "required" : "optional"}`.slice(0, 100)
        )
        .setDefault(draft.selected === index)
    );

    rows.push(
      new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(IDS.select)
          .setPlaceholder("Select a question to edit")
          .addOptions(options)
      )
    );

    rows.push(
      new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(IDS.edit)
          .setLabel("Edit")
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(draft.selected === undefined),
        new ButtonBuilder()
          .setCustomId(IDS.up)
          .setLabel("Move up")
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(draft.selected === undefined || draft.selected === 0),
        new ButtonBuilder()
          .setCustomId(IDS.down)
          .setLabel("Move down")
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(
            draft.selected === undefined || draft.selected >= draft.questions.length - 1
          ),
        new ButtonBuilder()
          .setCustomId(IDS.delete)
          .setLabel("Delete")
          .setStyle(ButtonStyle.Danger)
          .setDisabled(draft.selected === undefined),
        new ButtonBuilder()
          .setCustomId(IDS.clear)
          .setLabel("Clear all")
          .setStyle(ButtonStyle.Danger)
      )
    );
  }

  return { embeds: [embed], components: rows };
}

/** Shared fields for the add and edit question modals. */
function questionFields(question?: FormQuestion) {
  return [
    textInput("label", "Question text", TextInputStyle.Short, true, question?.label),
    textInput(
      "placeholder",
      "Placeholder (optional)",
      TextInputStyle.Short,
      false,
      question?.placeholder
    ),
    textInput(
      "style",
      "Style: short or paragraph",
      TextInputStyle.Short,
      false,
      question?.style ?? "short"
    ),
    textInput(
      "required",
      "Required (true/false)",
      TextInputStyle.Short,
      false,
      question ? String(question.required) : "true"
    ),
    textInput(
      "maxLength",
      "Max length (optional)",
      TextInputStyle.Short,
      false,
      question?.maxLength ? String(question.maxLength) : undefined
    ),
  ];
}

export const MODALS = {
  addQuestion: () => modal(IDS.modal.add, "Add question", ...questionFields()),

  editQuestion: (question: FormQuestion) =>
    modal(IDS.modal.edit, "Edit question", ...questionFields(question)),

  /** Shows the real ticket modal so the author sees exactly what users will. */
  preview: (draft: FormDraft) =>
    buildFormModal(uniqueCustomId(IDS.previewModal), draft.name, draft.questions),
};
