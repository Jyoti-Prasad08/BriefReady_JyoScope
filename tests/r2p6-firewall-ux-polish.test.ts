import { describe, expect, it } from "vitest";
import {
  alignTokensWithOffsets,
  findAllAlignments,
  splitsSurrogate,
} from "../src/lib/core/aligner";
import { explainTrace } from "../src/lib/core/explainTrace";
import { verifyTrackBProposals } from "../src/lib/core/merge";
import { maskWithOffsetMap } from "../src/lib/core/privacy";
import { segmentText } from "../src/lib/core/segmenter";
import type {
  DecisionKey,
  ProposedRequirement,
  VerifiedRequirement,
} from "../src/lib/schemas";

function runTrackB(
  raw: string,
  proposals: Array<{
    decision: DecisionKey;
    slot_key: string;
    summary: string;
    evidence_quote: string;
    proposed_status?: "Confirmed" | "Excluded" | "Unclear";
  }>
): VerifiedRequirement[] {
  const mask = maskWithOffsetMap(raw);
  const clauses = segmentText(raw);
  const props: ProposedRequirement[] = proposals.map((p) => ({
    decision: p.decision,
    slot_key: p.slot_key,
    proposed_status: p.proposed_status ?? "Confirmed",
    facet: "requirement",
    summary: p.summary,
    evidence_quote: p.evidence_quote,
    contradicts_slot_key: null,
  }));
  return verifyTrackBProposals(
    raw,
    mask.maskedText,
    mask.segments,
    props,
    clauses,
    0
  );
}

describe("2P6 — Firewall & UX Hardening", () => {
  it("1. splitsSurrogate rejects mid-emoji UTF-16 slice and aligns accurately after emojis", () => {
    const raw = "🚀🎉 Need online booking 🙏 budget ₹30,000.";
    // "🚀" occupies UTF-16 indices [0, 2)
    expect(splitsSurrogate(raw, 1, 2)).toBe(true);
    expect(splitsSurrogate(raw, 0, 1)).toBe(true);
    expect(splitsSurrogate(raw, 0, 2)).toBe(false);

    const bookingAlign = alignTokensWithOffsets(raw, "online booking");
    expect(bookingAlign.matched).toBe(true);
    if (bookingAlign.matched) {
      expect(raw.slice(bookingAlign.startChar, bookingAlign.endChar)).toBe(
        "online booking"
      );
      expect(splitsSurrogate(raw, bookingAlign.startChar, bookingAlign.endChar)).toBe(
        false
      );
    }

    const budgetAlign = alignTokensWithOffsets(raw, "₹30,000");
    expect(budgetAlign.matched).toBe(true);
    if (budgetAlign.matched) {
      expect(raw.slice(budgetAlign.startChar, budgetAlign.endChar)).toBe(
        "₹30,000"
      );
    }
  });

  it("2. repeated-quote opposite polarity downgrades to Needs Review with AMBIGUOUS_REPEATED_QUOTE_POLARITY", () => {
    const raw = "Add user login. Do not include user login.";
    const allMatches = findAllAlignments(raw, "user login");
    expect(allMatches).toHaveLength(2);

    const confirmedAttempt = runTrackB(raw, [
      {
        decision: "features",
        slot_key: "user_login",
        summary: "user login",
        evidence_quote: "user login",
        proposed_status: "Confirmed",
      },
    ]);
    expect(confirmedAttempt[0].final_status).toBe("Needs Review");
    expect(confirmedAttempt[0].verifierTrace).toContain(
      "AMBIGUOUS_REPEATED_QUOTE_POLARITY"
    );

    const excludedAttempt = runTrackB(raw, [
      {
        decision: "features",
        slot_key: "user_login",
        summary: "user login",
        evidence_quote: "user login",
        proposed_status: "Excluded",
      },
    ]);
    expect(excludedAttempt[0].final_status).toBe("Needs Review");
    expect(excludedAttempt[0].verifierTrace).toContain(
      "AMBIGUOUS_REPEATED_QUOTE_POLARITY"
    );
  });

  it("3. full-clause negation preservation flips clipped quote to Excluded and preserves Do not in evidence_quote", () => {
    const raw = "Do not collect location or contacts.";
    const verified = runTrackB(raw, [
      {
        decision: "features",
        slot_key: "contacts",
        summary: "or contacts",
        evidence_quote: "or contacts",
        proposed_status: "Confirmed",
      },
    ]);

    expect(verified[0].final_status).toBe("Excluded");
    expect(verified[0].verifierTrace).toContain("CLAUSE_NEGATION_FLIP_EXCLUDED");
    expect(verified[0].evidence_quote).toMatch(/do not/i);
    expect(verified[0].span).not.toBeNull();
    if (verified[0].span) {
      expect(
        raw.slice(verified[0].span.startChar, verified[0].span.endChar)
      ).toBe(verified[0].evidence_quote);
    }
  });

  it("4. ±20-char vague false-positive filter spares literal domain nouns while catching standalone vague terms", () => {
    const fastFoodRaw = "Build a fast food ordering website.";
    const fastFood = runTrackB(fastFoodRaw, [
      {
        decision: "deliverable",
        slot_key: "deliverable",
        summary: "fast food ordering website",
        evidence_quote: "fast food ordering website",
      },
    ]);
    expect(fastFood[0].final_status).toBe("Confirmed");
    expect(fastFood[0].verifierTrace).not.toContain("DOWNGRADE_VAGUE_TERM_GUARD");

    const modernArtRaw = "Create a modern art portfolio website.";
    const modernArt = runTrackB(modernArtRaw, [
      {
        decision: "deliverable",
        slot_key: "deliverable",
        summary: "modern art portfolio website",
        evidence_quote: "modern art portfolio website",
      },
    ]);
    expect(modernArt[0].final_status).toBe("Confirmed");
    expect(modernArt[0].verifierTrace).not.toContain("DOWNGRADE_VAGUE_TERM_GUARD");

    const vagueRaw = "Create a modern website.";
    const vague = runTrackB(vagueRaw, [
      {
        decision: "deliverable",
        slot_key: "deliverable",
        summary: "modern website",
        evidence_quote: "modern website",
      },
    ]);
    expect(vague[0].final_status).toBe("Unclear");
    expect(vague[0].verifierTrace).toContain("DOWNGRADE_VAGUE_TERM_GUARD");
  });

  it("5. quantity truncation downgrades clipped figures preceded by around, ~, or leading number-hyphen out of Confirmed", () => {
    const aroundRaw = "Project budget is around ₹25,000.";
    const aroundRes = runTrackB(aroundRaw, [
      {
        decision: "budget",
        slot_key: "budget",
        summary: "₹25,000",
        evidence_quote: "₹25,000",
      },
    ]);
    expect(aroundRes[0].final_status).not.toBe("Confirmed");

    const tildeRaw = "Budget is ~₹25,000.";
    const tildeRes = runTrackB(tildeRaw, [
      {
        decision: "budget",
        slot_key: "budget",
        summary: "₹25,000",
        evidence_quote: "₹25,000",
      },
    ]);
    expect(tildeRes[0].final_status).not.toBe("Confirmed");

    const hyphenRaw = "Need 5-pages website.";
    const hyphenRes = runTrackB(hyphenRaw, [
      {
        decision: "pages_scope",
        slot_key: "pages_scope",
        summary: "pages",
        evidence_quote: "pages",
      },
    ]);
    expect(hyphenRes[0].final_status).toBe("Unclear");
    expect(hyphenRes[0].verifierTrace).toContain("DOWNGRADE_TRUNCATED_QUANTITY");
  });

  it("6. explainTrace returns plain English <= 140 chars with zero UPPER_SNAKE tokens for new trace codes", () => {
    const upperSnakeRe = /\b[A-Z]{2,}(?:_[A-Z0-9]+)+\b/;
    for (const code of [
      "AMBIGUOUS_REPEATED_QUOTE_POLARITY",
      "DOWNGRADE_TRUNCATED_QUANTITY",
    ]) {
      const msg = explainTrace(code, "user login");
      expect(msg.length).toBeGreaterThan(0);
      expect(msg.length).toBeLessThanOrEqual(140);
      expect(upperSnakeRe.test(msg)).toBe(false);
    }
  });
});
