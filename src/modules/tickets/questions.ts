import {
  ActionRowBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} from "discord.js";

export type QuestionStyle = "short" | "paragraph";

export interface FormQuestion {
  /** Stable id used as the text input custom id. */
  id: string;
  label: string;
  placeholder?: string;
  style: QuestionStyle;
  required: boolean;
  maxLength?: number;
}

/** Discord modals hold at most five inputs. */
export const MAX_QUESTIONS = 5;
export const MAX_LABEL_LENGTH = 45;
export const MAX_PLACEHOLDER_LENGTH = 100;
export const MAX_MODAL_TITLE_LENGTH = 45;

export function newQuestionId(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function clampLabel(label: string): string {
  return label.trim().slice(0, MAX_LABEL_LENGTH) || "Question";
}

export function clampPlaceholder(placeholder?: string): string | undefined {
  const value = placeholder?.trim();
  return value ? value.slice(0, MAX_PLACEHOLDER_LENGTH) : undefined;
}

/**
 * Turns a form definition into a modal. Everything here is clamped because
 * Discord rejects the whole modal if a single field is out of bounds, and form
 * authors are typing these labels by hand.
 */
export function buildFormModal(
  customId: string,
  title: string,
  questions: FormQuestion[]
): ModalBuilder {
  const modal = new ModalBuilder()
    .setCustomId(customId)
    .setTitle(title.trim().slice(0, MAX_MODAL_TITLE_LENGTH) || "Ticket");

  for (const question of questions.slice(0, MAX_QUESTIONS)) {
    const input = new TextInputBuilder()
      .setCustomId(question.id || newQuestionId())
      .setLabel(clampLabel(question.label))
      .setStyle(question.style === "paragraph" ? TextInputStyle.Paragraph : TextInputStyle.Short)
      .setRequired(question.required);

    const placeholder = clampPlaceholder(question.placeholder);
    if (placeholder) input.setPlaceholder(placeholder);
    if (question.maxLength) input.setMaxLength(Math.min(Math.max(question.maxLength, 1), 4000));

    modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(input));
  }

  return modal;
}

export function describeQuestion(question: FormQuestion, index: number): string {
  const meta = [
    question.style === "paragraph" ? "paragraph" : "short",
    question.required ? "required" : "optional",
    question.maxLength ? `${question.maxLength} chars` : null,
  ]
    .filter(Boolean)
    .join(", ");

  return `**${index + 1}.** ${question.label} *(${meta})*`;
}

/** Reads the submitted answers back in the order the questions were asked. */
export function collectAnswers(
  questions: FormQuestion[],
  getValue: (id: string) => string
): { question: FormQuestion; value: string }[] {
  const answers: { question: FormQuestion; value: string }[] = [];

  for (const question of questions) {
    let value = "";
    try {
      value = getValue(question.id).trim();
    } catch {
      value = "";
    }

    if (!value) continue;
    answers.push({ question, value });
  }

  return answers;
}
