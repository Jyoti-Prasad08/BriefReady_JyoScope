import { describe, expect, it } from "vitest";
import { analyzeDeterministic } from "../src/lib/core/trackA";
import type { VerifiedRequirement } from "../src/lib/schemas";

function findByQuote(
  reqs: VerifiedRequirement[],
  needle: string
): VerifiedRequirement[] {
  const lower = needle.toLowerCase();
  return reqs.filter((r) =>
    (r.evidence_quote ?? "").toLowerCase().includes(lower)
  );
}

describe("Phase 3C-3 — Hinglish Exclusions & Deliverable Quote Tightening", () => {
  it('(1) "Online payment gateway nahi chahiye, aur blog section bhi mat add karna." marks both Excluded', () => {
    const raw =
      "Online payment gateway nahi chahiye, aur blog section bhi mat add karna.";
    const { ledger } = analyzeDeterministic(raw);

    const payment = findByQuote(ledger.requirements, "payment");
    const blog = findByQuote(ledger.requirements, "blog");

    expect(payment.length).toBeGreaterThan(0);
    expect(payment.every((r) => r.final_status === "Excluded")).toBe(true);

    expect(blog.length).toBeGreaterThan(0);
    expect(blog.every((r) => r.final_status === "Excluded")).toBe(true);
  });

  it('(2) "Gallery chahiye lekin chat widget mat lagana." confirms gallery and excludes chat widget', () => {
    const raw = "Gallery chahiye lekin chat widget mat lagana.";
    const { ledger } = analyzeDeterministic(raw);

    const gallery = findByQuote(ledger.requirements, "gallery");
    const chat = findByQuote(ledger.requirements, "chat widget");

    expect(gallery.some((r) => r.final_status === "Confirmed")).toBe(true);
    expect(gallery.some((r) => r.final_status === "Excluded")).toBe(false);

    expect(chat.length).toBeGreaterThan(0);
    expect(chat.every((r) => r.final_status === "Excluded")).toBe(true);
  });

  it('(3) "Blog nahi chahiye par contact form chahiye." excludes blog and confirms contact form', () => {
    const raw = "Blog nahi chahiye par contact form chahiye.";
    const { ledger } = analyzeDeterministic(raw);

    const blog = findByQuote(ledger.requirements, "blog");
    const form = findByQuote(ledger.requirements, "contact form");

    expect(blog.length).toBeGreaterThan(0);
    expect(blog.every((r) => r.final_status === "Excluded")).toBe(true);

    expect(form.some((r) => r.final_status === "Confirmed")).toBe(true);
    expect(form.some((r) => r.final_status === "Excluded")).toBe(false);
  });

  it('(4) "Bhaiya ek salon website banwani hai." deliverable quote is exactly "salon website"', () => {
    const raw = "Bhaiya ek salon website banwani hai.";
    const { ledger } = analyzeDeterministic(raw);

    const deliverables = ledger.requirements.filter(
      (r) => r.decision === "deliverable" && r.final_status === "Confirmed"
    );
    expect(deliverables).toHaveLength(1);
    expect(deliverables[0].evidence_quote).toBe("salon website");
    expect(
      raw.slice(
        deliverables[0].span!.startChar,
        deliverables[0].span!.endChar
      )
    ).toBe("salon website");
  });

  it("handles Hinglish particles (bhi/hi/to/wala) and verbs (dalna, rakhna, banana, add karna) after mat/nahi/nahin", () => {
    const raw =
      "Chat widget wala nahin dalna, newsletter hi nahi rakhna aur forum to mat banana.";
    const { ledger } = analyzeDeterministic(raw);

    const chat = findByQuote(ledger.requirements, "chat widget");
    const newsletter = findByQuote(ledger.requirements, "newsletter");
    const forum = findByQuote(ledger.requirements, "forum");

    expect(chat.length).toBeGreaterThan(0);
    expect(chat.every((r) => r.final_status === "Excluded")).toBe(true);
    expect(newsletter.length).toBeGreaterThan(0);
    expect(newsletter.every((r) => r.final_status === "Excluded")).toBe(true);
    expect(forum.length).toBeGreaterThan(0);
    expect(forum.every((r) => r.final_status === "Excluded")).toBe(true);
  });
});
