import { describe, expect, it } from "vitest";
import { buildBrief } from "../src/lib/core/briefBuilder";
import { buildBriefText } from "../src/lib/core/briefText";
import { composeSignOff } from "../src/lib/core/signoff";
import { analyzeDeterministic } from "../src/lib/core/trackA";
import { OPTION_FAMILIES } from "../src/lib/core/options";
import {
  applyOptionPick,
  parseOptionReply,
} from "../src/lib/core/optionReply";

describe("Phase 4A — Option Questions & Offline Reply Picks", () => {
  it("1. builds style, speed, and budget_approx option questions with exact client quotes and A-D options", () => {
    const raw = "Need a modern website quickly. Budget around ₹25k.";
    const { ledger } = analyzeDeterministic(raw);
    const { draft } = buildBrief(ledger);

    const families = draft.questions
      .map((q) => q.option_family)
      .filter(Boolean);
    expect(families).toContain("style");
    expect(families).toContain("speed");
    expect(families).toContain("budget_approx");

    const styleQ = draft.questions.find((q) => q.option_family === "style")!;
    const speedQ = draft.questions.find((q) => q.option_family === "speed")!;
    const budgetQ = draft.questions.find(
      (q) => q.option_family === "budget_approx"
    )!;

    expect(styleQ.question).toContain("modern");
    expect(speedQ.question).toContain("quickly");
    expect(budgetQ.question).toContain("around ₹25k");

    for (const q of [styleQ, speedQ, budgetQ]) {
      expect(q.question).toContain("(Examples only, none assumed)");
      expect(q.options).toHaveLength(4);
      expect(q.options!.map((o) => o.letter)).toEqual(["A", "B", "C", "D"]);
      expect(q.options![3].text).toContain("Something else");
      expect(q.question).toContain(q.options![0].text);
      expect(q.question).toContain(q.options![3].text);
    }
  });

  it('2. guards: "fast food joint" creates no speed question and "modern art" creates no style question', () => {
    const fastFood = analyzeDeterministic(
      "Need a website for a fast food joint."
    );
    const fastFoodBrief = buildBrief(fastFood.ledger);
    expect(
      fastFoodBrief.draft.questions.some((q) => q.option_family === "speed")
    ).toBe(false);

    const modernArt = analyzeDeterministic(
      "Need a website for a modern art showcase."
    );
    const modernArtBrief = buildBrief(modernArt.ledger);
    expect(
      modernArtBrief.draft.questions.some((q) => q.option_family === "style")
    ).toBe(false);
  });

  it("3. no option text appears in brief, checklist, or sign-off", () => {
    const raw = "Need a modern website quickly. Budget around ₹25k.";
    const { ledger } = analyzeDeterministic(raw);
    const { draft, checklist } = buildBrief(ledger);
    const briefText = buildBriefText(ledger, draft.fields);
    const signOff = composeSignOff(ledger, undefined, draft.fields);

    const rendered = JSON.stringify({
      fields: draft.fields,
      checklist,
      briefText,
      signOff,
    });

    for (const family of Object.values(OPTION_FAMILIES)) {
      for (const opt of family.options) {
        expect(rendered).not.toContain(opt.text);
      }
    }
  });

  it("4. parseOptionReply handles valid codes, D -> other:true, out-of-range, and rejects addresses", () => {
    const raw = "Need a modern website quickly. Budget around ₹25k.";
    const { ledger } = analyzeDeterministic(raw);
    const { draft } = buildBrief(ledger);
    const qs = draft.questions;

    const picks = parseOptionReply("1B, 2A", qs);
    expect(picks).toHaveLength(2);
    expect(picks[0]).toMatchObject({
      questionNumber: 1,
      letter: "B",
      other: false,
    });
    expect(picks[1]).toMatchObject({
      questionNumber: 2,
      letter: "A",
      other: false,
    });

    const pickD = parseOptionReply("1d", qs);
    expect(pickD).toHaveLength(1);
    expect(pickD[0]).toMatchObject({
      questionNumber: 1,
      letter: "D",
      other: true,
    });

    const threeQs = qs.slice(0, 3);
    expect(parseOptionReply("5B", threeQs)).toEqual([]);

    expect(parseOptionReply("I live at 2a Park St", qs)).toEqual([]);
  });

  it('5. applyOptionPick sets matching field edited:true with "Added by you: ...", leaves others unchanged, and nothing becomes Confirmed', () => {
    const raw = "Need a modern website quickly. Budget around ₹25k.";
    const { ledger } = analyzeDeterministic(raw);
    const { draft } = buildBrief(ledger);
    const qs = draft.questions;
    const styleIdx = qs.findIndex((q) => q.option_family === "style");
    expect(styleIdx).toBeGreaterThanOrEqual(0);

    const [pick] = parseOptionReply(`${styleIdx + 1}B`, qs);
    const nextFields = applyOptionPick(draft.fields, pick, qs);

    const targetField = nextFields.assets_design!;
    expect(targetField.edited).toBe(true);
    expect(targetField.value).toBe(
      "Added by you: Photo-led showcase (client picked option B)"
    );
    expect(targetField.status).not.toBe("Confirmed");

    // Other fields unchanged and no previously non-Confirmed field becomes Confirmed
    for (const [k, field] of Object.entries(nextFields)) {
      if (k === "assets_design") continue;
      const prev = draft.fields[k as keyof typeof draft.fields];
      expect(field).toEqual(prev);
      if (prev?.status !== "Confirmed") {
        expect(field?.status).not.toBe("Confirmed");
      }
    }

    // Option D ("other") is not recorded
    const [otherPick] = parseOptionReply(`${styleIdx + 1}D`, qs);
    const afterOther = applyOptionPick(draft.fields, otherPick, qs);
    expect(afterOther).toEqual(draft.fields);
  });
});
