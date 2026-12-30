/**
 * Thread naming for tickets. Kept free of core imports so it can be unit
 * tested without starting the bot.
 */

/** Turns a form name into a short, thread-safe slug: `Support Request` -> `support-request`. */
export function slugify(value: string): string {
  return value
    .normalize("NFKD")
    // drop combining accents so `Fórm` becomes `form`, not `f-rm`
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^\w\s-]+/g, "")
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 24)
    .replace(/-+$/g, "");
}

/** `support-0001-max` */
export function ticketName(slug: string, number: number, username: string): string {
  const safeUser =
    username
      .toLowerCase()
      .replace(/[^\w.-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 24) || "user";

  return `${slug}-${String(number).padStart(4, "0")}-${safeUser}`.slice(0, 100);
}

/** `#0001`, for display next to a ticket. */
export function formatTicketNumber(number: number): string {
  return `#${String(number).padStart(4, "0")}`;
}
