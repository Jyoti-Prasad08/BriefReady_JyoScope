import type {
  DecisionKey,
  ProposedRequirement,
  RequirementStatus,
  VerifiedRequirement,
} from "../schemas";
import { alignTokensWithOffsets, canonicalizeNumbers } from "./aligner";
import type { Clause } from "./segmenter";

export const VERIFIER_TRACE_CODES = [
  "FAIL_ALIGN",
  "FAIL_DIGIT_LOCK:QUOTE_MISMATCH",
  "FAIL_DIGIT_LOCK:INVENTED",
  "REJECT_INSTRUCTION_QUARANTINE",
  "DOWNGRADE_CLAUSE_ROLE",
  "BLOCK_HANDOFF_DATE_AS_DEADLINE",
  "CLAUSE_NEGATION_FLIP_EXCLUDED",
  "DOWNGRADE_HEDGE_OR_DEFERRAL",
  "BLOCK_NON_BUDGET_CURRENCY",
  "DOWNGRADE_APPROX_NUMBER_GUARD",
  "DOWNGRADE_VAGUE_TERM_GUARD",
  "REJECT_PII_ONLY_QUOTE",
  "DOWNGRADE_CATEGORY_MISMATCH",
  "DOWNGRADE_MISSING_BUDGET_WORDING",
] as const;

export type VerifierTraceCode = (typeof VERIFIER_TRACE_CODES)[number];

export interface BlockedProposalEntry {
  category: DecisionKey;
  claimed_status: ProposedRequirement["proposed_status"];
  result_status: RequirementStatus;
  quote: string | null;
  code: string;
}

const NEGATION_PRE_RE =
  /\b(?:no|skip|exclude|without|drop|omit|remove|avoid|don'?t\s+(?:need|want|include|add|build|put)|do\s+not\s+(?:need|want|include|add|build|put)|won'?t\s+need|not\s+(?:needed|required|now|this\s+phase)|leave\s+out|hold\s+off\s+on|never)\b/i;

const NEGATION_POST_RE =
  /\b(?:(?:bhi|hi|to|wala)\s+)?(?:(?:mat|nahi|nahin|nai)\s+(?:(?:bhi|hi|to|wala)\s+)?(?:lagana|add\s+karna|dalna|daalna|rakhna|banana|chahiye|chahie|karo|karna)|band\s+(?:rakho|rakhna|karo)|hata\s+(?:do|dena))\b/i;

const FALSE_NEGATION_RE = /\b(?:no\s+(?:idea|problem|worries)|not\s+(?:sure|decided|only))\b/i;

const DEFERRAL_RE =
  /\b(?:phase\s*(?:2|two)|v\s*2|version\s*2|later|next\s+phase|after\s+launch|eventually|down\s+the\s+line|baad\s+mein|hold\s+off)\b/i;

const HEDGE_RE =
  /\b(?:maybe|perhaps|possibly|might|ideally|if\s+possible|if\s+budget\s+allows|could\s+be|not\s+sure|not\s+decided|unsure|still\s+deciding|thinking\s+about|let'?s\s+see|tbd|to\s+be\s+decided|hopefully|probably|shayad|dekh\s+lenge)\b/i;

const HANDOFF_VERB_RE =
  /\b(?:will\s+(?:send|email|share|upload|provide|deliver|forward|hand\s+over|give)|can\s+send|sending|sharing|to\s+provide|will\s+get\s+you)\b/i;

const HANDOFF_ASSET_RE =
  /\b(?:logo|brand\s+guidelines|photos?|images?|pictures?|videos?|copy|text|content|write-?up|menu|pdf|brochure|assets?|files?|credentials?|access|domain\s+login|fonts?|palette|catalog(?:ue)?|price\s+list)\b/i;

const NON_BUDGET_CONTEXT_RE =
  /\b(?:per\s+(?:seat|user|ticket|person|student|guest|member|month|year|week|day|order|item|unit|jar|bottle|box|piece|kg|gram|km|hour|hr)|monthly|yearly|annual\s+(?:fee|plan|cost)|hosting\s*(?:fee|cost|charges?)|tickets?\s+cost|priced\s+at|sold\b[^.;!?]*\bat\b|free\s+(?:delivery|shipping)\s+(?:above|over)|shipping|above\s+(?:[₹$€£]|Rs\.?\s*|INR\s*)?\d+|over\s+(?:[₹$€£]|Rs\.?\s*|INR\s*)?\d+|competitors?|rivals?|theirs|someone\s+else|they\s+(?:spent|paid|charge|charged|cost|offered)|turnover|revenue|ad\s*spend|each)\b|\/\s*(?:month|mo|year|yr|week|wk|day|seat|user|ticket|person)\b/i;

const BUDGET_WORDING_RE =
  /\b(?:budget|budgets|cost|costs|price|pricing|pay|paying|paid|spend|spending|spent|hazaar|hajar)\b/i;

const VAGUE_FESTIVAL_DEADLINE_RE =
  /\b(?:(?:before|by|after)\s+(?:diwali|holi|eid|christmas|new\s+year|navratri|puja|pongal|onam)|(?:diwali|holi|eid|christmas|new\s+year|navratri|puja|pongal|onam)\s+(?:se\s+pehle|ke\s+pehle|ke\s+baad|tak))\b/i;

const APPROX_NUM_RE =
  /(?:~|±|\baround\b|\bapprox(?:imately)?\b|\broughly\b|\bballpark\b|\babout\b|\bnearly\b|\balmost\b|\blagbhag\b|\bkareeb\b|\bqareeb\b|\bsomewhere\s+around\b|\bup\s*to\b|\bupto\b|\bor\s+so\b|\d+\s*\+|\d+(?:\.\d+)?\s*(?:k|lakh|lakhs|lac|lacs|crore|cr)?\s*[-–]\s*(?:[₹$€£]|Rs\.?\s*|INR\s*|USD\s*)?\d+|\b\d+\s+to\s+\d+\b)/i;

const BUDGET_CEILING_RE =
  /\b(?:tak|up\s*to|upto|at\s+most|under|below|less\s+than|no\s+more\s+than|max(?:imum)?)\b/i;

const WEEKDAY_RE =
  /\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i;

const CALENDAR_DATE_RE =
  /\b(?:\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}|\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?|\d{4}-\d{2}-\d{2})\b/i;

const VAGUE_SPEED_RE =
  /\b(?:quickly|asap|soon|fast|urgent|urgently|immediately|early|jaldi)\b/i;

const VAGUE_STYLE_RE =
  /\b(?:modern|clean|sleek|stylish|attractive|nice|good|great|best|premium|luxury|professional|fresh|catchy|minimal|minimalist)\b/i;

const PII_PLACEHOLDER_RE = /\[(?:EMAIL|PHONE|UPI|URL|ID)_\d+\]/g;
const RAW_PII_ONLY_RE =
  /^(?:https?:\/\/\S+|www\.\S+|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|\+?\d[\d\s()-]{6,15}\d)$/i;

export function hasNegationCue(text: string): boolean {
  if (FALSE_NEGATION_RE.test(text)) {
    const stripped = text.replace(FALSE_NEGATION_RE, " ");
    return NEGATION_PRE_RE.test(stripped) || NEGATION_POST_RE.test(stripped);
  }
  return NEGATION_PRE_RE.test(text) || NEGATION_POST_RE.test(text);
}

export function hasDeferralCue(text: string): boolean {
  return DEFERRAL_RE.test(text);
}

export function hasHedgeCue(text: string): boolean {
  return HEDGE_RE.test(text);
}

export function isHandoffClause(text: string): boolean {
  return HANDOFF_VERB_RE.test(text) && HANDOFF_ASSET_RE.test(text);
}

export function hasNonBudgetCurrencyCue(text: string): boolean {
  return NON_BUDGET_CONTEXT_RE.test(text);
}

export function hasApproxNumCue(text: string): boolean {
  return APPROX_NUM_RE.test(text);
}

export function hasBareWeekdayWithoutDate(text: string): boolean {
  return WEEKDAY_RE.test(text) && !CALENDAR_DATE_RE.test(text);
}

export function hasUnquantifiedVagueTerm(text: string): boolean {
  if (VAGUE_SPEED_RE.test(text) && !CALENDAR_DATE_RE.test(text)) {
    return true;
  }
  if (VAGUE_STYLE_RE.test(text)) {
    const hasConcreteSpec =
      /\b\d+\s*(?:-|\s)?(?:page|pages|screen|screens|section|sections|days?|weeks?|months?)\b/i.test(
        text
      ) || CALENDAR_DATE_RE.test(text);
    if (!hasConcreteSpec) {
      return true;
    }
  }
  return false;
}

export function isPiiOnlyQuote(quote: string): boolean {
  const trimmed = quote.trim();
  if (!trimmed) return false;
  if (RAW_PII_ONLY_RE.test(trimmed)) return true;
  const withoutPlaceholders = trimmed
    .replace(PII_PLACEHOLDER_RE, "")
    .replace(/[\s,.;:!?'"()-]+/g, "");
  return withoutPlaceholders.length === 0;
}

export function quoteSupportsDecision(
  decision: DecisionKey,
  matchedRaw: string,
  clauseText: string
): boolean {
  const quote = matchedRaw.trim();
  const combined = `${quote} ${clauseText}`;

  switch (decision) {
    case "budget": {
      const hasNumber = /\d/.test(quote);
      const hasBudgetSignal =
        /[₹$€£]|\b(?:rs|inr|usd|eur|gbp|k|hazaar|hajar|lakh|lakhs|lac|lacs|crore|crores|cr|budget|cost|price|fee|cap|pay|spend|rupees|dollars)\b|\d+(?:k|hazaar|hajar|lakh|lakhs|lac|lacs|crore|crores|cr)\b/i.test(
          combined
        );
      return hasNumber && hasBudgetSignal;
    }
    case "deadline": {
      const hasTimeToken = /\d/.test(quote) || CALENDAR_DATE_RE.test(quote);
      const hasDeadlineSignal =
        /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|january|february|march|april|june|july|august|september|october|november|december|day|days|week|weeks|month|months|year|by|before|on|deadline|launch|deliver|ready)\b|\d{1,2}[/-]\d{1,2}/i.test(
          combined
        );
      return hasTimeToken && hasDeadlineSignal;
    }
    case "pages_scope": {
      return /\b(?:page|pages|screen|screens|section|sections|view|views|tab|tabs|module|modules|home|about|contact|menu|gallery|catalog|catalogue|dashboard|landing|cart|checkout|pricing|services|faq|profile|settings)\b/i.test(
        combined
      );
    }
    case "deliverable": {
      return /\b(?:website|site|web\s*app|mobile\s*app|app|application|portal|store|shop|landing|redesign|logo|branding|brand\s*identity|identity|ui|ux|prototype|figma|deck|brochure|platform|dashboard|system|tool|plugin|bot|module|software)\b/i.test(
        combined
      );
    }
    case "features": {
      const cleaned = quote.toLowerCase().trim();
      if (/^(?:website|site|app|project|budget|deadline)$/.test(cleaned)) {
        return false;
      }
      if (
        /\b(?:website|site|web\s*app|mobile\s*app|app|application|store|shop|landing\s*page|redesign|logo|branding|brand\s+identity|project|budget|deadline)\b/i.test(
          cleaned
        ) &&
        !/\b(?:booking|ordering|order|payment|payments|checkout|cart|login|signup|auth|authentication|form|chat|whatsapp|alert|alerts|notification|notifications|gallery|blog|forum|search|filter|filters|loyalty|points|inventory|sync|dark\s+mode|admin|panel|analytics|newsletter|testimonials?|reviews?|ratings?|map|calendar|schedule|reservation|reservations|catalog|catalogue|menu|faq|upload|download|export|import|invoice|shipping|coupon|discount|wishlist|subscription|membership|api|integration|dashboard|portal|module|cms|seo|tracking)\b/i.test(
          cleaned
        ) &&
        !/\bstatic\b[^.;!?]*\bonly\b/i.test(cleaned)
      ) {
        return false;
      }
      return quote.length >= 3;
    }
    default:
      return quote.length >= 2;
  }
}

interface EnclosingWindow {
  text: string;
  role: Clause["role"];
  isHandoff: boolean;
  isRationale: boolean;
}

function getEnclosingWindow(
  rawSource: string,
  clauses: Clause[],
  startChar: number,
  endChar: number
): EnclosingWindow {
  const exact = clauses.find(
    (c) => c.startChar <= startChar && endChar <= c.endChar
  );
  if (exact) {
    return {
      text: exact.text,
      role: exact.role,
      isHandoff: exact.isHandoff,
      isRationale: exact.isRationale,
    };
  }

  const overlapping = clauses.filter(
    (c) => c.endChar > startChar && c.startChar < endChar
  );
  if (overlapping.length > 0) {
    const rolePriority: Record<Clause["role"], number> = {
      instruction: -1,
      context: 0,
      question: 1,
      exclusion: 2,
      tentative: 3,
      request: 4,
    };
    const dominant = [...overlapping].sort(
      (a, b) => rolePriority[a.role] - rolePriority[b.role]
    )[0];
    return {
      text: overlapping.map((c) => c.text).join(" "),
      role: dominant.role,
      isHandoff: overlapping.some((c) => c.isHandoff),
      isRationale: overlapping.some((c) => c.isRationale),
    };
  }

  return {
    text: rawSource,
    role: "request",
    isHandoff: isHandoffClause(rawSource),
    isRationale: false,
  };
}

function buildVerified(
  prop: ProposedRequirement,
  turnId: number,
  finalStatus: RequirementStatus,
  verificationStatus: VerifiedRequirement["verification_status"],
  span: VerifiedRequirement["span"],
  verifierTrace: string[],
  options?: { id?: string; source?: VerifiedRequirement["source"] }
): VerifiedRequirement {
  return {
    ...prop,
    id: options?.id ?? `t${turnId}_${prop.decision}_${prop.slot_key}`,
    origin_turn_id: turnId,
    superseded_by_turn: null,
    final_status: finalStatus,
    source: options?.source ?? (turnId > 0 ? "client_reply" : "hybrid_verified"),
    verification_status: verificationStatus,
    span,
    verifierTrace,
  };
}

/**
 * 5-stage fail-closed verification firewall.
 * Nothing enters Confirmed without exact/normalized alignment, Hard Digit Lock,
 * Clause-Window guards, and Category-Quote relevance verification.
 */
export function verifyRequirement(
  rawSource: string,
  proposal: ProposedRequirement,
  clauses: Clause[],
  turnId: number,
  options?: { id?: string; source?: VerifiedRequirement["source"]; clauseHint?: Clause }
): VerifiedRequirement {
  const trace: string[] = [];

  if (proposal.proposed_status === "Missing") {
    return buildVerified(
      proposal,
      turnId,
      "Missing",
      "not_applicable",
      null,
      trace,
      options
    );
  }

  // Stage 1: Exact or normalized word-boundary token alignment
  const quoteInput = proposal.evidence_quote ?? "";
  let align: ReturnType<typeof alignTokensWithOffsets> | null = null;
  if (options?.clauseHint) {
    const localAlign = alignTokensWithOffsets(options.clauseHint.text, quoteInput);
    if (localAlign.matched) {
      const startChar = options.clauseHint.startChar + localAlign.startChar;
      const endChar = options.clauseHint.startChar + localAlign.endChar;
      align = {
        matched: true,
        startChar,
        endChar,
        span: { startChar, endChar },
        method: localAlign.method,
      };
    }
  }
  if (!align) {
    align = alignTokensWithOffsets(rawSource, quoteInput);
  }
  if (!align.matched) {
    trace.push(`FAIL_ALIGN:${align.reason}`);
    return buildVerified(
      proposal,
      turnId,
      "Needs Review",
      "unverified_flagged",
      null,
      trace,
      options
    );
  }
  const matchedRaw = rawSource.slice(align.startChar, align.endChar);

  // Stage 2: Hard Digit Lock on BOTH quote and summary
  const quoteNums = canonicalizeNumbers(matchedRaw);
  if (quoteInput !== matchedRaw) {
    for (const n of canonicalizeNumbers(quoteInput)) {
      if (!quoteNums.has(n)) {
        trace.push(`FAIL_DIGIT_LOCK:QUOTE_MISMATCH_${n}`);
        return buildVerified(
          proposal,
          turnId,
          "Needs Review",
          "unverified_flagged",
          align.span,
          trace,
          options
        );
      }
    }
  }
  if (proposal.summary !== matchedRaw) {
    for (const n of canonicalizeNumbers(proposal.summary)) {
      if (!quoteNums.has(n)) {
        trace.push(`FAIL_DIGIT_LOCK:INVENTED_${n}`);
        return buildVerified(
          proposal,
          turnId,
          "Needs Review",
          "unverified_flagged",
          align.span,
          trace,
          options
        );
      }
    }
  }

  // Stage 3: Clause-Window Expansion (left & right context inside enclosing clause)
  const clauseHint = options?.clauseHint;
  const clause =
    clauseHint &&
    clauseHint.startChar <= align.startChar &&
    align.endChar <= clauseHint.endChar
      ? {
          text: clauseHint.text,
          role: clauseHint.role,
          isHandoff: clauseHint.isHandoff,
          isRationale: clauseHint.isRationale,
        }
      : getEnclosingWindow(rawSource, clauses, align.startChar, align.endChar);
  let status: RequirementStatus = proposal.proposed_status;

  if (clause.role === "instruction") {
    trace.push("REJECT_INSTRUCTION_QUARANTINE");
    return buildVerified(
      proposal,
      turnId,
      "Needs Review",
      "unverified_flagged",
      null,
      trace,
      options
    );
  }

  if (clause.role === "context" || clause.role === "question" || clause.isRationale) {
    trace.push(`DOWNGRADE_CLAUSE_ROLE:${clause.role}`);
    status = "Unclear";
  } else if (
    proposal.decision === "deadline" &&
    (clause.isHandoff || isHandoffClause(clause.text))
  ) {
    trace.push("BLOCK_HANDOFF_DATE_AS_DEADLINE");
    status = "Unclear";
  } else if (
    (clause.role === "exclusion" || hasNegationCue(clause.text)) &&
    status !== "Excluded"
  ) {
    trace.push("CLAUSE_NEGATION_FLIP_EXCLUDED");
    status = "Excluded";
  } else if (
    status !== "Excluded" &&
    (hasDeferralCue(clause.text) || hasHedgeCue(clause.text))
  ) {
    trace.push("DOWNGRADE_HEDGE_OR_DEFERRAL");
    status = "Unclear";
  } else if (
    proposal.decision === "budget" &&
    hasNonBudgetCurrencyCue(clause.text) &&
    status === "Confirmed"
  ) {
    trace.push("BLOCK_NON_BUDGET_CURRENCY");
    status = "Unclear";
  } else if (
    ["budget", "deadline", "pages_scope"].includes(proposal.decision) &&
    (hasApproxNumCue(clause.text) ||
      (proposal.decision === "budget" && BUDGET_CEILING_RE.test(clause.text)) ||
      (proposal.decision === "deadline" && hasBareWeekdayWithoutDate(clause.text))) &&
    status === "Confirmed"
  ) {
    trace.push("DOWNGRADE_APPROX_NUMBER_GUARD");
    status = "Unclear";
  } else if (
    (hasUnquantifiedVagueTerm(matchedRaw) ||
      (proposal.decision === "deadline" &&
        VAGUE_FESTIVAL_DEADLINE_RE.test(matchedRaw) &&
        !CALENDAR_DATE_RE.test(matchedRaw))) &&
    status === "Confirmed"
  ) {
    trace.push("DOWNGRADE_VAGUE_TERM_GUARD");
    status = "Unclear";
  }

  // Stage 4: PII-only quote rejection & Category-Quote Relevance Guard
  if (isPiiOnlyQuote(matchedRaw)) {
    trace.push("REJECT_PII_ONLY_QUOTE");
    status = "Needs Review";
  } else if (
    status === "Confirmed" &&
    !quoteSupportsDecision(proposal.decision, matchedRaw, clause.text)
  ) {
    trace.push("DOWNGRADE_CATEGORY_MISMATCH");
    status = "Needs Review";
  } else if (
    proposal.decision === "budget" &&
    status === "Confirmed" &&
    !BUDGET_WORDING_RE.test(clause.text) &&
    !BUDGET_WORDING_RE.test(matchedRaw)
  ) {
    trace.push("DOWNGRADE_MISSING_BUDGET_WORDING");
    status = "Unclear";
  }

  // Stage 5: Emit VerifiedRequirement with exact span and trace
  return buildVerified(
    proposal,
    turnId,
    status,
    align.method,
    align.span,
    trace,
    options
  );
}

/**
 * Additive helper returning proposals rejected or downgraded by the firewall,
 * omitting AI summary text so untrusted summaries never leak into UI or logs.
 */
export function extractBlockedProposals(
  proposals: ProposedRequirement[],
  verified: VerifiedRequirement[]
): BlockedProposalEntry[] {
  const blocked: BlockedProposalEntry[] = [];
  for (let i = 0; i < proposals.length; i++) {
    const prop = proposals[i];
    const ver = verified[i];
    if (!prop || !ver) continue;
    if (prop.proposed_status === "Missing") continue;
    if (ver.verifierTrace.length === 0) continue;
    if (
      ver.final_status !== prop.proposed_status ||
      ver.verification_status === "unverified_flagged"
    ) {
      blocked.push({
        category: ver.decision,
        claimed_status: prop.proposed_status,
        result_status: ver.final_status,
        quote: prop.evidence_quote ?? null,
        code: ver.verifierTrace[0],
      });
    }
  }
  return blocked;
}
