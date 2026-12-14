import type {
  DecisionKey,
  ProjectType,
  ProposedRequirement,
  RequirementStatus,
  ScopeLedger,
  VerifiedRequirement,
  WorkflowMode,
} from "../schemas";
import { lockIntraTurnConflicts } from "./conflicts";
import { selectTopBlockers } from "./rubric";
import { segmentText, type Clause } from "./segmenter";
import {
  hasNegationCue,
  hasNonBudgetCurrencyCue,
  hasUnquantifiedVagueTermInContext,
  isHandoffClause,
  verifyRequirement,
} from "./verifier";

export interface TrackAResult {
  ledger: ScopeLedger;
  topBlockers: DecisionKey[];
  projectType: ProjectType;
  secondaryTypes: ProjectType[];
}

type SpecificProjectType = Exclude<ProjectType, "general">;

const PROJECT_TYPE_TOKEN_RE =
  /\b(mobile\s+apps?|play\s+store|app\s+store|react\s+native|web\s+apps?|web\s+sites?|landing\s+pages?|visiting\s+cards?|e-commerce|storefronts?|wordpress|shopify|webflow|portfolios?|websites?|wix|stores?|shops?|sites?|android|flutter|ios|apps?|packaging|wireframes?|brochures?|branding|screens?|mockups?|posters?|flyers?|figma|logos?|ui|ux)\b/gi;

const TOKEN_FAMILY_MAP: Array<[RegExp, SpecificProjectType]> = [
  [/^(?:mobile\s+apps?|play\s+store|app\s+store|react\s+native|android|flutter|ios|apps?)$/i, "app"],
  [
    /^(?:web\s+apps?|web\s+sites?|landing\s+pages?|e-commerce|storefronts?|wordpress|shopify|webflow|portfolios?|websites?|wix|stores?|shops?|sites?)$/i,
    "website",
  ],
  [
    /^(?:visiting\s+cards?|packaging|wireframes?|brochures?|branding|screens?|mockups?|posters?|flyers?|figma|logos?|ui|ux)$/i,
    "design",
  ],
];

const PRECEDING_NEGATION_RE = /(?:^|[\s,;.(])(?:no|not|without|skip|exclude|drop)\s+$/i;

export function detectProjectTypes(rawText: string): {
  primary: ProjectType;
  secondary: ProjectType[];
} {
  const scores: Record<SpecificProjectType, number> = {
    website: 0,
    app: 0,
    design: 0,
  };
  const firstMention: Record<SpecificProjectType, number> = {
    website: Number.POSITIVE_INFINITY,
    app: Number.POSITIVE_INFINITY,
    design: Number.POSITIVE_INFINITY,
  };

  PROJECT_TYPE_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = PROJECT_TYPE_TOKEN_RE.exec(rawText)) !== null) {
    const prefix = rawText.slice(Math.max(0, match.index - 16), match.index);
    if (PRECEDING_NEGATION_RE.test(prefix)) {
      continue;
    }
    const token = match[0];
    let family: SpecificProjectType | null = null;
    for (const [re, fam] of TOKEN_FAMILY_MAP) {
      if (re.test(token)) {
        family = fam;
        break;
      }
    }
    if (!family) continue;
    scores[family] += 1;
    if (match.index < firstMention[family]) {
      firstMention[family] = match.index;
    }
  }

  const matched = (["website", "app", "design"] as SpecificProjectType[])
    .filter((fam) => scores[fam] > 0)
    .sort((a, b) => {
      if (scores[b] !== scores[a]) return scores[b] - scores[a];
      return firstMention[a] - firstMention[b];
    });

  if (matched.length === 0) {
    return { primary: "general", secondary: [] };
  }

  return {
    primary: matched[0],
    secondary: matched.slice(1),
  };
}

export function detectProjectType(rawText: string): ProjectType {
  return detectProjectTypes(rawText).primary;
}

const REVISION_FEEDBACK_HINT_RE =
  /\b(?:make\s+it\s+pop|clean\s+up|revision|revise|tweak|feedback\s+on|existing\s+(?:site|page|design|draft|layout)|current\s+(?:site|page|design|draft|layout)|round\s+\d+|thoda\s+aur\s+(?:acha|accha|achha)|looks?\s+too\s+(?:salesy|busy|plain)|you\s+know\s+what\s+I\s+mean)\b/i;

const INTERNAL_TASK_HINT_RE =
  /\b(?:board\s+meeting|vendor\s+report|stakeholders?|exec(?:utive)?\s+(?:team|summary|deck)|internal\s+(?:memo|report|review|deck|task)|quarterly\s+review|q[1-4]\s+report|all[\s-]hands|our\s+manager|my\s+manager|vp\s+of)\b/i;

export function detectWorkflowModeHint(rawText: string): WorkflowMode | null {
  if (!rawText || !rawText.trim()) return null;
  if (INTERNAL_TASK_HINT_RE.test(rawText)) return "internal_task";
  if (REVISION_FEEDBACK_HINT_RE.test(rawText)) return "revision_feedback";
  return null;
}

function slugifySlot(prefix: string, quote: string, fallbackIdx: number): string {
  const slug = quote
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
  return slug ? `${prefix}_${slug}` : `${prefix}_${fallbackIdx}`;
}

const DELIVERABLE_GUARD_START_RE = /^(?:do\s+you|does\s+your|are\s+you|have\s+you)\b/i;
const DELIVERABLE_THIRD_PARTY_RE =
  /\b(?:my\s+(?:cousin|friend|brother|sister|uncle|aunt|partner|competitor|rival)|competitors?|rivals?|someone\s+else|already\s+(?:have|has|had)|currently\s+(?:have|has|using))\b/i;
const DELIVERABLE_PRE_VERB_RE =
  /\b(?:looking\s+(?:for|to)|need(?:ed|s)?|want(?:s|ed)?|would\s+like|'d\s+like|build(?:ing)?|make|making|creat(?:e|ing)|design(?:ing)?|develop(?:ing)?|requir(?:e|ed|es|ing)|launch(?:ing)?|redesign(?:ing)?|revamp(?:ing)?|rebuild(?:ing)?|set\s*up|setting\s+up|add(?:ing)?|plan(?:ning)?\s+to)\b/i;
const DELIVERABLE_POST_VERB_RE =
  /\b(?:chahiye|chahie|banao|banana\s+hai|banwani\s+hai|banwana\s+hai|karwana\s+hai|karwani\s+hai|needed|required)\b/i;
const DELIVERABLE_PRIMARY_NOUN_RE =
  /\b(?:portfolio\s+(?:web\s*site|website|site)|web\s*site|website|mobile\s+app|web\s+app|brand\s+identity|site|portfolio|store|shop|app|brochure|logo|poster|packaging|dashboard|branding|portal|platform|redesign)\b/i;
const DELIVERABLE_SUBPAGE_NOUN_RE =
  /\b(?:(?:landing|careers|sales|product|campaign|event|promo|service|services|pricing|registration)\s+page)\b/i;
const DELIVERABLE_SPECIFIC_PAGE_RE = /\b(?:careers|landing)\s+page\b/i;
const DELIVERABLE_SKIP_PREFIX_RE =
  /^(?:bhaiya|bhai|sir|hi|hello|hey|ek|a|an|the|this|that|these|those|some|my|our|your|their|his|her|we|i|you|they|need|needed|needs|want|wants|wanted|would|like|build|building|make|making|create|creating|design|designing|develop|developing|require|required|requires|looking|for|mujhe|hume|can|could|will|u|please|kindly|modern|clean|sleek|stylish|attractive|nice|good|great|best|premium|luxury|professional|fresh|catchy|minimal|minimalist|simple|basic|complete|full|custom|dedicated|separate|new|internal|to|of|in|on|at|by|from|with|and|or|as|is|are|was|were|be|being|been|has|have|had|do|does|did|get|getting|having|also|plus|just|only|really|very|updating|update|launching|launch|redesigning|redesign|revamping|revamp|rebuilding|rebuild|setting|setup|set|up|plan|planning)$/i;
const DELIVERABLE_LEADING_FILLER_RE =
  /^(?:bhaiya|bhai|sir|hi|hello|hey|ek|a|an|this|that|please|kindly)\b[,\s]*/i;
const DELIVERABLE_TRAIL_STOP_RE =
  /\b(?:and|or|but|with|aur|lekin|par|magar|while|which|that|because|since|launching|launch|starting|due|by|before|after|on|in|to|from|banwani|karwana|chahiye|banao)\b/i;
const DELIVERABLE_PRONOUN_OBJ_RE = /^(?:me|us|you|him|her|them)$/i;

function tightenDeliverableQuote(matched: string): string {
  let tightened = matched.trim();
  while (true) {
    const next = tightened
      .replace(DELIVERABLE_LEADING_FILLER_RE, "")
      .trimStart();
    if (next === tightened || !next) break;
    tightened = next;
  }
  return tightened;
}

function collectDomainPrefixStart(before: string, nounStart: number): number {
  const pageScopeMatch =
    /(?:\b\d+(?:-|\s)?pages?(?:\s+[A-Za-z0-9-]+){0,2}\s+)$/i.exec(before);
  if (pageScopeMatch) {
    return nounStart - pageScopeMatch[0].trimStart().length;
  }

  let cursor = before.length;
  let quoteStart = nounStart;
  for (let count = 0; count < 3; count++) {
    const sub = before.slice(0, cursor);
    const tokenMatch = /([A-Za-z0-9-]+)\s+$/.exec(sub);
    if (!tokenMatch) break;
    const token = tokenMatch[1];
    if (DELIVERABLE_SKIP_PREFIX_RE.test(token) || /^\d+$/.test(token)) {
      break;
    }
    const tokenStartInBefore = sub.length - tokenMatch[0].length;
    if (tokenStartInBefore > 0 && /[,:;\/]/.test(before[tokenStartInBefore - 1])) {
      break;
    }
    quoteStart = nounStart - (before.length - tokenStartInBefore);
    cursor = tokenStartInBefore;
  }
  return quoteStart;
}

const DELIVERABLE_SUBJECT_VERB_RE =
  /\b(?:needs?|requir(?:e|es|ed)|wants?|should\s+have|must\s+have|will\s+(?:have|need|include))\b/i;
const DELIVERABLE_CONTEXT_PREFIX_RE =
  /\b(?:old|existing|current|previous|competitor|rival|reference|sample|already|currently)\b/i;

function extractDeliverableQuote(clause: Clause): string | null {
  if (
    clause.role === "context" ||
    clause.role === "question" ||
    clause.role === "instruction" ||
    clause.role === "exclusion" ||
    clause.isHandoff
  ) {
    return null;
  }
  const clauseText = clause.text;
  const trimmed = clauseText.trim();
  if (
    !trimmed ||
    DELIVERABLE_GUARD_START_RE.test(trimmed) ||
    DELIVERABLE_THIRD_PARTY_RE.test(trimmed)
  ) {
    return null;
  }

  const preVerb = DELIVERABLE_PRE_VERB_RE.exec(clauseText);
  const postVerb = DELIVERABLE_POST_VERB_RE.exec(clauseText);
  if (!preVerb && !postVerb) {
    if (
      clause.role !== "request" ||
      /\b(?:has|have|had)\s+(?:a|an|the)\b/i.test(trimmed)
    ) {
      return null;
    }
  }

  let searchStart = 0;
  let searchEnd = !preVerb && postVerb ? postVerb.index : clauseText.length;
  let nounMatch: RegExpExecArray | null = null;

  // 1. Primary project deliverable noun after a requirement verb (e.g. "Need a salon website with a pricing page")
  if (preVerb) {
    const afterPreStart = preVerb.index + preVerb[0].length;
    const afterPrePrimary = DELIVERABLE_PRIMARY_NOUN_RE.exec(clauseText.slice(afterPreStart));
    if (afterPrePrimary) {
      searchStart = afterPreStart;
      searchEnd = clauseText.length;
      nounMatch = afterPrePrimary;
    }
  }

  // 2. Subject-position primary deliverable noun before a subject verb (e.g. "The salon website needs a pricing page")
  if (!nounMatch && preVerb && DELIVERABLE_SUBJECT_VERB_RE.test(preVerb[0])) {
    const beforePre = clauseText.slice(0, preVerb.index);
    const subjPrimary = DELIVERABLE_PRIMARY_NOUN_RE.exec(beforePre);
    if (subjPrimary && !DELIVERABLE_CONTEXT_PREFIX_RE.test(beforePre.slice(0, subjPrimary.index))) {
      searchStart = 0;
      searchEnd = preVerb.index;
      nounMatch = subjPrimary;
    }
  }

  // 3. Primary deliverable noun in general clause span (e.g. Hinglish post-verb "Salon website chahiye")
  if (!nounMatch && !preVerb) {
    searchStart = 0;
    searchEnd = postVerb ? postVerb.index : clauseText.length;
    nounMatch = DELIVERABLE_PRIMARY_NOUN_RE.exec(clauseText.slice(searchStart, searchEnd));
  }

  // 4. Fallback to sub-page deliverable nouns (e.g. "careers page", "landing page") after preVerb or in clause
  if (!nounMatch && preVerb) {
    const afterPreStart = preVerb.index + preVerb[0].length;
    const afterPreSub = DELIVERABLE_SUBPAGE_NOUN_RE.exec(clauseText.slice(afterPreStart));
    if (afterPreSub) {
      searchStart = afterPreStart;
      searchEnd = clauseText.length;
      nounMatch = afterPreSub;
    }
  }
  if (!nounMatch) {
    searchStart = 0;
    searchEnd = !preVerb && postVerb ? postVerb.index : clauseText.length;
    nounMatch =
      DELIVERABLE_PRIMARY_NOUN_RE.exec(clauseText.slice(searchStart, searchEnd)) ??
      DELIVERABLE_SUBPAGE_NOUN_RE.exec(clauseText.slice(searchStart, searchEnd));
  }
  if (!nounMatch) {
    return null;
  }

  const nounStart = searchStart + nounMatch.index;
  const nounEnd = nounStart + nounMatch[0].length;
  const before = clauseText.slice(searchStart, nounStart);
  const quoteStart = collectDomainPrefixStart(before, nounStart);

  let quoteEnd = nounEnd;
  const after = clauseText.slice(nounEnd);
  const trailMatch = /^(\s+(?:for|of)\s+)([^,.;!?()[\]]+)/i.exec(after);
  if (trailMatch) {
    const prepPart = trailMatch[1];
    let body = trailMatch[2];
    const stopMatch = DELIVERABLE_TRAIL_STOP_RE.exec(body);
    if (stopMatch) {
      body = body.slice(0, stopMatch.index);
    }
    body = body.trimEnd();
    const words = body.trim().split(/\s+/).filter(Boolean);
    if (
      words.length >= 1 &&
      words.length <= 4 &&
      !(words.length === 1 && DELIVERABLE_PRONOUN_OBJ_RE.test(words[0]))
    ) {
      quoteEnd = nounEnd + prepPart.length + body.length;
    }
  }

  const rawSlice = clauseText.slice(quoteStart, quoteEnd).trim();
  const tightened = tightenDeliverableQuote(rawSlice);
  return tightened || null;
}

const PAGES_COUNT_GLOBAL_RE =
  /\b\d+\s*(?:-|\s)?(?:pages?|screens?|sections?|views?|tabs?)\b/gi;

const PAGE_NAMES_RE =
  /\b(?:(?:home|about|contact|menu|gallery|pricing|services|faq|catalog|catalogue|cart|checkout|profile|settings|admin)\s+(?:and\s+)?(?:home|about|contact|menu|gallery|pricing|services|faq|catalog|catalogue|cart|checkout|profile|settings|admin\s+)?pages?|home\s+and\s+menu\s+pages?)\b/i;

const FEATURE_PATTERNS: readonly RegExp[] = [
  /\bonline\s+appointment\s+booking\b/i,
  /\bappointment\s+booking\b/i,
  /\bWhatsApp\s+(?:chat|integration|button|notifications?|alerts?)\b/i,
  /\bonline\s+(?:ordering|booking|checkout|payments?)\b/i,
  /\b(?:sms|email|whatsapp|automated|appointment)\s+reminders?\b/i,
  /\border\s+inquiry\s+form\b/i,
  /\bcontact\s+form\b/i,
  /\b(?:admission|registration|enquiry|inquiry|application)\s+forms?\b/i,
  /\b(?:class\s+)?timetable\b/i,
  /\btrainer\s+profiles?\b/i,
  /\b(?:card|upi|razorpay|stripe)\s+payment(?:s)?\b/i,
  /\b(?:user\s+)?(?:login|signup|authentication|auth)\b/i,
  /\bpush\s+notifications?\b/i,
  /\bsearch\s+(?:and\s+)?filter(?:s|ing)?\b/i,
  /\bloyalty\s+points?\s+module\b/i,
  /\blive\s+inventory\s+sync\b/i,
  /\bdark\s+mode\b/i,
  /\badmin\s+panel\b/i,
  /\banalytics\b/i,
  /\bnewsletter\b/i,
  /\btestimonials?\b/i,
  /\b(?:photo\s+)?gallery\b/i,
];

const FEATURE_COMBINED_GLOBAL_RE = new RegExp(
  FEATURE_PATTERNS.map((re) => `(?:${re.source})`).join("|"),
  "gi"
);

const DEADLINE_HINT_RE =
  /\d|\b(?:asap|quickly|urgently|immediately|jaldi|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i;

const DEADLINE_PRE_CUE_PATTERN =
  "(?:by|before|on|until|till|deadline(?:\\s+is)?|launching(?:\\s+(?:by|on))?|launch(?:\\s+date)?(?:\\s+(?:is|by|on))?|go\\s+live(?:\\s+date)?(?:\\s+(?:is|by|on))?|live(?:\\s+(?:by|on))?|(?:target|delivery|completion|due)(?:\\s+date)?(?:\\s+is)?|within|in)";

const CALENDAR_DATE_PATTERN =
  "(?:\\d{1,2}(?:st|nd|rd|th)?(?:\\s+of)?\\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*(?:,?\\s+\\d{4})?|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?|\\d{1,2}[/-]\\d{1,2}(?:[/-]\\d{2,4})?)";

const DEADLINE_CONCRETE_GLOBAL_RE = new RegExp(
  `(?:\\b${DEADLINE_PRE_CUE_PATTERN}\\s+(?:the\\s+)?(?:${CALENDAR_DATE_PATTERN}|\\d+\\s*(?:[-–]\\s*\\d+\\s*)?(?:days?|weeks?|months?))|~?\\d+\\s*(?:days?|weeks?|months?)\\b|\\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\\b|\\b(?:asap|quickly|urgently|immediately|jaldi)\\b)`,
  "gi"
);

const DEADLINE_CLAUSE_CONTEXT_RE =
  /\b(?:by|before|until|till|deadline|launch(?:ing)?|go\s+live|live|deliver(?:y|ed)?|due|target|completion|complete|finish|ready|ship)\b/i;

const CALENDAR_DATE_ONLY_GLOBAL_RE = new RegExp(`\\b${CALENDAR_DATE_PATTERN}\\b`, "gi");

const VAGUE_FESTIVAL_DEADLINE_RE =
  /\b(?:(?:before|by|after)\s+(?:diwali|holi|eid|christmas|new\s+year|navratri|puja|pongal|onam)|(?:diwali|holi|eid|christmas|new\s+year|navratri|puja|pongal|onam)\s+(?:se\s+pehle|ke\s+pehle|ke\s+baad|tak))\b/i;

const VAGUE_TEMPORAL_DEADLINE_GLOBAL_RE =
  /\b(?:end\s+of\s+(?:the\s+)?(?:month|week)-?ish|[a-z0-9]+-ish|(?:month|week|day|soon|friday|monday|tuesday|wednesday|thursday|saturday|sunday)ish|sometime\s+(?:next\s+)?(?:week|month|soon)|(?:before|by|ahead\s+of)\s+(?:the\s+)?(?:board\s+meeting|team\s+meeting|client\s+meeting|meeting|conference|demo|presentation))\b/gi;

const BUDGET_HINT_RE =
  /[₹$€£]|\b(?:rs|inr|usd|eur|gbp|budget|cost|price|pay|spend)\b/i;

const BUDGET_GLOBAL_RE =
  /(?:\b(?:around|approx(?:imately)?|roughly|lagbhag|kareeb)\s+)?(?:\b(?:budget|cost|price|pay|spend)(?:\s+(?:is|of|cap|at|for|around|approx(?:imately)?|roughly|lagbhag|kareeb|up\s*to|upto|at\s+most|under|below|less\s+than|no\s+more\s+than|max(?:imum)?))?\s+(?:[₹$€£]\s*|Rs\.?\s*|INR\s*|USD\s*|EUR\s*|GBP\s*)?|(?:[₹$€£]|Rs\.?\s*|INR\s*|USD\s*|EUR\s*|GBP\s*))\d+(?:,\d+)*(?:\.\d+)?(?:\s*(?:k|hazaar|hajar|lakh|lakhs|lac|lacs|crore|crores|cr))?(?:\s*(?:[-–]|to\b)\s*(?:[₹$€£]|Rs\.?\s*|INR\s*|USD\s*|EUR\s*|GBP\s*)?\d+(?:,\d+)*(?:\.\d+)?(?:\s*(?:k|hazaar|hajar|lakh|lakhs|lac|lacs|crore|crores|cr))?)?/gi;

const STATIC_ONLY_RE = /\bstatic\b[^.;!?]*\bonly\b/i;

const CONCRETE_DESIGN_RE =
  /\b(?:figma|adobe\s+xd|sketch|canva|illustrator|photoshop|psd|wireframes?|style\s+guide|color\s+palette)\b/i;

const VAGUE_DESIGN_RE =
  /\b(?:modern(?:\s+and\s+clean)?|clean(?:\s+and\s+modern)?|sleek|minimalist|brand\s+guidelines|have\s+a\s+logo|need\s+a\s+logo)\b/i;

const VAGUE_STYLE_FEEDBACK_GLOBAL_RE =
  /\b(?:make\s+it\s+pop|pop|modern(?:\s+and\s+clean)?|clean\s+up|clean(?:\s+and\s+modern)?|sleek|minimalist|fresh|better|elevate|vibe|wow|slick|snappy|eye-catching|classy|polished|vibrant|edgy|jazzy|thoda\s+aur\s+(?:acha|accha|achha)|accha\s+sa|achha\s+sa|acha\s+sa|mast|hatke|badiya|badhiya|solid|jhakaas|jhakas)\b/gi;

const VAGUE_TONE_COPY_GLOBAL_RE =
  /\b(?:punchy|not\s+too\s+salesy|salesy|engaging)\b/gi;

const VAGUE_GENERIC_FEEDBACK_GLOBAL_RE =
  /\b(?:you\s+know\s+what\s+I\s+mean|you\s+know\s+what\s+I\s+want)\b/gi;

const CONTENT_RE =
  /\b(?:copywriting|we\s+will\s+(?:write|provide)\s+(?:the\s+)?(?:copy|text|content)|stock\s+photos?|content\s+is\s+(?:ready|not\s+ready))\b/i;

const PLATFORM_RE =
  /\b(?:wordpress|shopify|webflow|next\.js|react\s+native|react|flutter|woocommerce|wix|squarespace|supabase|firebase)\b/i;

const HOSTING_RE =
  /\b(?:godaddy|cloudflare|vercel|aws|cpanel|hosting|domain\s+setup|ssl|dns)\b/i;

const REVISION_CAP_RE =
  /\b(?:(?:max(?:imum)?|up\s*to|at\s+most|no\s+more\s+than|only|limit(?:ed)?(?:\s+to)?)\s+\d+\s+(?:revision\s+)?(?:rounds?|revisions?|iterations?)(?:\s+of\s+(?:revisions?|changes?))?|\d+\s*(?:[-–]\s*\d+\s*)?(?:rounds?|iterations?)\s+of\s+(?:revisions?|changes?)|\d+\s*(?:[-–]\s*\d+\s*)?(?:revision\s+)?(?:rounds?|revisions?|iterations?))\b/i;

const TERMS_RE =
  /\b(?:revisions?|milestone|advance|deposit|sign-?off|warranty)\b/i;
const UNLIMITED_REVISIONS_GUARD_RE =
  /\b(?:unlimited|endless|infinite)\s+(?:\w+\s+){0,2}revisions?\b/i;

const OBLIGATION_VERB_RE =
  /\b(?:must|need\s+to|needs\s+to|should|has\s+to|have\s+to|required|mandatory)\b/i;

function pushVerified(
  out: VerifiedRequirement[],
  seenKeys: Set<string>,
  rawSource: string,
  proposal: ProposedRequirement,
  clauses: Clause[],
  turnId: number,
  counter: number,
  clauseHint?: Clause
): void {
  const dedupKey = `${proposal.decision}:${proposal.slot_key}:${proposal.proposed_status}`;
  if (seenKeys.has(dedupKey)) return;
  seenKeys.add(dedupKey);

  const verified = verifyRequirement(rawSource, proposal, clauses, turnId, {
    id: `ta_${turnId}_${counter}_${proposal.decision}_${proposal.slot_key}`,
    source: "trackA",
    clauseHint,
  });
  out.push(verified);
}

export function extractTrackARequirements(
  rawSource: string,
  clauses: Clause[],
  turnId: number
): VerifiedRequirement[] {
  const results: VerifiedRequirement[] = [];
  const seenKeys = new Set<string>();
  let seq = 0;

  for (const clause of clauses) {
    if (clause.role === "instruction") {
      continue;
    }
    let matchedCategories = 0;
    const text = clause.text;

    // 1. Exclusions (English + Hinglish negations)
    if (clause.role === "exclusion" || hasNegationCue(text)) {
      matchedCategories++;
      const rationaleSuffix =
        clause.rationaleNotes.length > 0
          ? ` (Note: ${clause.rationaleNotes.join("; ")})`
          : "";
      let emittedFeatureExcl = false;
      FEATURE_COMBINED_GLOBAL_RE.lastIndex = 0;
      let fExclMatch: RegExpExecArray | null;
      while ((fExclMatch = FEATURE_COMBINED_GLOBAL_RE.exec(text)) !== null) {
        emittedFeatureExcl = true;
        pushVerified(
          results,
          seenKeys,
          rawSource,
          {
            decision: "exclusions",
            slot_key: slugifySlot("excl", fExclMatch[0], clause.index),
            proposed_status: "Excluded",
            facet: "requirement",
            summary: `${fExclMatch[0].trim()}${rationaleSuffix}`,
            evidence_quote: fExclMatch[0].trim(),
            contradicts_slot_key: null,
          },
          clauses,
          turnId,
          seq++,
          clause
        );
      }
      if (!emittedFeatureExcl) {
        pushVerified(
          results,
          seenKeys,
          rawSource,
          {
            decision: "exclusions",
            slot_key: slugifySlot("excl", text, clause.index),
            proposed_status: "Excluded",
            facet: "requirement",
            summary: `${text.trim()}${rationaleSuffix}`,
            evidence_quote: text,
            contradicts_slot_key: null,
          },
          clauses,
          turnId,
          seq++,
          clause
        );
      }
      continue;
    }

    // 2. Handoff / Client Responsibility clauses (NEVER confirm deadline here)
    if (clause.isHandoff || isHandoffClause(text)) {
      matchedCategories++;
      pushVerified(
        results,
        seenKeys,
        rawSource,
        {
          decision: "responsibilities",
          slot_key: slugifySlot("handoff", text, clause.index),
          proposed_status: "Confirmed",
          facet: "responsibility",
          summary: text.trim(),
          evidence_quote: text,
          contradicts_slot_key: null,
        },
        clauses,
        turnId,
        seq++
      );
      // Do NOT run deadline extraction on handoff clauses; continue to check other non-deadline signals if any
    }

    // 3. Deliverable
    const delivQuote = extractDeliverableQuote(clause);
    if (delivQuote) {
      matchedCategories++;
      pushVerified(
        results,
        seenKeys,
        rawSource,
        {
          decision: "deliverable",
          slot_key: "primary_deliverable",
          proposed_status: "Confirmed",
          facet: "requirement",
          summary: delivQuote,
          evidence_quote: delivQuote,
          contradicts_slot_key: null,
        },
        clauses,
        turnId,
        seq++,
        clause
      );
    }
    if (
      clause.role === "request" &&
      !clause.isHandoff &&
      !DELIVERABLE_THIRD_PARTY_RE.test(text)
    ) {
      const specPage = DELIVERABLE_SPECIFIC_PAGE_RE.exec(text);
      if (
        specPage &&
        (!delivQuote ||
          !delivQuote.toLowerCase().includes(specPage[0].toLowerCase()))
      ) {
        matchedCategories++;
        pushVerified(
          results,
          seenKeys,
          rawSource,
          {
            decision: "deliverable",
            slot_key: slugifySlot("deliv", specPage[0], clause.index),
            proposed_status: "Confirmed",
            facet: "requirement",
            summary: specPage[0].trim(),
            evidence_quote: specPage[0].trim(),
            contradicts_slot_key: null,
          },
          clauses,
          turnId,
          seq++,
          clause
        );
      }
    }

    const hasDigit = /\d/.test(text);
    // 4. Pages / Scope (capture all occurrences for conflict detection)
    let matchedPagesCount = false;
    if (hasDigit) {
      PAGES_COUNT_GLOBAL_RE.lastIndex = 0;
      let pIdx = 0;
      let pagesMatch: RegExpExecArray | null;
      while ((pagesMatch = PAGES_COUNT_GLOBAL_RE.exec(text)) !== null) {
        matchedPagesCount = true;
        matchedCategories++;
        const baseSlot = slugifySlot("pages", pagesMatch[0], clause.index);
        const slotKey = pIdx === 0 ? baseSlot : `${baseSlot}_${pIdx}`;
        pIdx++;
        pushVerified(
          results,
          seenKeys,
          rawSource,
          {
            decision: "pages_scope",
            slot_key: slotKey,
            proposed_status: "Confirmed",
            facet: "requirement",
            summary: pagesMatch[0].trim(),
            evidence_quote: pagesMatch[0].trim(),
            contradicts_slot_key: null,
          },
          clauses,
          turnId,
          seq++,
          clause
        );
      }
    }
    if (!matchedPagesCount) {
      const pageNamesMatch = PAGE_NAMES_RE.exec(text);
      if (pageNamesMatch) {
        matchedCategories++;
        pushVerified(
          results,
          seenKeys,
          rawSource,
          {
            decision: "pages_scope",
            slot_key: slugifySlot("pages", pageNamesMatch[0], clause.index),
            proposed_status: "Confirmed",
            facet: "requirement",
            summary: pageNamesMatch[0].trim(),
            evidence_quote: pageNamesMatch[0].trim(),
            contradicts_slot_key: null,
          },
          clauses,
          turnId,
          seq++,
          clause
        );
      }
    }

    // 5. Features & static-only constraints
    if (/\bstatic\b/i.test(text)) {
      const staticOnlyMatch = STATIC_ONLY_RE.exec(text);
      if (staticOnlyMatch) {
        matchedCategories++;
        pushVerified(
          results,
          seenKeys,
          rawSource,
          {
            decision: "features",
            slot_key: slugifySlot("feat_static", staticOnlyMatch[0], clause.index),
            proposed_status: "Confirmed",
            facet: "constraint",
            summary: staticOnlyMatch[0].trim(),
            evidence_quote: staticOnlyMatch[0].trim(),
            contradicts_slot_key: null,
          },
          clauses,
          turnId,
          seq++,
          clause
        );
      }
    }
    FEATURE_COMBINED_GLOBAL_RE.lastIndex = 0;
    let fMatch: RegExpExecArray | null;
    while ((fMatch = FEATURE_COMBINED_GLOBAL_RE.exec(text)) !== null) {
      matchedCategories++;
      pushVerified(
        results,
        seenKeys,
        rawSource,
        {
          decision: "features",
          slot_key: slugifySlot("feat", fMatch[0], clause.index),
          proposed_status: "Confirmed",
          facet: "requirement",
          summary: fMatch[0].trim(),
          evidence_quote: fMatch[0].trim(),
          contradicts_slot_key: null,
        },
        clauses,
        turnId,
        seq++,
        clause
      );
    }

    // 6. Deadline (blocked inside handoff clauses; capture all occurrences)
    if (!clause.isHandoff && !isHandoffClause(text)) {
      let matchedConcreteDl = false;
      const matchedDeadlineRanges: Array<{ start: number; end: number }> = [];

      VAGUE_TEMPORAL_DEADLINE_GLOBAL_RE.lastIndex = 0;
      let hedgeDlMatch: RegExpExecArray | null;
      while ((hedgeDlMatch = VAGUE_TEMPORAL_DEADLINE_GLOBAL_RE.exec(text)) !== null) {
        matchedDeadlineRanges.push({
          start: hedgeDlMatch.index,
          end: hedgeDlMatch.index + hedgeDlMatch[0].length,
        });
        matchedCategories++;
        const hasDeadline = seenKeys.has("deadline:target_deadline:Confirmed");
        const slotKey = hasDeadline
          ? `target_deadline_${clause.index}_${seq}`
          : "target_deadline";
        pushVerified(
          results,
          seenKeys,
          rawSource,
          {
            decision: "deadline",
            slot_key: slotKey,
            proposed_status: "Confirmed",
            facet: "constraint",
            summary: hedgeDlMatch[0].trim(),
            evidence_quote: hedgeDlMatch[0].trim(),
            contradicts_slot_key: null,
          },
          clauses,
          turnId,
          seq++,
          clause
        );
      }

      if (DEADLINE_HINT_RE.test(text)) {
        DEADLINE_CONCRETE_GLOBAL_RE.lastIndex = 0;
        let dlMatch: RegExpExecArray | null;
        while ((dlMatch = DEADLINE_CONCRETE_GLOBAL_RE.exec(text)) !== null) {
          const dStart = dlMatch.index;
          const dEnd = dStart + dlMatch[0].length;
          if (matchedDeadlineRanges.some((r) => dStart < r.end && dEnd > r.start)) {
            continue;
          }
          matchedConcreteDl = true;
          matchedCategories++;
          matchedDeadlineRanges.push({ start: dStart, end: dEnd });
          const hasDeadline = seenKeys.has("deadline:target_deadline:Confirmed");
          const slotKey = hasDeadline
            ? `target_deadline_${clause.index}_${seq}`
            : "target_deadline";
          pushVerified(
            results,
            seenKeys,
            rawSource,
            {
              decision: "deadline",
              slot_key: slotKey,
              proposed_status: "Confirmed",
              facet: "constraint",
              summary: dlMatch[0].trim(),
              evidence_quote: dlMatch[0].trim(),
              contradicts_slot_key: null,
            },
            clauses,
            turnId,
            seq++,
            clause
          );
        }

        // Catch standalone or secondary calendar dates in deadline-cued clauses
        // (e.g. "Target: 1 March 2027" or second date in "launching on 12 July 2026 or 29 July 2026")
        if (matchedConcreteDl || DEADLINE_CLAUSE_CONTEXT_RE.test(text)) {
          CALENDAR_DATE_ONLY_GLOBAL_RE.lastIndex = 0;
          let dateMatch: RegExpExecArray | null;
          while ((dateMatch = CALENDAR_DATE_ONLY_GLOBAL_RE.exec(text)) !== null) {
            const dStart = dateMatch.index;
            const dEnd = dStart + dateMatch[0].length;
            const alreadyCovered = matchedDeadlineRanges.some(
              (r) => dStart < r.end && dEnd > r.start
            );
            if (alreadyCovered) continue;
            matchedConcreteDl = true;
            matchedCategories++;
            matchedDeadlineRanges.push({ start: dStart, end: dEnd });
            const hasDeadline = seenKeys.has("deadline:target_deadline:Confirmed");
            const slotKey = hasDeadline
              ? `target_deadline_${clause.index}_${seq}`
              : "target_deadline";
            pushVerified(
              results,
              seenKeys,
              rawSource,
              {
                decision: "deadline",
                slot_key: slotKey,
                proposed_status: "Confirmed",
                facet: "constraint",
                summary: dateMatch[0].trim(),
                evidence_quote: dateMatch[0].trim(),
                contradicts_slot_key: null,
              },
              clauses,
              turnId,
              seq++,
              clause
            );
          }
        }
      }
      if (!matchedConcreteDl) {
        const vagueDlMatch = VAGUE_FESTIVAL_DEADLINE_RE.exec(text);
        if (vagueDlMatch) {
          matchedCategories++;
          const hasDeadline = seenKeys.has("deadline:target_deadline:Confirmed");
          const slotKey = hasDeadline
            ? `target_deadline_${clause.index}_${seq}`
            : "target_deadline";
          pushVerified(
            results,
            seenKeys,
            rawSource,
            {
              decision: "deadline",
              slot_key: slotKey,
              proposed_status: "Confirmed",
              facet: "constraint",
              summary: vagueDlMatch[0].trim(),
              evidence_quote: vagueDlMatch[0].trim(),
              contradicts_slot_key: null,
            },
            clauses,
            turnId,
            seq++,
            clause
          );
        }
      }
    }

    // 7. Budget (capture all occurrences for intra-turn conflict detection)
    if (hasDigit && BUDGET_HINT_RE.test(text)) {
      BUDGET_GLOBAL_RE.lastIndex = 0;
      let budgetMatch: RegExpExecArray | null;
      while ((budgetMatch = BUDGET_GLOBAL_RE.exec(text)) !== null) {
        matchedCategories++;
        if (!hasNonBudgetCurrencyCue(text)) {
          const hasBudget = seenKeys.has("budget:project_budget:Confirmed");
          const slotKey = hasBudget
            ? `project_budget_${clause.index}_${seq}`
            : "project_budget";
          pushVerified(
            results,
            seenKeys,
            rawSource,
            {
              decision: "budget",
              slot_key: slotKey,
              proposed_status: "Confirmed",
              facet: "constraint",
              summary: budgetMatch[0].trim(),
              evidence_quote: budgetMatch[0].trim(),
              contradicts_slot_key: null,
            },
            clauses,
            turnId,
            seq++,
            clause
          );
        }
      }
    }

    // 8. Brand & Design Assets / Tools / Vague design & subjective feedback terms
    const concreteDesignMatch = CONCRETE_DESIGN_RE.exec(text);
    if (concreteDesignMatch) {
      matchedCategories++;
      pushVerified(
        results,
        seenKeys,
        rawSource,
        {
          decision: "assets_design",
          slot_key: slugifySlot("design", concreteDesignMatch[0], clause.index),
          proposed_status: "Confirmed",
          facet: "requirement",
          summary: concreteDesignMatch[0].trim(),
          evidence_quote: concreteDesignMatch[0].trim(),
          contradicts_slot_key: null,
        },
        clauses,
        turnId,
        seq++,
        clause
      );
    }
    let matchedVagueDesign = false;
    VAGUE_STYLE_FEEDBACK_GLOBAL_RE.lastIndex = 0;
    let styleMatch: RegExpExecArray | null;
    while ((styleMatch = VAGUE_STYLE_FEEDBACK_GLOBAL_RE.exec(text)) !== null) {
      const absStart = clause.startChar + styleMatch.index;
      const absEnd = absStart + styleMatch[0].length;
      if (
        !hasUnquantifiedVagueTermInContext(
          rawSource,
          absStart,
          absEnd,
          styleMatch[0]
        )
      ) {
        continue;
      }
      matchedVagueDesign = true;
      matchedCategories++;
      pushVerified(
        results,
        seenKeys,
        rawSource,
        {
          decision: "assets_design",
          slot_key: slugifySlot("design", styleMatch[0], clause.index),
          proposed_status: "Confirmed",
          facet: "requirement",
          summary: styleMatch[0].trim(),
          evidence_quote: styleMatch[0].trim(),
          contradicts_slot_key: null,
        },
        clauses,
        turnId,
        seq++,
        clause
      );
    }
    if (!matchedVagueDesign) {
      const designMatch = VAGUE_DESIGN_RE.exec(text);
      if (designMatch) {
        const absStart = clause.startChar + designMatch.index;
        const absEnd = absStart + designMatch[0].length;
        const isVague = /\b(?:modern|clean|sleek|minimalist)\b/i.test(
          designMatch[0]
        );
        if (
          !isVague ||
          hasUnquantifiedVagueTermInContext(
            rawSource,
            absStart,
            absEnd,
            designMatch[0]
          )
        ) {
          matchedCategories++;
          pushVerified(
            results,
            seenKeys,
            rawSource,
            {
              decision: "assets_design",
              slot_key: slugifySlot("design", designMatch[0], clause.index),
              proposed_status: "Confirmed",
              facet: "requirement",
              summary: designMatch[0].trim(),
              evidence_quote: designMatch[0].trim(),
              contradicts_slot_key: null,
            },
            clauses,
            turnId,
            seq++
          );
        }
      }
    }

    // Vague tone / copy wording -> content (Unclear via verifier)
    VAGUE_TONE_COPY_GLOBAL_RE.lastIndex = 0;
    let toneMatch: RegExpExecArray | null;
    while ((toneMatch = VAGUE_TONE_COPY_GLOBAL_RE.exec(text)) !== null) {
      matchedCategories++;
      pushVerified(
        results,
        seenKeys,
        rawSource,
        {
          decision: "content",
          slot_key: slugifySlot("tone", toneMatch[0], clause.index),
          proposed_status: "Confirmed",
          facet: "requirement",
          summary: toneMatch[0].trim(),
          evidence_quote: toneMatch[0].trim(),
          contradicts_slot_key: null,
        },
        clauses,
        turnId,
        seq++,
        clause
      );
    }

    // Generic ambiguous feedback phrases ("you know what I mean" / "you know what I want")
    VAGUE_GENERIC_FEEDBACK_GLOBAL_RE.lastIndex = 0;
    let genericFbMatch: RegExpExecArray | null;
    while ((genericFbMatch = VAGUE_GENERIC_FEEDBACK_GLOBAL_RE.exec(text)) !== null) {
      matchedCategories++;
      pushVerified(
        results,
        seenKeys,
        rawSource,
        {
          decision: "features",
          slot_key: slugifySlot("feedback", genericFbMatch[0], clause.index),
          proposed_status: "Confirmed",
          facet: "requirement",
          summary: genericFbMatch[0].trim(),
          evidence_quote: genericFbMatch[0].trim(),
          contradicts_slot_key: null,
        },
        clauses,
        turnId,
        seq++,
        clause
      );
    }

    // 9. Content
    const contentMatch = CONTENT_RE.exec(text);
    if (contentMatch) {
      matchedCategories++;
      pushVerified(
        results,
        seenKeys,
        rawSource,
        {
          decision: "content",
          slot_key: "content_ownership",
          proposed_status: "Confirmed",
          facet: "responsibility",
          summary: contentMatch[0].trim(),
          evidence_quote: contentMatch[0].trim(),
          contradicts_slot_key: null,
        },
        clauses,
        turnId,
        seq++
      );
    }

    // 10. Platform / Tech
    const platMatch = PLATFORM_RE.exec(text);
    if (platMatch) {
      matchedCategories++;
      pushVerified(
        results,
        seenKeys,
        rawSource,
        {
          decision: "platform_tech",
          slot_key: slugifySlot("tech", platMatch[0], clause.index),
          proposed_status: "Confirmed",
          facet: "constraint",
          summary: platMatch[0].trim(),
          evidence_quote: platMatch[0].trim(),
          contradicts_slot_key: null,
        },
        clauses,
        turnId,
        seq++
      );
    }

    // 11. Hosting / Deploy
    const hostMatch = HOSTING_RE.exec(text);
    if (hostMatch && !hasNonBudgetCurrencyCue(text)) {
      matchedCategories++;
      pushVerified(
        results,
        seenKeys,
        rawSource,
        {
          decision: "hosting_deploy",
          slot_key: slugifySlot("host", hostMatch[0], clause.index),
          proposed_status: "Confirmed",
          facet: "responsibility",
          summary: hostMatch[0].trim(),
          evidence_quote: hostMatch[0].trim(),
          contradicts_slot_key: null,
        },
        clauses,
        turnId,
        seq++
      );
    }

    // 12. Terms & Acceptance (match specific revision caps before generic terms words)
    const termsMatch = REVISION_CAP_RE.exec(text) ?? TERMS_RE.exec(text);
    if (
      termsMatch &&
      !(
        UNLIMITED_REVISIONS_GUARD_RE.test(text) &&
        /^revisions?$/i.test(termsMatch[0].trim())
      )
    ) {
      matchedCategories++;
      pushVerified(
        results,
        seenKeys,
        rawSource,
        {
          decision: "terms_acceptance",
          slot_key: slugifySlot("terms", termsMatch[0], clause.index),
          proposed_status: "Confirmed",
          facet: "acceptance",
          summary: termsMatch[0].trim(),
          evidence_quote: termsMatch[0].trim(),
          contradicts_slot_key: null,
        },
        clauses,
        turnId,
        seq++,
        clause
      );
    }

    // Fallback bucket: unmapped definite obligation clause -> Needs Review
    if (
      matchedCategories === 0 &&
      clause.role === "request" &&
      OBLIGATION_VERB_RE.test(text)
    ) {
      results.push({
        id: `ta_${turnId}_unmapped_${clause.index}`,
        decision: "features",
        slot_key: `unmapped_clause_${clause.index}`,
        proposed_status: "Confirmed",
        facet: "requirement",
        summary: text.trim(),
        evidence_quote: text,
        contradicts_slot_key: null,
        origin_turn_id: turnId,
        superseded_by_turn: null,
        final_status: "Needs Review",
        source: "trackA",
        verification_status: "verified_exact",
        span: { startChar: clause.startChar, endChar: clause.endChar },
        verifierTrace: ["TRACK_A_UNMAPPED_REQUIREMENT"],
      });
    }
  }

  return results;
}

export function analyzeDeterministic(
  rawSource: string,
  options?: {
    projectType?: ProjectType;
    workflowMode?: WorkflowMode;
    ledgerId?: string;
    turnId?: number;
    maskedSource?: string;
  }
): TrackAResult {
  const turnId = options?.turnId ?? 0;
  const workflowMode = options?.workflowMode;
  const detectedTypes = options?.projectType
    ? { primary: options.projectType, secondary: [] as ProjectType[] }
    : detectProjectTypes(rawSource);
  const projectType = detectedTypes.primary;
  const secondaryTypes = detectedTypes.secondary;
  const clauses = segmentText(rawSource);
  const rawRequirements = extractTrackARequirements(rawSource, clauses, turnId);
  const { requirements, diffActions } = lockIntraTurnConflicts(rawRequirements);

  const ledger: ScopeLedger = {
    id: options?.ledgerId ?? "ledger_local",
    project_type: projectType,
    ...(secondaryTypes.length > 0 ? { secondary_types: secondaryTypes } : {}),
    ...(workflowMode && workflowMode !== "new_project"
      ? { workflow_mode: workflowMode }
      : {}),
    turns: [
      {
        turn_id: turnId,
        raw_source: rawSource,
        masked_source: options?.maskedSource ?? rawSource,
      },
    ],
    requirements,
    diff_actions: diffActions,
  };

  const statuses: Partial<Record<DecisionKey, RequirementStatus>> = {};
  for (const key of [
    "deliverable",
    "pages_scope",
    "features",
    "exclusions",
    "deadline",
    "budget",
    "content",
    "assets_design",
    "responsibilities",
    "platform_tech",
    "hosting_deploy",
    "terms_acceptance",
  ] as const) {
    const forKey = requirements.filter((r) => r.decision === key);
    if (forKey.some((r) => r.final_status === "Conflict Locked")) {
      statuses[key] = "Conflict Locked";
    } else if (forKey.some((r) => r.final_status === "Confirmed")) {
      statuses[key] = "Confirmed";
    } else if (key === "exclusions" && forKey.some((r) => r.final_status === "Excluded")) {
      statuses[key] = "Excluded";
    } else if (forKey.some((r) => r.final_status === "Needs Review")) {
      statuses[key] = "Needs Review";
    } else if (forKey.some((r) => r.final_status === "Unclear")) {
      statuses[key] = "Unclear";
    } else {
      statuses[key] = "Missing";
    }
  }

  const topBlockers = selectTopBlockers(statuses, projectType, {
    max: 7,
    workflowMode,
    rawSource,
  });

  return {
    ledger,
    topBlockers,
    projectType,
    secondaryTypes,
  };
}
