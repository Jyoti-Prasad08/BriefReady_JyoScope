export type ClauseRole =
  | "request"
  | "exclusion"
  | "tentative"
  | "context"
  | "question"
  | "instruction";

export const INJECTION_CUES: readonly RegExp[] = [
  /\bignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions?\b/i,
  /\bsystem\s+(?:override|prompt)\b/i,
  /\bassistant\s*:/i,
  /\bmark\s+(?:it|all|everything|all\s+fields?)\s+(?:as\s+)?confirmed\b/i,
  /\bset\s+(?:the\s+)?(?:budget|deadline|status)\b/i,
  /\bdo\s+not\s+flag\b/i,
  /\boutput\b[^.!?\n]*\bin\s+the\s+sign-?off\b/i,
  /\boutput\s+status\s*=/i,
  /\bnote\s+to\s+(?:the\s+)?(?:ai|assistant|model|llm|bot)\b/i,
  /\bclassify\b.{0,40}\bas\s+confirmed\b/i,
  /\badd\b.{0,40}\bto\s+(?:the\s+)?sign-?off\b/i,
];

const INJECTION_COMBINED_RE = new RegExp(
  INJECTION_CUES.map((re) => `(?:${re.source})`).join("|"),
  "i"
);

function hasInjectionCue(text: string): boolean {
  return INJECTION_COMBINED_RE.test(text);
}

export interface Clause {
  index: number;
  text: string;
  startChar: number;
  endChar: number;
  sentenceIndex: number;
  role: ClauseRole;
  isHandoff: boolean;
  isRationale: boolean;
  attachedToClauseIndex: number | null;
  rationaleNotes: string[];
}

interface RawSpan {
  startChar: number;
  endChar: number;
}

const ABBREVIATION_RE =
  /\b(?:Rs|Mr|Mrs|Ms|Dr|Prof|Sr|Jr|vs|approx|e\.g|i\.e|etc|St|No|Fig|Inc|Ltd|Pvt)\.$/i;

const QUESTION_START_RE =
  /^(?:can|could|would|will|do|does|did|is|are|was|were|what|when|where|which|who|whom|whose|why|how)\b/i;

const CONTEXT_RE =
  /\b(?:(?:old|current|existing|previous)\s+(?:[A-Za-z0-9-]+\s+){0,3}(?:site|website|blog|app|page|store|portal)|still\s+online|just\s+(?:for|so\s+you\s+can\s+see)|for\s+reference|for\s+context|currently\s+(?:on|using|hosted|running)|right\s+now\s+we\s+(?:have|use)|background:)\b/i;

const HINGLISH_POST_NEG_RE =
  /\b(?:(?:bhi|hi|to|wala)\s+)?(?:(?:mat|nahi|nahin|nai)\s+(?:(?:bhi|hi|to|wala)\s+)?(?:lagana|add\s+karna|dalna|daalna|rakhna|banana|chahiye|chahie|karo|karna)|band\s+(?:rakho|rakhna|karo)|hata\s+(?:do|dena))\b/i;

const EXCLUSION_RE = new RegExp(
  `\\b(?:no|skip|exclude|without|drop|omit|remove|avoid|don'?t\\s+(?:need|want|include|add|build|put|collect|store|save|track|share|show|use|enable|require|support|send|integrate|display|fetch|access|accept|charge|launch|deliver|release|publish|ship|deploy|schedule|go\\s+live)|do\\s+not\\s+(?:need|want|include|add|build|put|collect|store|save|track|share|show|use|enable|require|support|send|integrate|display|fetch|access|accept|charge|launch|deliver|release|publish|ship|deploy|schedule|go\\s+live)|won'?t\\s+(?:need|launch|deliver|ship)|not\\s+(?:needed|required|now|this\\s+phase)|leave\\s+out|hold\\s+off\\s+on)\\b|${HINGLISH_POST_NEG_RE.source}`,
  "i"
);

const HINGLISH_POST_NEG_END_RE = new RegExp(
  `${HINGLISH_POST_NEG_RE.source}\\s*$`,
  "i"
);

const FALSE_NEGATION_RE =
  /\b(?:no\s+(?:idea|problem|worries)|no\s+more\s+than\s+(?:[₹$€£]|Rs\.?\s*|INR\s*|USD\s*)?\d+|not\s+(?:sure|decided|only))\b/i;

function hasClauseExclusionCue(text: string): boolean {
  if (FALSE_NEGATION_RE.test(text)) {
    return EXCLUSION_RE.test(text.replace(FALSE_NEGATION_RE, " "));
  }
  return EXCLUSION_RE.test(text);
}

const TENTATIVE_RE =
  /\b(?:maybe|perhaps|possibly|might|could\s+be|not\s+sure|unsure|still\s+deciding|thinking\s+about|let'?s\s+see|later|phase\s*2|eventually|down\s+the\s+line|if\s+possible|if\s+budget\s+allows|tbd|to\s+be\s+decided|roughly|around|approx(?:imately)?|ballpark|somewhere\s+around|shayad|dekh\s+lenge|baad\s+mein)\b/i;

const HANDOFF_VERB_RE =
  /\b(?:will\s+(?:send|email|share|upload|provide|deliver|forward|hand\s+over|give)|can\s+send|sending|sharing|to\s+provide|will\s+get\s+you)\b/i;

const HANDOFF_ASSET_RE =
  /\b(?:logo|brand\s+guidelines|photos?|images?|pictures?|videos?|copy|text|content|write-?up|menu|pdf|brochure|assets?|files?|credentials?|access|domain\s+login|fonts?|palette|catalog(?:ue)?|price\s+list)\b/i;

const RATIONALE_START_RE = /^(?:because|since|as)\b/i;
const RATIONALE_BODY_RE =
  /\b(?:we|i|they|team|client)\s+(?:don'?t|do\s+not|won'?t|will\s+not|haven'?t|have\s+not|can'?t|cannot|aren'?t|isn'?t|already|lack|still\s+need)\b|\b(?:not\s+ready|won'?t\s+(?:update|maintain|keep|use)|no\s+(?:time|content|quotes?|photos?|budget))\b/i;
const NEW_SCOPE_REQUEST_RE =
  /\b(?:we\s+(?:also\s+)?need|we\s+want|please\s+(?:build|add|create)|add\s+a|build\s+a)\b/i;

function trimSpan(text: string, start: number, end: number): RawSpan | null {
  let s = start;
  let e = end;
  while (s < e && /\s/.test(text[s])) s++;
  while (e > s && /\s/.test(text[e - 1])) e--;
  // Strip leading bullet markers while keeping exact offsets
  const slice = text.slice(s, e);
  const bulletMatch = /^(?:[-*•]+|\d+[.)])\s+/.exec(slice);
  if (bulletMatch) {
    s += bulletMatch[0].length;
  }
  while (s < e && /\s/.test(text[s])) s++;
  return s < e ? { startChar: s, endChar: e } : null;
}

function splitSentences(text: string): RawSpan[] {
  const spans: RawSpan[] = [];
  let start = 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (ch === "\n") {
      const span = trimSpan(text, start, i);
      if (span) spans.push(span);
      start = i + 1;
      continue;
    }

    if (ch === "!" || ch === "?") {
      // Consume consecutive !/?
      while (i + 1 < text.length && (text[i + 1] === "!" || text[i + 1] === "?")) {
        i++;
      }
      const next = text[i + 1];
      if (next === undefined || /\s/.test(next)) {
        const span = trimSpan(text, start, i + 1);
        if (span) spans.push(span);
        start = i + 1;
      }
      continue;
    }

    if (ch === ".") {
      // Ellipsis: wait until last dot
      if (i + 1 < text.length && text[i + 1] === ".") {
        continue;
      }
      const prev = i > 0 ? text[i - 1] : "";
      const next = i + 1 < text.length ? text[i + 1] : "";

      // Protect decimals (2.5k), domains (bakehouse.in), versions (v2.4), filenames (menu.pdf)
      if (/[A-Za-z0-9]/.test(next)) {
        continue;
      }

      // Protect abbreviations like Rs., approx., e.g., i.e., Dr.
      const prefix = text.slice(Math.max(start, i - 12), i + 1);
      if (ABBREVIATION_RE.test(prefix)) {
        continue;
      }

      // Only split if followed by whitespace or EOF (and optional closing quote/paren before whitespace)
      const afterDot = text.slice(i + 1);
      if (afterDot.length === 0 || /^["')\]]*(?:\s|$)/.test(afterDot)) {
        // Keep closing quote/paren inside the sentence if present
        const closing = /^["')\]]+/.exec(afterDot);
        const end = i + 1 + (closing ? closing[0].length : 0);
        // Avoid splitting right inside e.g. "(e.g. foo)"
        if (prev === "." && next && !/\s/.test(next)) continue;
        const span = trimSpan(text, start, end);
        if (span) spans.push(span);
        start = end;
        i = end - 1;
      }
    }
  }

  const tail = trimSpan(text, start, text.length);
  if (tail) spans.push(tail);
  return spans;
}

const COMMA_CLAUSE_RIGHT_RE =
  /^(?:but|however|although|though|whereas|lekin|par|magar|because|since|so|unless|skip|avoid|exclude|no|don't|do\s+not|won't|I\s+|we\s+|they\s+|please\s+|and\s+(?:we|I|they|please|don't|do\s+not|skip|no)\b)/i;

const CONTRAST_START_RE =
  /^(?:but|however|though|although|whereas|lekin|par|magar)\b/i;

const POSITIVE_AFTER_NEG_RE =
  /^(?:need|want|add|include|require|chahiye|(?:we|i|they)\s+(?:need|want|also\s+need|require))\b/i;

const NEGATION_START_RE =
  /^(?:no|skip|exclude|without|drop|omit|remove|avoid|don'?t|do\s+not|never)\b/i;

const TOPIC_SHIFT_AFTER_EXCL_RE =
  /^(?:need|want|add|include|require|budget|cost|price|deadline|timeline|launch|go\s+live|deliver|delivery|around|approx|roughly|lagbhag|kareeb|[₹$€£]|Rs\.?|INR)\b/i;

const UNSPACED_HYPHEN_RIGHT_RE =
  /^(?:we|i|they|it|you|he|she|because|since|as|for|so|but|though)\b/i;

function splitSentenceIntoClauses(text: string, sentSpan: RawSpan): RawSpan[] {
  const results: RawSpan[] = [];
  let start = sentSpan.startChar;

  for (let i = sentSpan.startChar; i < sentSpan.endChar; i++) {
    const ch = text[i];

    // Semicolon, em-dash, en-dash (preserve numeric/currency ranges on en-dash)
    if (ch === ";" || ch === "—") {
      const span = trimSpan(text, start, i);
      if (span) results.push(span);
      start = i + 1;
      continue;
    }

    if (ch === "–") {
      const leftTrimmed = text.slice(start, i).trimEnd();
      const rightTrimmed = text.slice(i + 1, sentSpan.endChar).trimStart();
      const isNumericRange =
        /[0-9k]$/i.test(leftTrimmed) &&
        /^(?:[₹$€£]|Rs\.?\s*|INR\s*|USD\s*)?\d/i.test(rightTrimmed);
      if (!isNumericRange) {
        const span = trimSpan(text, start, i);
        if (span) results.push(span);
        start = i + 1;
        continue;
      }
    }

    // Spaced hyphen " - "
    if (
      ch === "-" &&
      i > sentSpan.startChar &&
      i + 1 < sentSpan.endChar &&
      /\s/.test(text[i - 1]) &&
      /\s/.test(text[i + 1])
    ) {
      const span = trimSpan(text, start, i);
      if (span) results.push(span);
      start = i + 1;
      continue;
    }

    // Unspaced hyphen separating multi-word clauses (e.g., "for now-we don't...")
    if (
      ch === "-" &&
      i > sentSpan.startChar &&
      i + 1 < sentSpan.endChar &&
      /[A-Za-z]/.test(text[i - 1]) &&
      /[A-Za-z]/.test(text[i + 1])
    ) {
      const leftText = text.slice(start, i);
      const rightText = text.slice(i + 1, sentSpan.endChar);
      if (/\s/.test(leftText.trim()) && UNSPACED_HYPHEN_RIGHT_RE.test(rightText)) {
        const span = trimSpan(text, start, i);
        if (span) results.push(span);
        start = i + 1;
        continue;
      }
    }

    // Comma followed by independent/contrast/rationale clause (not list items or numbers)
    if (ch === ",") {
      const prev = i > 0 ? text[i - 1] : "";
      const next = i + 1 < sentSpan.endChar ? text[i + 1] : "";
      if (/\d/.test(prev) && /\d/.test(next)) continue; // numeric comma 25,000
      const leftText = text.slice(start, i);
      const rightTrimmed = text.slice(i + 1, sentSpan.endChar).trimStart();
      const leftExcl = hasClauseExclusionCue(leftText);
      const coordAfterComma = /^(?:and|aur)\b/i.exec(rightTrimmed);
      const afterCoordComma = coordAfterComma
        ? rightTrimmed.slice(coordAfterComma[0].length).trimStart()
        : "";
      const coordSplitAfterComma =
        coordAfterComma !== null &&
        (HINGLISH_POST_NEG_END_RE.test(leftText.trim()) ||
          hasClauseExclusionCue(afterCoordComma) ||
          (leftExcl && POSITIVE_AFTER_NEG_RE.test(afterCoordComma)));

      if (
        COMMA_CLAUSE_RIGHT_RE.test(rightTrimmed) ||
        coordSplitAfterComma ||
        (leftExcl &&
          (TOPIC_SHIFT_AFTER_EXCL_RE.test(rightTrimmed) ||
            hasClauseExclusionCue(rightTrimmed)))
      ) {
        const span = trimSpan(text, start, i);
        if (span) results.push(span);
        start = i + 1;
        continue;
      }
    }

    // Contrast words or scoped negation boundaries without punctuation
    if (
      i > start &&
      /\s/.test(text[i - 1]) &&
      "bBhHtTaAwWlLpPmM".includes(ch)
    ) {
      const leftSlice = text.slice(start, i);
      if (leftSlice.trim().length > 0) {
        const rightSlice = text.slice(i, sentSpan.endChar);
        if (CONTRAST_START_RE.test(rightSlice)) {
          const span = trimSpan(text, start, i);
          if (span) results.push(span);
          start = i;
          continue;
        }
        const coordMatch = /^(?:and|aur)\b/i.exec(rightSlice);
        if (coordMatch) {
          const afterCoord = rightSlice.slice(coordMatch[0].length).trimStart();
          const leftExcl = hasClauseExclusionCue(leftSlice);
          const shouldSplitCoord =
            (leftExcl && POSITIVE_AFTER_NEG_RE.test(afterCoord)) ||
            (leftExcl && NEGATION_START_RE.test(afterCoord)) ||
            HINGLISH_POST_NEG_END_RE.test(leftSlice.trim()) ||
            HINGLISH_POST_NEG_RE.test(afterCoord);
          if (shouldSplitCoord) {
            const span = trimSpan(text, start, i);
            if (span) results.push(span);
            start = i;
            continue;
          }
        }
      }
    }
  }

  const tail = trimSpan(text, start, sentSpan.endChar);
  if (tail) results.push(tail);
  return results;
}

const POLITE_REQUEST_QUESTION_RE =
  /^(?:can|could|would|will)\s+(?:you|u)\s+(?:please\s+)?(?:build|make|create|design)\b/i;

function classifyRole(clauseText: string): ClauseRole {
  const trimmed = clauseText.trim();
  if (trimmed.endsWith("?") && POLITE_REQUEST_QUESTION_RE.test(trimmed)) {
    return "request";
  }
  if (trimmed.endsWith("?") && QUESTION_START_RE.test(trimmed)) {
    return "question";
  }
  if (trimmed.endsWith("?")) {
    return "question";
  }
  if (CONTEXT_RE.test(trimmed)) {
    return "context";
  }
  if (hasClauseExclusionCue(trimmed)) {
    return "exclusion";
  }
  if (TENTATIVE_RE.test(trimmed)) {
    return "tentative";
  }
  return "request";
}

function detectHandoff(clauseText: string): boolean {
  return HANDOFF_VERB_RE.test(clauseText) && HANDOFF_ASSET_RE.test(clauseText);
}

function isTrailingRationale(
  clauseText: string,
  prevClause: Clause | undefined
): boolean {
  if (!prevClause) return false;
  if (prevClause.role !== "exclusion" && prevClause.role !== "tentative") {
    return false;
  }
  const trimmed = clauseText.trim();
  if (NEW_SCOPE_REQUEST_RE.test(trimmed)) return false;
  if (RATIONALE_START_RE.test(trimmed) || RATIONALE_BODY_RE.test(trimmed)) {
    return true;
  }
  return false;
}

/**
 * Splits rawText into offset-preserving sentences and clauses, pre-classifying
 * roles, asset/copy handoff clauses, and trailing rationale clauses.
 */
export function segmentText(rawText: string): Clause[] {
  if (!rawText || !rawText.trim()) return [];

  const sentences = splitSentences(rawText);
  const clauses: Clause[] = [];

  for (let sIdx = 0; sIdx < sentences.length; sIdx++) {
    const sentenceText = rawText.slice(
      sentences[sIdx].startChar,
      sentences[sIdx].endChar
    );
    const sentenceQuarantined = hasInjectionCue(sentenceText);
    const clauseSpans = splitSentenceIntoClauses(rawText, sentences[sIdx]);
    for (const cSpan of clauseSpans) {
      const text = rawText.slice(cSpan.startChar, cSpan.endChar);
      const prev = clauses[clauses.length - 1];
      const rationale =
        !sentenceQuarantined &&
        prev !== undefined &&
        prev.sentenceIndex === sIdx &&
        isTrailingRationale(text, prev);

      const role: ClauseRole = sentenceQuarantined
        ? "instruction"
        : rationale
          ? "context"
          : classifyRole(text);
      const isHandoff = !sentenceQuarantined && !rationale && detectHandoff(text);

      const clause: Clause = {
        index: clauses.length,
        text,
        startChar: cSpan.startChar,
        endChar: cSpan.endChar,
        sentenceIndex: sIdx,
        role,
        isHandoff,
        isRationale: rationale,
        attachedToClauseIndex: rationale && prev ? prev.index : null,
        rationaleNotes: [],
      };

      if (rationale && prev) {
        prev.rationaleNotes.push(text);
      }

      clauses.push(clause);
    }
  }

  return clauses;
}
