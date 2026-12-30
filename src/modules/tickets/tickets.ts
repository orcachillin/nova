import {
  ChannelType,
  ContainerBuilder,
  MessageFlags,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
  type NewsChannel,
  type TextChannel,
  type ThreadChannel,
  type User,
} from "discord.js";
import { db } from "../../core/index.js";
import type { EntityManager } from "@mikro-orm/postgresql";
import { Ticket } from "./entities/ticket.entity.js";
import { TicketForm } from "./entities/ticketForm.entity.js";
import type { TicketPanel } from "./entities/ticketPanel.entity.js";
import type { FormQuestion } from "./questions.js";
import { slugify, ticketName } from "./naming.js";

export interface TicketAnswer {
  question: FormQuestion;
  value: string;
}

export interface CreateTicketOptions {
  panel: TicketPanel;
  channel: TextChannel | NewsChannel;
  user: User;
  answers?: TicketAnswer[];
}

/**
 * Reserves the next ticket number for a guild. The upsert runs as a single
 * statement so concurrent tickets can't be handed the same number.
 */
async function nextTicketNumber(em: EntityManager, guildId: string): Promise<number> {
  const rows = await em.getConnection().execute<{ last_number: number }>(
    `insert into "ticket_counter" ("guild_id", "last_number") values (?, 1)
     on conflict ("guild_id")
     do update set "last_number" = "ticket_counter"."last_number" + 1
     returning "last_number"`,
    [guildId],
    "get"
  );

  return Number(rows?.last_number ?? 1);
}

function introPayload(user: User, panel: TicketPanel, answers: TicketAnswer[]) {
  const container = new ContainerBuilder()
    .setAccentColor(0x5865f2)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(`## ${panel.title}`)
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `Opened by ${user.toString()}\nA member of staff will be with you shortly.`
      )
    );

  if (answers.length > 0) {
    container.addSeparatorComponents(
      new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small)
    );

    for (const answer of answers) {
      container.addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `**${answer.question.label}**\n${answer.value}`
        )
      );
    }
  }

  container
    .addSeparatorComponents(
      new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small)
    )
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        `Use \`/ticket close\` when this is resolved.`
      )
    );

  return {
    components: [container],
    flags: MessageFlags.IsComponentsV2 as MessageFlags.IsComponentsV2,
  };
}

/**
 * Creates a private thread for a ticket, adds the opener, records it and posts
 * the intro message.
 */
export async function createTicket(options: CreateTicketOptions) {
  const { panel, channel, user, answers = [] } = options;
  const em = db.em;

  // the form name becomes the slug; panels without a form fall back to the title
  const form = panel.formId ? await em.findOne(TicketForm, { id: panel.formId }) : null;
  const slug = slugify(form?.name ?? panel.title) || "ticket";
  const number = await nextTicketNumber(em, panel.guildId);

  // cast because TextChannel and NewsChannel expose different thread managers
  const thread = await (channel as TextChannel).threads.create({
    name: ticketName(slug, number, user.username),
    type: ChannelType.PrivateThread,
    invitable: false,
    reason: `Ticket opened by ${user.tag}`,
  });

  await thread.members.add(user.id);

  const ticket = new Ticket();
  ticket.threadId = thread.id;
  ticket.guildId = panel.guildId;
  ticket.channelId = channel.id;
  ticket.userId = user.id;
  ticket.panelId = panel.id;
  ticket.formId = panel.formId;
  ticket.number = number;
  ticket.status = "open";
  ticket.createdAt = new Date();

  em.persist(ticket);
  await em.flush();

  await thread.send(introPayload(user, panel, answers));

  if (panel.staffRoleId) {
    await thread
      .send({ content: `<@&${panel.staffRoleId}> <@${user.id}>`, allowedMentions: { roles: [panel.staffRoleId] } })
      .catch(() => null);
  }

  return { thread, ticket };
}

export async function findTicket(threadId: string) {
  const em = db.em;
  return em.findOne(Ticket, { threadId });
}

export async function closeTicket(thread: ThreadChannel, closedBy: string) {
  const em = db.em;
  const ticket = await em.findOne(Ticket, { threadId: thread.id });

  if (ticket) {
    ticket.status = "closed";
    ticket.closedAt = new Date();
    ticket.closedBy = closedBy;
    await em.flush();
  }

  await thread.setLocked(true, "Ticket closed");
  await thread.setArchived(true, "Ticket closed");

  return ticket;
}

export async function reopenTicket(thread: ThreadChannel) {
  const em = db.em;
  const ticket = await em.findOne(Ticket, { threadId: thread.id });

  if (ticket) {
    ticket.status = "open";
    ticket.closedAt = null;
    ticket.closedBy = null;
    await em.flush();
  }

  await thread.setLocked(false, "Ticket reopened");
  await thread.setArchived(false, "Ticket reopened");

  return ticket;
}
