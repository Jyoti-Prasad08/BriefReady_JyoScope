import { describe, expect, it } from "vitest";
import { analyzeDeterministic } from "../src/lib/core/trackA";

describe("P2 — Track A Recall Fixes (deliverables, tools, terms, features, ordinals)", () => {
  it("extracts multi-word <domain> website and noun-initial website deliverables", () => {
    const samples = [
      {
        raw: "Need a photography portfolio website with 2 pages.",
        quote: "photography portfolio website",
      },
      {
        raw: "Looking to build a magic show booking website.",
        quote: "magic show booking website",
      },
      {
        raw: "We want an event booking website with contact form.",
        quote: "event booking website",
      },
      {
        raw: "Require a pet grooming website for our studio.",
        quote: "pet grooming website",
      },
      {
        raw: "Festival website launch by Friday.",
        quote: "Festival website",
      },
      {
        raw: "Salon website chahiye with gallery.",
        quote: "Salon website",
      },
    ];

    for (const s of samples) {
      const { ledger } = analyzeDeterministic(s.raw);
      const deliv = ledger.requirements.find(
        (r) =>
          r.decision === "deliverable" &&
          r.final_status === "Confirmed" &&
          (r.evidence_quote ?? "").includes(s.quote)
      );
      expect(deliv, `Missing deliverable "${s.quote}" in: ${s.raw}`).toBeDefined();
      expect(s.raw.slice(deliv!.span!.startChar, deliv!.span!.endChar)).toBe(
        deliv!.evidence_quote
      );
    }
  });

  it('extracts "careers page" as Confirmed deliverable with valid exact span', () => {
    const raw = "We need a careers page for hiring updates.";
    const { ledger } = analyzeDeterministic(raw);
    const deliv = ledger.requirements.find(
      (r) =>
        r.decision === "deliverable" &&
        r.final_status === "Confirmed" &&
        (r.evidence_quote ?? "").toLowerCase().includes("careers page")
    );
    expect(deliv).toBeDefined();
    expect(raw.slice(deliv!.span!.startChar, deliv!.span!.endChar)).toBe(
      deliv!.evidence_quote
    );
  });

  it('extracts "Figma" as Confirmed assets_design', () => {
    const raw = "Design mockups will be done in Figma.";
    const { ledger } = analyzeDeterministic(raw);
    const figma = ledger.requirements.find(
      (r) =>
        r.decision === "assets_design" &&
        r.final_status === "Confirmed" &&
        (r.evidence_quote ?? "").includes("Figma")
    );
    expect(figma).toBeDefined();
    expect(raw.slice(figma!.span!.startChar, figma!.span!.endChar)).toBe("Figma");
  });

  it('extracts "max N rounds" as Confirmed terms_acceptance without confirming unlimited revisions', () => {
    const raw = "Include max 2 rounds in the quote.";
    const { ledger } = analyzeDeterministic(raw);
    const terms = ledger.requirements.find(
      (r) =>
        r.decision === "terms_acceptance" &&
        r.final_status === "Confirmed" &&
        (r.evidence_quote ?? "").includes("max 2 rounds")
    );
    expect(terms).toBeDefined();
    expect(raw.slice(terms!.span!.startChar, terms!.span!.endChar)).toBe(
      "max 2 rounds"
    );

    const riskRaw = "We expect unlimited revisions until satisfied.";
    const { ledger: riskLedger } = analyzeDeterministic(riskRaw);
    expect(
      riskLedger.requirements.some(
        (r) => r.decision === "terms_acceptance" && r.final_status === "Confirmed"
      )
    ).toBe(false);
  });

  it('extracts "online appointment booking", "SMS reminders", and ordinal dates', () => {
    const raw =
      "Need online appointment booking and SMS reminders. Launch on 2nd Feb 2027.";
    const { ledger } = analyzeDeterministic(raw);
    const confirmed = ledger.requirements.filter(
      (r) => r.final_status === "Confirmed"
    );
    expect(
      confirmed.some(
        (r) =>
          r.decision === "features" &&
          (r.evidence_quote ?? "").toLowerCase().includes("online appointment booking")
      )
    ).toBe(true);
    expect(
      confirmed.some(
        (r) =>
          r.decision === "features" &&
          (r.evidence_quote ?? "").toLowerCase().includes("sms reminders")
      )
    ).toBe(true);
    expect(
      confirmed.some(
        (r) =>
          r.decision === "deadline" &&
          (r.evidence_quote ?? "").includes("2nd Feb 2027")
      )
    ).toBe(true);

    const raw2 = "Build a 3-page site. Go live by 1st of March 2027.";
    const { ledger: ledger2 } = analyzeDeterministic(raw2);
    expect(
      ledger2.requirements.some(
        (r) =>
          r.decision === "deadline" &&
          r.final_status === "Confirmed" &&
          (r.evidence_quote ?? "").includes("1st of March 2027")
      )
    ).toBe(true);
  });
});
