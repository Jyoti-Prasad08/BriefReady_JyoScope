export interface AudioTranscriptSegment {
  text: string;
  startSec: number;
  endSec: number;
}

export interface ImageBoundingBox {
  ymin: number;
  xmin: number;
  ymax: number;
  xmax: number;
}

export interface ImageRegion {
  text: string;
  box: ImageBoundingBox;
}

function normalizeMatchText(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

function tokenOverlapScore(quote: string, candidate: string): number {
  const qTokens = normalizeMatchText(quote)
    .split(/[^a-z0-9₹$€£]+/)
    .filter((t) => t.length >= 2);
  if (qTokens.length === 0) return 0;
  const cNorm = normalizeMatchText(candidate);
  let hits = 0;
  for (const tok of qTokens) {
    if (cNorm.includes(tok)) hits += 1;
  }
  return hits / qTokens.length;
}

export function matchAudioAnchor(
  quote: string | null | undefined,
  segments: readonly AudioTranscriptSegment[]
): AudioTranscriptSegment | null {
  if (!quote || !quote.trim() || segments.length === 0) return null;
  const qNorm = normalizeMatchText(quote);
  if (!qNorm) return null;

  for (const seg of segments) {
    const sNorm = normalizeMatchText(seg.text);
    if (!sNorm) continue;
    if (sNorm.includes(qNorm) || qNorm.includes(sNorm)) {
      return seg;
    }
  }

  let best: AudioTranscriptSegment | null = null;
  let bestScore = 0;
  for (const seg of segments) {
    const score = tokenOverlapScore(quote, seg.text);
    if (score >= 0.6 && score > bestScore) {
      bestScore = score;
      best = seg;
    }
  }
  return best;
}

export function matchImageAnchor(
  quote: string | null | undefined,
  regions: readonly ImageRegion[]
): ImageRegion | null {
  if (!quote || !quote.trim() || regions.length === 0) return null;
  const qNorm = normalizeMatchText(quote);
  if (!qNorm) return null;

  for (const region of regions) {
    const rNorm = normalizeMatchText(region.text);
    if (!rNorm) continue;
    if (rNorm.includes(qNorm) || qNorm.includes(rNorm)) {
      return region;
    }
  }

  let best: ImageRegion | null = null;
  let bestScore = 0;
  for (const region of regions) {
    const score = tokenOverlapScore(quote, region.text);
    if (score >= 0.6 && score > bestScore) {
      bestScore = score;
      best = region;
    }
  }
  return best;
}

export function formatTimestampSeconds(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${mins}:${String(rem).padStart(2, "0")}`;
}
