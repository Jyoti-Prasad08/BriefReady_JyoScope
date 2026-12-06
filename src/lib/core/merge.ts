import type {
  DecisionKey,
  DiffAction,
  ProjectType,
  ProposedRequirement,
  RequirementStatus,
  ScopeLedger,
  VerificationSpan,
  VerifiedRequirement,
} from "../schemas";
import { alignTokensWithOffsets, canonicalizeNumbers } from "./aligner";
import { assertSafetyInvariants } from "./invariants";
import { projectMaskedSpanToRaw, type OffsetSegment } from "./privacy";
import type { Clause } from "./segmenter";
import { verifyRequirement } from "./verifier";

const SINGLE_VALUE_DECISIONS = new Set<DecisionKey>([
  "budget",
  "deadline",
  "pages_scope",
]);

function spansOverlap(
  a: VerificationSpan | null,
  b: VerificationSpan | null
): boolean {
  if (!a || !b) return false;
  return a.startChar < b.endChar && b.startChar < a.endChar;
}

function isTrackAGuarded(status: RequirementStatus): boolean {
  return (
    status === "Excluded" ||
    status === "Unclear" ||
    status === "Needs Review"
  );
}

function normalizeSummary(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function summariesConflict(a: VerifiedRequirement, b: VerifiedRequirement): boolean {
  const normA = normalizeSummary(a.summary);
  const normB = normalizeSummary(b.summary);
  if (normA === normB) return false;

  const numsA = canonicalizeNumbers(a.summary);
  const numsB = canonicalizeNumbers(b.summary);
  if (numsA.size > 0 && numsB.size > 0) {
    const sameNums =
      numsA.size === numsB.size && [...numsA].every((n) => numsB.has(n));
    if (sameNums) return false;
  }
  return true;
}

/**
 * Verifies Track B LLM proposals against maskedSource, projects spans back
 * to rawSource UTF-16 offsets via projectMaskedSpanToRaw(), and runs the
 * 5-stage fail-closed verification firewall against rawSource.
 */
export function verifyTrackBProposals(
  rawSource: string,
  maskedSource: string,
  maskSegments: OffsetSegment[],
  proposals: ProposedRequirement[],
  clauses: Clause[],
  turnId: number
): VerifiedRequirement[] {
  return proposals.map((prop, idx) => {
    const id = `tb_${turnId}_${idx}_${prop.decision}_${prop.slot_key}`;
    if (prop.proposed_status === "Missing" || !prop.evidence_quote) {
      return verifyRequirement(rawSource, prop, clauses, turnId, {
        id,
        source: turnId > 0 ? "client_reply" : "hybrid_verified",
      });
    }

    const maskedAlign = alignTokensWithOffsets(
      maskedSource,
      prop.evidence_quote
    );
    if (!maskedAlign.matched) {
      return verifyRequirement(rawSource, prop, clauses, turnId, {
        id,
        source: turnId > 0 ? "client_reply" : "hybrid_verified",
      });
    }

    if (maskSegments.length > 0) {
      const projected = projectMaskedSpanToRaw(
        maskSegments,
        maskedAlign.startChar,
        maskedAlign.endChar
      );
      const rawQuote = rawSource.slice(projected.startChar, projected.endChar);
      return verifyRequirement(
        rawSource,
        { ...prop, evidence_quote: rawQuote },
        clauses,
        turnId,
        {
          id,
          source: turnId > 0 ? "client_reply" : "hybrid_verified",
        }
      );
    }

    return verifyRequirement(rawSource, prop, clauses, turnId, {
      id,
      source: turnId > 0 ? "client_reply" : "hybrid_verified",
    });
  });
}

/**
 * Monotonic merge of Track A deterministic guards with verified Track B claims.
 * Track B can enrich Missing slots if all firewall gates pass, but can NEVER
 * upgrade Track A's Excluded/Unclear/Needs Review guards.
 * Detects intra-message contradictions -> Conflict Locked, then asserts invariants.
 */
export function monotonicMerge(
  trackALedger: ScopeLedger,
  verifiedTrackB: VerifiedRequirement[],
  options?: { projectType?: ProjectType }
): ScopeLedger {
  const mergedReqs: VerifiedRequirement[] = trackALedger.requirements.map((r) => ({
    ...r,
    verifierTrace: [...r.verifierTrace],
  }));
  const diffActions: DiffAction[] = [...trackALedger.diff_actions];

  const trackAItems = trackALedger.requirements;

  for (const incoming of verifiedTrackB) {
    // 1. Check Track A monotonicity guards
    const blockedByTrackA = trackAItems.some((ta) => {
      if (ta.origin_turn_id !== incoming.origin_turn_id) return false;
      const sameSpan = spansOverlap(ta.span, incoming.span);
      const sameSlot =
        ta.decision === incoming.decision && ta.slot_key === incoming.slot_key;
      const sameSingleDecision =
        SINGLE_VALUE_DECISIONS.has(incoming.decision) &&
        ta.decision === incoming.decision;

      if ((sameSpan || sameSlot || sameSingleDecision) && isTrackAGuarded(ta.final_status)) {
        return true;
      }
      return false;
    });

    if (blockedByTrackA) {
      continue;
    }

    // 2. Deduplicate identical or overlapping already-confirmed Track A items
    const duplicateOfTrackA = trackAItems.some((ta) => {
      if (ta.origin_turn_id !== incoming.origin_turn_id) return false;
      if (ta.final_status !== "Confirmed" || incoming.final_status !== "Confirmed") {
        return false;
      }
      if (ta.decision !== incoming.decision) return false;
      return (
        spansOverlap(ta.span, incoming.span) ||
        ta.slot_key === incoming.slot_key ||
        normalizeSummary(ta.summary) === normalizeSummary(incoming.summary)
      );
    });

    if (duplicateOfTrackA) {
      continue;
    }

    // Also avoid duplicate Track B entries on exact same decision + slot_key + summary
    const duplicateInMerged = mergedReqs.some(
      (m) =>
        m.origin_turn_id === incoming.origin_turn_id &&
        m.decision === incoming.decision &&
        m.slot_key === incoming.slot_key &&
        normalizeSummary(m.summary) === normalizeSummary(incoming.summary)
    );
    if (duplicateInMerged) {
      continue;
    }

    mergedReqs.push({
      ...incoming,
      verifierTrace: [...incoming.verifierTrace],
    });
  }

  // 3. Intra-message contradiction detection -> Conflict Locked
  for (let i = 0; i < mergedReqs.length; i++) {
    const a = mergedReqs[i];
    if (a.superseded_by_turn !== null) continue;
    if (a.final_status !== "Confirmed" && a.final_status !== "Excluded") continue;

    for (let j = i + 1; j < mergedReqs.length; j++) {
      const b = mergedReqs[j];
      if (b.superseded_by_turn !== null) continue;
      if (b.origin_turn_id !== a.origin_turn_id) continue;
      if (b.final_status !== "Confirmed" && b.final_status !== "Excluded") continue;

      const explicitContradiction =
        (b.contradicts_slot_key !== null && b.contradicts_slot_key === a.slot_key) ||
        (a.contradicts_slot_key !== null && a.contradicts_slot_key === b.slot_key);

      const singleDecisionConflict =
        a.decision === b.decision &&
        SINGLE_VALUE_DECISIONS.has(a.decision) &&
        a.final_status === "Confirmed" &&
        b.final_status === "Confirmed" &&
        !spansOverlap(a.span, b.span) &&
        summariesConflict(a, b);

      const confirmedVsExcludedConflict =
        a.decision === b.decision &&
        a.slot_key === b.slot_key &&
        a.final_status !== b.final_status;

      if (
        explicitContradiction ||
        singleDecisionConflict ||
        confirmedVsExcludedConflict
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
            d.existing_requirement_id === a.id &&
            d.incoming_requirement_id === b.id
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

  const mergedLedger: ScopeLedger = {
    ...trackALedger,
    project_type: options?.projectType ?? trackALedger.project_type,
    requirements: mergedReqs,
    diff_actions: diffActions,
  };

  assertSafetyInvariants(mergedLedger);
  return mergedLedger;
}
