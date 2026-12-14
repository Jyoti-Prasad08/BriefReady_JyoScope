import type {
  DecisionKey,
  ScopeLedger,
  UserDraft,
  VerifiedRequirement,
} from "../schemas";
import { canonicalizeNumbers } from "./aligner";
import { normalizeSummary, SINGLE_VALUE_DECISIONS } from "./conflicts";
import { segmentText } from "./segmenter";

export type CreepFindingKind =
  | "REOPENS_EXCLUSION"
  | "NEW_UNBUDGETED_ADDITION"
  | "CHANGES_LOCKED_BASELINE"
  | "WITHIN_LOCKED_SCOPE";

export interface ScopeCreepFinding {
  id: string;
  kind: CreepFindingKind;
  decision: DecisionKey;
  followUpQuote: string;
  lockedQuote: string | null;
  lockedTurnId: number | null;
  explanation: string;
}

export interface ScopeCreepReport {
  hasCreep: boolean;
  findings: ScopeCreepFinding[];
  counts: {
    reopensExclusion: number;
    newAdditions: number;
    baselineChanges: number;
    withinScope: number;
  };
  changeOrderReply: string;
}

const SYNONYM_GROUPS: Record<string, readonly string[]> = {
  payments: [
    "payment",
    "payments",
    "checkout",
    "razorpay",
    "stripe",
    "upi",
    "card",
    "gateway",
    "pay",
  ],
  blog: ["blog", "blogs", "articles", "posts", "news"],
  auth: [
    "login",
    "signup",
    "sign up",
    "auth",
    "authentication",
    "account",
    "accounts",
  ],
  admin: ["admin", "cms", "dashboard", "backend panel"],
  booking: ["booking", "appointment", "appointments", "calendar", "schedule"],
  ecommerce: ["cart", "store", "ecommerce", "e-commerce", "online ordering"],
  testimonials: ["testimonial", "testimonials", "reviews"],
  analytics: ["analytics", "tracking"],
  newsletter: ["newsletter"],
};

const CORE_NOISE_RE =
  /\b(?:no|skip|exclude|without|drop|omit|remove|avoid|don'?t|do\s+not|not|needed|required|add|include|includes|including|want|need|require|please|also|make|it|instead|of|we|will|build|create|develop|design|provide|with|and|the|a|an|for|in|on|to|our|your|this|that|is|are|be|section|page|pages|feature|features|module|mat|lagana|nahi|nahin|chahiye|chahie|bhi|hi|to|wala|karna|karo)\b/gi;

const ADDITIVE_CREEP_DECISIONS = new Set<DecisionKey>([
  "deliverable",
  "features",
  "assets_design",
  "platform_tech",
  "hosting_deploy",
]);

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeCore(text: string): string {
  return text
    .toLowerCase()
    .replace(CORE_NOISE_RE, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function getSynonymGroups(text: string): Set<string> {
  const lower = text.toLowerCase();
  const matched = new Set<string>();
  for (const [group, terms] of Object.entries(SYNONYM_GROUPS)) {
    for (const term of terms) {
      if (new RegExp(`\\b${escapeRegExp(term)}\\b`, "i").test(lower)) {
        matched.add(group);
        break;
      }
    }
  }
  return matched;
}

function phrasesMatch(a: string, b: string): boolean {
  if (normalizeSummary(a) === normalizeSummary(b)) return true;
  const coreA = normalizeCore(a);
  const coreB = normalizeCore(b);
  if (coreA.length >= 3 && coreB.length >= 3) {
    if (coreA === coreB) return true;
    const reA = new RegExp(`\\b${escapeRegExp(coreA)}\\b`, "i");
    const reB = new RegExp(`\\b${escapeRegExp(coreB)}\\b`, "i");
    if (reA.test(coreB) || reB.test(coreA)) return true;
  }
  const groupsA = getSynonymGroups(a);
  const groupsB = getSynonymGroups(b);
  for (const g of groupsA) {
    if (groupsB.has(g)) return true;
  }
  return false;
}

function numbersEqual(a: Set<string>, b: Set<string>): boolean {
  if (a.size === 0 || b.size === 0 || a.size !== b.size) return false;
  for (const n of a) {
    if (!b.has(n)) return false;
  }
  return true;
}

function reqText(req: VerifiedRequirement): string {
  return req.evidence_quote?.trim() ? req.evidence_quote.trim() : req.summary;
}

function composeDeterministicChangeOrder(findings: ScopeCreepFinding[]): string {
  const creepItems = findings.filter((f) => f.kind !== "WITHIN_LOCKED_SCOPE");
  if (creepItems.length === 0) {
    return "Thanks for the follow-up! Everything mentioned matches our locked sign-off scope, so no change request is needed.";
  }

  const lines: string[] = [
    "Thanks for the update! Because our project scope is already signed off, the items below fall outside the locked baseline and require a Change Request (updated pricing & timeline) before we begin:",
    "",
  ];

  for (const item of creepItems) {
    const tag =
      item.kind === "REOPENS_EXCLUSION"
        ? "Previously Excluded"
        : item.kind === "CHANGES_LOCKED_BASELINE"
          ? "Changes Locked Baseline"
          : "New Addition";
    const ref = item.lockedQuote
      ? ` (locked as: "${item.lockedQuote}")`
      : "";
    lines.push(`- [${tag}] "${item.followUpQuote}"${ref}`);
  }

  lines.push(
    "",
    "Please confirm if you would like a separate Change Order quote for these updates, or if we should proceed strictly with the original signed-off scope."
  );
  return lines.join("\n");
}

/**
 * Evaluates a post-sign-off client follow-up against the locked ScopeLedger
 * without mutating the locked baseline, flagging reopened exclusions, unbudgeted
 * additions, and baseline changes, and generating a deterministic Change Request reply.
 */
export function evaluatePostSignOffCreep(
  lockedLedger: ScopeLedger,
  followUpClaims: VerifiedRequirement[],
  followUpRawText: string,
  lockedDraftFields?: UserDraft["fields"]
): ScopeCreepReport {
  const activeLocked = lockedLedger.requirements.filter(
    (r) => r.superseded_by_turn === null
  );
  const lockedConfirmed = activeLocked.filter(
    (r) => r.final_status === "Confirmed"
  );
  const lockedExcluded = activeLocked.filter(
    (r) => r.final_status === "Excluded"
  );

  // Include user-edited confirmed/excluded baseline values if provided
  const editedBaseline: Array<{
    decision: DecisionKey;
    status: "Confirmed" | "Excluded";
    quote: string;
  }> = [];
  if (lockedDraftFields) {
    for (const [k, field] of Object.entries(lockedDraftFields)) {
      if (!field || !field.edited) continue;
      if (field.status === "Confirmed" || field.status === "Excluded") {
        editedBaseline.push({
          decision: k as DecisionKey,
          status: field.status,
          quote: field.value,
        });
      }
    }
  }

  const candidateIncoming = followUpClaims.filter((r) => {
    if (r.superseded_by_turn !== null) return false;
    if (r.final_status === "Confirmed") return true;
    if (r.final_status === "Needs Review" && r.verifierTrace.includes("TRACK_A_UNMAPPED_REQUIREMENT")) {
      return true;
    }
    if (
      r.final_status === "Unclear" &&
      SINGLE_VALUE_DECISIONS.has(r.decision) &&
      canonicalizeNumbers(reqText(r)).size > 0
    ) {
      return true;
    }
    return false;
  });

  const findings: ScopeCreepFinding[] = [];
  const coveredTextLower = new Set<string>();

  for (const inc of candidateIncoming) {
    const incQuote = reqText(inc);
    coveredTextLower.add(incQuote.toLowerCase());

    // 1. Reopens previously excluded item?
    const matchedExcl = lockedExcluded.find((e) =>
      phrasesMatch(incQuote, reqText(e))
    );
    const matchedEditedExcl = !matchedExcl
      ? editedBaseline.find(
          (e) => e.status === "Excluded" && phrasesMatch(incQuote, e.quote)
        )
      : undefined;

    if (matchedExcl || matchedEditedExcl) {
      const lQuote = matchedExcl ? reqText(matchedExcl) : matchedEditedExcl!.quote;
      const lTurn = matchedExcl ? matchedExcl.origin_turn_id : null;
      findings.push({
        id: `creep_excl_${findings.length}`,
        kind: "REOPENS_EXCLUSION",
        decision: inc.decision,
        followUpQuote: incQuote,
        lockedQuote: lQuote,
        lockedTurnId: lTurn,
        explanation: `Reopens an item explicitly excluded in the locked scope ("${lQuote}").`,
      });
      continue;
    }

    // 2. Single-value or terms baseline changes?
    if (
      SINGLE_VALUE_DECISIONS.has(inc.decision) ||
      inc.decision === "terms_acceptance"
    ) {
      const lockedSame = lockedConfirmed.find(
        (c) => c.decision === inc.decision
      );
      const editedSame = !lockedSame
        ? editedBaseline.find(
            (e) => e.status === "Confirmed" && e.decision === inc.decision
          )
        : undefined;

      const baselineQuote = lockedSame
        ? reqText(lockedSame)
        : editedSame?.quote ?? null;
      const baselineTurn = lockedSame ? lockedSame.origin_turn_id : null;

      if (baselineQuote) {
        const incNums = canonicalizeNumbers(incQuote);
        const baseNums = canonicalizeNumbers(baselineQuote);
        const same =
          (incNums.size > 0 && baseNums.size > 0 && numbersEqual(incNums, baseNums)) ||
          normalizeSummary(incQuote) === normalizeSummary(baselineQuote);

        findings.push({
          id: `creep_base_${findings.length}`,
          kind: same ? "WITHIN_LOCKED_SCOPE" : "CHANGES_LOCKED_BASELINE",
          decision: inc.decision,
          followUpQuote: incQuote,
          lockedQuote: baselineQuote,
          lockedTurnId: baselineTurn,
          explanation: same
            ? `Matches the locked baseline ("${baselineQuote}").`
            : `Changes the locked baseline ("${baselineQuote}") to "${incQuote}".`,
        });
      } else {
        findings.push({
          id: `creep_add_${findings.length}`,
          kind: "NEW_UNBUDGETED_ADDITION",
          decision: inc.decision,
          followUpQuote: incQuote,
          lockedQuote: null,
          lockedTurnId: null,
          explanation: `Introduces a new ${inc.decision.replace("_", " ")} constraint not locked in the original sign-off.`,
        });
      }
      continue;
    }

    // 3. Additive scope (features, deliverable, assets, platform, hosting)
    if (ADDITIVE_CREEP_DECISIONS.has(inc.decision)) {
      const matchedLocked = lockedConfirmed.find(
        (c) =>
          c.decision === inc.decision && phrasesMatch(incQuote, reqText(c))
      );
      const matchedEdited = !matchedLocked
        ? editedBaseline.find(
            (e) =>
              e.status === "Confirmed" &&
              e.decision === inc.decision &&
              phrasesMatch(incQuote, e.quote)
          )
        : undefined;

      if (matchedLocked || matchedEdited) {
        const lQuote = matchedLocked ? reqText(matchedLocked) : matchedEdited!.quote;
        findings.push({
          id: `creep_ok_${findings.length}`,
          kind: "WITHIN_LOCKED_SCOPE",
          decision: inc.decision,
          followUpQuote: incQuote,
          lockedQuote: lQuote,
          lockedTurnId: matchedLocked ? matchedLocked.origin_turn_id : null,
          explanation: `Already covered by locked scope ("${lQuote}").`,
        });
      } else {
        findings.push({
          id: `creep_new_${findings.length}`,
          kind: "NEW_UNBUDGETED_ADDITION",
          decision: inc.decision,
          followUpQuote: incQuote,
          lockedQuote: null,
          lockedTurnId: null,
          explanation: `Adds unbudgeted scope ("${incQuote}") not present in the signed-off brief.`,
        });
      }
    }
  }

  // Fallback clause scan: catch casual mentions of previously excluded items
  // (including secondary items inside multi-item locked exclusion clauses)
  const followUpClauses = segmentText(followUpRawText).filter(
    (c) => c.role !== "exclusion" && c.role !== "instruction"
  );
  const lockedExclTargets: Array<{
    decision: DecisionKey;
    quote: string;
    turnId: number | null;
    synonymGroup: string | null;
  }> = [];
  const seenExclGroups = new Set<string>();

  for (const excl of lockedExcluded) {
    const q = reqText(excl);
    const groups = getSynonymGroups(q);
    if (groups.size === 0) {
      lockedExclTargets.push({
        decision: excl.decision,
        quote: q,
        turnId: excl.origin_turn_id,
        synonymGroup: null,
      });
    } else {
      for (const g of groups) {
        if (seenExclGroups.has(g)) continue;
        seenExclGroups.add(g);
        lockedExclTargets.push({
          decision: excl.decision,
          quote: q,
          turnId: excl.origin_turn_id,
          synonymGroup: g,
        });
      }
    }
  }

  // Also capture full exclusion clauses from locked turns (e.g. "No online payments or blog section")
  for (const turn of lockedLedger.turns) {
    const turnClauses = segmentText(turn.raw_source);
    for (const tc of turnClauses) {
      if (tc.role !== "exclusion") continue;
      for (const g of getSynonymGroups(tc.text)) {
        if (seenExclGroups.has(g)) continue;
        seenExclGroups.add(g);
        lockedExclTargets.push({
          decision: "exclusions",
          quote: tc.text,
          turnId: turn.turn_id,
          synonymGroup: g,
        });
      }
    }
  }

  for (const target of lockedExclTargets) {
    const alreadyFlagged = findings.some((f) => {
      if (f.kind !== "REOPENS_EXCLUSION") return false;
      if (target.synonymGroup) {
        return getSynonymGroups(f.followUpQuote).has(target.synonymGroup);
      }
      return f.lockedQuote === target.quote;
    });
    if (alreadyFlagged) continue;

    for (const clause of followUpClauses) {
      const groupMatch = target.synonymGroup
        ? getSynonymGroups(clause.text).has(target.synonymGroup)
        : false;
      if (
        groupMatch ||
        (!target.synonymGroup &&
          !coveredTextLower.has(clause.text.toLowerCase()) &&
          phrasesMatch(clause.text, target.quote))
      ) {
        const matchedQuote = target.synonymGroup
          ? SYNONYM_GROUPS[target.synonymGroup].find((term) =>
              new RegExp(`\\b${escapeRegExp(term)}\\b`, "i").test(clause.text)
            ) ?? clause.text
          : clause.text;
        findings.push({
          id: `creep_excl_clause_${findings.length}`,
          kind: "REOPENS_EXCLUSION",
          decision: target.decision,
          followUpQuote: matchedQuote,
          lockedQuote: target.quote,
          lockedTurnId: target.turnId,
          explanation: `Follow-up touches excluded scope ("${target.quote}").`,
        });
        break;
      }
    }
  }

  const order: Record<CreepFindingKind, number> = {
    REOPENS_EXCLUSION: 0,
    CHANGES_LOCKED_BASELINE: 1,
    NEW_UNBUDGETED_ADDITION: 2,
    WITHIN_LOCKED_SCOPE: 3,
  };
  findings.sort((a, b) => order[a.kind] - order[b.kind]);

  const counts = {
    reopensExclusion: findings.filter((f) => f.kind === "REOPENS_EXCLUSION").length,
    newAdditions: findings.filter((f) => f.kind === "NEW_UNBUDGETED_ADDITION").length,
    baselineChanges: findings.filter((f) => f.kind === "CHANGES_LOCKED_BASELINE").length,
    withinScope: findings.filter((f) => f.kind === "WITHIN_LOCKED_SCOPE").length,
  };

  return {
    hasCreep:
      counts.reopensExclusion + counts.newAdditions + counts.baselineChanges > 0,
    findings,
    counts,
    changeOrderReply: composeDeterministicChangeOrder(findings),
  };
}
