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
import { alignTokensWithOffsets } from "./aligner";
import {
  lockIntraTurnConflicts,
  normalizeSummary,
  SINGLE_VALUE_DECISIONS,
  spansOverlap,
} from "./conflicts";
import { assertSafetyInvariants } from "./invariants";
import { projectMaskedSpanToRaw, type OffsetSegment } from "./privacy";
import type { Clause } from "./segmenter";
import { verifyRequirement } from "./verifier";

function isTrackAGuarded(status: RequirementStatus): boolean {
  return (
    status === "Excluded" ||
    status === "Unclear" ||
    status === "Needs Review"
  );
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
  options?: { projectType?: ProjectType; secondaryTypes?: ProjectType[] }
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

    // 2. Deduplicate identical or overlapping already-confirmed / excluded / conflict-locked Track A items
    const duplicateOfTrackA = trackAItems.some((ta) => {
      if (ta.origin_turn_id !== incoming.origin_turn_id) return false;
      const taResolved =
        ta.final_status === "Confirmed" ||
        ta.final_status === "Excluded" ||
        ta.final_status === "Conflict Locked";
      if (!taResolved) return false;
      if (
        incoming.final_status !== "Confirmed" &&
        incoming.final_status !== "Excluded" &&
        incoming.final_status !== "Conflict Locked"
      ) {
        return false;
      }

      const overlap = spansOverlap(ta.span, incoming.span);
      const samePolarityFamily =
        (ta.decision === "features" || ta.decision === "exclusions") &&
        (incoming.decision === "features" || incoming.decision === "exclusions");

      if (ta.decision !== incoming.decision) {
        return overlap && samePolarityFamily;
      }

      return (
        overlap ||
        ta.slot_key === incoming.slot_key ||
        normalizeSummary(ta.summary) === normalizeSummary(incoming.summary)
      );
    });

    if (duplicateOfTrackA) {
      continue;
    }

    // Also avoid duplicate Track B entries on overlapping spans or exact same decision + slot_key + summary
    const duplicateInMerged = mergedReqs.some((m) => {
      if (m.origin_turn_id !== incoming.origin_turn_id) return false;
      if (m.decision !== incoming.decision) return false;
      return (
        spansOverlap(m.span, incoming.span) ||
        (m.slot_key === incoming.slot_key &&
          normalizeSummary(m.summary) === normalizeSummary(incoming.summary))
      );
    });
    if (duplicateInMerged) {
      continue;
    }

    mergedReqs.push({
      ...incoming,
      verifierTrace: [...incoming.verifierTrace],
    });
  }

  // 3. Intra-message contradiction detection -> Conflict Locked
  const locked = lockIntraTurnConflicts(mergedReqs, diffActions);

  const resolvedSecondaryTypes = options?.projectType
    ? options?.secondaryTypes
    : options?.secondaryTypes ?? trackALedger.secondary_types;

  const mergedLedger: ScopeLedger = {
    ...trackALedger,
    project_type: options?.projectType ?? trackALedger.project_type,
    ...(resolvedSecondaryTypes && resolvedSecondaryTypes.length > 0
      ? { secondary_types: resolvedSecondaryTypes }
      : { secondary_types: undefined }),
    requirements: locked.requirements,
    diff_actions: locked.diffActions,
  };

  assertSafetyInvariants(mergedLedger);
  return mergedLedger;
}
