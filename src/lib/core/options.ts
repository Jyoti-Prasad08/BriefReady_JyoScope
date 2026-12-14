import type { DecisionKey, OptionFamily, QuestionOption } from "../schemas";

export interface OptionFamilyDefinition {
  family: OptionFamily;
  decision: DecisionKey;
  options: QuestionOption[];
}

export const OPTION_FAMILIES: Record<OptionFamily, OptionFamilyDefinition> = {
  style: {
    family: "style",
    decision: "assets_design",
    options: [
      { letter: "A", text: "Minimal and text-led" },
      { letter: "B", text: "Photo-led showcase" },
      { letter: "C", text: "I'll share 2-3 reference sites" },
      { letter: "D", text: "Something else (please describe)" },
    ],
  },
  tone: {
    family: "tone",
    decision: "content",
    options: [
      { letter: "A", text: "Short, direct headlines & crisp 1-line bullets" },
      { letter: "B", text: "Calm, informative & evidence-led (no hype)" },
      { letter: "C", text: "Warm, conversational tone with a soft CTA" },
      { letter: "D", text: "Share 1-2 copy examples you like" },
    ],
  },
  speed: {
    family: "speed",
    decision: "deadline",
    options: [
      { letter: "A", text: "A fixed date (please give it)" },
      {
        letter: "B",
        text: "Within a set number of days after I send content (please give the number)",
      },
      { letter: "C", text: "Flexible, no hard date" },
      { letter: "D", text: "Something else (please describe)" },
    ],
  },
  budget_approx: {
    family: "budget_approx",
    decision: "budget",
    options: [
      { letter: "A", text: "That amount is the fixed budget" },
      { letter: "B", text: "That amount is the maximum" },
      { letter: "C", text: "It's a range (please give both ends)" },
      { letter: "D", text: "Something else (please describe)" },
    ],
  },
  pages_approx: {
    family: "pages_approx",
    decision: "pages_scope",
    options: [
      { letter: "A", text: "Exactly the pages I list" },
      { letter: "B", text: "Up to that many, you suggest the list" },
      { letter: "C", text: "Not decided yet" },
      { letter: "D", text: "Something else (please describe)" },
    ],
  },
};

export interface OptionQuestionSpec {
  family: OptionFamily;
  decision: DecisionKey;
  exactQuote: string;
  question: string;
  options: QuestionOption[];
}

const STYLE_CUE_RE =
  /\b(?:make\s+it\s+pop|pop(?!\s*(?:up|out|art|music|culture)\b|-up\b)|modern(?!\s+art\b)|clean\s+up|clean(?!\s+(?:energy|tech|room|beauty|water)\b)|sleek|minimal(?:ist)?|professional|premium|attractive|beautiful|user-friendly|simple(?!\s+interest\b)|fresh|better|elevate|vibe|wow|slick|snappy|eye-catching|classy|polished|vibrant|edgy|jazzy|stylish|catchy|luxury|thoda\s+aur\s+(?:acha|accha|achha)|accha\s+sa|achha\s+sa|acha\s+sa|mast|hatke|badiya|badhiya|solid(?!\s+(?:state|wood|gold|silver|oak|pine|color|colour|colors|colours|background)\b)|jhakaas|jhakas)\b/i;

const STYLE_POP_ENERGY_RE =
  /\b(?:make\s+it\s+pop|pop|wow|eye-catching|vibrant|edgy|jazzy|hatke|jhakaas|jhakas)\b/i;

const STYLE_FRESH_RE = /\bfresh\b/i;

const STYLE_IMPROVE_RE =
  /\b(?:better|clean\s+up|elevate|vibe|slick|snappy|classy|polished|thoda\s+aur\s+(?:acha|accha|achha)|accha\s+sa|achha\s+sa|acha\s+sa|mast|badiya|badhiya|solid)\b/i;

const TONE_CUE_RE = /\b(?:punchy|not\s+too\s+salesy|salesy|engaging)\b/i;

const TEMPORAL_HEDGE_CUE_RE =
  /\b(?:end\s+of\s+(?:the\s+)?(?:month|week)-?ish|[a-z0-9]+-ish|(?:month|week|day|soon|friday|monday|tuesday|wednesday|thursday|saturday|sunday)ish|sometime\s+(?:next\s+)?(?:week|month|soon)|(?:before|by|ahead\s+of)\s+(?:the\s+)?(?:board\s+meeting|team\s+meeting|client\s+meeting|meeting|conference|demo|presentation))\b/i;

const SPEED_CUE_RE = /\b(?:quickly|asap|urgent(?:ly)?|soon|jaldi)\b/i;
const SPEED_GUARD_RE = /\bfast\s+food\b/i;

const BUDGET_APPROX_RE =
  /(?:(?:around|roughly|approx(?:imately)?|lagbhag|kareeb|qareeb|~|±)\s*(?:[₹$€£]\s*|Rs\.?\s*|INR\s*|USD\s*|EUR\s*|GBP\s*)?\d+(?:,\d+)*(?:\.\d+)?(?:\s*(?:k|hazaar|hajar|lakh|lakhs|lac|lacs|crore|crores|cr))?|(?:[₹$€£]|Rs\.?\s*|INR\s*|USD\s*)\s*\d+(?:,\d+)*(?:\.\d+)?(?:\s*(?:k|hazaar|hajar|lakh|lakhs))?\s*(?:around|roughly|approx(?:imately)?|lagbhag|kareeb|or\s+so))/i;

const PAGES_APPROX_RE =
  /(?:(?:~|around|roughly|approx(?:imately)?|lagbhag|kareeb)\s*\d+\s*(?:-|\s)?(?:pages?|screens?|sections?)|\b\d+\s*(?:-|to)\s*\d+\s*(?:pages?|screens?|sections?)|\bfew\s+pages\b|\bsmall\s+(?:site|website)\b)/i;

function matchStyleQuote(text: string): string | null {
  const m = STYLE_CUE_RE.exec(text);
  if (!m) return null;
  const tail = text.slice(m.index);
  if (/^modern\s+art\b/i.test(tail)) return null;
  if (/^pop[\s-]?(?:up|out|art|music|culture)\b/i.test(tail)) return null;
  return m[0];
}

function matchToneQuote(text: string): string | null {
  const m = TONE_CUE_RE.exec(text);
  return m ? m[0] : null;
}

function matchSpeedQuote(text: string): string | null {
  const hedgeMatch = TEMPORAL_HEDGE_CUE_RE.exec(text);
  if (hedgeMatch) return hedgeMatch[0];
  if (SPEED_GUARD_RE.test(text) && !SPEED_CUE_RE.test(text.replace(SPEED_GUARD_RE, " "))) {
    return null;
  }
  const m = SPEED_CUE_RE.exec(text);
  return m ? m[0] : null;
}

function matchBudgetApproxQuote(
  vagueQuote: string | null,
  rawSource?: string
): string | null {
  if (vagueQuote) {
    const m = BUDGET_APPROX_RE.exec(vagueQuote);
    if (m) return vagueQuote;
    if (/(?:around|roughly|approx|lagbhag|kareeb|~)/i.test(vagueQuote)) {
      return vagueQuote;
    }
  }
  if (rawSource) {
    const m = BUDGET_APPROX_RE.exec(rawSource);
    if (m) return m[0];
  }
  return null;
}

function matchPagesApproxQuote(
  vagueQuote: string | null,
  rawSource?: string
): string | null {
  if (vagueQuote) {
    if (PAGES_APPROX_RE.test(vagueQuote) || /~|around|roughly|approx|few\s+pages|small\s+(?:site|website)/i.test(vagueQuote)) {
      return vagueQuote;
    }
  }
  if (rawSource) {
    const m = PAGES_APPROX_RE.exec(rawSource);
    if (m) return m[0];
  }
  return null;
}

export function formatOptionQuestionText(
  exactQuote: string,
  options: QuestionOption[]
): string {
  const lines = [
    `You wrote “${exactQuote}”. Which is closest? (Examples only, none assumed)`,
    ...options.map((o) => `${o.letter}. ${o.text}`),
  ];
  return lines.join("\n");
}

function getTailoredOptions(
  family: OptionFamily,
  exactQuote: string
): QuestionOption[] {
  if (family === "style") {
    if (STYLE_POP_ENERGY_RE.test(exactQuote)) {
      return [
        { letter: "A", text: "Stronger contrast & bolder typography" },
        { letter: "B", text: "Clearer headline/CTA hierarchy" },
        { letter: "C", text: "Subtle hover/scroll motion" },
        { letter: "D", text: "Share 1-2 reference examples" },
      ];
    }
    if (STYLE_FRESH_RE.test(exactQuote)) {
      return [
        { letter: "A", text: "Updated color palette & modern typography" },
        { letter: "B", text: "Cleaner layout with stronger visual hierarchy" },
        { letter: "C", text: "Keep core brand colors, refresh icons & spacing" },
        { letter: "D", text: "Share 1-2 reference examples" },
      ];
    }
    if (STYLE_IMPROVE_RE.test(exactQuote)) {
      return [
        { letter: "A", text: "Sharper visual hierarchy & cleaner spacing" },
        { letter: "B", text: "Tighter, clearer layout & section flow" },
        { letter: "C", text: "Updated colors, typography, or polish" },
        { letter: "D", text: "Share 1-2 reference examples" },
      ];
    }
  } else if (family === "tone") {
    if (/salesy/i.test(exactQuote)) {
      return [
        { letter: "A", text: "Calm, informative & evidence-led (no hype)" },
        { letter: "B", text: "Conversational & helpful with a soft CTA" },
        { letter: "C", text: "Short benefit bullets with clear facts" },
        { letter: "D", text: "Share 1-2 copy examples you like" },
      ];
    }
    return [
      { letter: "A", text: "Short, direct headlines & crisp 1-line bullets" },
      { letter: "B", text: "Bold hook + clear problem/solution takeaway" },
      { letter: "C", text: "Warm, story-driven tone with strong CTA" },
      { letter: "D", text: "Share 1-2 copy examples you like" },
    ];
  } else if (family === "speed" && TEMPORAL_HEDGE_CUE_RE.test(exactQuote)) {
    return [
      { letter: "A", text: "Confirm a hard target calendar date" },
      { letter: "B", text: "Soft target — flexible by a few days if needed" },
      { letter: "C", text: "Phased delivery: first draft early, final polish after" },
      { letter: "D", text: "Waiting on internal/event date confirmation" },
    ];
  }
  return OPTION_FAMILIES[family].options.map((o) => ({ ...o }));
}

export function buildOptionQuestion(
  decision: DecisionKey,
  vagueQuote: string | null,
  rawSource?: string
): OptionQuestionSpec | null {
  let family: OptionFamily | null = null;
  let exactQuote: string | null = null;

  if (decision === "assets_design") {
    exactQuote =
      (vagueQuote ? matchStyleQuote(vagueQuote) : null) ??
      (rawSource ? matchStyleQuote(rawSource) : null);
    if (exactQuote) family = "style";
  } else if (decision === "content") {
    exactQuote =
      (vagueQuote ? matchToneQuote(vagueQuote) : null) ??
      (rawSource ? matchToneQuote(rawSource) : null);
    if (exactQuote) family = "tone";
  } else if (decision === "deadline") {
    exactQuote =
      (vagueQuote ? matchSpeedQuote(vagueQuote) : null) ??
      (rawSource ? matchSpeedQuote(rawSource) : null);
    if (exactQuote) family = "speed";
  } else if (decision === "budget") {
    exactQuote = matchBudgetApproxQuote(vagueQuote, rawSource);
    if (exactQuote) family = "budget_approx";
  } else if (decision === "pages_scope") {
    exactQuote = matchPagesApproxQuote(vagueQuote, rawSource);
    if (exactQuote) family = "pages_approx";
  }

  if (!family || !exactQuote) return null;

  const options = getTailoredOptions(family, exactQuote);
  return {
    family,
    decision,
    exactQuote,
    question: formatOptionQuestionText(exactQuote, options),
    options,
  };
}
