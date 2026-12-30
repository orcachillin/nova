import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Colors,
  EmbedBuilder,
  ModalBuilder,
  SeparatorSpacingSize,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  TextInputBuilder,
  TextInputStyle,
  type MessageActionRowComponentBuilder,
} from "discord.js";
import { BUTTON_STYLES, describeItem, draftPayload, formatColor, type Draft } from "./draft.js";
import { customIdPrefix, uniqueCustomId } from "../../core/utils/customId.js";

export const IDS = {
  addText: "nova:components:text",
  addSection: "nova:components:section",
  addSeparator: "nova:components:separator",
  addGallery: "nova:components:gallery",
  addFile: "nova:components:file",
  addRow: "nova:components:row",
  addButton: "nova:components:button",
  accent: "nova:components:accent",
  preview: "nova:components:preview",
  save: "nova:components:save",
  cancel: "nova:components:cancel",
  select: "nova:components:select",
  edit: "nova:components:edit",
  delete: "nova:components:delete",
  up: "nova:components:up",
  down: "nova:components:down",
  clear: "nova:components:clear",
  /**
   * Bases for modal ids. Each modal gets a unique id at open time, so Discord
   * doesn't prefill it with the values typed into the previous one.
   */
  modal: {
    text: "nova:components:modal:text",
    section: "nova:components:modal:section",
    gallery: "nova:components:modal:gallery",
    file: "nova:components:modal:file",
    button: "nova:components:modal:button",
    accent: "nova:components:modal:accent",
    item: "nova:components:modal:item",
  },
} as const;

/** Registration keys for every components modal. */
export const MODAL_HANDLERS = Object.values(IDS.modal).map(customIdPrefix);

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

/** Editor panel, refreshed after every change. */
export function editorPayload(draft: Draft) {
  const embed = new EmbedBuilder()
    .setTitle("Components v2 builder")
    .setColor(draft.accentColor ?? Colors.Blue)
    .setDescription(
      draft.items.length === 0
        ? "No components yet. Add one below."
        : draft.items.map((item, index) => describeItem(item, index)).join("\n")
    )
    .addFields(
      {
        name: "Accent",
        value: formatColor(draft.accentColor),
        inline: true,
      },
      {
        name: "Target",
        value: draft.targetMessageId ? `editing \`${draft.targetMessageId}\`` : "new message",
        inline: true,
      },
      {
        name: "Items",
        value: `${draft.items.length}`,
        inline: true,
      }
    );

  if (draft.status) embed.setFooter({ text: draft.status });

  const rows: ActionRowBuilder<MessageActionRowComponentBuilder>[] = [];

  rows.push(
    new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
      new ButtonBuilder().setCustomId(IDS.addText).setLabel("Text").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(IDS.addSection).setLabel("Section").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(IDS.addSeparator).setLabel("Separator").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(IDS.addGallery).setLabel("Gallery").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(IDS.addFile).setLabel("File").setStyle(ButtonStyle.Secondary)
    )
  );

  rows.push(
    new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
      new ButtonBuilder().setCustomId(IDS.addRow).setLabel("Row").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(IDS.addButton).setLabel("Button").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(IDS.accent).setLabel("Accent").setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(IDS.preview).setLabel("Preview").setStyle(ButtonStyle.Primary)
    )
  );

  if (draft.items.length > 0) {
    const options = draft.items.slice(0, 25).map((item, index) =>
      new StringSelectMenuOptionBuilder()
        .setLabel(`${index + 1}. ${item.type}`)
        .setValue(String(index))
        .setDescription(describeItem(item, index).replace(/\*\*/g, "").slice(0, 100))
        .setDefault(draft.selected === index)
    );

    rows.push(
      new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(IDS.select)
          .setPlaceholder("Select a component to edit")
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
            draft.selected === undefined || draft.selected >= draft.items.length - 1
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

  rows.push(
    new ActionRowBuilder<MessageActionRowComponentBuilder>().addComponents(
      new ButtonBuilder().setCustomId(IDS.save).setLabel("Save").setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(IDS.cancel).setLabel("Cancel").setStyle(ButtonStyle.Danger)
    )
  );

  return { embeds: [embed], components: rows };
}

/** Payload used for previews and for the final send. */
export function previewPayload(draft: Draft) {
  return draftPayload(draft);
}

export const MODALS = {
  text: () =>
    modal(
      IDS.modal.text,
      "Add text",
      textInput("content", "Markdown content", TextInputStyle.Paragraph)
    ),

  section: () =>
    modal(
      IDS.modal.section,
      "Add section",
      textInput("content", "Text", TextInputStyle.Paragraph),
      textInput("thumbnail", "Thumbnail URL (optional)", TextInputStyle.Short, false)
    ),

  gallery: () =>
    modal(
      IDS.modal.gallery,
      "Add media gallery",
      textInput("urls", "Image URLs, one per line", TextInputStyle.Paragraph)
    ),

  file: () =>
    modal(
      IDS.modal.file,
      "Add file",
      textInput("url", "File URL or attachment://name", TextInputStyle.Short),
      textInput("spoiler", "Spoiler (true/false)", TextInputStyle.Short, false)
    ),

  button: () =>
    modal(
      IDS.modal.button,
      "Add button",
      textInput("label", "Label", TextInputStyle.Short),
      textInput("style", "Style: primary/secondary/success/danger/link", TextInputStyle.Short, true, "secondary"),
      textInput("custom_id", "Custom id (skip for link buttons)", TextInputStyle.Short, false),
      textInput("url", "URL (link buttons)", TextInputStyle.Short, false)
    ),

  accent: (current?: number) =>
    modal(
      IDS.modal.accent,
      "Set accent color",
      textInput(
        "color",
        "Hex, rgb or 'none' to clear",
        TextInputStyle.Short,
        false,
        formatColor(current) === "none" ? "" : formatColor(current)
      )
    ),

  /** Editing is per type, so the fields change with the selected component. */
  item: (draft: Draft) => {
    const index = draft.selected ?? 0;
    const item = draft.items[index];
    if (!item) throw new Error("Nothing selected.");

    switch (item.type) {
      case "text":
        return modal(IDS.modal.item, "Edit text", textInput("content", "Markdown content", TextInputStyle.Paragraph, true, item.content));

      case "separator":
        return modal(
          IDS.modal.item,
          "Edit separator",
          textInput("divider", "Show divider (true/false)", TextInputStyle.Short, true, String(item.divider)),
          textInput("spacing", "Spacing: small or large", TextInputStyle.Short, true, item.spacing === SeparatorSpacingSize.Large ? "large" : "small")
        );

      case "section":
        return modal(
          IDS.modal.item,
          "Edit section",
          textInput("content", "Text", TextInputStyle.Paragraph, true, item.content),
          textInput("thumbnail", "Thumbnail URL (empty to remove)", TextInputStyle.Short, false, item.thumbnailUrl ?? "")
        );

      case "gallery":
        return modal(
          IDS.modal.item,
          "Edit gallery",
          textInput("urls", "Image URLs, one per line", TextInputStyle.Paragraph, true, item.urls.join("\n"))
        );

      case "file":
        return modal(
          IDS.modal.item,
          "Edit file",
          textInput("url", "File URL", TextInputStyle.Short, true, item.url),
          textInput("spoiler", "Spoiler (true/false)", TextInputStyle.Short, false, String(item.spoiler))
        );

      case "row":
        return modal(
          IDS.modal.item,
          "Edit row",
          textInput(
            "buttons",
            "label | style | id or url (one per line)",
            TextInputStyle.Paragraph,
            false,
            item.buttons
              .map((button) =>
                [button.label, styleName(button.style), button.url ?? button.customId ?? ""].join(" | ")
              )
              .join("\n")
          )
        );
    }
  },
};

export function styleName(style: ButtonStyle): string {
  const found = Object.entries(BUTTON_STYLES).find(([, value]) => value === style);
  return found ? found[0] : "secondary";
}
