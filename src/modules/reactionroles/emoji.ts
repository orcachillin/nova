/**
 * Emoji handling.
 *
 * A reaction role is stored under one canonical key per emoji, so a unicode
 * emoji and a custom emoji never collide:
 *   unicode  -> "🎉"
 *   custom   -> "partyblob:123456789012345678"
 *
 * Discord accepts "name:id" back when adding a reaction, which is what
 * `emojiForReaction` produces.
 */

const MENTION_PATTERN = /^<a?:(\w+):(\d+)>$/;
const NAME_ID_PATTERN = /^(\w+):(\d{5,})$/;

/** Canonical key for an emoji on a reaction. */
export function emojiKeyFromReaction(emoji: {
  id: string | null;
  name: string | null;
}): string | null {
  if (emoji.id && emoji.name) return `${emoji.name}:${emoji.id}`;
  if (emoji.name) return emoji.name;
  return null;
}

/** Canonical key from what a user typed: a mention, `name:id`, or a unicode emoji. */
export function parseEmojiInput(input: string): string | null {
  const value = input.trim();
  if (!value) return null;

  const mention = value.match(MENTION_PATTERN);
  if (mention) return `${mention[1]}:${mention[2]}`;

  const pair = value.match(NAME_ID_PATTERN);
  if (pair) return `${pair[1]}:${pair[2]}`;

  // a bare unicode emoji: no whitespace, and short enough to be one grapheme
  // (flags and ZWJ sequences can be several code units)
  if (!/\s/.test(value) && [...value].length <= 8) return value;

  return null;
}

/** What to pass to `message.react()`. */
export function emojiForReaction(key: string): string {
  const pair = key.match(NAME_ID_PATTERN);
  return pair ? `${pair[1]}:${pair[2]}` : key;
}

/** How an emoji is shown in the bot's own messages. */
export function formatEmoji(key: string): string {
  const pair = key.match(NAME_ID_PATTERN);
  if (!pair) return key;

  const isAnimated = key.startsWith("a:");
  return `<${isAnimated ? "a" : ""}:${pair[1]}:${pair[2]}>`;
}
