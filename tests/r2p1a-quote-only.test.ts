import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { analyzeDeterministic } from "../src/lib/core/trackA";
import { buildBrief, TBC_TEXT } from "../src/lib/core/briefBuilder";
import { composeSignOff } from "../src/lib/core/signoff";
import { monotonicMerge, verifyTrackBProposals } from "../src/lib/core/merge";
import { maskWithOffsetMap } from "../src/lib/core/privacy";
import { segmentText } from "../src/lib/core/segmenter";
import type { ProposedRequirement } from "../src/lib/schemas";

function normalizeWs(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

describe("1A — Quote-Only Output", () => {
  it("never surfaces Track B item.summary in brief fields, checklist lines, or sign-off", () => {
    const raw = "I need a website for my bakery.";
    const { ledger: trackA } = analyzeDeterministic(raw);
    const mask = maskWithOffsetMap(raw);
    const clauses = segmentText(raw);

    const proposal: ProposedRequirement = {
      decision: "deliverable",
      slot_key: "primary_deliverable",
      proposed_status: "Confirmed",
      facet: "requirement",
      summary: "Online ordering with Razorpay payments and customer login",
      evidence_quote: "website for my bakery",
      contradicts_slot_key: null,
    };

    const verifiedB = verifyTrackBProposals(
      raw,
      mask.maskedText,
      mask.segments,
      [proposal],
      clauses,
      0
    );
    const merged = monotonicMerge(trackA, verifiedB);
    const { draft, checklist } = buildBrief(merged);
    const signOff = composeSignOff(merged);

    const outputs: string[] = [
      ...Object.values(draft.fields).map((f) => f?.value ?? ""),
      ...checklist.deliverables.map((i) => i.summary),
      ...checklist.responsibilities.map((i) => i.summary),
      ...checklist.notIncluded.map((i) => i.summary),
      ...checklist.toBeConfirmed.map((i) => i.summary),
      draft.sign_off_text,
      signOff,
    ];

    for (const out of outputs) {
      expect(out).not.toMatch(/razorpay|login|ordering/i);
    }

    // Also verify directly when Track B's verified item enters the ledger
    const trackBOnly = monotonicMerge({ ...trackA, requirements: [] }, verifiedB);
    const bBrief = buildBrief(trackBOnly);
    const bSignOff = composeSignOff(trackBOnly);
    const bOutputs = [
      ...Object.values(bBrief.draft.fields).map((f) => f?.value ?? ""),
      ...bBrief.checklist.deliverables.map((i) => i.summary),
      ...bBrief.checklist.responsibilities.map((i) => i.summary),
      ...bBrief.checklist.notIncluded.map((i) => i.summary),
      ...bBrief.checklist.toBeConfirmed.map((i) => i.summary),
      bBrief.draft.sign_off_text,
      bSignOff,
    ];
    for (const out of bOutputs) {
      expect(out).not.toMatch(/razorpay|login|ordering/i);
    }
    expect(bBrief.draft.fields.deliverable?.value).toBe("website for my bakery");
  });

  it("rejects Track B features proposal whose quote is only a deliverable phrase ('website for my bakery')", () => {
    const raw = "I need a website for my bakery.";
    const mask = maskWithOffsetMap(raw);
    const clauses = segmentText(raw);

    const proposal: ProposedRequirement = {
      decision: "features",
      slot_key: "bakery_features",
      proposed_status: "Confirmed",
      facet: "requirement",
      summary: "Online ordering with Razorpay payments and customer login",
      evidence_quote: "website for my bakery",
      contradicts_slot_key: null,
    };

    const verified = verifyTrackBProposals(
      raw,
      mask.maskedText,
      mask.segments,
      [proposal],
      clauses,
      0
    );
    expect(verified).toHaveLength(1);
    expect(verified[0].final_status).not.toBe("Confirmed");
  });

  it("property: every non-TBC Track A brief value split on ' · ' is a substring of rawSource", () => {
    const datasetPath = path.resolve(process.cwd(), "eval/dataset.json");
    const dataset = JSON.parse(fs.readFileSync(datasetPath, "utf8")) as {
      cases: Array<{ id: string; text: string }>;
    };

    expect(dataset.cases.length).toBeGreaterThan(0);

    for (const c of dataset.cases) {
      const { ledger } = analyzeDeterministic(c.text);
      const { draft } = buildBrief(ledger);
      const normSource = normalizeWs(c.text);

      for (const field of Object.values(draft.fields)) {
        if (!field || field.value === TBC_TEXT) continue;
        const parts = field.value.split(" · ");
        for (const part of parts) {
          expect(
            normSource.includes(normalizeWs(part)),
            `Case ${c.id} field ${field.decision}: "${part}" not found in source`
          ).toBe(true);
        }
      }
    }
  });
});
