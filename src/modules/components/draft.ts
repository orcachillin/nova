import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MessageFlags,
  FileBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
  ThumbnailBuilder,
  type APIActionRowComponent,
  type APIButtonComponent,
  type APIContainerComponent,
  type APIComponentInContainer,
  type APIFileComponent,
  type APIMediaGalleryComponent,
  type APISectionComponent,
  type APISeparatorComponent,
  type APITextDisplayComponent,
} from "discord.js";

export interface DraftButton {
  label: string;
  style: ButtonStyle;
  customId?: string;
  url?: string;
}

export type DraftItem =
  | { type: "text"; content: string }
  | { type: "separator"; divider: boolean; spacing: SeparatorSpacingSize }
  | { type: "section"; content: string; thumbnailUrl?: string }
  | { type: "gallery"; urls: string[] }
  | { type: "file"; url: string; spoiler: boolean }
  | { type: "row"; buttons: DraftButton[] };

export interface Draft {
  guildId: string;
  userId: string;
  channelId: string;
  /** When set, saving edits this message instead of sending a new one. */
  targetMessageId?: string;
  accentColor?: number;
  items: DraftItem[];
  selected?: number;
  status?: string;
}

export const BUTTON_STYLES: Record<string, ButtonStyle> = {
  primary: ButtonStyle.Primary,
  secondary: ButtonStyle.Secondary,
  success: ButtonStyle.Success,
  danger: ButtonStyle.Danger,
  link: ButtonStyle.Link,
};

/** Parses `#RRGGBB`, `RRGGBB` or `[r, g, b]` into a number. */
export function parseColor(input: string): number | undefined {
  const value = input.trim().toLowerCase();
  if (value === "" || value === "none" || value === "clear") return undefined;

  const rgb = value.match(/^\[?\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\]?$/);
  if (rgb) {
    const [r, g, b] = rgb.slice(1).map(Number);
    if ([r, g, b].some((n) => n > 255)) throw new Error("RGB values must be between 0 and 255.");
    return (r << 16) + (g << 8) + b;
  }

  const hex = value.replace(/^#/, "");
  if (!/^[0-9a-f]{6}$/.test(hex)) throw new Error("Color must be a hex code like `#5865f2`.");
  return parseInt(hex, 16);
}

export function formatColor(color?: number): string {
  return color === undefined ? "none" : `#${color.toString(16).padStart(6, "0")}`;
}

function buildButton(button: DraftButton): ButtonBuilder {
  const builder = new ButtonBuilder().setLabel(button.label).setStyle(button.style);

  if (button.style === ButtonStyle.Link) builder.setURL(button.url ?? "https://discord.com");
  else builder.setCustomId(button.customId || "nova:components:noop");

  return builder;
}

/** Renders draft items into a single container. */
export function renderDraft(draft: Draft): ContainerBuilder {
  const container = new ContainerBuilder();
  if (draft.accentColor !== undefined) container.setAccentColor(draft.accentColor);

  for (const item of draft.items) {
    switch (item.type) {
      case "text":
        container.addTextDisplayComponents(
          new TextDisplayBuilder().setContent(item.content)
        );
        break;

      case "separator":
        container.addSeparatorComponents(
          new SeparatorBuilder().setDivider(item.divider).setSpacing(item.spacing)
        );
        break;

      case "section": {
        const section = new SectionBuilder().addTextDisplayComponents(
          new TextDisplayBuilder().setContent(item.content)
        );
        if (item.thumbnailUrl) {
          section.setThumbnailAccessory(new ThumbnailBuilder().setURL(item.thumbnailUrl));
        }
        container.addSectionComponents(section);
        break;
      }

      case "gallery":
        if (item.urls.length === 0) break;
        container.addMediaGalleryComponents(
          new MediaGalleryBuilder().addItems(
            ...item.urls.map((url) => new MediaGalleryItemBuilder().setURL(url))
          )
        );
        break;

      case "file":
        container.addFileComponents(
          new FileBuilder().setURL(item.url).setSpoiler(item.spoiler)
        );
        break;

      case "row":
        // an action row with no components is rejected by discord
        if (item.buttons.length === 0) break;
        container.addActionRowComponents(
          new ActionRowBuilder<ButtonBuilder>().addComponents(
            ...item.buttons.map(buildButton)
          )
        );
        break;
    }
  }

  return container;
}

/** Drops rows that hold no buttons. Returns how many were removed. */
export function dropEmptyRows(draft: Draft): number {
  const selected = draft.selected !== undefined ? draft.items[draft.selected] : undefined;
  const before = draft.items.length;

  draft.items = draft.items.filter(
    (item) => !(item.type === "row" && item.buttons.length === 0)
  );

  const removed = before - draft.items.length;
  if (removed === 0) return 0;

  const index = selected ? draft.items.indexOf(selected) : -1;
  draft.selected = index >= 0 ? index : undefined;

  return removed;
}

/** Message payload for a draft, ready for `send`, `reply` or `edit`. */
export function draftPayload(draft: Draft): {
  components: ContainerBuilder[];
  flags: MessageFlags.IsComponentsV2;
} {
  return {
    components: [renderDraft(draft)],
    flags: MessageFlags.IsComponentsV2,
  };
}

/** Human readable preview of a draft item for the editor embed. */
export function describeItem(item: DraftItem, index: number): string {
  const prefix = `**${index + 1}.**`;

  switch (item.type) {
    case "text":
      return `${prefix} text: ${truncate(item.content)}`;
    case "separator":
      return `${prefix} separator${item.divider ? "" : " (no divider)"}`;
    case "section":
      return `${prefix} section: ${truncate(item.content)}${item.thumbnailUrl ? " + thumbnail" : ""}`;
    case "gallery":
      return `${prefix} gallery: ${item.urls.length} item${item.urls.length === 1 ? "" : "s"}`;
    case "file":
      return `${prefix} file: ${truncate(item.url)}`;
    case "row":
      return item.buttons.length === 0
        ? `${prefix} row (empty)`
        : `${prefix} row: ${item.buttons.map((b) => b.label).join(", ")}`;
  }
}

function truncate(value: string, length = 80): string {
  const single = value.replace(/\s+/g, " ").trim();
  return single.length > length ? `${single.slice(0, length - 1)}…` : single;
}

/** Best effort conversion of an existing message's container into draft items. */
export function draftFromContainer(
  container: APIContainerComponent
): { items: DraftItem[]; accentColor?: number; skipped: number } {
  const items: DraftItem[] = [];
  let skipped = 0;

  for (const component of (container.components ?? []) as APIComponentInContainer[]) {
    switch (component.type) {
      case 10: {
        const text = component as APITextDisplayComponent;
        items.push({ type: "text", content: text.content });
        break;
      }

      case 14: {
        const separator = component as APISeparatorComponent;
        items.push({
          type: "separator",
          divider: separator.divider ?? true,
          spacing: separator.spacing ?? SeparatorSpacingSize.Small,
        });
        break;
      }

      case 9: {
        const section = component as APISectionComponent;
        const text = (section.components as APITextDisplayComponent[])
          .filter((c) => c.type === 10)
          .map((c) => c.content)
          .join("\n");
        const thumbnail =
          section.accessory?.type === 11
            ? (section.accessory as { media: { url: string } }).media.url
            : undefined;

        items.push({ type: "section", content: text, thumbnailUrl: thumbnail });
        if (section.accessory?.type === 2) skipped++;
        break;
      }

      case 12: {
        const gallery = component as APIMediaGalleryComponent;
        items.push({
          type: "gallery",
          urls: (gallery.items ?? []).map((item) => item.media.url),
        });
        break;
      }

      case 13: {
        const file = component as APIFileComponent;
        items.push({ type: "file", url: file.file.url, spoiler: file.spoiler ?? false });
        break;
      }

      case 1: {
        const row = component as APIActionRowComponent<APIButtonComponent>;
        const buttons: DraftButton[] = [];

        for (const child of row.components) {
          if (child.type !== 2) {
            skipped++;
            continue;
          }

          const button = child as Extract<APIButtonComponent, { custom_id?: string }> & {
            label?: string;
            url?: string;
          };
          buttons.push({
            label: button.label ?? "button",
            style: button.style,
            customId: button.custom_id,
            url: button.url,
          });
        }

        if (buttons.length > 0) items.push({ type: "row", buttons });
        break;
      }

      default:
        skipped++;
    }
  }

  return {
    items,
    accentColor: container.accent_color ?? undefined,
    skipped,
  };
}
