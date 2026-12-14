export type PiiKind = "EMAIL" | "PHONE" | "UPI" | "URL" | "ID" | "NAME";

export interface MaskOptions {
  namesToHide?: readonly string[];
}

export function parseNamesToHide(input: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of input.split(/[,;\n\r]+/)) {
    const clean = part.trim().replace(/\s+/g, " ");
    if (clean.length < 2) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export interface OffsetSegment {
  rawStart: number;
  rawEnd: number;
  maskedStart: number;
  maskedEnd: number;
  isPii: boolean;
  kind?: PiiKind;
  placeholder?: string;
}

export interface MaskResult {
  maskedText: string;
  segments: OffsetSegment[];
  counts: Record<PiiKind, number>;
}

export interface ProjectedSpan {
  startChar: number;
  endChar: number;
  touchesPii: boolean;
}

interface RawMatch {
  start: number;
  end: number;
  kind: PiiKind;
  priority: number;
}

const TRAILING_PUNCT_RE = /[.,;:!?)'"\]]+$/;

function trimUrlEnd(raw: string, start: number, end: number): number {
  let slice = raw.slice(start, end);
  while (slice.length > 0 && TRAILING_PUNCT_RE.test(slice)) {
    const lastChar = slice[slice.length - 1];
    if (lastChar === ")" && (slice.match(/\(/g)?.length ?? 0) >= (slice.match(/\)/g)?.length ?? 0)) {
      break;
    }
    slice = slice.slice(0, -1);
  }
  return start + slice.length;
}

function collectMatches(
  rawText: string,
  namesToHide?: readonly string[]
): RawMatch[] {
  const candidates: RawMatch[] = [];

  // 0. Optional user-specified names to hide (applied on word boundaries, outside emails/URLs)
  if (namesToHide && namesToHide.length > 0) {
    const sortedNames = [...namesToHide]
      .map((n) => n.trim())
      .filter((n) => n.length >= 2)
      .sort((a, b) => b.length - a.length);
    if (sortedNames.length > 0) {
      const pattern = sortedNames.map(escapeRegExp).join("|");
      const nameRe = new RegExp(
        `(?<![A-Za-z0-9_@])(?:${pattern})(?![A-Za-z0-9_@]|\\.[A-Za-z0-9])`,
        "gi"
      );
      for (const m of rawText.matchAll(nameRe)) {
        if (m.index === undefined) continue;
        candidates.push({
          start: m.index,
          end: m.index + m[0].length,
          kind: "NAME",
          priority: 0.5,
        });
      }
    }
  }

  // 1. URLs (explicit http/https or www.)
  const urlRe = /(?:https?:\/\/[^\s<>"']+|www\.[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+(?:\/[^\s<>"']*)?)/gi;
  for (const m of rawText.matchAll(urlRe)) {
    if (m.index === undefined) continue;
    const end = trimUrlEnd(rawText, m.index, m.index + m[0].length);
    if (end > m.index) {
      candidates.push({ start: m.index, end, kind: "URL", priority: 5 });
    }
  }

  // 2. Emails (has @ and domain.tld)
  const emailRe = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
  for (const m of rawText.matchAll(emailRe)) {
    if (m.index === undefined) continue;
    candidates.push({
      start: m.index,
      end: m.index + m[0].length,
      kind: "EMAIL",
      priority: 4,
    });
  }

  // 3. UPI IDs (handle@provider with no dot after @)
  const upiRe = /\b[A-Za-z0-9._-]{2,}@[A-Za-z0-9]{2,}(?![A-Za-z0-9.-]*\.[A-Za-z]{2,})\b/g;
  for (const m of rawText.matchAll(upiRe)) {
    if (m.index === undefined) continue;
    candidates.push({
      start: m.index,
      end: m.index + m[0].length,
      kind: "UPI",
      priority: 3,
    });
  }

  // 4. Phone numbers (international with + or Indian 10-digit mobile or US/intl grouped)
  const phonePatterns = [
    /(?<!\w)\+\d{1,3}(?:[ -]?\(?\d{2,5}\)?){1,4}[ -]?\d{3,5}(?!\d)/g,
    /(?<![\d₹$€£+])(?:(?:0|91)[ -]?)?[6-9]\d{4}[ -]?\d{5}(?!\d)/g,
    /(?<!\d)\(\d{3}\)[ -]?\d{3}[ -]?\d{4}(?!\d)/g,
    /(?<![\d-])\b\d{3}-\d{3}-\d{4}\b(?!-)/g,
  ];
  for (const re of phonePatterns) {
    for (const m of rawText.matchAll(re)) {
      if (m.index === undefined) continue;
      const digits = m[0].replace(/\D/g, "");
      if (digits.length < 7 || digits.length > 15) continue;
      // Avoid matching currency-prefixed numbers
      if (m.index > 0 && /[₹$€£]/.test(rawText[m.index - 1])) continue;
      candidates.push({
        start: m.index,
        end: m.index + m[0].length,
        kind: "PHONE",
        priority: 2,
      });
    }
  }

  // 5. 12-digit ID numbers (Aadhaar-like) & PAN-like IDs
  const idPatterns = [
    /(?<![\d+])\d{4}[ -]\d{4}[ -]\d{4}(?!\d)/g,
    /(?<![\d+])\b\d{12}\b(?!\d)/g,
    /\b[A-Z]{5}[0-9]{4}[A-Z]\b/g,
  ];
  for (const re of idPatterns) {
    for (const m of rawText.matchAll(re)) {
      if (m.index === undefined) continue;
      candidates.push({
        start: m.index,
        end: m.index + m[0].length,
        kind: "ID",
        priority: 1,
      });
    }
  }

  // Sort by start ascending, then priority descending, then length descending
  candidates.sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start;
    if (a.priority !== b.priority) return b.priority - a.priority;
    return b.end - b.start - (a.end - a.start);
  });

  // Greedily keep non-overlapping matches
  const accepted: RawMatch[] = [];
  let cursor = 0;
  for (const c of candidates) {
    if (c.start >= cursor) {
      accepted.push(c);
      cursor = c.end;
    }
  }
  return accepted;
}

/**
 * Masks PII in rawText using sequential placeholders ([EMAIL_1], [PHONE_1], etc.)
 * and emits a contiguous UTF-16 offset map for lossless projection back to rawText.
 */
export function maskWithOffsetMap(
  rawText: string,
  options?: MaskOptions
): MaskResult {
  const counts: Record<PiiKind, number> = {
    EMAIL: 0,
    PHONE: 0,
    UPI: 0,
    URL: 0,
    ID: 0,
    NAME: 0,
  };

  if (rawText.length === 0) {
    return { maskedText: "", segments: [], counts };
  }

  const matches = collectMatches(rawText, options?.namesToHide);
  const segments: OffsetSegment[] = [];
  let maskedText = "";
  let rawCursor = 0;
  let maskedCursor = 0;

  for (const match of matches) {
    if (match.start > rawCursor) {
      const plain = rawText.slice(rawCursor, match.start);
      segments.push({
        rawStart: rawCursor,
        rawEnd: match.start,
        maskedStart: maskedCursor,
        maskedEnd: maskedCursor + plain.length,
        isPii: false,
      });
      maskedText += plain;
      maskedCursor += plain.length;
    }

    counts[match.kind] += 1;
    const placeholder = `[${match.kind}_${counts[match.kind]}]`;
    segments.push({
      rawStart: match.start,
      rawEnd: match.end,
      maskedStart: maskedCursor,
      maskedEnd: maskedCursor + placeholder.length,
      isPii: true,
      kind: match.kind,
      placeholder,
    });
    maskedText += placeholder;
    maskedCursor += placeholder.length;
    rawCursor = match.end;
  }

  if (rawCursor < rawText.length) {
    const tail = rawText.slice(rawCursor);
    segments.push({
      rawStart: rawCursor,
      rawEnd: rawText.length,
      maskedStart: maskedCursor,
      maskedEnd: maskedCursor + tail.length,
      isPii: false,
    });
    maskedText += tail;
  }

  return { maskedText, segments, counts };
}

/**
 * Projects a UTF-16 span [mStart, mEnd) in maskedText back onto exact rawText offsets.
 */
export function projectMaskedSpanToRaw(
  segments: OffsetSegment[],
  mStart: number,
  mEnd: number
): ProjectedSpan {
  if (segments.length === 0) {
    return { startChar: 0, endChar: 0, touchesPii: false };
  }

  const maxMasked = segments[segments.length - 1].maskedEnd;
  const clampedStart = Math.max(0, Math.min(mStart, maxMasked));
  const clampedEnd = Math.max(clampedStart, Math.min(mEnd, maxMasked));

  if (clampedStart === clampedEnd) {
    const seg =
      segments.find(
        (s) => clampedStart >= s.maskedStart && clampedStart <= s.maskedEnd
      ) ?? segments[segments.length - 1];
    if (seg.isPii) {
      const atBoundary =
        clampedStart === seg.maskedStart || clampedStart === seg.maskedEnd;
      const offset =
        clampedStart === seg.maskedEnd ? seg.rawEnd : seg.rawStart;
      return { startChar: offset, endChar: offset, touchesPii: !atBoundary };
    }
    const offset = seg.rawStart + (clampedStart - seg.maskedStart);
    return { startChar: offset, endChar: offset, touchesPii: false };
  }

  const overlapping = segments.filter(
    (s) => s.maskedEnd > clampedStart && s.maskedStart < clampedEnd
  );

  if (overlapping.length === 0) {
    return { startChar: 0, endChar: 0, touchesPii: false };
  }

  const first = overlapping[0];
  const last = overlapping[overlapping.length - 1];
  const touchesPii = overlapping.some((s) => s.isPii);

  const startChar = first.isPii
    ? first.rawStart
    : first.rawStart + (clampedStart - first.maskedStart);

  const endChar = last.isPii
    ? last.rawEnd
    : last.rawStart + (clampedEnd - last.maskedStart);

  return { startChar, endChar, touchesPii };
}
