import type { DecisionKey, ScopeLedger, VerifiedRequirement } from "../schemas";
import { canonicalizeNumbers } from "./aligner";
import { normalizeSummary, SINGLE_VALUE_DECISIONS, spansOverlap } from "./conflicts";
import { segmentText } from "./segmenter";
import { analyzeDeterministic } from "./trackA";

export type QuoteFindingKind =
  | "VIOLATES_EXCLUSION"
  | "NUMBER_MISMATCH"
  | "UNREQUESTED_ADDITION"
  | "BACKED_BY_CLIENT";

export interface QuoteAuditFinding {
  id: string;
  kind: QuoteFindingKind;
  decision: DecisionKey;
  quotePhrase: string;
  clientQuote: string | null;
  clientTurnId: number | null;
  explanation: string;
}

export interface QuoteAuditResult {
  findings: QuoteAuditFinding[];
  counts: {
    violations: number;
    mismatches: number;
    additions: number;
    backed: number;
  };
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
};

const UNREQUESTED_ADDITION_DECISIONS = new Set<DecisionKey>([
  "deliverable",
  "pages_scope",
  "features",
  "platform_tech",
  "hosting_deploy",
  "terms_acceptance",
  "budget",
  "deadline",
]);

const CORE_NOISE_RE =
  /\b(?:no|skip|exclude|without|drop|omit|remove|avoid|don'?t|do\s+not|not|needed|required|add|include|includes|including|want|need|require|we|will|build|create|make|develop|design|provide|with|and|the|a|an|for|in|on|to|of|our|your|this|that|is|are|be|section|page|pages|feature|features|module|mat|lagana|nahi|nahin|chahiye|chahie|bhi|hi|to|wala|karna|karo)\b/gi;

const SEVERITY_ORDER: Record<QuoteFindingKind, number> = {
  VIOLATES_EXCLUSION: 0,
  NUMBER_MISMATCH: 1,
  UNREQUESTED_ADDITION: 2,
  BACKED_BY_CLIENT: 3,
};

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeCorePhrase(text: string): string {
  return text
    .toLowerCase()
    .replace(CORE_NOISE_RE, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function sharesNormalizedCore(a: string, b: string): boolean {
  const coreA = normalizeCorePhrase(a);
  const coreB = normalizeCorePhrase(b);
  if (coreA.length < 3 || coreB.length < 3) return false;
  if (coreA === coreB) return true;
  const reA = new RegExp(`\\b${escapeRegExp(coreA)}\\b`, "i");
  const reB = new RegExp(`\\b${escapeRegExp(coreB)}\\b`, "i");
  return reA.test(coreB) || reB.test(coreA);
}

const TENTATIVE_QUOTE_RE =
  /\b(?:maybe|perhaps|possibly|might|not\s+sure|unsure|roughly|around|approx(?:imately)?|ballpark|tbd|to\s+be\s+decided|if\s+possible)\b/i;

function getMatchedSynonymPhrase(text: string, group: string): string | null {
  const terms = SYNONYM_GROUPS[group];
  if (!terms) return null;
  for (const term of terms) {
    const re = new RegExp(
      `\\b${escapeRegExp(term)}(?:\\s+(?:section|page|feature|module|gateway|system|panel))?\\b`,
      "i"
    );
    const match = re.exec(text);
    if (match) return match[0];
  }
  return null;
}

function getSynonymGroups(text: string): Set<string> {
  const lower = text.toLowerCase();
  const matched = new Set<string>();
  for (const [group, terms] of Object.entries(SYNONYM_GROUPS)) {
    for (const term of terms) {
      const re = new RegExp(`\\b${escapeRegExp(term)}\\b`, "i");
      if (re.test(lower)) {
        matched.add(group);
        break;
      }
    }
  }
  return matched;
}

function sharesSynonymGroup(a: string, b: string): boolean {
  const groupsA = getSynonymGroups(a);
  if (groupsA.size === 0) return false;
  const groupsB = getSynonymGroups(b);
  for (const g of groupsA) {
    if (groupsB.has(g)) return true;
  }
  return false;
}

function numberSetsEqual(a: Set<string>, b: Set<string>): boolean {
  if (a.size === 0 || b.size === 0) return false;
  if (a.size !== b.size) return false;
  for (const item of a) {
    if (!b.has(item)) return false;
  }
  return true;
}

function reqText(req: VerifiedRequirement): string {
  return req.evidence_quote?.trim() ? req.evidence_quote : req.summary;
}

function textsMatchForExclusion(a: string, b: string): boolean {
  return sharesNormalizedCore(a, b) || sharesSynonymGroup(a, b);
}

function textsMatchForConfirmation(
  a: string,
  b: string,
  numsA: Set<string>,
  numsB: Set<string>
): boolean {
  if (normalizeSummary(a) === normalizeSummary(b)) return true;
  if (sharesNormalizedCore(a, b)) return true;
  if (sharesSynonymGroup(a, b)) return true;
  if (numberSetsEqual(numsA, numsB)) return true;
  return false;
}

/**
 * Deterministically audits a draft quote against the client's ScopeLedger.
 * Pure zero-IO and offline-safe: never calls an LLM.
 */
export function auditQuoteDraft(
  ledger: ScopeLedger,
  quoteText: string
): QuoteAuditResult {
  if (!quoteText.trim()) {
    return {
      findings: [],
      counts: { violations: 0, mismatches: 0, additions: 0, backed: 0 },
    };
  }

  const quoteAnalysis = analyzeDeterministic(quoteText, {
    projectType: ledger.project_type,
    turnId: 99,
  });
  const quoteClaims = quoteAnalysis.ledger.requirements.filter((r) => {
    if (r.superseded_by_turn !== null) return false;
    if (r.final_status === "Confirmed") return true;
    if (
      r.final_status === "Unclear" &&
      SINGLE_VALUE_DECISIONS.has(r.decision)
    ) {
      const txt = reqText(r);
      return (
        canonicalizeNumbers(txt).size > 0 && !TENTATIVE_QUOTE_RE.test(txt)
      );
    }
    return false;
  });
  const quoteClauses = segmentText(quoteText).filter(
    (c) => c.role !== "exclusion" && c.role !== "instruction"
  );

  const activeLedgerReqs = ledger.requirements.filter(
    (r) => r.superseded_by_turn === null
  );
  const clientConfirmed = activeLedgerReqs.filter(
    (r) => r.final_status === "Confirmed"
  );
  const clientExcluded = activeLedgerReqs.filter(
    (r) => r.final_status === "Excluded"
  );

  const rawFindings: Omit<QuoteAuditFinding, "id">[] = [];
  const flaggedClaimIndices = new Set<number>();

  // Check 1 — VIOLATES_EXCLUSION
  for (const excl of clientExcluded) {
    const exclText = reqText(excl);
    const matchedSpansForExcl: { startChar: number; endChar: number }[] = [];

    quoteClaims.forEach((claim, idx) => {
      const claimText = reqText(claim);
      if (textsMatchForExclusion(claimText, exclText)) {
        flaggedClaimIndices.add(idx);
        if (claim.span) {
          matchedSpansForExcl.push(claim.span);
        }
        rawFindings.push({
          kind: "VIOLATES_EXCLUSION",
          decision: claim.decision,
          quotePhrase: claimText,
          clientQuote: exclText,
          clientTurnId: excl.origin_turn_id,
          explanation: `Conflicts with client exclusion ("${exclText}") from Turn ${excl.origin_turn_id}.`,
        });
      }
    });

    for (const clause of quoteClauses) {
      const coveredByClaim = matchedSpansForExcl.some((s) =>
        spansOverlap(s, { startChar: clause.startChar, endChar: clause.endChar })
      );
      if (coveredByClaim) continue;
      if (textsMatchForExclusion(clause.text, exclText)) {
        rawFindings.push({
          kind: "VIOLATES_EXCLUSION",
          decision: excl.decision,
          quotePhrase: clause.text,
          clientQuote: exclText,
          clientTurnId: excl.origin_turn_id,
          explanation: `Conflicts with client exclusion ("${exclText}") from Turn ${excl.origin_turn_id}.`,
        });
      }
    }
  }

  // Check 2 — NUMBER_MISMATCH
  quoteClaims.forEach((claim, idx) => {
    if (flaggedClaimIndices.has(idx)) return;
    if (!SINGLE_VALUE_DECISIONS.has(claim.decision)) return;

    const claimText = reqText(claim);
    const claimNums = canonicalizeNumbers(claimText);
    if (claimNums.size === 0) return;

    const sameDecisionConfirmed = clientConfirmed.filter(
      (r) => r.decision === claim.decision
    );
    for (const clientItem of sameDecisionConfirmed) {
      const clientText = reqText(clientItem);
      const clientNums = canonicalizeNumbers(clientText);
      if (clientNums.size > 0 && !numberSetsEqual(claimNums, clientNums)) {
        flaggedClaimIndices.add(idx);
        rawFindings.push({
          kind: "NUMBER_MISMATCH",
          decision: claim.decision,
          quotePhrase: claimText,
          clientQuote: clientText,
          clientTurnId: clientItem.origin_turn_id,
          explanation: `Numbers in your quote ("${claimText}") differ from client's confirmed scope ("${clientText}") in Turn ${clientItem.origin_turn_id}.`,
        });
        break;
      }
    }
  });

  // Check 3 — BACKED_BY_CLIENT vs. UNREQUESTED_ADDITION
  quoteClaims.forEach((claim, idx) => {
    if (flaggedClaimIndices.has(idx)) return;

    const claimText = reqText(claim);
    const claimNums = canonicalizeNumbers(claimText);
    const sameDecisionConfirmed = clientConfirmed.filter(
      (r) => r.decision === claim.decision
    );

    const matchedClient = sameDecisionConfirmed.find((clientItem) => {
      const clientText = reqText(clientItem);
      const clientNums = canonicalizeNumbers(clientText);
      return textsMatchForConfirmation(
        claimText,
        clientText,
        claimNums,
        clientNums
      );
    });

    if (matchedClient) {
      const clientText = reqText(matchedClient);
      rawFindings.push({
        kind: "BACKED_BY_CLIENT",
        decision: claim.decision,
        quotePhrase: claimText,
        clientQuote: clientText,
        clientTurnId: matchedClient.origin_turn_id,
        explanation: `Matches client's confirmed statement from Turn ${matchedClient.origin_turn_id}.`,
      });
    } else if (UNREQUESTED_ADDITION_DECISIONS.has(claim.decision)) {
      rawFindings.push({
        kind: "UNREQUESTED_ADDITION",
        decision: claim.decision,
        quotePhrase: claimText,
        clientQuote: null,
        clientTurnId: null,
        explanation:
          "Not confirmed in client's request — label as optional or confirm before sending.",
      });
    }
  });

  // Check 3b — Catch synonym-group feature topics in quote clauses not already
  // represented by an extracted quote claim (e.g. "blog section" alongside another feature)
  const coveredSynonymGroups = new Set<string>();
  for (const claim of quoteClaims) {
    for (const g of getSynonymGroups(reqText(claim))) {
      coveredSynonymGroups.add(g);
    }
  }
  for (const f of rawFindings) {
    for (const g of getSynonymGroups(f.quotePhrase)) {
      coveredSynonymGroups.add(g);
    }
  }

  for (const clause of quoteClauses) {
    const clauseGroups = getSynonymGroups(clause.text);
    for (const group of clauseGroups) {
      if (coveredSynonymGroups.has(group)) continue;
      const phrase = getMatchedSynonymPhrase(clause.text, group);
      if (!phrase) continue;

      const excludedMatch = clientExcluded.find((e) =>
        getSynonymGroups(reqText(e)).has(group)
      );
      if (excludedMatch) continue; // Already handled in Check 1

      const confirmedMatch = clientConfirmed.find((c) =>
        getSynonymGroups(reqText(c)).has(group)
      );
      if (confirmedMatch) {
        const clientText = reqText(confirmedMatch);
        rawFindings.push({
          kind: "BACKED_BY_CLIENT",
          decision: confirmedMatch.decision,
          quotePhrase: phrase,
          clientQuote: clientText,
          clientTurnId: confirmedMatch.origin_turn_id,
          explanation: `Matches client's confirmed statement from Turn ${confirmedMatch.origin_turn_id}.`,
        });
      } else {
        rawFindings.push({
          kind: "UNREQUESTED_ADDITION",
          decision: "features",
          quotePhrase: phrase,
          clientQuote: null,
          clientTurnId: null,
          explanation:
            "Not confirmed in client's request — label as optional or confirm before sending.",
        });
      }
      coveredSynonymGroups.add(group);
    }
  }

  // Deduplicate by (kind, decision, quotePhrase.toLowerCase()) and sort by severity
  const seen = new Set<string>();
  const deduped: Omit<QuoteAuditFinding, "id">[] = [];
  for (const f of rawFindings) {
    const key = `${f.kind}|${f.decision}|${f.quotePhrase.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(f);
  }

  deduped.sort((a, b) => SEVERITY_ORDER[a.kind] - SEVERITY_ORDER[b.kind]);

  const findings: QuoteAuditFinding[] = deduped.map((f, idx) => ({
    ...f,
    id: `qa_${idx}_${f.kind}_${f.decision}`,
  }));

  const counts = {
    violations: findings.filter((f) => f.kind === "VIOLATES_EXCLUSION").length,
    mismatches: findings.filter((f) => f.kind === "NUMBER_MISMATCH").length,
    additions: findings.filter((f) => f.kind === "UNREQUESTED_ADDITION").length,
    backed: findings.filter((f) => f.kind === "BACKED_BY_CLIENT").length,
  };

  return { findings, counts };
}
