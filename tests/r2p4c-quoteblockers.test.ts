import { describe, expect, it } from "vitest";
import { buildBrief } from "../src/lib/core/briefBuilder";
import { assertSafetyInvariants } from "../src/lib/core/invariants";
import { reconcileTurn } from "../src/lib/core/ledger";
import { applyOptionPick, parseOptionReply } from "../src/lib/core/optionReply";
import { DECISION_RUBRIC, quoteBlockers } from "../src/lib/core/rubric";
import { analyzeDeterministic } from "../src/lib/core/trackA";

describe("Phase 4C — Quote Blockers Chip, Manual Edits & Multi-Turn", () => {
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

  it("manual edit and accepted option pick resolve P0 quote blockers and preserve Confirmed across buildBrief", () => {
    const raw =
      "Need a modern website for my bakery quickly. Budget around ₹25k.";
    const { ledger: turn0 } = analyzeDeterministic(raw);
    const { draft } = buildBrief(turn0);

    const before = quoteBlockers(turn0, draft.fields);
    expect(before.open).toBeGreaterThan(1);

    // 1) Manual edit on a P0 field (deadline)
    const editedFields = {
      ...draft.fields,
      deadline: {
        decision: "deadline" as const,
        label: DECISION_RUBRIC.deadline.label,
        value: "Added by you: 20 March 2026",
        status: "Confirmed" as const,
        edited: true,
        source_requirement_ids: draft.fields.deadline?.source_requirement_ids ?? [],
      },
    };
    const afterManual = quoteBlockers(turn0, editedFields);
    expect(afterManual.open).toBe(before.open - 1);

    // 2) Accepted option pick on a P0 field (budget_approx -> budget)
    const budgetQIdx = draft.questions.findIndex(
      (q) => q.option_family === "budget_approx"
    );
    expect(budgetQIdx).toBeGreaterThanOrEqual(0);
    const [budgetPick] = parseOptionReply(`${budgetQIdx + 1}A`, draft.questions);
    const afterPickFields = applyOptionPick(
      editedFields,
      budgetPick,
      draft.questions
    );
    expect(afterPickFields.budget?.edited).toBe(true);
    expect(afterPickFields.budget?.status).toBe("Confirmed");

    const rebuilt = buildBrief(turn0, {
      existingDraft: { ...draft, fields: afterPickFields },
    });
    assertSafetyInvariants(turn0, rebuilt.draft);
    expect(rebuilt.draft.fields.deadline?.status).toBe("Confirmed");
    expect(rebuilt.draft.fields.budget?.status).toBe("Confirmed");

    const afterBoth = quoteBlockers(turn0, rebuilt.draft.fields);
    expect(afterBoth.open).toBe(before.open - 2);
  });

  it("supports sequential Turn 2 reconciliation after Turn 1", () => {
    const raw = "Need a website for my bakery. Budget around ₹25k.";
    const { ledger: turn0 } = analyzeDeterministic(raw);

    const reply1 = "Budget is ₹30,000 fixed.";
    const claims1 = analyzeDeterministic(reply1, {
      projectType: turn0.project_type,
      turnId: 1,
    }).ledger.requirements;
    const rec1 = reconcileTurn(turn0, 1, reply1, claims1);

    const reply2 = "Launch by 25 April 2026.";
    const claims2 = analyzeDeterministic(reply2, {
      projectType: rec1.previewLedger.project_type,
      turnId: 2,
    }).ledger.requirements;
    const rec2 = reconcileTurn(rec1.previewLedger, 2, reply2, claims2);

    expect(rec2.nextTurnId).toBe(3);
    expect(rec2.previewLedger.turns.map((t) => t.turn_id)).toEqual([0, 1, 2]);
    const built2 = buildBrief(rec2.previewLedger);
    assertSafetyInvariants(rec2.previewLedger, built2.draft);
    expect(built2.draft.fields.budget?.status).toBe("Confirmed");
    expect(built2.draft.fields.deadline?.status).toBe("Confirmed");
  });
});
