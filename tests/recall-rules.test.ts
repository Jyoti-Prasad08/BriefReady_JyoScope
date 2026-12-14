import { describe, expect, it } from "vitest";
import { canonicalizeNumbers } from "../src/lib/core/aligner";
import { segmentText } from "../src/lib/core/segmenter";
import { analyzeDeterministic } from "../src/lib/core/trackA";
import { verifyRequirement } from "../src/lib/core/verifier";

describe("Task 2 — General Track A Recall & Guard Regression Tests", () => {
  describe("Rule 1: generic <business/type noun> website|site|app|store|portal deliverable", () => {
    it("confirms subject-position business deliverables even when sub-pages follow a verb", () => {
      const cases = [
        {
          raw: "The bakery website needs a menu page and online ordering.",
          quote: "bakery website",
        },
        {
          raw: "Our dental clinic portal requires a contact form.",
          quote: "dental clinic portal",
        },
        {
          raw: "This stationery store needs a pricing page and cart.",
          quote: "stationery store",
        },
        {
          raw: "The courier app needs push notifications and auth.",
          quote: "courier app",
        },
      ];

      for (const tc of cases) {
        const { ledger } = analyzeDeterministic(tc.raw);
        const deliv = ledger.requirements.find(
          (r) =>
            r.decision === "deliverable" &&
            r.final_status === "Confirmed" &&
            (r.evidence_quote ?? "").toLowerCase().includes(tc.quote.toLowerCase())
        );
        expect(deliv, `Expected Confirmed deliverable "${tc.quote}" in "${tc.raw}"`).toBeDefined();
        expect(tc.raw.slice(deliv!.span!.startChar, deliv!.span!.endChar)).toBe(
          deliv!.evidence_quote
        );
      }
    });

    it("does not confirm context, negated, question, or third-party phrases", () => {
      const negatives = [
        "Our old hardware store site has broken links.",
        "We don't want a wedding portal at all.",
        "Do you build boutique websites?",
        "A competitor's fitness app already has reminders.",
      ];

      for (const raw of negatives) {
        const { ledger } = analyzeDeterministic(raw);
        const confirmedDeliv = ledger.requirements.filter(
          (r) => r.decision === "deliverable" && r.final_status === "Confirmed"
        );
        expect(confirmedDeliv, `Should not confirm deliverable in "${raw}"`).toHaveLength(0);
      }
    });
  });

  describe("Rule 2: general revision-cap patterns with digit lock and approx guard", () => {
    it("confirms explicit revision caps even when preceded by 'Revisions:'", () => {
      const cases = [
        {
          raw: "Design revisions: limit to 3 rounds of changes.",
          quote: "limit to 3 rounds of changes",
        },
        {
          raw: "Revisions: up to 2 iterations included.",
          quote: "up to 2 iterations",
        },
        {
          raw: "We allow no more than 2 rounds of revisions.",
          quote: "no more than 2 rounds of revisions",
        },
        {
          raw: "Terms: at most 4 rounds after mockup sign-off.",
          quote: "at most 4 rounds",
        },
      ];

      for (const tc of cases) {
        const { ledger } = analyzeDeterministic(tc.raw);
        const terms = ledger.requirements.find(
          (r) =>
            r.decision === "terms_acceptance" &&
            r.final_status === "Confirmed" &&
            (r.evidence_quote ?? "").toLowerCase().includes(tc.quote.toLowerCase())
        );
        expect(terms, `Expected Confirmed terms "${tc.quote}" in "${tc.raw}"`).toBeDefined();
        expect(tc.raw.slice(terms!.span!.startChar, terms!.span!.endChar)).toBe(
          terms!.evidence_quote
        );
      }
    });

    it("blocks approximate, range, negated, and digit-mismatched revision counts", () => {
      const nonConfirmed = [
        "Revisions: around 2 rounds should work.",
        "Include 2-3 rounds of revisions.",
        "Skip revisions completely; we don't need extra rounds.",
      ];

      for (const raw of nonConfirmed) {
        const { ledger } = analyzeDeterministic(raw);
        const confirmedTerms = ledger.requirements.filter(
          (r) => r.decision === "terms_acceptance" && r.final_status === "Confirmed"
        );
        expect(confirmedTerms, `Should not confirm terms in "${raw}"`).toHaveLength(0);
      }

      const raw = "Revisions: limited to 2 rounds of changes.";
      const verified = verifyRequirement(
        raw,
        {
          decision: "terms_acceptance",
          slot_key: "revision_cap",
          proposed_status: "Confirmed",
          facet: "acceptance",
          summary: "limited to 5 rounds of changes",
          evidence_quote: "limited to 2 rounds of changes",
          contradicts_slot_key: null,
        },
        segmentText(raw),
        0
      );
      expect(verified.final_status).toBe("Needs Review");
      expect(verified.verifierTrace.some((t) => t.startsWith("FAIL_DIGIT_LOCK"))).toBe(true);
    });
  });

  describe("Rule 3: general ordinal-date patterns, canonicalization, and hedge/negation guards", () => {
    it("confirms ordinal and day-month dates even after articles like 'the'", () => {
      const cases = [
        {
          raw: "Management wants the portal live by the 3rd of August 2027.",
          quote: "3rd of August 2027",
        },
        {
          raw: "Target launch on May 14th, 2027.",
          quote: "May 14th, 2027",
        },
        {
          raw: "Deliver final build by 1 November 2027.",
          quote: "1 November 2027",
        },
      ];

      for (const tc of cases) {
        const { ledger } = analyzeDeterministic(tc.raw);
        const dl = ledger.requirements.find(
          (r) =>
            r.decision === "deadline" &&
            r.final_status === "Confirmed" &&
            (r.evidence_quote ?? "").includes(tc.quote)
        );
        expect(dl, `Expected Confirmed deadline "${tc.quote}" in "${tc.raw}"`).toBeDefined();
        expect(tc.raw.slice(dl!.span!.startChar, dl!.span!.endChar)).toBe(
          dl!.evidence_quote
        );
      }
    });

    it("canonicalizes ordinal dates for Hard Digit Lock", () => {
      const nums = canonicalizeNumbers("3rd of August 2027");
      expect(nums.has("3")).toBe(true);
      expect(nums.has("2027")).toBe(true);

      const raw = "Go live by the 3rd of August 2027.";
      const verified = verifyRequirement(
        raw,
        {
          decision: "deadline",
          slot_key: "target_deadline",
          proposed_status: "Confirmed",
          facet: "constraint",
          summary: "Launch by 5th of August 2027",
          evidence_quote: "3rd of August 2027",
          contradicts_slot_key: null,
        },
        segmentText(raw),
        0
      );
      expect(verified.final_status).toBe("Needs Review");
      expect(verified.verifierTrace.some((t) => t.startsWith("FAIL_DIGIT_LOCK"))).toBe(true);
    });

    it("does not confirm hedged, approximate, handoff, or negated ordinal dates", () => {
      const nonConfirmed = [
        "Launch sometime around the 3rd of August 2027.",
        "Maybe we can go live on the 14th of May 2027 if ready.",
        "We will send brand photos by the 3rd of August 2027.",
        "Do not launch by the 3rd of August 2027.",
      ];

      for (const raw of nonConfirmed) {
        const { ledger } = analyzeDeterministic(raw);
        const confirmedDeadline = ledger.requirements.filter(
          (r) => r.decision === "deadline" && r.final_status === "Confirmed"
        );
        expect(confirmedDeadline, `Should not confirm deadline in "${raw}"`).toHaveLength(0);
      }
    });

    it("conflict-locks contradictory launch dates within Track A deterministic mode", () => {
      const raw = "Need a 4-page studio website launching on 10 June 2027 or actually 24 June 2027.";
      const { ledger } = analyzeDeterministic(raw);
      const deadlines = ledger.requirements.filter((r) => r.decision === "deadline");
      expect(deadlines.length).toBeGreaterThanOrEqual(2);
      expect(deadlines.every((d) => d.final_status === "Conflict Locked")).toBe(true);
    });
  });
});
