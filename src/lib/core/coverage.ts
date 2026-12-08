import type { ScopeLedger } from "../schemas";
import { spansOverlap } from "./conflicts";
import { segmentText } from "./segmenter";

export interface UncoveredClause {
  turnId: number;
  text: string;
  startChar: number;
  endChar: number;
}

const FILLER_GREETING_RE =
  /^(?:hi|hello|hey|dear|namaste|bhaiya|thanks|thank\s+you|regards|best|cheers|let\s+(?:us|me)\s+know|please\s+let\s+(?:us|me)\s+know|looking\s+forward)\b/i;

/**
 * Finds substantive request clauses in the client's turns that have zero
 * overlapping active requirements in the ScopeLedger.
 * Pure zero-IO and deterministic.
 */
export function findUncoveredClauses(ledger: ScopeLedger): UncoveredClause[] {
  const uncovered: UncoveredClause[] = [];

  for (const turn of ledger.turns) {
    const clauses = segmentText(turn.raw_source);
    const activeTurnReqs = ledger.requirements.filter(
      (r) =>
        r.superseded_by_turn === null &&
        r.origin_turn_id === turn.turn_id &&
        r.span !== null
    );

    for (const clause of clauses) {
      if (clause.role !== "request") continue;
      if (clause.isRationale) continue;
      const trimmed = clause.text.trim();
      if (trimmed.length < 18) continue;

      if (
        trimmed.length < 65 &&
        !/\d/.test(trimmed) &&
        FILLER_GREETING_RE.test(trimmed)
      ) {
        continue;
      }

      const clauseSpan = {
        startChar: clause.startChar,
        endChar: clause.endChar,
      };
      const hasOverlap = activeTurnReqs.some((r) =>
        spansOverlap(r.span, clauseSpan)
      );

      if (!hasOverlap) {
        uncovered.push({
          turnId: turn.turn_id,
          text: clause.text,
          startChar: clause.startChar,
          endChar: clause.endChar,
        });
      }
    }
  }

  return uncovered;
}
