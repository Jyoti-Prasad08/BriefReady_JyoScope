import { describe, expect, it } from "vitest";
import { analyzeDeterministic } from "../src/lib/core/trackA";
import { monotonicMerge } from "../src/lib/core/merge";
import { segmentText } from "../src/lib/core/segmenter";
import { verifyRequirement } from "../src/lib/core/verifier";
import type { ProposedRequirement } from "../src/lib/schemas";

const CLINIC_TEXT =
  "We need a 4-page clinic website launching on 10 March 2026. Budget is ₹45,000 with appointment booking. Our total spend cap is ₹24,000 and the final launch date is 28 March 2026. Include user login, and no user login is required.";

function makeProposal(overrides: Partial<ProposedRequirement>): ProposedRequirement {
  return {
    decision: "features",
    slot_key: "slot",
    proposed_status: "Confirmed",
    facet: "requirement",
    summary: "Summary",
    evidence_quote: "quote",
    contradicts_slot_key: null,
    ...overrides,
  };
}

describe("Phase 3C-2 — Offline/Online Conflict Parity and Dedupe", () => {
  it("analyzeDeterministic yields exactly 3 conflict groups (budget, deadline, user login) while 4-page and appointment booking stay Confirmed", () => {
    const { ledger } = analyzeDeterministic(CLINIC_TEXT);
    const conflicts = ledger.diff_actions.filter(
      (d) => d.action === "CONFLICT_LOCK"
    );
    expect(conflicts).toHaveLength(3);

    const conflictIds = new Set(
      conflicts.flatMap((c) => [
        c.existing_requirement_id,
        c.incoming_requirement_id,
      ])
    );

    const pages = ledger.requirements.filter(
      (r) => r.decision === "pages_scope"
    );
    expect(pages.length).toBeGreaterThan(0);
    expect(pages.every((r) => r.final_status === "Confirmed")).toBe(true);
    expect(pages.some((r) => conflictIds.has(r.id))).toBe(false);

    const booking = ledger.requirements.filter(
      (r) =>
        r.decision === "features" &&
        (r.evidence_quote ?? "").toLowerCase().includes("appointment booking")
    );
    expect(booking.length).toBeGreaterThan(0);
    expect(booking.every((r) => r.final_status === "Confirmed")).toBe(true);
    expect(booking.some((r) => conflictIds.has(r.id))).toBe(false);

    const lockedBudgets = ledger.requirements.filter(
      (r) => r.decision === "budget" && r.final_status === "Conflict Locked"
    );
    expect(lockedBudgets).toHaveLength(2);
    expect(
      lockedBudgets.some((r) => (r.evidence_quote ?? "").includes("45,000"))
    ).toBe(true);
    expect(
      lockedBudgets.some((r) => (r.evidence_quote ?? "").includes("24,000"))
    ).toBe(true);

    const lockedDeadlines = ledger.requirements.filter(
      (r) => r.decision === "deadline" && r.final_status === "Conflict Locked"
    );
    expect(lockedDeadlines).toHaveLength(2);
    expect(
      lockedDeadlines.some((r) =>
        (r.evidence_quote ?? "").includes("10 March 2026")
      )
    ).toBe(true);
    expect(
      lockedDeadlines.some((r) =>
        (r.evidence_quote ?? "").includes("28 March 2026")
      )
    ).toBe(true);

    const lockedLogin = ledger.requirements.filter(
      (r) =>
        r.final_status === "Conflict Locked" &&
        (r.evidence_quote ?? "").toLowerCase().includes("login")
    );
    expect(lockedLogin).toHaveLength(2);
  });

  it("monotonicMerge with stub Track B re-proposing the same claims yields exactly 3 conflict groups", () => {
    const { ledger: trackA } = analyzeDeterministic(CLINIC_TEXT);
    const clauses = segmentText(CLINIC_TEXT);

    const proposals: ProposedRequirement[] = [
      makeProposal({
        decision: "deliverable",
        slot_key: "primary_deliverable",
        summary: "4-page clinic website",
        evidence_quote: "4-page clinic website",
      }),
      makeProposal({
        decision: "pages_scope",
        slot_key: "page_count",
        summary: "4-page",
        evidence_quote: "4-page",
      }),
      makeProposal({
        decision: "deadline",
        slot_key: "deadline_1",
        facet: "constraint",
        summary: "Launching on 10 March 2026",
        evidence_quote: "10 March 2026",
      }),
      makeProposal({
        decision: "budget",
        slot_key: "budget_1",
        facet: "constraint",
        summary: "Budget ₹45,000",
        evidence_quote: "₹45,000",
      }),
      makeProposal({
        decision: "features",
        slot_key: "appointment_booking",
        summary: "Appointment booking",
        evidence_quote: "appointment booking",
      }),
      makeProposal({
        decision: "budget",
        slot_key: "budget_2",
        facet: "constraint",
        summary: "Total spend cap ₹24,000",
        evidence_quote: "₹24,000",
        contradicts_slot_key: "budget_1",
      }),
      makeProposal({
        decision: "deadline",
        slot_key: "deadline_2",
        facet: "constraint",
        summary: "Final launch date 28 March 2026",
        evidence_quote: "28 March 2026",
        contradicts_slot_key: "deadline_1",
      }),
      makeProposal({
        decision: "features",
        slot_key: "user_login",
        summary: "Include user login",
        evidence_quote: "Include user login",
      }),
      makeProposal({
        decision: "exclusions",
        slot_key: "no_user_login",
        proposed_status: "Excluded",
        summary: "No user login required",
        evidence_quote: "no user login is required",
        contradicts_slot_key: "user_login",
      }),
    ];

    const verifiedB = proposals.map((p, idx) =>
      verifyRequirement(CLINIC_TEXT, p, clauses, 0, { id: `tb_0_${idx}` })
    );

    const merged = monotonicMerge(trackA, verifiedB);
    const conflicts = merged.diff_actions.filter(
      (d) => d.action === "CONFLICT_LOCK"
    );
    expect(conflicts).toHaveLength(3);

    const pages = merged.requirements.filter((r) => r.decision === "pages_scope");
    expect(pages.every((r) => r.final_status === "Confirmed")).toBe(true);
  });

  it("monotonicMerge with empty Track B has the exact same conflict set as Track A alone", () => {
    const { ledger: trackA } = analyzeDeterministic(CLINIC_TEXT);
    const mergedEmpty = monotonicMerge(trackA, []);

    const trackAConflicts = trackA.diff_actions
      .filter((d) => d.action === "CONFLICT_LOCK")
      .map((d) => ({
        decision: d.decision,
        existing: d.existing_requirement_id,
        incoming: d.incoming_requirement_id,
      }));
    const mergedConflicts = mergedEmpty.diff_actions
      .filter((d) => d.action === "CONFLICT_LOCK")
      .map((d) => ({
        decision: d.decision,
        existing: d.existing_requirement_id,
        incoming: d.incoming_requirement_id,
      }));

    expect(mergedConflicts).toEqual(trackAConflicts);
    expect(mergedConflicts).toHaveLength(3);
  });
});
