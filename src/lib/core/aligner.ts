export interface Token {
  raw: string;
  normalized: string;
  startChar: number;
  endChar: number;
  isNumeric: boolean;
  isCurrency: boolean;
}

export type AlignmentResult =
  | {
      matched: true;
      startChar: number;
      endChar: number;
      span: { startChar: number; endChar: number };
      method: "verified_exact" | "verified_normalized";
    }
  | {
      matched: false;
      reason: string;
      span: null;
    };

const PLACEHOLDER_RE = /\[(?:EMAIL|PHONE|UPI|URL|ID)_\d+\]/g;
const CURRENCY_NUMBER_RE =
  /(?:[₹$€£]|Rs\.?\s*|INR\s*|USD\s*|EUR\s*|GBP\s*)?(\d+(?:,\d+)*(?:\.\d+)?)(?:(?:st|nd|rd|th)\b|\s*(k|hazaar|hazar|lakh|lakhs|lac|lacs|crore|crores|cr)\b)?\b/gi;

const MULTIPLIERS: Record<string, number> = {
  k: 1_000,
  hazaar: 1_000,
  hazar: 1_000,
  lakh: 100_000,
  lakhs: 100_000,
  lac: 100_000,
  lacs: 100_000,
  crore: 10_000_000,
  crores: 10_000_000,
  cr: 10_000_000,
};

function formatCanonicalNumber(value: number): string {
  const rounded = Number(value.toFixed(6));
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

/**
 * Extracts and canonicalizes all numbers in text into a Set of exact numeric strings.
 * Normalizes currency prefixes, commas, k, lakh/lakhs, and crore/cr.
 * Ignores PII placeholder indices like [PHONE_1].
 */
export function canonicalizeNumbers(text: string): Set<string> {
  const result = new Set<string>();
  if (!text) return result;

  const cleaned = text.replace(PLACEHOLDER_RE, (m) => " ".repeat(m.length));

  for (const m of cleaned.matchAll(CURRENCY_NUMBER_RE)) {
    const numStr = m[1].replace(/,/g, "");
    const base = Number(numStr);
    if (!Number.isFinite(base)) continue;
    const unit = (m[2] ?? "").toLowerCase();
    const mult = unit ? MULTIPLIERS[unit] ?? 1 : 1;
    result.add(formatCanonicalNumber(base * mult));
  }

  return result;
}

const TOKEN_RE =
  /[₹$€£]|\d+(?:,\d+)*(?:\.\d+)?(?:(?:st|nd|rd|th)\b|\s*(?:k|hazaar|hazar|lakh|lakhs|lac|lacs|crore|crores|cr)\b)?\b|[A-Za-z]+(?:'[A-Za-z]+)?/gi;

function normalizeToken(raw: string): {
  normalized: string;
  isNumeric: boolean;
  isCurrency: boolean;
} {
  if (/^[₹$€£]$/.test(raw)) {
    return { normalized: raw, isNumeric: false, isCurrency: true };
  }

  const numMatch =
    /^(\d+(?:,\d+)*(?:\.\d+)?)(?:(?:st|nd|rd|th)|\s*(k|hazaar|hazar|lakh|lakhs|lac|lacs|crore|crores|cr))?$/i.exec(
      raw
    );
  if (numMatch) {
    const base = Number(numMatch[1].replace(/,/g, ""));
    const unit = (numMatch[2] ?? "").toLowerCase();
    const mult = unit ? MULTIPLIERS[unit] ?? 1 : 1;
    return {
      normalized: formatCanonicalNumber(base * mult),
      isNumeric: true,
      isCurrency: false,
    };
  }

  return {
    normalized: raw.toLowerCase(),
    isNumeric: false,
    isCurrency: false,
  };
}

/**
 * Tokenizes text into word, currency, and numeric tokens with exact UTF-16 offsets.
 */
export function tokenizeWithOffsets(text: string): Token[] {
  const tokens: Token[] = [];
  if (!text) return tokens;

  for (const m of text.matchAll(TOKEN_RE)) {
    if (m.index === undefined) continue;
    const raw = m[0];
    const info = normalizeToken(raw);
    tokens.push({
      raw,
      normalized: info.normalized,
      startChar: m.index,
      endChar: m.index + raw.length,
      isNumeric: info.isNumeric,
      isCurrency: info.isCurrency,
    });
  }

  return tokens;
}

function hasValidBoundary(raw: string, start: number, end: number): boolean {
  if (splitsSurrogate(raw, start, end)) {
    return false;
  }
  const first = raw[start] ?? "";
  const last = raw[end - 1] ?? "";
  const before = start > 0 ? raw[start - 1] : "";
  const after = end < raw.length ? raw[end] : "";

  if (/[A-Za-z0-9]/.test(first) && /[A-Za-z0-9]/.test(before)) {
    return false;
  }
  if (/[A-Za-z0-9]/.test(last) && /[A-Za-z0-9]/.test(after)) {
    return false;
  }
  // Prevent partial number match across comma or decimal point (e.g. "5,000" inside "25,000" or ".5" inside "2.5")
  if (/\d/.test(first) && (before === "," || before === ".") && start >= 2 && /\d/.test(raw[start - 2])) {
    return false;
  }
  if (/\d/.test(last) && (after === "," || after === ".") && end + 1 < raw.length && /\d/.test(raw[end + 1])) {
    return false;
  }
  return true;
}

/**
 * Returns true if start or end slices in the middle of a UTF-16 surrogate pair.
 */
export function splitsSurrogate(text: string, start: number, end: number): boolean {
  const isSplitAt = (idx: number): boolean => {
    if (idx <= 0 || idx >= text.length) return false;
    const prev = text.charCodeAt(idx - 1);
    const curr = text.charCodeAt(idx);
    return prev >= 0xd800 && prev <= 0xdbff && curr >= 0xdc00 && curr <= 0xdfff;
  };
  return isSplitAt(start) || isSplitAt(end);
}

/**
 * Aligns an evidence quote against raw text on strict word/token boundaries.
 * Never performs bare character-substring matching and enforces Hard Digit Lock.
 */
export function alignTokensWithOffsets(
  raw: string,
  quote: string
): AlignmentResult {
  const trimmedQuote = quote.trim();
  if (!trimmedQuote) {
    return { matched: false, reason: "EMPTY_QUOTE", span: null };
  }

  // Pass 1: Exact match with strict word & numeric boundaries
  let searchFrom = 0;
  while (searchFrom <= raw.length - trimmedQuote.length) {
    const idx = raw.indexOf(trimmedQuote, searchFrom);
    if (idx === -1) break;
    const end = idx + trimmedQuote.length;
    if (hasValidBoundary(raw, idx, end)) {
      return {
        matched: true,
        startChar: idx,
        endChar: end,
        span: { startChar: idx, endChar: end },
        method: "verified_exact",
      };
    }
    searchFrom = idx + 1;
  }

  // Pass 2: Normalized token-sequence alignment with Hard Digit Lock
  const rawTokens = tokenizeWithOffsets(raw);
  const quoteTokens = tokenizeWithOffsets(trimmedQuote);

  if (quoteTokens.length === 0) {
    return { matched: false, reason: "NO_TOKENS", span: null };
  }

  for (let i = 0; i <= rawTokens.length - quoteTokens.length; i++) {
    let allMatch = true;
    for (let j = 0; j < quoteTokens.length; j++) {
      const rt = rawTokens[i + j];
      const qt = quoteTokens[j];
      if (rt.isNumeric !== qt.isNumeric || rt.isCurrency !== qt.isCurrency) {
        allMatch = false;
        break;
      }
      if (rt.normalized !== qt.normalized) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) {
      const startChar = rawTokens[i].startChar;
      const endChar = rawTokens[i + quoteTokens.length - 1].endChar;
      if (splitsSurrogate(raw, startChar, endChar)) {
        continue;
      }
      return {
        matched: true,
        startChar,
        endChar,
        span: { startChar, endChar },
        method: "verified_normalized",
      };
    }
  }

  return { matched: false, reason: "TOKEN_MISMATCH", span: null };
}

/**
 * Finds all non-overlapping occurrences of quote in raw using strict boundaries
 * and normalized token alignment with surrogate-pair safety.
 */
export function findAllAlignments(
  raw: string,
  quote: string
): Array<{ startChar: number; endChar: number; method: "verified_exact" | "verified_normalized" }> {
  const trimmedQuote = quote.trim();
  if (!trimmedQuote) return [];

  const matches: Array<{
    startChar: number;
    endChar: number;
    method: "verified_exact" | "verified_normalized";
  }> = [];

  // Pass 1: Non-overlapping exact matches with strict word/numeric/surrogate boundaries
  let searchFrom = 0;
  while (searchFrom <= raw.length - trimmedQuote.length) {
    const idx = raw.indexOf(trimmedQuote, searchFrom);
    if (idx === -1) break;
    const end = idx + trimmedQuote.length;
    if (hasValidBoundary(raw, idx, end)) {
      matches.push({ startChar: idx, endChar: end, method: "verified_exact" });
      searchFrom = end;
    } else {
      searchFrom = idx + 1;
    }
  }

  // Pass 2: Non-overlapping normalized token matches not overlapping Pass 1 matches
  const rawTokens = tokenizeWithOffsets(raw);
  const quoteTokens = tokenizeWithOffsets(trimmedQuote);
  if (quoteTokens.length > 0) {
    for (let i = 0; i <= rawTokens.length - quoteTokens.length; i++) {
      let allMatch = true;
      for (let j = 0; j < quoteTokens.length; j++) {
        const rt = rawTokens[i + j];
        const qt = quoteTokens[j];
        if (rt.isNumeric !== qt.isNumeric || rt.isCurrency !== qt.isCurrency) {
          allMatch = false;
          break;
        }
        if (rt.normalized !== qt.normalized) {
          allMatch = false;
          break;
        }
      }
      if (!allMatch) continue;
      const startChar = rawTokens[i].startChar;
      const endChar = rawTokens[i + quoteTokens.length - 1].endChar;
      if (splitsSurrogate(raw, startChar, endChar)) continue;
      const overlaps = matches.some(
        (m) => m.endChar > startChar && m.startChar < endChar
      );
      if (!overlaps) {
        matches.push({ startChar, endChar, method: "verified_normalized" });
        i += quoteTokens.length - 1;
      }
    }
  }

  matches.sort((a, b) => a.startChar - b.startChar);
  return matches;
}
