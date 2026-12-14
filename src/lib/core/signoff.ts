import type {
  DecisionKey,
  DraftField,
  ProjectType,
  RequirementStatus,
  ScopeLedger,
  UserDraft,
  VerifiedRequirement,
} from "../schemas";
import { SIGNOFF_ADDED, TBC } from "./briefText";
import {
  DECISION_LABEL_HI,
  DEFAULT_LOCALE,
  formatI18nTemplate,
  t,
  type Locale,
} from "./i18n";
import { maskWithOffsetMap } from "./privacy";
import { DECISION_ORDER, DECISION_RUBRIC } from "./rubric";

export interface SignOffOptions {
  includeExcluded?: boolean;
  includeRevisions?: boolean;
  revisionsCount?: number;
  projectTitle?: string;
  /** Template language. Defaults to "en" (byte-identical to legacy output). */
  locale?: Locale;
}

export interface BuildCanonicalReceiptOptions extends SignOffOptions {
  maskPii?: boolean;
}

/**
 * Fixed order in which sign-off language blocks are concatenated into the
 * canonical scope receipt before SHA-256 hashing. Bump the receipt version if
 * this order ever changes.
 */
export const RECEIPT_LANGUAGE_ORDER: readonly Locale[] = ["en", "hi"];

function resolveSignOffLocale(options?: SignOffOptions): Locale {
  return options?.locale === "hi" ? "hi" : DEFAULT_LOCALE;
}

function signOffDecisionLabel(decision: DecisionKey, locale: Locale): string {
  return locale === "hi"
    ? DECISION_LABEL_HI[decision]
    : DECISION_RUBRIC[decision].label;
}

export interface CanonicalScopeReceiptMetadata {
  projectTitle: string;
  projectType: ProjectType;
  turnCount: number;
  maxTurnId: number;
  confirmedCount: number;
  excludedCount: number;
  editedCount: number;
  tbcCount: number;
}

export interface CanonicalScopeReceipt {
  canonicalText: string;
  metadata: CanonicalScopeReceiptMetadata;
}

function resolveDecisionStatusForSignOff(
  activeReqs: VerifiedRequirement[],
  decision: DecisionKey
): RequirementStatus {
  const forKey = activeReqs.filter((r) => r.decision === decision);
  if (forKey.some((r) => r.final_status === "Conflict Locked")) {
    return "Conflict Locked";
  }
  if (forKey.some((r) => r.final_status === "Confirmed")) {
    return "Confirmed";
  }
  if (
    decision === "exclusions" &&
    forKey.some((r) => r.final_status === "Excluded")
  ) {
    return "Excluded";
  }
  if (forKey.some((r) => r.final_status === "Needs Review")) {
    return "Needs Review";
  }
  if (forKey.some((r) => r.final_status === "Unclear")) {
    return "Unclear";
  }
  return "Missing";
}

/**
 * 100% deterministic Sign-Off composer with zero unconfirmed defaults.
 * Revisions line appears ONLY if options.includeRevisions === true.
 */
export function composeSignOff(
  ledger: ScopeLedger,
  options?: SignOffOptions,
  draftFields?: Partial<Record<DecisionKey, DraftField>>
): string {
  const active = ledger.requirements.filter(
    (r) => r.superseded_by_turn === null
  );
  const locale = resolveSignOffLocale(options);

  const editedEntries: { decision: DecisionKey; label: string; value: string }[] =
    [];
  const editedDecisions = new Set<DecisionKey>();
  if (draftFields) {
    for (const decision of DECISION_ORDER) {
      const field = draftFields[decision];
      const trimmed = field?.edited ? field.value.trim() : "";
      if (field?.edited && trimmed && trimmed !== TBC) {
        editedDecisions.add(decision);
        editedEntries.push({
          decision,
          label: signOffDecisionLabel(decision, locale),
          value: trimmed,
        });
      }
    }
  }

  const confirmed = active.filter(
    (r) => r.final_status === "Confirmed" && !editedDecisions.has(r.decision)
  );
  const excluded = active.filter((r) => r.final_status === "Excluded");

  const lines: string[] = [];
  const title = options?.projectTitle?.trim();
  const signOffTitle = t(locale, "signOffTitle");
  lines.push(title ? `${title} — ${signOffTitle}` : signOffTitle);
  lines.push("");

  // 1. Confirmed Scope
  lines.push(t(locale, "signOffConfirmedHeading"));
  if (confirmed.length === 0) {
    lines.push(`- ${t(locale, "signOffConfirmedEmpty")}`);
  } else {
    for (const decision of DECISION_ORDER) {
      const items = confirmed.filter((i) => i.decision === decision);
      if (items.length === 0) continue;
      const label = signOffDecisionLabel(decision, locale);
      const quotes = items
        .map((i) => i.evidence_quote)
        .filter((q): q is string => Boolean(q && q.trim()));
      lines.push(
        `- ${label}: ${quotes.length > 0 ? quotes.join(" · ") : TBC}`
      );
    }
  }

  // 2. Explicitly Excluded (only if present or explicitly toggled true)
  const shouldShowExcluded =
    options?.includeExcluded === true ||
    (options?.includeExcluded !== false && excluded.length > 0);
  if (shouldShowExcluded) {
    lines.push("");
    lines.push(t(locale, "signOffExcludedHeading"));
    if (excluded.length === 0) {
      lines.push(`- ${t(locale, "signOffExcludedNone")}`);
    } else {
      for (const item of excluded) {
        const quote = item.evidence_quote?.trim() ? item.evidence_quote : TBC;
        lines.push(`- ${quote}`);
      }
    }
  }

  // 3. Added by builder, please confirm (only when non-empty, non-TBC edits exist)
  if (editedEntries.length > 0) {
    lines.push("");
    lines.push(
      `${
        locale === "hi" ? t(locale, "signOffAddedHeading") : SIGNOFF_ADDED
      }:`
    );
    for (const entry of editedEntries) {
      lines.push(`- ${entry.label}: ${entry.value}`);
    }
  }

  // 4. To Be Confirmed (never auto-fills defaults)
  const unresolvedDecisions = DECISION_ORDER.filter((decision) => {
    if (editedDecisions.has(decision)) return false;
    const status = resolveDecisionStatusForSignOff(active, decision);
    return status !== "Confirmed" && status !== "Excluded";
  });

  lines.push("");
  lines.push(t(locale, "signOffTbcHeading"));
  if (unresolvedDecisions.length === 0) {
    lines.push(`- ${t(locale, "signOffAllConfirmed")}`);
  } else {
    for (const decision of unresolvedDecisions) {
      const label = signOffDecisionLabel(decision, locale);
      lines.push(`- ${label}: ${TBC}`);
    }
  }

  // 5. Optional Revisions line ONLY when explicitly opted in
  if (options?.includeRevisions === true) {
    const count = options.revisionsCount ?? 2;
    lines.push("");
    lines.push(
      formatI18nTemplate(t(locale, "signOffRevisions"), { count })
    );
  }

  return lines.join("\n");
}

/**
 * Plain-language Client-Safe Sign-Off preview: omits internal status/audit jargon
 * while preserving the exact verbatim-only, default-free guarantee.
 */
export function composeClientSafeSignOff(
  ledger: ScopeLedger,
  options?: SignOffOptions,
  draftFields?: Partial<Record<DecisionKey, DraftField>>
): string {
  const active = ledger.requirements.filter(
    (r) => r.superseded_by_turn === null
  );
  const locale = resolveSignOffLocale(options);

  const editedEntries: { decision: DecisionKey; label: string; value: string }[] =
    [];
  const editedDecisions = new Set<DecisionKey>();
  if (draftFields) {
    for (const decision of DECISION_ORDER) {
      const field = draftFields[decision];
      const trimmed = field?.edited ? field.value.trim() : "";
      if (field?.edited && trimmed && trimmed !== TBC) {
        editedDecisions.add(decision);
        editedEntries.push({
          decision,
          label: signOffDecisionLabel(decision, locale),
          value: trimmed,
        });
      }
    }
  }

  const confirmed = active.filter(
    (r) => r.final_status === "Confirmed" && !editedDecisions.has(r.decision)
  );
  const notIncluded = active.filter((r) => r.final_status === "Excluded");

  const lines: string[] = [];
  const title = options?.projectTitle?.trim();
  lines.push(
    title
      ? `${title} — ${t(locale, "signOffTitleClientSafeSuffix")}`
      : t(locale, "signOffTitleClientSafe")
  );
  lines.push("");

  lines.push(t(locale, "signOffAgreedHeading"));
  if (confirmed.length === 0) {
    lines.push(`- ${t(locale, "signOffAgreedEmpty")}`);
  } else {
    for (const decision of DECISION_ORDER) {
      const items = confirmed.filter((i) => i.decision === decision);
      if (items.length === 0) continue;
      const label = signOffDecisionLabel(decision, locale);
      const quotes = items
        .map((i) => i.evidence_quote)
        .filter((q): q is string => Boolean(q && q.trim()));
      lines.push(
        `- ${label}: ${quotes.length > 0 ? quotes.join(" · ") : TBC}`
      );
    }
  }

  const shouldShowNotIncluded =
    options?.includeExcluded === true ||
    (options?.includeExcluded !== false && notIncluded.length > 0);
  if (shouldShowNotIncluded) {
    lines.push("");
    lines.push(t(locale, "signOffNotIncludedHeading"));
    if (notIncluded.length === 0) {
      lines.push(`- ${t(locale, "signOffNotIncludedNone")}`);
    } else {
      for (const item of notIncluded) {
        const quote = item.evidence_quote?.trim() ? item.evidence_quote : TBC;
        lines.push(`- ${quote}`);
      }
    }
  }

  if (editedEntries.length > 0) {
    lines.push("");
    lines.push(t(locale, "signOffAddedForConfirmHeading"));
    for (const entry of editedEntries) {
      lines.push(`- ${entry.label}: ${entry.value}`);
    }
  }

  const unresolvedDecisions = DECISION_ORDER.filter((decision) => {
    if (editedDecisions.has(decision)) return false;
    const status = resolveDecisionStatusForSignOff(active, decision);
    return status !== "Confirmed" && status !== "Excluded";
  });

  lines.push("");
  lines.push(t(locale, "signOffStillToConfirmHeading"));
  if (unresolvedDecisions.length === 0) {
    lines.push(`- ${t(locale, "signOffEverythingConfirmed")}`);
  } else {
    for (const decision of unresolvedDecisions) {
      const label = signOffDecisionLabel(decision, locale);
      lines.push(`- ${label}: ${TBC}`);
    }
  }

  if (options?.includeRevisions === true) {
    const count = options.revisionsCount ?? 2;
    lines.push("");
    lines.push(
      formatI18nTemplate(t(locale, "signOffRevisions"), { count })
    );
  }

  return lines.join("\n");
}

/**
 * Pure deterministic canonical receipt builder (zero-IO, zero crypto imports).
 * Identical ledger + draft + options always yield identical canonicalText for SHA-256 hashing.
 *
 * Bilingual hash input (v2): the canonical text contains one sign-off block per
 * locale in the fixed order defined by RECEIPT_LANGUAGE_ORDER (English first,
 * then Hinglish). Client quotes inside each block stay byte-for-byte verbatim;
 * only template headings/labels differ. Changing that order requires a receipt
 * version bump.
 */
export function buildCanonicalScopeReceipt(
  ledger: ScopeLedger,
  draft?: Pick<UserDraft, "fields"> | null,
  options?: BuildCanonicalReceiptOptions
): CanonicalScopeReceipt {
  const draftFields = draft?.fields;
  const active = ledger.requirements.filter(
    (r) => r.superseded_by_turn === null
  );

  const editedDecisions = new Set<DecisionKey>();
  if (draftFields) {
    for (const decision of DECISION_ORDER) {
      const field = draftFields[decision];
      const trimmed = field?.edited ? field.value.trim() : "";
      if (field?.edited && trimmed && trimmed !== TBC) {
        editedDecisions.add(decision);
      }
    }
  }

  const confirmedCount = active.filter(
    (r) => r.final_status === "Confirmed" && !editedDecisions.has(r.decision)
  ).length;
  const excludedCount = active.filter(
    (r) => r.final_status === "Excluded"
  ).length;
  const editedCount = editedDecisions.size;
  const tbcCount = DECISION_ORDER.filter((decision) => {
    if (editedDecisions.has(decision)) return false;
    const status = resolveDecisionStatusForSignOff(active, decision);
    return status !== "Confirmed" && status !== "Excluded";
  }).length;

  const rawTitle = options?.projectTitle?.trim() || "Untitled Project";
  const safeTitle = options?.maskPii
    ? maskWithOffsetMap(rawTitle).maskedText
    : rawTitle;
  const languageBlocks = RECEIPT_LANGUAGE_ORDER.map((locale) => {
    const text = composeSignOff(ledger, { ...options, locale }, draftFields);
    const displayText = options?.maskPii
      ? maskWithOffsetMap(text).maskedText
      : text;
    return { locale, text: displayText.replace(/\r\n/g, "\n") };
  });
  const turnCount = ledger.turns.length;
  const maxTurnId = ledger.turns.reduce(
    (maxId, turn) => Math.max(maxId, turn.turn_id),
    0
  );

  const canonicalText = [
    "BRIEFREADY CANONICAL SCOPE RECEIPT v2",
    `Project: ${safeTitle}`,
    `Project Type: ${ledger.project_type}`,
    `Turns: ${turnCount} (0..${maxTurnId})`,
    `Counts: ${confirmedCount} confirmed | ${excludedCount} excluded | ${editedCount} added-by-you | ${tbcCount} to-be-confirmed`,
    `Sign-Off languages (fixed order): ${RECEIPT_LANGUAGE_ORDER.join(", ")}`,
    "---",
    ...languageBlocks.map(
      ({ locale, text }) => `---\n[${locale}]\n${text}`
    ),
  ].join("\n");

  return {
    canonicalText,
    metadata: {
      projectTitle: safeTitle,
      projectType: ledger.project_type,
      turnCount,
      maxTurnId,
      confirmedCount,
      excludedCount,
      editedCount,
      tbcCount,
    },
  };
}
