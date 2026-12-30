/**
 * Discord remembers the values typed into a modal and prefills them when the
 * same custom id is shown again, so a modal that is reopened should get a new
 * id each time. These helpers keep the routing prefix stable while making the
 * id itself unique.
 *
 * Register handlers against `customIdPrefix(base)` and build the modal with
 * `uniqueCustomId(base)`.
 */

/** Discord rejects custom ids longer than 100 characters. */
const MAX_CUSTOM_ID_LENGTH = 100;

let counter = 0;

function nonce(): string {
  // timestamp keeps ids unique across restarts, the counter within one process
  counter = (counter + 1) % 1296;
  return `${Date.now().toString(36)}${counter.toString(36).padStart(2, "0")}`;
}

/** `base:<nonce>`, trimmed to the length Discord allows. */
export function uniqueCustomId(base: string): string {
  return `${base}:${nonce()}`.slice(0, MAX_CUSTOM_ID_LENGTH);
}

/** The prefix every id built from `base` starts with. */
export function customIdPrefix(base: string): string {
  return `${base}:`;
}
