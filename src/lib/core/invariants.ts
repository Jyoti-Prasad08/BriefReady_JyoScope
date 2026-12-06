import type { ScopeLedger, UserDraft } from "../schemas";
import { alignTokensWithOffsets, canonicalizeNumbers } from "./aligner";

export class SafetyInvariantError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SafetyInvariantError";
  }
}

const TBC_TEXT = "To be confirmed";

/**
 * Asserts runtime safety invariants on a ScopeLedger (and optional UserDraft):
 * (a) Every Confirmed or Excluded item has a valid exact rawSource slice in its origin turn.
 * (b) Zero unverified items have final_status Confirmed; Hard Digit Lock holds on Confirmed summaries.
 * (c) Zero Missing items carry spans.
 * (d) If UserDraft is supplied, zero non-edited TBC/Conflict Locked fields have non-TBC auto values,
 *     and every populated auto brief field traces back to active Confirmed/Excluded IDs.
 */
export function assertSafetyInvariants(
  ledger: ScopeLedger,
  draft?: UserDraft
): void {
  const turnMap = new Map(ledger.turns.map((t) => [t.turn_id, t.raw_source]));
  const reqById = new Map(ledger.requirements.map((r) => [r.id, r]));

  for (const req of ledger.requirements) {
    if (req.final_status === "Missing") {
      if (req.span !== null) {
        throw new SafetyInvariantError(
          `Invariant violation: Missing requirement "${req.id}" must not carry a span.`
        );
      }
      continue;
    }

    if (req.final_status === "Confirmed") {
      if (
        req.verification_status !== "verified_exact" &&
        req.verification_status !== "verified_normalized"
      ) {
        throw new SafetyInvariantError(
          `Invariant violation: Unverified requirement "${req.id}" (${req.verification_status}) cannot be Confirmed.`
        );
      }
    }

    if (req.final_status === "Confirmed" || req.final_status === "Excluded") {
      if (!req.span) {
        throw new SafetyInvariantError(
          `Invariant violation: ${req.final_status} requirement "${req.id}" lacks a span.`
        );
      }

      const rawSource = turnMap.get(req.origin_turn_id);
      if (rawSource === undefined) {
        throw new SafetyInvariantError(
          `Invariant violation: Requirement "${req.id}" references missing turn ${req.origin_turn_id}.`
        );
      }

      const { startChar, endChar } = req.span;
      if (
        startChar < 0 ||
        endChar <= startChar ||
        endChar > rawSource.length
      ) {
        throw new SafetyInvariantError(
          `Invariant violation: Requirement "${req.id}" has out-of-bounds span [${startChar}, ${endChar}).`
        );
      }

      const rawSlice = rawSource.slice(startChar, endChar);
      if (!rawSlice.trim()) {
        throw new SafetyInvariantError(
          `Invariant violation: Requirement "${req.id}" has empty rawSource slice.`
        );
      }

      if (req.evidence_quote) {
        const align = alignTokensWithOffsets(rawSlice, req.evidence_quote);
        if (!align.matched) {
          throw new SafetyInvariantError(
            `Invariant violation: Requirement "${req.id}" rawSource slice "${rawSlice}" does not match evidence_quote "${req.evidence_quote}".`
          );
        }
      }

      if (req.final_status === "Confirmed") {
        const sliceNums = canonicalizeNumbers(rawSlice);
        for (const n of canonicalizeNumbers(req.summary)) {
          if (!sliceNums.has(n)) {
            throw new SafetyInvariantError(
              `Invariant violation: Confirmed requirement "${req.id}" summary contains ungrounded number "${n}".`
            );
          }
        }
      }
    }
  }

  if (draft) {
    for (const [decision, field] of Object.entries(draft.fields)) {
      if (!field) continue;
      if (field.edited) continue;

      if (
        field.status === "Missing" ||
        field.status === "Unclear" ||
        field.status === "Needs Review" ||
        field.status === "Conflict Locked"
      ) {
        if (field.value !== TBC_TEXT) {
          throw new SafetyInvariantError(
            `Invariant violation: ${field.status} brief field "${decision}" has non-TBC auto value "${field.value}".`
          );
        }
        continue;
      }

      if (field.value !== TBC_TEXT) {
        if (field.source_requirement_ids.length === 0) {
          throw new SafetyInvariantError(
            `Invariant violation: Populated brief field "${decision}" lacks source_requirement_ids.`
          );
        }
        for (const srcId of field.source_requirement_ids) {
          const srcReq = reqById.get(srcId);
          if (
            !srcReq ||
            srcReq.superseded_by_turn !== null ||
            srcReq.final_status !== field.status
          ) {
            throw new SafetyInvariantError(
              `Invariant violation: Brief field "${decision}" references invalid or non-${field.status} requirement "${srcId}".`
            );
          }
        }
      }
    }
  }
}
