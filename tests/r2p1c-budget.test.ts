import { describe, expect, it } from "vitest";
import { analyzeDeterministic } from "../src/lib/core/trackA";
import { canonicalizeNumbers } from "../src/lib/core/aligner";
import { buildBrief, TBC_TEXT } from "../src/lib/core/briefBuilder";

describe("1C — Budget and Numbers", () => {
  it("1. detects and confirms 'Budget 25k.' with quote 'Budget 25k' and parses 25k -> 25000", () => {
    expect(canonicalizeNumbers("25k").has("25000")).toBe(true);
    expect(canonicalizeNumbers("2 lakh").has("200000")).toBe(true);
    expect(canonicalizeNumbers("25 hazaar").has("25000")).toBe(true);

    const { ledger } = analyzeDeterministic("Budget 25k.");
    const budget = ledger.requirements.find((r) => r.decision === "budget");
    expect(budget).toBeDefined();
    expect(budget?.final_status).toBe("Confirmed");
    expect(budget?.evidence_quote).toBe("Budget 25k");
  });

  it("2. Hinglish brief: confirms 4 pages and budget 25 hazaar, marks Diwali se pehle Unclear, excludes payment gateway", () => {
    const raw =
      "Website banani hai, 4 pages, budget 25 hazaar, Diwali se pehle. Payment gateway nahi chahiye.";
    const { ledger } = analyzeDeterministic(raw);

    const budget = ledger.requirements.find((r) => r.decision === "budget");
    const pages = ledger.requirements.find((r) => r.decision === "pages_scope");
    const deadline = ledger.requirements.find((r) => r.decision === "deadline");
    const excl = ledger.requirements.filter((r) => r.final_status === "Excluded");

    expect(budget?.final_status).toBe("Confirmed");
    expect(pages?.final_status).toBe("Confirmed");
    expect(deadline?.final_status).toBe("Unclear");
    expect(
      excl.some((r) => (r.evidence_quote ?? "").toLowerCase().includes("payment gateway"))
    ).toBe(true);
  });

  it("3. competitor spend ('Our competitor spent ₹2 lakh on theirs') and question ('in 2 weeks?') are not Confirmed", () => {
    const raw =
      "We need a website. Our competitor spent ₹2 lakh on theirs. Can you do it in 2 weeks?";
    const { ledger } = analyzeDeterministic(raw);
    const { draft } = buildBrief(ledger);

    const budgets = ledger.requirements.filter((r) => r.decision === "budget");
    const deadlines = ledger.requirements.filter((r) => r.decision === "deadline");

    expect(budgets.some((r) => r.final_status === "Confirmed")).toBe(false);
    expect(draft.fields.budget?.value).toBe(TBC_TEXT);
    expect(deadlines.some((r) => r.final_status === "Confirmed")).toBe(false);
  });

  it("4. ignores sales/shipping amounts and handoff date; confirms ₹65,000 budget and 5 May 2026 deadline", () => {
    const raw =
      "Last Diwali we sold 4,000 jars at ₹290 per jar and offered free shipping above ₹999. Our fixed project budget is ₹65,000, and we must go live by 5 May 2026. My brother will share the photos by 12 April 2026.";
    const { ledger } = analyzeDeterministic(raw);

    const confirmedBudgets = ledger.requirements.filter(
      (r) => r.decision === "budget" && r.final_status === "Confirmed"
    );
    expect(confirmedBudgets).toHaveLength(1);
    expect(confirmedBudgets[0].evidence_quote).toContain("₹65,000");
    expect(confirmedBudgets[0].evidence_quote).not.toContain("290");
    expect(confirmedBudgets[0].evidence_quote).not.toContain("999");

    const confirmedDeadlines = ledger.requirements.filter(
      (r) => r.decision === "deadline" && r.final_status === "Confirmed"
    );
    expect(confirmedDeadlines).toHaveLength(1);
    expect(confirmedDeadlines[0].evidence_quote).toContain("5 May 2026");
    expect(confirmedDeadlines[0].evidence_quote).not.toContain("12 April");
  });

  it("5. confirms 'I can pay ₹30,000.' and marks bare '₹30,000' without budget wording as Unclear", () => {
    const withPay = analyzeDeterministic("I can pay ₹30,000.");
    const payBudget = withPay.ledger.requirements.find((r) => r.decision === "budget");
    expect(payBudget?.final_status).toBe("Confirmed");

    const bare = analyzeDeterministic("₹30,000");
    const bareBudget = bare.ledger.requirements.find((r) => r.decision === "budget");
    expect(bareBudget?.final_status).toBe("Unclear");
  });
});
