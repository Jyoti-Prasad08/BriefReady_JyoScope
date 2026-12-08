import type {
  DecisionKey,
  DraftField,
  DraftQuestion,
  OptionLetter,
} from "../schemas";
import { ADDED_BY_YOU, normalizeFieldEdit } from "./briefText";
import { DECISION_RUBRIC } from "./rubric";

export interface OptionPick {
  questionNumber: number;
  questionId: string;
  decision: DecisionKey;
  letter: OptionLetter;
  code: string;
  optionText: string;
  other: boolean;
}

const OPTION_SEGMENT_RE = /^\s*(?:q\s*)?(\d{1,2})\s*[-:.)]?\s*([a-d])\b/i;

/**
 * Parses option code picks like "1B, 2A" from a client reply purely offline.
 * Splits on [,;\n]; ignores out-of-range question numbers; option D yields { other: true }.
 */
export function parseOptionReply(
  replyText: string,
  questions: DraftQuestion[]
): OptionPick[] {
  if (!replyText || !replyText.trim() || questions.length === 0) {
    return [];
  }

  const segments = replyText.split(/[,;\n]+/);
  const picks: OptionPick[] = [];
  const seenQuestionNumbers = new Set<number>();

  for (const segment of segments) {
    const match = OPTION_SEGMENT_RE.exec(segment);
    if (!match) continue;

    const questionNumber = Number.parseInt(match[1], 10);
    if (
      !Number.isFinite(questionNumber) ||
      questionNumber < 1 ||
      questionNumber > questions.length
    ) {
      continue;
    }

    if (seenQuestionNumbers.has(questionNumber)) {
      continue;
    }

    const question = questions[questionNumber - 1];
    const letter = match[2].toUpperCase() as OptionLetter;
    const opt = question.options?.find((o) => o.letter === letter);
    const other = letter === "D";
    const optionText =
      opt?.text ?? (other ? "Something else (please describe)" : "");

    seenQuestionNumbers.add(questionNumber);
    picks.push({
      questionNumber,
      questionId: question.id,
      decision: question.decision,
      letter,
      code: `${questionNumber}${letter}`,
      optionText,
      other,
    });
  }

  return picks;
}

/**
 * Applies a single accepted option pick to draftFields with edited:true and
 * "Added by you: <option text> (client picked option X)".
 * Option D (other:true) is never recorded, and no field status becomes Confirmed.
 */
export function applyOptionPick(
  draftFields: Partial<Record<DecisionKey, DraftField>>,
  pick: OptionPick,
  questions: DraftQuestion[]
): Partial<Record<DecisionKey, DraftField>> {
  if (pick.other) {
    return draftFields;
  }

  const question =
    questions[pick.questionNumber - 1] ??
    questions.find((q) => q.id === pick.questionId);
  if (!question) {
    return draftFields;
  }

  const optionText =
    pick.optionText.trim() ||
    question.options?.find((o) => o.letter === pick.letter)?.text?.trim() ||
    "";
  if (!optionText) {
    return draftFields;
  }

  const decision = question.decision;
  const existing = draftFields[decision];
  const formatted = `${ADDED_BY_YOU}: ${optionText} (client picked option ${pick.letter})`;
  const normalized = normalizeFieldEdit(formatted);
  if (!normalized.edited) {
    return draftFields;
  }

  const preservedStatus =
    existing?.status && existing.status !== "Confirmed"
      ? existing.status
      : "Unclear";

  return {
    ...draftFields,
    [decision]: {
      decision,
      label: existing?.label ?? DECISION_RUBRIC[decision].label,
      value: normalized.value,
      status: preservedStatus,
      edited: true,
      source_requirement_ids: existing?.source_requirement_ids ?? [],
    },
  };
}
