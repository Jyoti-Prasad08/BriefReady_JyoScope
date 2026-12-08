import { describe, expect, it } from "vitest";
import { findUncoveredClauses } from "../src/lib/core/coverage";
import { auditQuoteDraft } from "../src/lib/core/quoteAudit";
import { analyzeDeterministic } from "../src/lib/core/trackA";
import type { ScopeLedger } from "../src/lib/schemas";

describe("Feature A: auditQuoteDraft", () => {
  it("flags VIOLATES_EXCLUSION when Hinglish exclusion conflicts with Razorpay payment gateway", () => {
    const clientMsg =
      "We need a 5-page cafe website. Online payment mat lagana.";
    const { ledger } = analyzeDeterministic(clientMsg);
    const result = auditQuoteDraft(ledger, "Includes Razorpay payment gateway.");

    expect(result.counts.violations).toBeGreaterThanOrEqual(1);
    const violation = result.findings.find(
      (f) => f.kind === "VIOLATES_EXCLUSION"
    );
    expect(violation).toBeDefined();
    expect(violation?.clientQuote?.toLowerCase()).toContain("online payment");
    expect(violation?.quotePhrase.toLowerCase()).toContain("razorpay");
  });

  it("flags NUMBER_MISMATCH for both budget and page count differences", () => {
    const clientMsg = "Need a 5-page website. Budget is ₹32,000.";
    const { ledger } = analyzeDeterministic(clientMsg);
    const result = auditQuoteDraft(
      ledger,
      "We will build 6 pages for ₹38,000."
    );

    const mismatches = result.findings.filter(
      (f) => f.kind === "NUMBER_MISMATCH"
    );
    expect(mismatches.length).toBe(2);
    expect(mismatches.some((m) => m.decision === "pages_scope")).toBe(true);
    expect(mismatches.some((m) => m.decision === "budget")).toBe(true);
    expect(result.counts.mismatches).toBe(2);
  });

  it("flags UNREQUESTED_ADDITION when quote adds blog not requested by client", () => {
    const clientMsg = "We need a 5-page bakery website with a contact form.";
    const { ledger } = analyzeDeterministic(clientMsg);
    const result = auditQuoteDraft(
      ledger,
      "We will build a 5-page website with a contact form and a blog section."
    );

    const addition = result.findings.find(
      (f) => f.kind === "UNREQUESTED_ADDITION"
    );
    expect(addition).toBeDefined();
    expect(addition?.quotePhrase.toLowerCase()).toContain("blog");
    expect(addition?.explanation).toContain("Not confirmed in client's request");
  });

  it("returns zero violations, zero mismatches, and backed >= 1 for a clean matching quote", () => {
    const clientMsg =
      "Need a 5-page website with a contact form. Budget is ₹32,000, launch in 2 weeks.";
    const { ledger } = analyzeDeterministic(clientMsg);
    const result = auditQuoteDraft(
      ledger,
      "5-page website with contact form for ₹32,000, launching in 2 weeks."
    );

    expect(result.counts.violations).toBe(0);
    expect(result.counts.mismatches).toBe(0);
    expect(result.counts.backed).toBeGreaterThanOrEqual(1);
  });
});

describe("Feature B: findUncoveredClauses", () => {
  it("returns unmapped substantive request clauses and ignores greetings/closings", () => {
    const raw =
      "Hello team, thanks for connecting. Please ensure the footer supports custom QR codes for table menus. Best regards, Rohan.";
    const ledger: ScopeLedger = {
      id: "ledger_cov_1",
      project_type: "website",
      turns: [
        {
          turn_id: 0,
          raw_source: raw,
          masked_source: raw,
        },
      ],
      requirements: [],
      diff_actions: [],
    };

    const uncovered = findUncoveredClauses(ledger);
    expect(uncovered.length).toBe(1);
    expect(uncovered[0].turnId).toBe(0);
    expect(uncovered[0].text).toContain("custom QR codes for table menus");
  });

  it("returns [] when every substantive request clause has an overlapping active span", () => {
    const raw = "We need a 5-page website for our bakery. Budget is ₹32,000.";
    const { ledger } = analyzeDeterministic(raw);
    const uncovered = findUncoveredClauses(ledger);
    expect(uncovered).toEqual([]);
  });
});
