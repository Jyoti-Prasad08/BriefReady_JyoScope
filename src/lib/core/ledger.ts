import type {
  DecisionKey,
  DiffAction,
  ScopeLedger,
  UserDraft,
  VerifiedRequirement,
} from "../schemas";
import { assertSafetyInvariants } from "./invariants";
import { segmentText, type Clause } from "./segmenter";

const OVERRIDE_CUE_RE =
  /\b(?:actually|instead|revised\s+to|change(?:d)?\s+(?:that|it|to)|update(?:d)?\s+to|new\s+(?:budget|deadline|date|scope|target)|make\s+it|rather\s+than|ignore\s+(?:the\s+)?(?:earlier|previous)|correction)\b/i;

const SINGLE_VALUE_DECISIONS = new Set<DecisionKey>([
  "deliverable",
  "pages_scope",
  "deadline",
  "budget",
  "platform_tech",
  "hosting_deploy",
  "terms_acceptance",
  "content",
  "assets_design",
]);

export interface ReconcileTurnResult {
  previewLedger: ScopeLedger;
  diffActions: DiffAction[];
  nextTurnId: number;
  ignoredStale: boolean;
  answeredDecisions: DecisionKey[];
}

function normalizeSummary(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function hasOverrideCueInContext(
  rawReply: string,
  clauses: Clause[],
  claim: VerifiedRequirement
): boolean {
  if (claim.span) {
    const enclosing = clauses.find(
      (c) =>
        c.startChar <= claim.span!.startChar &&
        claim.span!.endChar <= c.endChar
    );
    if (enclosing && OVERRIDE_CUE_RE.test(enclosing.text)) {
      return true;
    }
  }
  return OVERRIDE_CUE_RE.test(rawReply);
}

/**
 * Event-sourced client-reply reconciler (Turn 0 -> Turn k).
 * Supports PROMOTE, SUPERSEDE, CONFLICT_LOCK, IGNORE_STALE, and PROTECTED_DIFF
 * without ever silently overwriting user-edited fields.
 */
export function reconcileTurn(
  ledger: ScopeLedger,
  newTurnId: number,
  rawReply: string,
  incomingClaims: VerifiedRequirement[],
  options?: {
    maskedReply?: string;
    existingDraft?: UserDraft;
  }
): ReconcileTurnResult {
  const latestTurnId =
    ledger.turns.length > 0
      ? Math.max(...ledger.turns.map((t) => t.turn_id))
      : -1;

  // IGNORE_STALE: reject out-of-order or duplicate turn IDs
  if (newTurnId <= latestTurnId) {
    return {
      previewLedger: ledger,
      diffActions: [],
      nextTurnId: latestTurnId + 1,
      ignoredStale: true,
      answeredDecisions: [],
    };
  }

  const replyClauses = segmentText(rawReply);
  const requirements: VerifiedRequirement[] = ledger.requirements.map((r) => ({
    ...r,
    verifierTrace: [...r.verifierTrace],
  }));
  const newDiffs: DiffAction[] = [];
  const answeredDecisions: DecisionKey[] = [];

  for (let idx = 0; idx < incomingClaims.length; idx++) {
    const rawClaim = incomingClaims[idx];
    const incoming: VerifiedRequirement = {
      ...rawClaim,
      origin_turn_id: newTurnId,
      superseded_by_turn: null,
      source: rawClaim.source === "user" ? "user" : "client_reply",
      verifierTrace: [...rawClaim.verifierTrace],
    };

    // Protected manual edit check
    const editedField = options?.existingDraft?.fields[incoming.decision];
    if (editedField?.edited) {
      const protectedReq: VerifiedRequirement = {
        ...incoming,
        final_status: "Needs Review",
        verifierTrace: [...incoming.verifierTrace, "PROTECTED_MANUAL_EDIT"],
      };
      requirements.push(protectedReq);
      newDiffs.push({
        id: `diff_t${newTurnId}_prot_${idx}_${incoming.decision}`,
        action: "PROTECTED_DIFF",
        decision: incoming.decision,
        slot_key: incoming.slot_key,
        existing_requirement_id: editedField.source_requirement_ids[0] ?? null,
        incoming_requirement_id: protectedReq.id,
        turn_id: newTurnId,
        requires_user_resolution: true,
        resolution: "pending",
        note: "Manual edit protected — choose Keep Edit or Replace",
      });
      continue;
    }

    // Find active prior requirements matching this decision/slot
    const priorMatches = requirements.filter((r) => {
      if (r.superseded_by_turn !== null || r.origin_turn_id >= newTurnId) {
        return false;
      }
      if (incoming.contradicts_slot_key) {
        return r.slot_key === incoming.contradicts_slot_key;
      }
      if (SINGLE_VALUE_DECISIONS.has(incoming.decision)) {
        return r.decision === incoming.decision;
      }
      return (
        r.decision === incoming.decision && r.slot_key === incoming.slot_key
      );
    });

    const activeConfirmedOrExcluded = priorMatches.filter(
      (r) => r.final_status === "Confirmed" || r.final_status === "Excluded"
    );

    // Only proceed with PROMOTE/SUPERSEDE/CONFLICT_LOCK when incoming is Confirmed or Excluded
    if (
      incoming.final_status !== "Confirmed" &&
      incoming.final_status !== "Excluded"
    ) {
      requirements.push(incoming);
      continue;
    }

    if (activeConfirmedOrExcluded.length === 0) {
      // PROMOTE: answers Missing / Unclear / Needs Review
      for (const prior of priorMatches) {
        if (
          prior.final_status === "Missing" ||
          prior.final_status === "Unclear" ||
          prior.final_status === "Needs Review"
        ) {
          prior.superseded_by_turn = newTurnId;
        }
      }
      requirements.push(incoming);
      newDiffs.push({
        id: `diff_t${newTurnId}_prom_${idx}_${incoming.decision}`,
        action: "PROMOTE",
        decision: incoming.decision,
        slot_key: incoming.slot_key,
        existing_requirement_id: priorMatches[0]?.id ?? null,
        incoming_requirement_id: incoming.id,
        turn_id: newTurnId,
        requires_user_resolution: false,
        resolution: "applied",
        note: `Turn ${newTurnId} receipt`,
      });
      if (!answeredDecisions.includes(incoming.decision)) {
        answeredDecisions.push(incoming.decision);
      }
      continue;
    }

    const existing = activeConfirmedOrExcluded[0];
    if (
      existing.final_status === incoming.final_status &&
      normalizeSummary(existing.summary) === normalizeSummary(incoming.summary)
    ) {
      // Idempotent re-confirmation; keep existing active
      continue;
    }

    // Mismatch against an active Confirmed/Excluded fact -> SUPERSEDE vs CONFLICT_LOCK
    if (hasOverrideCueInContext(rawReply, replyClauses, incoming)) {
      for (const prev of activeConfirmedOrExcluded) {
        prev.superseded_by_turn = newTurnId;
      }
      requirements.push(incoming);
      newDiffs.push({
        id: `diff_t${newTurnId}_sup_${idx}_${incoming.decision}`,
        action: "SUPERSEDE",
        decision: incoming.decision,
        slot_key: incoming.slot_key,
        existing_requirement_id: existing.id,
        incoming_requirement_id: incoming.id,
        turn_id: newTurnId,
        requires_user_resolution: false,
        resolution: "applied",
        note: `Superseded Turn ${existing.origin_turn_id} with Turn ${newTurnId}`,
      });
      if (!answeredDecisions.includes(incoming.decision)) {
        answeredDecisions.push(incoming.decision);
      }
    } else {
      existing.final_status = "Conflict Locked";
      if (!existing.verifierTrace.includes(`CONFLICT_LOCK_TURN_${newTurnId}`)) {
        existing.verifierTrace.push(`CONFLICT_LOCK_TURN_${newTurnId}`);
      }
      const lockedIncoming: VerifiedRequirement = {
        ...incoming,
        final_status: "Conflict Locked",
        verifierTrace: [
          ...incoming.verifierTrace,
          `CONFLICT_LOCK_TURN_${newTurnId}`,
        ],
      };
      requirements.push(lockedIncoming);
      newDiffs.push({
        id: `diff_t${newTurnId}_conf_${idx}_${incoming.decision}`,
        action: "CONFLICT_LOCK",
        decision: incoming.decision,
        slot_key: incoming.slot_key,
        existing_requirement_id: existing.id,
        incoming_requirement_id: lockedIncoming.id,
        turn_id: newTurnId,
        requires_user_resolution: true,
        resolution: "pending",
        note: `Conflicting value from Turn ${newTurnId} without override cue`,
      });
    }
  }

  const previewLedger: ScopeLedger = {
    ...ledger,
    turns: [
      ...ledger.turns,
      {
        turn_id: newTurnId,
        raw_source: rawReply,
        masked_source: options?.maskedReply ?? rawReply,
      },
    ],
    requirements,
    diff_actions: [...ledger.diff_actions, ...newDiffs],
  };

  assertSafetyInvariants(previewLedger);

  return {
    previewLedger,
    diffActions: newDiffs,
    nextTurnId: newTurnId + 1,
    ignoredStale: false,
    answeredDecisions,
  };
}

/**
 * Resolves a CONFLICT_LOCK DiffAction in 1 click (Keep A vs Keep B).
 */
export function resolveConflictAction(
  ledger: ScopeLedger,
  actionId: string,
  choice: "keep_a" | "keep_b"
): { ledger: ScopeLedger; resolved: boolean } {
  const target = ledger.diff_actions.find(
    (d) => d.id === actionId && d.action === "CONFLICT_LOCK"
  );
  if (!target) {
    return { ledger, resolved: false };
  }

  const winnerId =
    choice === "keep_a"
      ? target.existing_requirement_id
      : target.incoming_requirement_id;
  const loserId =
    choice === "keep_a"
      ? target.incoming_requirement_id
      : target.existing_requirement_id;

  const requirements = ledger.requirements.map((r) => {
    if (r.id === winnerId) {
      const restoredStatus =
        r.proposed_status === "Excluded" ? "Excluded" : "Confirmed";
      return {
        ...r,
        final_status: restoredStatus as VerifiedRequirement["final_status"],
        superseded_by_turn: null,
      };
    }
    if (r.id === loserId) {
      return {
        ...r,
        superseded_by_turn: target.turn_id,
      };
    }
    return r;
  });

  const diff_actions = ledger.diff_actions.map((d) =>
    d.id === actionId
      ? {
          ...d,
          requires_user_resolution: false,
          resolution: choice,
        }
      : d
  );

  const nextLedger: ScopeLedger = {
    ...ledger,
    requirements,
    diff_actions,
  };

  assertSafetyInvariants(nextLedger);
  return { ledger: nextLedger, resolved: true };
}
