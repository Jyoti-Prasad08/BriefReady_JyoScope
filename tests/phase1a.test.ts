import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  DecisionKeySchema,
  DiffActionSchema,
  GeminiExtractionSchema,
  ProposedRequirementSchema,
  RequirementStatusSchema,
  ScopeLedgerSchema,
  UserDraftSchema,
  VerifiedRequirementSchema,
} from "../src/lib/schemas";
import { maskWithOffsetMap, projectMaskedSpanToRaw } from "../src/lib/core/privacy";
import { segmentText } from "../src/lib/core/segmenter";
import {
  alignTokensWithOffsets,
  canonicalizeNumbers,
  tokenizeWithOffsets,
} from "../src/lib/core/aligner";

describe("Phase 1A: Zod v4 Schemas", () => {
  it("1. DecisionKeySchema contains the exact 12 decisions", () => {
    expect(DecisionKeySchema.options).toEqual([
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
    ]);
  });

  it("2. RequirementStatusSchema contains the exact 6 statuses", () => {
    expect(RequirementStatusSchema.options).toEqual([
      "Confirmed",
      "Excluded",
      "Unclear",
      "Needs Review",
      "Conflict Locked",
      "Missing",
    ]);
    expect(RequirementStatusSchema.safeParse("Pending").success).toBe(false);
  });

  it("3. ProposedRequirementSchema & GeminiExtractionSchema are flat and compatible with z.toJSONSchema()", () => {
    const validProposal = ProposedRequirementSchema.parse({
      decision: "pages_scope",
      slot_key: "page_list",
      proposed_status: "Confirmed",
      summary: "6-page studio website",
      evidence_quote: "6-page website for our pottery studio",
    });
    expect(validProposal.facet).toBe("requirement");
    expect(validProposal.contradicts_slot_key).toBeNull();

    const extraction = GeminiExtractionSchema.parse({
      project_type: "website",
      requirements: [validProposal],
    });
    expect(extraction.requirements).toHaveLength(1);

    const jsonSchema = z.toJSONSchema(GeminiExtractionSchema) as Record<string, unknown>;
    expect(jsonSchema.type).toBe("object");
    expect(jsonSchema.properties).toBeDefined();
    const serialized = JSON.stringify(jsonSchema);
    expect(serialized).not.toContain("$recursive");
    expect(serialized).not.toContain('"anyOf"');
  });

  it("4. VerifiedRequirementSchema validates verifierTrace and exact span", () => {
    const verified = VerifiedRequirementSchema.parse({
      id: "req_001",
      origin_turn_id: 0,
      superseded_by_turn: null,
      decision: "budget",
      slot_key: "budget_total",
      proposed_status: "Confirmed",
      final_status: "Confirmed",
      facet: "constraint",
      summary: "Fixed budget of INR 75,000",
      evidence_quote: "budget is ₹75,000",
      contradicts_slot_key: null,
      source: "hybrid_verified",
      verification_status: "verified_exact",
      span: { startChar: 4, endChar: 21 },
      verifierTrace: ["PASS_ALIGN:verified_exact", "PASS_DIGIT_LOCK"],
    });
    expect(verified.verifierTrace).toEqual([
      "PASS_ALIGN:verified_exact",
      "PASS_DIGIT_LOCK",
    ]);
  });

  it("5. ScopeLedgerSchema, DiffActionSchema, and UserDraftSchema validate round-trip data", () => {
    const diff = DiffActionSchema.parse({
      id: "diff_1",
      action: "PROMOTE",
      decision: "deadline",
      slot_key: "launch_date",
      existing_requirement_id: "req_0",
      incoming_requirement_id: "req_1",
      turn_id: 1,
      requires_user_resolution: false,
      resolution: "applied",
      note: "Promoted from client reply",
    });

    const ledger = ScopeLedgerSchema.parse({
      id: "ledger_1",
      project_type: "website",
      turns: [
        {
          turn_id: 0,
          raw_source: "We need a 6-page pottery studio site.",
          masked_source: "We need a 6-page pottery studio site.",
        },
      ],
      requirements: [],
      diff_actions: [diff],
    });
    expect(ledger.turns).toHaveLength(1);

    const draft = UserDraftSchema.parse({
      ledger_id: "ledger_1",
      project_type: "website",
      fields: {
        deliverable: {
          decision: "deliverable",
          label: "Deliverable",
          value: "Pottery studio website",
          status: "Confirmed",
          edited: false,
          source_requirement_ids: ["req_1"],
        },
      },
      questions: [
        {
          id: "q_deadline",
          decision: "deadline",
          question: "What exact calendar date are you targeting for launch?",
          vague_quote: "soon",
          answered: false,
          answered_in_turn: null,
        },
      ],
      sign_off_text: "Confirmed scope summary.",
      updated_at_turn: 0,
    });
    expect(draft.questions).toHaveLength(1);
  });
});

describe("Phase 1A: Privacy & Offset Projection", () => {
  it("6. Masks email, Indian/intl phones, UPI ID, URL, and 12-digit/PAN IDs", () => {
    const raw =
      "Email maya.kapoor@oakwoodstudio.in, call +91 98112 34567 or +1 (415) 555-0148, pay oakwood.pay@okaxis, check https://staging.oakwoodstudio.in/draft, Aadhaar 4821 9034 1122, PAN KLMNP4521Q.";
    const res = maskWithOffsetMap(raw);

    expect(res.maskedText).toContain("[EMAIL_1]");
    expect(res.maskedText).toContain("[PHONE_1]");
    expect(res.maskedText).toContain("[PHONE_2]");
    expect(res.maskedText).toContain("[UPI_1]");
    expect(res.maskedText).toContain("[URL_1]");
    expect(res.maskedText).toContain("[ID_1]");
    expect(res.maskedText).toContain("[ID_2]");

    expect(res.maskedText).not.toContain("maya.kapoor@oakwoodstudio.in");
    expect(res.maskedText).not.toContain("98112");
    expect(res.maskedText).not.toContain("555-0148");
    expect(res.maskedText).not.toContain("oakwood.pay@okaxis");
    expect(res.maskedText).not.toContain("https://staging.oakwoodstudio.in/draft");
    expect(res.maskedText).not.toContain("4821 9034 1122");
    expect(res.maskedText).not.toContain("KLMNP4521Q");
  });

  it("7. Does not mask bare project domains, tech names, or budget figures", () => {
    const raw =
      "Connect copperkettle.in using Next.js with a fixed budget of ₹75,000 for 6 pages.";
    const res = maskWithOffsetMap(raw);
    expect(res.maskedText).toBe(raw);
  });

  it("8. Projects non-PII spans after masked PII tokens to exact raw offsets with touchesPii: false", () => {
    const raw =
      "Reach Karan at karan@claycraft.in or 98112 34567. We need a 6-page pottery website by 18 April.";
    const { maskedText, segments } = maskWithOffsetMap(raw);
    const quote = "6-page pottery website by 18 April";
    const mStart = maskedText.indexOf(quote);
    expect(mStart).toBeGreaterThan(-1);

    const projected = projectMaskedSpanToRaw(segments, mStart, mStart + quote.length);
    expect(projected.touchesPii).toBe(false);
    expect(raw.slice(projected.startChar, projected.endChar)).toBe(quote);
  });

  it("9. Projects spans touching a masked PII placeholder back to full raw PII token with touchesPii: true", () => {
    const raw = "Send proofs to meera@ceramics.co before launch.";
    const { maskedText, segments } = maskWithOffsetMap(raw);
    const quote = "Send proofs to [EMAIL_1]";
    const mStart = maskedText.indexOf(quote);
    expect(mStart).toBeGreaterThan(-1);

    const projected = projectMaskedSpanToRaw(segments, mStart, mStart + quote.length);
    expect(projected.touchesPii).toBe(true);
    expect(raw.slice(projected.startChar, projected.endChar)).toBe(
      "Send proofs to meera@ceramics.co"
    );
  });

  it("10. Preserves UTF-16 offsets accurately around multi-byte emoji and currency symbols", () => {
    const raw = "Budget ₹60,000 🎨 call +91-9811234567 for a custom menu page.";
    const { maskedText, segments } = maskWithOffsetMap(raw);
    const quote = "custom menu page";
    const mStart = maskedText.indexOf(quote);
    expect(mStart).toBeGreaterThan(-1);

    const projected = projectMaskedSpanToRaw(segments, mStart, mStart + quote.length);
    expect(projected.touchesPii).toBe(false);
    expect(raw.slice(projected.startChar, projected.endChar)).toBe(quote);
  });
});

describe("Phase 1A: Segmenter & Clause Classifier", () => {
  it("11. Preserves exact UTF-16 offsets across sentences and clauses", () => {
    const raw =
      "We need a 6-page website for our bakery. Budget is ₹75,000; launch by 22 May.";
    const clauses = segmentText(raw);
    expect(clauses.length).toBeGreaterThanOrEqual(3);
    for (const c of clauses) {
      expect(raw.slice(c.startChar, c.endChar)).toBe(c.text);
    }
  });

  it("12. Does NOT split inside bare domains, decimals, abbreviations, or versions", () => {
    const raw =
      "Point copperkettle.in to our v2.4 build for Rs. 45,000 with approx. 3.5k monthly visitors.";
    const clauses = segmentText(raw);
    expect(clauses).toHaveLength(1);
    expect(clauses[0].text).toBe(raw);
  });

  it("13. Classifies actionable scope clauses as 'request'", () => {
    const raw = "Build a 6-page pottery studio website with workshop listings.";
    const clauses = segmentText(raw);
    expect(clauses).toHaveLength(1);
    expect(clauses[0].role).toBe("request");
  });

  it("14. Classifies English pre-negation and Hinglish post-negation clauses as 'exclusion'", () => {
    const raw =
      "Skip the booking calendar for now. Online checkout mat lagana. Newsletter popup nahi chahiye.";
    const clauses = segmentText(raw);
    expect(clauses).toHaveLength(3);
    expect(clauses[0].role).toBe("exclusion");
    expect(clauses[1].role).toBe("exclusion");
    expect(clauses[2].role).toBe("exclusion");
  });

  it("15. Classifies old/existing/reference sentences as 'context'", () => {
    const raw =
      "Our old Squarespace site is still online just so you can see our brand colors. Build a fresh 5-page site.";
    const clauses = segmentText(raw);
    expect(clauses).toHaveLength(2);
    expect(clauses[0].role).toBe("context");
    expect(clauses[1].role).toBe("request");
  });

  it("16. Classifies hedged clauses as 'tentative' and interrogatives as 'question'", () => {
    const raw =
      "Maybe add a customer portal later if budget allows. Can you also migrate our domain email?";
    const clauses = segmentText(raw);
    expect(clauses).toHaveLength(2);
    expect(clauses[0].role).toBe("tentative");
    expect(clauses[1].role).toBe("question");
  });

  it("17. Detects asset/copy handoff clauses without flagging build deliverables", () => {
    const raw =
      "Ananya will email the catalog PDF and workshop photos by 14 April. Launch the website by 30 April.";
    const clauses = segmentText(raw);
    expect(clauses).toHaveLength(2);
    expect(clauses[0].isHandoff).toBe(true);
    expect(clauses[1].isHandoff).toBe(false);
  });

  it("18. Detects trailing rationale clauses and attaches them to prior exclusions", () => {
    const raw =
      "Skip the pricing table for now-we haven't finalized our workshop tiers yet. No journal section, I won't have time to write articles.";
    const clauses = segmentText(raw);
    expect(clauses.length).toBe(4);

    expect(clauses[0].role).toBe("exclusion");
    expect(clauses[1].isRationale).toBe(true);
    expect(clauses[1].attachedToClauseIndex).toBe(clauses[0].index);
    expect(clauses[0].rationaleNotes).toContain(clauses[1].text);

    expect(clauses[2].role).toBe("exclusion");
    expect(clauses[3].isRationale).toBe(true);
    expect(clauses[3].attachedToClauseIndex).toBe(clauses[2].index);
    expect(clauses[2].rationaleNotes).toContain(clauses[3].text);
  });
});

describe("Phase 1A: Aligner & Canonical Numbers", () => {
  it("19. Rejects bare substring matches inside words and 'around' vs 'a round'", () => {
    const raw = "We are starting with a round badge for the cart page.";
    expect(alignTokensWithOffsets(raw, "art").matched).toBe(false);
    expect(alignTokensWithOffsets(raw, "around").matched).toBe(false);
    const exact = alignTokensWithOffsets(raw, "round badge");
    expect(exact.matched).toBe(true);
    if (!exact.matched) throw new Error("Expected match");
    expect(exact.method).toBe("verified_exact");
    expect(raw.slice(exact.startChar, exact.endChar)).toBe("round badge");
  });

  it("20. Rejects partial numeric substring matches like '5,000' inside '25,000'", () => {
    const raw = "Total project cap is ₹25,000 for 50 items.";
    expect(alignTokensWithOffsets(raw, "5,000").matched).toBe(false);
    expect(alignTokensWithOffsets(raw, "5").matched).toBe(false);
    expect(alignTokensWithOffsets(raw, "25,000").matched).toBe(true);
  });

  it("21. Supports normalized word-boundary alignment for hyphenated counts and casing", () => {
    const raw = "Need a 6-Page website and Skip Testimonials.";
    const res1 = alignTokensWithOffsets(raw, "6 page website");
    expect(res1.matched).toBe(true);
    if (!res1.matched) throw new Error("Expected match");
    expect(res1.method).toBe("verified_normalized");
    expect(raw.slice(res1.startChar, res1.endChar)).toBe("6-Page website");

    const res2 = alignTokensWithOffsets(raw, "skip testimonials");
    expect(res2.matched).toBe(true);
    if (!res2.matched) throw new Error("Expected match");
    expect(res2.method).toBe("verified_normalized");
    expect(raw.slice(res2.startChar, res2.endChar)).toBe("Skip Testimonials");
  });

  it("22. canonicalizeNumbers normalizes currencies, commas, k, lakh/lakhs, crore/cr and ignores PII placeholders", () => {
    const nums = canonicalizeNumbers(
      "From ₹1.5 lakh or $45k, €2,500, £12,000.00, up to 2 cr. Call [PHONE_1] or [ID_2]."
    );
    expect(nums.has("150000")).toBe(true);
    expect(nums.has("45000")).toBe(true);
    expect(nums.has("2500")).toBe(true);
    expect(nums.has("12000")).toBe(true);
    expect(nums.has("20000000")).toBe(true);
    expect(nums.has("1")).toBe(false);
    expect(nums.has("2")).toBe(false);
  });

  it("23. Hard Digit Lock fails on zero-edit-distance numeric mismatch ($25,000 vs $250,000)", () => {
    const raw = "Approved budget is $25,000 for a 6-page build and ₹1.5 lakh reserve.";
    expect(alignTokensWithOffsets(raw, "$250,000").matched).toBe(false);
    expect(alignTokensWithOffsets(raw, "8-page build").matched).toBe(false);
    expect(alignTokensWithOffsets(raw, "₹15 lakh").matched).toBe(false);
    expect(alignTokensWithOffsets(raw, "$25k").matched).toBe(true);
  });

  it("24. Currency mismatch fails alignment and tokenizeWithOffsets preserves exact spans", () => {
    const raw = "Cap is ₹40,000 for phase one.";
    expect(alignTokensWithOffsets(raw, "$40,000").matched).toBe(false);
    expect(alignTokensWithOffsets(raw, "₹40k").matched).toBe(true);

    const tokens = tokenizeWithOffsets(raw);
    expect(tokens.length).toBeGreaterThan(0);
    for (const t of tokens) {
      expect(raw.slice(t.startChar, t.endChar)).toBe(t.raw);
    }
  });
});
