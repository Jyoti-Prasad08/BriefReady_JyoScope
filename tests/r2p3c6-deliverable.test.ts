import { describe, expect, it } from "vitest";
import { analyzeDeterministic } from "../src/lib/core/trackA";

describe("Phase 3C-6 — Deliverable Recall & Guards", () => {
  it('"Looking for a landing page for our gym." => "landing page for our gym"', () => {
    const raw = "Looking for a landing page for our gym.";
    const { ledger } = analyzeDeterministic(raw);
    const deliv = ledger.requirements.find(
      (r) => r.decision === "deliverable" && r.final_status === "Confirmed"
    );
    expect(deliv?.evidence_quote).toBe("landing page for our gym");
    expect(raw.slice(deliv!.span!.startChar, deliv!.span!.endChar)).toBe(
      "landing page for our gym"
    );
  });

  it('"Can you build a portfolio site for me?" => "portfolio site"', () => {
    const raw = "Can you build a portfolio site for me?";
    const { ledger } = analyzeDeterministic(raw);
    const deliv = ledger.requirements.find(
      (r) => r.decision === "deliverable" && r.final_status === "Confirmed"
    );
    expect(deliv?.evidence_quote).toBe("portfolio site");
  });

  it('"I want a Shopify store for pottery." => "Shopify store for pottery"', () => {
    const raw = "I want a Shopify store for pottery.";
    const { ledger } = analyzeDeterministic(raw);
    const deliv = ledger.requirements.find(
      (r) => r.decision === "deliverable" && r.final_status === "Confirmed"
    );
    expect(deliv?.evidence_quote).toBe("Shopify store for pottery");
  });

  it('"We need an Android app for deliveries." => "Android app for deliveries"', () => {
    const raw = "We need an Android app for deliveries.";
    const { ledger } = analyzeDeterministic(raw);
    const deliv = ledger.requirements.find(
      (r) => r.decision === "deliverable" && r.final_status === "Confirmed"
    );
    expect(deliv?.evidence_quote).toBe("Android app for deliveries");
  });

  it('"Need a modern landing page." => "landing page" Confirmed and "modern" Unclear', () => {
    const raw = "Need a modern landing page.";
    const { ledger } = analyzeDeterministic(raw);
    const deliv = ledger.requirements.find(
      (r) => r.decision === "deliverable" && r.final_status === "Confirmed"
    );
    expect(deliv?.evidence_quote).toBe("landing page");

    const vague = ledger.requirements.find(
      (r) =>
        (r.evidence_quote ?? "").toLowerCase() === "modern" &&
        r.final_status === "Unclear"
    );
    expect(vague).toBeDefined();
  });

  it('Guards: "My cousin has a website." and "Do you build websites?" yield no Confirmed deliverable', () => {
    for (const raw of [
      "My cousin has a website.",
      "Do you build websites?",
      "Does your team make apps?",
      "Are you creating websites?",
    ]) {
      const { ledger } = analyzeDeterministic(raw);
      const confirmedDeliv = ledger.requirements.filter(
        (r) => r.decision === "deliverable" && r.final_status === "Confirmed"
      );
      expect(confirmedDeliv).toHaveLength(0);
    }
  });

  it('Guard: "We don\'t want a website." => Excluded', () => {
    const raw = "We don't want a website.";
    const { ledger } = analyzeDeterministic(raw);
    expect(
      ledger.requirements.some((r) => r.final_status === "Confirmed")
    ).toBe(false);
    expect(
      ledger.requirements.some((r) => r.final_status === "Excluded")
    ).toBe(true);
  });
});
