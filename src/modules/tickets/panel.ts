import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  Colors,
  ContainerBuilder,
  MessageFlags,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
} from "discord.js";
import type { TicketPanel } from "./entities/ticketPanel.entity.js";
import { uniqueCustomId } from "../../core/utils/customId.js";

export const OPEN_BUTTON_PREFIX = "nova:tickets:open:";
export const FORM_MODAL_PREFIX = "nova:tickets:form:";

export function openButtonId(panelId: string) {
  return `${OPEN_BUTTON_PREFIX}${panelId}`;
}

/** Base id for a panel's ticket form, unique per opening. */
export function formModalBase(panelId: string) {
  return `${FORM_MODAL_PREFIX}${panelId}`;
}

/** Unique modal id, so Discord doesn't prefill it with earlier answers. */
export function formModalId(panelId: string) {
  return uniqueCustomId(formModalBase(panelId));
}

/** The message posted in the panel channel. */
export function panelPayload(panel: Pick<TicketPanel, "id" | "title" | "description">, hasForm: boolean) {
  const container = new ContainerBuilder()
    .setAccentColor(Colors.Blue)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`## ${panel.title}`)
    );

  if (panel.description) {
    container.addTextDisplayComponents(
      new TextDisplayBuilder().setContent(panel.description)
    );
  }

  container
    .addSeparatorComponents(
      new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small)
    )
    .addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(openButtonId(panel.id))
          .setLabel(hasForm ? "Open a ticket" : "Open ticket")
          .setStyle(ButtonStyle.Primary)
      )
    );

  return {
    components: [container],
    flags: MessageFlags.IsComponentsV2 as MessageFlags.IsComponentsV2,
  };
}
