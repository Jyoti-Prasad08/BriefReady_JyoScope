import { describe, expect, it } from "vitest";
import { reconcileTurn } from "../src/lib/core/ledger";
import { quoteBlockers } from "../src/lib/core/rubric";
import { analyzeDeterministic } from "../src/lib/core/trackA";

describe("Phase 4C — Quote Blockers Chip", () => {
  it("vague bakery request has open > 0; answering one P0 field decreases open by exactly 1", () => {
    const raw =
      "Need a modern website for my bakery quickly. Budget around ₹25k.";
    const { ledger: turn0 } = analyzeDeterministic(raw);

    const before = quoteBlockers(turn0);
    expect(before.total).toBeGreaterThan(0);
    expect(before.open).toBeGreaterThan(0);

    // Reply confirms budget (a P0 decision for website)
    const replyText = "Budget is ₹25,000 fixed.";
    const replyClaims = analyzeDeterministic(replyText, {
      projectType: turn0.project_type,
      turnId: 1,
    }).ledger.requirements;

    const reconciled = reconcileTurn(turn0, 1, replyText, replyClaims);
    const after = quoteBlockers(reconciled.previewLedger);

    expect(after.total).toBe(before.total);
    expect(after.open).toBe(before.open - 1);
  });
});
