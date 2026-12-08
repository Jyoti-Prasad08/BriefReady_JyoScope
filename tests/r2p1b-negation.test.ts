import { describe, expect, it } from "vitest";
import { analyzeDeterministic } from "../src/lib/core/trackA";
import { verifyTrackBProposals } from "../src/lib/core/merge";
import { maskWithOffsetMap } from "../src/lib/core/privacy";
import { segmentText } from "../src/lib/core/segmenter";
import type { DecisionKey, ProposedRequirement, VerifiedRequirement } from "../src/lib/schemas";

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
  return verifyTrackBProposals(raw, mask.maskedText, mask.segments, props, clauses, 0);
}

function findByQuote(reqs: VerifiedRequirement[], needle: string): VerifiedRequirement[] {
  const lower = needle.toLowerCase();
  return reqs.filter((r) => (r.evidence_quote ?? "").toLowerCase().includes(lower));
}

describe("1B — Negation Scope", () => {
  it("1. stops negation at contrast word ('but'): blog Excluded, online booking & gallery Confirmed", () => {
    const raw = "No need for a blog but we need online booking and a gallery.";
    const { ledger } = analyzeDeterministic(raw);

    const blog = findByQuote(ledger.requirements, "blog");
    const booking = findByQuote(ledger.requirements, "online booking");
    const gallery = findByQuote(ledger.requirements, "gallery");

    expect(blog.some((r) => r.final_status === "Excluded")).toBe(true);
    expect(booking.some((r) => r.final_status === "Confirmed")).toBe(true);
    expect(gallery.some((r) => r.final_status === "Confirmed")).toBe(true);

    const b = runTrackB(raw, [
      { decision: "features", slot_key: "blog", summary: "blog", evidence_quote: "blog" },
      { decision: "features", slot_key: "booking", summary: "online booking", evidence_quote: "online booking" },
      { decision: "features", slot_key: "gallery", summary: "gallery", evidence_quote: "gallery" },
    ]);
    expect(b[0].final_status).toBe("Excluded");
    expect(b[1].final_status).toBe("Confirmed");
    expect(b[2].final_status).toBe("Confirmed");
  });

  it("2. stops negation at positive-need cue ('add'): contact form is Confirmed and not Excluded", () => {
    const raw = "Remove the old popup and add a contact form.";
    const { ledger } = analyzeDeterministic(raw);

    const popup = findByQuote(ledger.requirements, "popup");
    const form = findByQuote(ledger.requirements, "contact form");

    expect(popup.some((r) => r.final_status === "Excluded")).toBe(true);
    expect(form.some((r) => r.final_status === "Confirmed")).toBe(true);
    expect(form.some((r) => r.final_status === "Excluded")).toBe(false);

    const b = runTrackB(raw, [
      { decision: "features", slot_key: "popup", summary: "old popup", evidence_quote: "old popup" },
      { decision: "features", slot_key: "contact_form", summary: "contact form", evidence_quote: "contact form" },
    ]);
    expect(b[0].final_status).toBe("Excluded");
    expect(b[1].final_status).toBe("Confirmed");
  });

  it("3. excludes both items in coordinated negation ('Skip A and no B')", () => {
    const raw = "Skip the customer forum and no recipe blog.";
    const { ledger } = analyzeDeterministic(raw);

    const forum = findByQuote(ledger.requirements, "customer forum");
    const blog = findByQuote(ledger.requirements, "recipe blog");

    expect(forum.some((r) => r.final_status === "Excluded")).toBe(true);
    expect(blog.some((r) => r.final_status === "Excluded")).toBe(true);

    const b = runTrackB(raw, [
      { decision: "features", slot_key: "forum", summary: "customer forum", evidence_quote: "customer forum" },
      { decision: "features", slot_key: "blog", summary: "recipe blog", evidence_quote: "recipe blog" },
    ]);
    expect(b[0].final_status).toBe("Excluded");
    expect(b[1].final_status).toBe("Excluded");
  });

  it("4. Hinglish post-negations exclude both phrases ('Online payment mat lagana aur blog section nahi chahiye.')", () => {
    const raw = "Online payment mat lagana aur blog section nahi chahiye.";
    const { ledger } = analyzeDeterministic(raw);

    const pay = findByQuote(ledger.requirements, "Online payment");
    const blog = findByQuote(ledger.requirements, "blog section");

    expect(pay.some((r) => r.final_status === "Excluded")).toBe(true);
    expect(blog.some((r) => r.final_status === "Excluded")).toBe(true);

    const b = runTrackB(raw, [
      { decision: "features", slot_key: "pay", summary: "Online payment", evidence_quote: "Online payment" },
      { decision: "features", slot_key: "blog", summary: "blog section", evidence_quote: "blog section" },
    ]);
    expect(b[0].final_status).toBe("Excluded");
    expect(b[1].final_status).toBe("Excluded");
  });

  it("5. comma-separated exclusion does not leak into following budget ('no admin panel, budget around ₹15k')", () => {
    const raw = "Need a 3-page portfolio site with a contact form, no admin panel, budget around ₹15k.";
    const { ledger } = analyzeDeterministic(raw);

    const admin = findByQuote(ledger.requirements, "admin panel");
    const budget = ledger.requirements.filter((r) => r.decision === "budget");

    expect(admin.some((r) => r.final_status === "Excluded")).toBe(true);
    expect(budget.length).toBeGreaterThan(0);
    expect(budget.some((r) => r.final_status === "Excluded")).toBe(false);

    const b = runTrackB(raw, [
      { decision: "features", slot_key: "admin", summary: "admin panel", evidence_quote: "admin panel" },
      { decision: "budget", slot_key: "budget", summary: "₹15k", evidence_quote: "₹15k" },
    ]);
    expect(b[0].final_status).toBe("Excluded");
    expect(b[1].final_status).not.toBe("Excluded");
  });

  it("6. uncertainty ('Not sure about online booking yet.') is not Excluded and not Confirmed", () => {
    const raw = "Not sure about online booking yet.";
    const { ledger } = analyzeDeterministic(raw);

    const booking = findByQuote(ledger.requirements, "online booking");
    expect(booking.some((r) => r.final_status === "Excluded")).toBe(false);
    expect(booking.some((r) => r.final_status === "Confirmed")).toBe(false);

    const b = runTrackB(raw, [
      { decision: "features", slot_key: "booking", summary: "online booking", evidence_quote: "online booking" },
    ]);
    expect(b[0].final_status).not.toBe("Excluded");
    expect(b[0].final_status).not.toBe("Confirmed");
  });
});
