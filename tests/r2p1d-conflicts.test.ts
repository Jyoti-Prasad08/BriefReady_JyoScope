import { describe, expect, it } from "vitest";
import { analyzeDeterministic } from "../src/lib/core/trackA";
import { buildBrief, TBC_TEXT } from "../src/lib/core/briefBuilder";
import { POST as analyzePost } from "../src/app/api/analyze/route";

describe("1D — Conflicts Offline", () => {
  it("1. locks intra-turn contradictions on pages and budget offline and renders TBC", () => {
    const raw =
      "I need a 5 page website. Budget is ₹30,000. Actually make it 8 pages, budget ₹20,000.";
    const { ledger } = analyzeDeterministic(raw);
    const { draft } = buildBrief(ledger);

    const pages = ledger.requirements.filter((r) => r.decision === "pages_scope");
    const budgets = ledger.requirements.filter((r) => r.decision === "budget");

    expect(pages.length).toBeGreaterThanOrEqual(2);
    expect(pages.every((r) => r.final_status === "Conflict Locked")).toBe(true);
    expect(budgets.length).toBeGreaterThanOrEqual(2);
    expect(budgets.every((r) => r.final_status === "Conflict Locked")).toBe(true);

    expect(draft.fields.pages_scope?.status).toBe("Conflict Locked");
    expect(draft.fields.pages_scope?.value).toBe(TBC_TEXT);
    expect(draft.fields.budget?.status).toBe("Conflict Locked");
    expect(draft.fields.budget?.value).toBe(TBC_TEXT);
  });

  it("2. captures and locks both budgets in same clause ('Budget is ₹45,000, actually ₹24,000.')", () => {
    const raw = "Budget is ₹45,000, actually ₹24,000.";
    const { ledger } = analyzeDeterministic(raw);

    const budgets = ledger.requirements.filter((r) => r.decision === "budget");
    expect(budgets).toHaveLength(2);
    expect(budgets.every((r) => r.final_status === "Conflict Locked")).toBe(true);
    const quotes = budgets.map((b) => b.evidence_quote ?? "").join(" ");
    expect(quotes).toContain("45,000");
    expect(quotes).toContain("24,000");
  });

  it("3. flags conflict between 'Static menu only' and 'online checkout'", () => {
    const raw = "Static menu only. We also need online checkout.";
    const { ledger } = analyzeDeterministic(raw);

    const locked = ledger.requirements.filter(
      (r) => r.final_status === "Conflict Locked"
    );
    expect(locked.length).toBeGreaterThanOrEqual(2);
    expect(ledger.diff_actions.some((d) => d.action === "CONFLICT_LOCK")).toBe(
      true
    );
  });

  it("4. flags conflict on opposite polarity for the same feature ('Add login for students. Do not include login.')", () => {
    const raw = "Add login for students. Do not include login.";
    const { ledger } = analyzeDeterministic(raw);

    const loginItems = ledger.requirements.filter((r) =>
      (r.evidence_quote ?? "").toLowerCase().includes("login")
    );
    expect(loginItems.length).toBeGreaterThanOrEqual(2);
    expect(loginItems.some((r) => r.final_status === "Confirmed")).toBe(false);
    expect(loginItems.every((r) => r.final_status === "Conflict Locked")).toBe(
      true
    );
  });

  it("5. guards: does NOT flag conflict for handoff+launch date, hedged range, or repeated equivalent page count", () => {
    const handoffPlusLaunch = analyzeDeterministic(
      "My brother will share the photos by 12 April. Launch by 5 May."
    );
    expect(
      handoffPlusLaunch.ledger.requirements.some(
        (r) => r.final_status === "Conflict Locked"
      )
    ).toBe(false);

    const hedgedRange = analyzeDeterministic("Budget is ₹25k–₹30k.");
    const rangeBudget = hedgedRange.ledger.requirements.filter(
      (r) => r.decision === "budget"
    );
    expect(rangeBudget.some((r) => r.final_status === "Conflict Locked")).toBe(
      false
    );
    expect(rangeBudget.some((r) => r.final_status === "Unclear")).toBe(true);

    const repeatedPages = analyzeDeterministic(
      "Build a 4-page website. It will have 4 pages."
    );
    expect(
      repeatedPages.ledger.requirements.some(
        (r) => r.final_status === "Conflict Locked"
      )
    ).toBe(false);
  });

  it("6. /api/analyze simulateOutage returns HTTP 200 with the same Conflict Locked ledger as Track A", async () => {
    const raw =
      "I need a 5 page website. Budget is ₹30,000. Actually make it 8 pages, budget ₹20,000.";
    const req = new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": "10.0.1.99",
      },
      body: JSON.stringify({ maskedText: raw, simulateOutage: true }),
    });

    const res = await analyzePost(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.mode).toBe("deterministic_fallback");
    expect(data.draft.fields.pages_scope.status).toBe("Conflict Locked");
    expect(data.draft.fields.pages_scope.value).toBe(TBC_TEXT);
    expect(data.draft.fields.budget.status).toBe("Conflict Locked");
    expect(data.draft.fields.budget.value).toBe(TBC_TEXT);
  });
});
