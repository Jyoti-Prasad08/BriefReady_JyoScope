import type {
  DecisionKey,
  DraftField,
  ScopeLedger,
  VerifiedRequirement,
} from "../schemas";
import { TBC_TEXT } from "./briefBuilder";
import { DECISION_ORDER, DECISION_RUBRIC } from "./rubric";

export const ADDED_BY_YOU = "Added by you";
export const SIGNOFF_ADDED = "Added by builder, please confirm";
export { TBC_TEXT as TBC };

export interface NormalizedFieldEdit {
  value: string;
  edited: boolean;
}

/**
 * Normalizes a manual field edit. Trims whitespace; empty or "To be confirmed"
 * resets to { value: TBC, edited: false }.
 */
export function normalizeFieldEdit(text: string): NormalizedFieldEdit {
  const trimmed = text.trim();
  if (!trimmed || trimmed === TBC_TEXT) {
    return { value: TBC_TEXT, edited: false };
  }
  return { value: trimmed, edited: true };
}

/**
 * Returns the controlled input display value for a draft field: empty string
 * when the field value is "To be confirmed" so the placeholder shows instead.
 */
export function fieldInputValue(value: string): string {
  return value === TBC_TEXT ? "" : value;
}

function getVerbatimQuotesForDecision(
  activeReqs: VerifiedRequirement[],
  decision: DecisionKey
): string[] {
  const forKey = activeReqs.filter((r) => r.decision === decision);
  if (forKey.some((r) => r.final_status === "Conflict Locked")) {
    return [];
  }

  const confirmed = forKey.filter((r) => r.final_status === "Confirmed");
  const sourceItems =
    confirmed.length > 0
      ? confirmed
      : decision === "exclusions"
        ? forKey.filter((r) => r.final_status === "Excluded")
        : [];

  return sourceItems
    .filter(
      (r) =>
        r.verification_status !== "unverified_flagged" &&
        !r.verifierTrace.includes("REJECT_INSTRUCTION_QUARANTINE")
    )
    .map((r) => r.evidence_quote)
    .filter((q): q is string => Boolean(q && q.trim()));
}

/**
 * Builds a plain-text, verbatim-quote-only brief with one line per rubric
 * decision. Edited fields show "Added by you: <text>"; unresolved fields
 * show "To be confirmed".
 */
export function buildBriefText(
  ledger: ScopeLedger,
  draftFields?: Partial<Record<DecisionKey, DraftField>>
): string {
  const active = ledger.requirements.filter(
    (r) => r.superseded_by_turn === null
  );
  const lines: string[] = ["Project brief"];

  for (const decision of DECISION_ORDER) {
    const label = DECISION_RUBRIC[decision].label;
    const field = draftFields?.[decision];
    const trimmedEdit = field?.edited ? field.value.trim() : "";

    if (field?.edited && trimmedEdit && trimmedEdit !== TBC_TEXT) {
      lines.push(`${label}: ${ADDED_BY_YOU}: ${trimmedEdit}`);
      continue;
    }

    const quotes = getVerbatimQuotesForDecision(active, decision);
    if (quotes.length > 0) {
      const formatted = quotes.map((q) => `“${q}”`).join(" · ");
      lines.push(`${label}: ${formatted}`);
    } else {
      lines.push(`${label}: ${TBC_TEXT}`);
    }
  }

  return lines.join("\n");
}

/**
 * Builds a clean, client-safe brief summary grouped into Agreed, Not Included,
 * Added by You, and Still to Confirm — hiding internal status codes and trace data.
 */
export function buildClientSafeBriefText(
  ledger: ScopeLedger,
  draftFields?: Partial<Record<DecisionKey, DraftField>>
): string {
  const active = ledger.requirements.filter(
    (r) => r.superseded_by_turn === null
  );
  const agreed: string[] = [];
  const notIncluded: string[] = [];
  const addedByYou: string[] = [];
  const stillToConfirm: string[] = [];

  for (const decision of DECISION_ORDER) {
    const label = DECISION_RUBRIC[decision].label;
    const field = draftFields?.[decision];
    const trimmedEdit = field?.edited ? field.value.trim() : "";

    if (field?.edited && trimmedEdit && trimmedEdit !== TBC_TEXT) {
      addedByYou.push(`- ${label}: ${trimmedEdit}`);
      continue;
    }

    const forKey = active.filter((r) => r.decision === decision);
    const hasConflict = forKey.some((r) => r.final_status === "Conflict Locked");
    if (hasConflict) {
      stillToConfirm.push(`- ${label}: ${TBC_TEXT}`);
      continue;
    }

    const quotes = getVerbatimQuotesForDecision(active, decision);
    if (quotes.length > 0) {
      const isExcludedDecision =
        decision === "exclusions" &&
        forKey.some((r) => r.final_status === "Excluded") &&
        !forKey.some((r) => r.final_status === "Confirmed");
      const formatted = quotes.map((q) => `“${q}”`).join(" · ");
      if (isExcludedDecision) {
        notIncluded.push(`- ${formatted}`);
      } else {
        agreed.push(`- ${label}: ${formatted}`);
      }
    } else {
      stillToConfirm.push(`- ${label}: ${TBC_TEXT}`);
    }
  }

  const sections: string[] = ["Client Scope Summary"];
  if (agreed.length > 0) {
    sections.push("", "Confirmed Details:", ...agreed);
  }
  if (notIncluded.length > 0) {
    sections.push("", "Not Included:", ...notIncluded);
  }
  if (addedByYou.length > 0) {
    sections.push("", "Added by You (Please Confirm):", ...addedByYou);
  }
  if (stillToConfirm.length > 0) {
    sections.push("", "Still to Confirm:", ...stillToConfirm);
  }
  return sections.join("\n");
}
