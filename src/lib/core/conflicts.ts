import type {
  DecisionKey,
  DiffAction,
  VerificationSpan,
  VerifiedRequirement,
} from "../schemas";
import { canonicalizeNumbers } from "./aligner";

export const SINGLE_VALUE_DECISIONS = new Set<DecisionKey>([
  "budget",
  "deadline",
  "pages_scope",
]);

const STATIC_ONLY_PAIR_RE = /\bstatic\b[^.;!?]*\bonly\b/i;
const DYNAMIC_COMMERCE_PAIR_RE =
  /\bonline\s+(?:checkout|ordering|payments?)\b|\b(?:shopping\s+)?cart\b|\b(?:checkout|e-?commerce|payment\s+gateway)\b/i;

const FEATURE_CORE_NOISE_RE =
  /\b(?:no|skip|exclude|without|drop|omit|remove|avoid|don'?t|do\s+not|not|needed|required|add|include|want|need|require|the|a|an|for|section|page|feature|module|mat|lagana|nahi|nahin|chahiye|chahie)\b/gi;

export function spansOverlap(
  a: VerificationSpan | null,
  b: VerificationSpan | null
): boolean {
  if (!a || !b) return false;
  return a.startChar < b.endChar && b.startChar < a.endChar;
}

export function normalizeSummary(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function summariesConflict(
  a: VerifiedRequirement,
  b: VerifiedRequirement
): boolean {
  const textA = a.evidence_quote ?? a.summary;
  const textB = b.evidence_quote ?? b.summary;
  const normA = normalizeSummary(textA);
  const normB = normalizeSummary(textB);
  if (normA === normB) return false;

  const numsA = canonicalizeNumbers(textA);
  const numsB = canonicalizeNumbers(textB);
  if (numsA.size > 0 && numsB.size > 0) {
    const sameNums =
      numsA.size === numsB.size && [...numsA].every((n) => numsB.has(n));
    if (sameNums) return false;
    return true;
  }

  // Complementary page count ("4 pages") vs named page list ("home and menu pages")
  if (a.decision === "pages_scope" && (numsA.size > 0) !== (numsB.size > 0)) {
    return false;
  }

  return true;
}

function normalizeFeatureCore(req: VerifiedRequirement): string {
  const raw = req.evidence_quote ?? req.summary;
  return raw
    .toLowerCase()
    .replace(FEATURE_CORE_NOISE_RE, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function stripSlotPrefix(slotKey: string): string {
  return slotKey.replace(/^(?:feat|excl)_/, "").replace(/_\d+$/, "");
}

function oppositePolaritySameFeature(
  a: VerifiedRequirement,
  b: VerifiedRequirement
): boolean {
  const isOpposite =
    (a.final_status === "Confirmed" && b.final_status === "Excluded") ||
    (a.final_status === "Excluded" && b.final_status === "Confirmed");
  if (!isOpposite) return false;

  const slotA = stripSlotPrefix(a.slot_key);
  const slotB = stripSlotPrefix(b.slot_key);
  if (slotA.length >= 3 && slotA === slotB) return true;

  const coreA = normalizeFeatureCore(a);
  const coreB = normalizeFeatureCore(b);
  if (coreA.length < 3 || coreB.length < 3) return false;
  return coreA === coreB;
}

/**
 * Shared intra-turn conflict detector and locker used identically by Track A
 * (offline / fallback) and monotonicMerge (hybrid).
 */
export function lockIntraTurnConflicts(
  requirements: VerifiedRequirement[],
  existingDiffActions: DiffAction[] = []
): { requirements: VerifiedRequirement[]; diffActions: DiffAction[] } {
  const lockedReqs = requirements.map((r) => ({
    ...r,
    verifierTrace: [...r.verifierTrace],
  }));
  const diffActions = [...existingDiffActions];

  if (lockedReqs.length < 2) {
    return { requirements: lockedReqs, diffActions };
  }

  // Track original statuses and precompute cheap flags before locking
  const originalStatus = lockedReqs.map((r) => r.final_status);
  const effectiveStatus = lockedReqs.map((r) =>
    r.final_status === "Conflict Locked"
      ? r.proposed_status === "Excluded"
        ? "Excluded"
        : "Confirmed"
      : r.final_status
  );
  const isStaticArr = lockedReqs.map(
    (r, idx) =>
      effectiveStatus[idx] === "Confirmed" &&
      STATIC_ONLY_PAIR_RE.test(r.evidence_quote ?? r.summary)
  );
  const isDynamicArr = lockedReqs.map(
    (r, idx) =>
      effectiveStatus[idx] === "Confirmed" &&
      DYNAMIC_COMMERCE_PAIR_RE.test(r.evidence_quote ?? r.summary)
  );

  for (let i = 0; i < lockedReqs.length; i++) {
    const a = lockedReqs[i];
    if (a.superseded_by_turn !== null) continue;
    const rawOrigA = originalStatus[i];
    if (
      rawOrigA !== "Confirmed" &&
      rawOrigA !== "Excluded" &&
      rawOrigA !== "Conflict Locked"
    ) {
      continue;
    }
    const origA = effectiveStatus[i];

    for (let j = i + 1; j < lockedReqs.length; j++) {
      const b = lockedReqs[j];
      if (b.superseded_by_turn !== null) continue;
      if (b.origin_turn_id !== a.origin_turn_id) continue;
      const rawOrigB = originalStatus[j];
      if (
        rawOrigB !== "Confirmed" &&
        rawOrigB !== "Excluded" &&
        rawOrigB !== "Conflict Locked"
      ) {
        continue;
      }
      if (rawOrigA === "Conflict Locked" && rawOrigB === "Conflict Locked") {
        continue;
      }
      const origB = effectiveStatus[j];

      const explicitContradiction =
        (b.contradicts_slot_key !== null &&
          b.contradicts_slot_key === a.slot_key) ||
        (a.contradicts_slot_key !== null &&
          a.contradicts_slot_key === b.slot_key);

      const singleDecisionConflict =
        a.decision === b.decision &&
        SINGLE_VALUE_DECISIONS.has(a.decision) &&
        origA === "Confirmed" &&
        origB === "Confirmed" &&
        !spansOverlap(a.span, b.span) &&
        summariesConflict(a, b);

      const confirmedVsExcludedConflict =
        origA !== origB &&
        !spansOverlap(a.span, b.span) &&
        ((a.decision === b.decision && a.slot_key === b.slot_key) ||
          oppositePolaritySameFeature(
            { ...a, final_status: origA },
            { ...b, final_status: origB }
          ));

      const fixedPairConflict =
        origA === "Confirmed" &&
        origB === "Confirmed" &&
        ((isStaticArr[i] && isDynamicArr[j]) ||
          (isStaticArr[j] && isDynamicArr[i])) &&
        !spansOverlap(a.span, b.span);

      if (
        explicitContradiction ||
        singleDecisionConflict ||
        confirmedVsExcludedConflict ||
        fixedPairConflict
      ) {
        a.final_status = "Conflict Locked";
        b.final_status = "Conflict Locked";
        if (!a.verifierTrace.includes("CONFLICT_LOCK_INTRA_TURN")) {
          a.verifierTrace.push("CONFLICT_LOCK_INTRA_TURN");
        }
        if (!b.verifierTrace.includes("CONFLICT_LOCK_INTRA_TURN")) {
          b.verifierTrace.push("CONFLICT_LOCK_INTRA_TURN");
        }
        const alreadyLogged = diffActions.some(
          (d) =>
            d.action === "CONFLICT_LOCK" &&
            d.turn_id === b.origin_turn_id &&
            ((d.existing_requirement_id === a.id &&
              d.incoming_requirement_id === b.id) ||
              (d.existing_requirement_id === b.id &&
                d.incoming_requirement_id === a.id) ||
              (SINGLE_VALUE_DECISIONS.has(b.decision) &&
                d.decision === b.decision))
        );
        if (!alreadyLogged) {
          diffActions.push({
            id: `diff_intra_${a.origin_turn_id}_${a.decision}_${i}_${j}`,
            action: "CONFLICT_LOCK",
            decision: b.decision,
            slot_key: b.slot_key,
            existing_requirement_id: a.id,
            incoming_requirement_id: b.id,
            turn_id: b.origin_turn_id,
            requires_user_resolution: true,
            resolution: "pending",
            note: "Contradictory statements detected within the same message.",
          });
        }
      }
    }
  }

  return { requirements: lockedReqs, diffActions };
}
