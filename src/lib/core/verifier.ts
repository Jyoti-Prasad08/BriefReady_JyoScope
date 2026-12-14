import type {
  DecisionKey,
  ProposedRequirement,
  RequirementStatus,
  VerifiedRequirement,
} from "../schemas";
import {
  alignTokensWithOffsets,
  canonicalizeNumbers,
  findAllAlignments,
} from "./aligner";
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
  "AMBIGUOUS_REPEATED_QUOTE_POLARITY",
  "DOWNGRADE_TRUNCATED_QUANTITY",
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
  /\b(?:no|skip|exclude|without|drop|omit|remove|avoid|don'?t\s+(?:need|want|include|add|build|put|collect|store|save|track|share|show|use|enable|require|support|send|integrate|display|fetch|access|accept|charge|launch|deliver|release|publish|ship|deploy|schedule|go\s+live)|do\s+not\s+(?:need|want|include|add|build|put|collect|store|save|track|share|show|use|enable|require|support|send|integrate|display|fetch|access|accept|charge|launch|deliver|release|publish|ship|deploy|schedule|go\s+live)|won'?t\s+(?:need|launch|deliver|ship)|not\s+(?:needed|required|now|this\s+phase)|leave\s+out|hold\s+off\s+on|never)\b/i;

const NEGATION_POST_RE =
  /\b(?:(?:bhi|hi|to|wala)\s+)?(?:(?:mat|nahi|nahin|nai)\s+(?:(?:bhi|hi|to|wala)\s+)?(?:lagana|add\s+karna|dalna|daalna|rakhna|banana|chahiye|chahie|karo|karna)|band\s+(?:rakho|rakhna|karo)|hata\s+(?:do|dena))\b/i;

const FALSE_NEGATION_RE =
  /\b(?:no\s+(?:idea|problem|worries)|no\s+more\s+than\s+(?:[₹$€£]|Rs\.?\s*|INR\s*|USD\s*)?\d+|not\s+(?:sure|decided|only))\b/i;

const DEFERRAL_RE =
  /\b(?:phase\s*(?:2|two)|v\s*2|version\s*2|later|next\s+phase|after\s+launch|eventually|down\s+the\s+line|baad\s+mein|hold\s+off)\b/i;

const HEDGE_RE =
  /\b(?:maybe|perhaps|possibly|might|ideally|if\s+possible|if\s+budget\s+allows|could\s+be|not\s+sure|not\s+decided|unsure|still\s+deciding|thinking\s+about|let'?s\s+see|tbd|to\s+be\s+decided|hopefully|probably|sometime|shayad|dekh\s+lenge)\b/i;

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
  /(?:~|±|\baround\b|\bapprox(?:imately)?\b|\broughly\b|\bballpark\b|\babout\b|\bnearly\b|\balmost\b|\blagbhag\b|\bkareeb\b|\bqareeb\b|\bsomewhere\s+around\b|\bup\s*to\b|\bupto\b|\bor\s+so\b|\d+\s*\+|\d+(?:\.\d+)?\s*(?:k|hazaar|hajar|lakh|lakhs|lac|lacs|crore|cr)?\s*[-–]\s*(?:[₹$€£]|Rs\.?\s*|INR\s*|USD\s*)?\d+|\b\d+\s+to\s+\d+\b)/i;

// Approximate-number guard for terms_acceptance allows explicit "up to N rounds" caps
// while still downgrading hedged/range counts like "around 2 rounds" or "2-3 rounds".
const TERMS_APPROX_NUM_RE =
  /(?:~|±|\baround\b|\bapprox(?:imately)?\b|\broughly\b|\bballpark\b|\babout\b|\bnearly\b|\balmost\b|\blagbhag\b|\bkareeb\b|\bqareeb\b|\bsomewhere\s+around\b|\bor\s+so\b|\d+\s*\+|\d+(?:\.\d+)?\s*[-–]\s*\d+|\b\d+\s+to\s+\d+\b)/i;

const BUDGET_CEILING_RE =
  /\b(?:tak|up\s*to|upto|at\s+most|under|below|less\s+than|no\s+more\s+than|max(?:imum)?)\b/i;

const WEEKDAY_RE =
  /\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i;

const CALENDAR_DATE_RE =
  /\b(?:\d{1,2}(?:st|nd|rd|th)?(?:\s+of)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}(?:st|nd|rd|th)?|\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?|\d{4}-\d{2}-\d{2})\b/i;

const VAGUE_SPEED_RE =
  /\b(?:quickly|asap|soon|soonish|fast|urgent|urgently|immediately|early|jaldi)\b/i;

const VAGUE_TEMPORAL_HEDGE_RE =
  /\b(?:end\s+of\s+(?:the\s+)?(?:month|week)-?ish|[a-z0-9]+-ish|(?:month|week|day|soon|friday|monday|tuesday|wednesday|thursday|saturday|sunday)ish|sometime\s+(?:next\s+)?(?:week|month|soon)|(?:before|by|ahead\s+of)\s+(?:the\s+)?(?:board\s+meeting|team\s+meeting|client\s+meeting|meeting|conference|demo|presentation))\b/i;

const VAGUE_STYLE_RE =
  /\b(?:modern|clean\s+up|clean|sleek|stylish|attractive|nice|good|great|best|premium|luxury|professional|fresh|catchy|minimal|minimalist|make\s+it\s+pop|pop|punchy|not\s+too\s+salesy|salesy|better|elevate|vibe|wow|slick|snappy|engaging|eye-catching|classy|polished|vibrant|edgy|jazzy|you\s+know\s+what\s+I\s+mean|you\s+know\s+what\s+I\s+want|thoda\s+aur\s+(?:acha|accha|achha)|accha\s+sa|achha\s+sa|acha\s+sa|mast|hatke|badiya|badhiya|solid|jhakaas|jhakas)\b/i;

const LITERAL_DOMAIN_PHRASE_RE =
  /\b(?:fast[\s-]food|fast[\s-]track|clean\s+(?:energy|tech|room|beauty|water)|cleantech|simple\s+(?:syrup|interest)|modern\s+(?:art|history|medicine|physics)|basic\s+(?:plan|package|tier)|quick[\s-]commerce|pop[\s-]?(?:up|out|over|art|music|culture)s?|popups?|solid\s+(?:state|wood|gold|silver|oak|pine|color|colour|colors|colours|background))\b/gi;

const TRUNCATED_QUANTITY_PREFIX_RE =
  /(?:~|±|\baround|\bapprox(?:imately)?\.?|\broughly|\bballpark|\babout|\bnearly|\balmost|\blagbhag|\bkareeb|\bqareeb|\bup\s*to|\bupto|\bunder|\bbelow|\bless\s+than|\bmax(?:imum)?|\d+(?:\.\d+)?\s*[-–])\s*$/i;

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
  if (
    (VAGUE_SPEED_RE.test(text) || VAGUE_TEMPORAL_HEDGE_RE.test(text)) &&
    !CALENDAR_DATE_RE.test(text)
  ) {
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

export function hasUnquantifiedVagueTermInContext(
  rawSource: string,
  startChar: number,
  endChar: number,
  matchedRaw: string
): boolean {
  if (!hasUnquantifiedVagueTerm(matchedRaw)) {
    return false;
  }
  const winStart = Math.max(0, startChar - 20);
  const winEnd = Math.min(rawSource.length, endChar + 20);
  const windowText = rawSource.slice(winStart, winEnd);
  const domainRanges: Array<{ start: number; end: number }> = [];

  for (const m of windowText.matchAll(LITERAL_DOMAIN_PHRASE_RE)) {
    if (m.index === undefined) continue;
    domainRanges.push({
      start: winStart + m.index,
      end: winStart + m.index + m[0].length,
    });
  }
  if (domainRanges.length === 0) {
    return true;
  }

  let filtered = "";
  for (let i = 0; i < matchedRaw.length; i++) {
    const absIdx = startChar + i;
    const inDomainPhrase = domainRanges.some(
      (r) => absIdx >= r.start && absIdx < r.end
    );
    filtered += inDomainPhrase ? " " : matchedRaw[i];
  }

  return hasUnquantifiedVagueTerm(filtered);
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
      return /\b(?:website|site|web\s*app|mobile\s*app|app|application|portal|store|shop|landing|redesign|logo|branding|brand\s*identity|identity|ui|ux|prototype|figma|deck|brochure|platform|dashboard|system|tool|plugin|bot|module|software|web\s*page|(?:careers|sales|product|campaign|event|promo|service|services|pricing|registration|booking|checkout)\s+page)\b/i.test(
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
  startChar: number;
  endChar: number;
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
      startChar: exact.startChar,
      endChar: exact.endChar,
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
      startChar: overlapping[0].startChar,
      endChar: overlapping[overlapping.length - 1].endChar,
      role: dominant.role,
      isHandoff: overlapping.some((c) => c.isHandoff),
      isRationale: overlapping.some((c) => c.isRationale),
    };
  }

  return {
    text: rawSource,
    startChar: 0,
    endChar: rawSource.length,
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
          startChar: clauseHint.startChar,
          endChar: clauseHint.endChar,
          role: clauseHint.role,
          isHandoff: clauseHint.isHandoff,
          isRationale: clauseHint.isRationale,
        }
      : getEnclosingWindow(rawSource, clauses, align.startChar, align.endChar);
  let status: RequirementStatus = proposal.proposed_status;
  let finalSpan = align.span;
  let finalProposal = proposal;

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

  const hasOppositeRepeatedPolarity = (() => {
    if (!quoteInput.trim()) return false;
    const allMatches = findAllAlignments(rawSource, quoteInput);
    if (allMatches.length < 2) return false;
    let hasNegatedClause = false;
    let hasPositiveRequestClause = false;
    for (const m of allMatches) {
      const win = getEnclosingWindow(rawSource, clauses, m.startChar, m.endChar);
      if (win.role === "exclusion" || hasNegationCue(win.text)) {
        hasNegatedClause = true;
      } else if (win.role === "request" && !hasNegationCue(win.text)) {
        hasPositiveRequestClause = true;
      }
      if (hasNegatedClause && hasPositiveRequestClause) return true;
    }
    return false;
  })();

  if (
    !clauseHint &&
    (status === "Confirmed" || status === "Excluded") &&
    hasOppositeRepeatedPolarity
  ) {
    trace.push("AMBIGUOUS_REPEATED_QUOTE_POLARITY");
    status = "Needs Review";
  } else if (clause.role === "context" || clause.role === "question" || clause.isRationale) {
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
    (["budget", "deadline", "pages_scope"].includes(proposal.decision) &&
      (hasApproxNumCue(clause.text) ||
        (proposal.decision === "budget" && BUDGET_CEILING_RE.test(clause.text)) ||
        (proposal.decision === "deadline" && hasBareWeekdayWithoutDate(clause.text))) &&
      status === "Confirmed") ||
    (proposal.decision === "terms_acceptance" &&
      TERMS_APPROX_NUM_RE.test(clause.text) &&
      status === "Confirmed")
  ) {
    trace.push("DOWNGRADE_APPROX_NUMBER_GUARD");
    status = "Unclear";
  } else if (
    ["budget", "pages_scope", "deadline", "terms_acceptance"].includes(proposal.decision) &&
    status === "Confirmed" &&
    TRUNCATED_QUANTITY_PREFIX_RE.test(
      rawSource.slice(
        Math.max(clause.startChar, align.startChar - 14),
        align.startChar
      )
    )
  ) {
    trace.push("DOWNGRADE_TRUNCATED_QUANTITY");
    status = "Unclear";
  } else if (
    (hasUnquantifiedVagueTermInContext(
      rawSource,
      align.startChar,
      align.endChar,
      matchedRaw
    ) ||
      (proposal.decision === "deadline" &&
        (VAGUE_FESTIVAL_DEADLINE_RE.test(matchedRaw) ||
          VAGUE_TEMPORAL_HEDGE_RE.test(clause.text) ||
          VAGUE_TEMPORAL_HEDGE_RE.test(matchedRaw)) &&
        !CALENDAR_DATE_RE.test(clause.text))) &&
    status === "Confirmed"
  ) {
    trace.push("DOWNGRADE_VAGUE_TERM_GUARD");
    status = "Unclear";
  }

  // Full-clause negation preservation: expand clipped negated quotes so negation is never stripped
  if (
    status === "Excluded" &&
    (clause.role === "exclusion" || hasNegationCue(clause.text)) &&
    !hasNegationCue(matchedRaw) &&
    clause.text.length <= 140
  ) {
    const expandedQuote = rawSource.slice(clause.startChar, clause.endChar);
    if (expandedQuote.length <= 140 && hasNegationCue(expandedQuote)) {
      finalSpan = { startChar: clause.startChar, endChar: clause.endChar };
      finalProposal = { ...proposal, evidence_quote: expandedQuote };
    }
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
    finalProposal,
    turnId,
    status,
    align.method,
    finalSpan,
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
