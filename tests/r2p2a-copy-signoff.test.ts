import { describe, expect, it } from "vitest";
import {
  ADDED_BY_YOU,
  buildBriefText,
  fieldInputValue,
  normalizeFieldEdit,
  SIGNOFF_ADDED,
  TBC,
} from "@/lib/core/briefText";
import { DECISION_ORDER, DECISION_RUBRIC } from "@/lib/core/rubric";
import { composeSignOff } from "@/lib/core/signoff";
import { analyzeDeterministic } from "@/lib/core/trackA";
import type { DecisionKey, DraftField, ScopeLedger } from "@/lib/schemas";

const BASE_LEDGER: ScopeLedger = {
  id: "l1",
  project_type: "website",
  turns: [
    {
      turn_id: 0,
      raw_source:
        "Need a 4-page bakery website. Budget is ₹30,000. No online payments.",
      masked_source:
        "Need a 4-page bakery website. Budget is ₹30,000. No online payments.",
      created_at: "2026-01-01T00:00:00.000Z",
    },
  ],
  requirements: [
    {
      id: "r1",
      decision: "deliverable",
      slot_key: "deliverable:main",
      facet: "requirement",
      summary: "4-page bakery website",
      evidence_quote: "4-page bakery website",
      span: { startChar: 7, endChar: 28 },
      origin_turn_id: 0,
      superseded_by_turn: null,
      proposed_status: "Confirmed",
      verification_status: "verified_exact",
      final_status: "Confirmed",
      source: "trackA",
      verifierTrace: [],
      contradicts_slot_key: null,
    },
    {
      id: "r2",
      decision: "budget",
      slot_key: "budget:main",
      facet: "constraint",
      summary: "₹30,000",
      evidence_quote: "₹30,000",
      span: { startChar: 40, endChar: 47 },
      origin_turn_id: 0,
      superseded_by_turn: null,
      proposed_status: "Confirmed",
      verification_status: "verified_exact",
      final_status: "Confirmed",
      source: "trackA",
      verifierTrace: [],
      contradicts_slot_key: null,
    },
    {
      id: "r3",
      decision: "exclusions",
      slot_key: "exclusions:nopay",
      facet: "constraint",
      summary: "No online payments",
      evidence_quote: "No online payments",
      span: { startChar: 49, endChar: 67 },
      origin_turn_id: 0,
      superseded_by_turn: null,
      proposed_status: "Excluded",
      verification_status: "verified_exact",
      final_status: "Excluded",
      source: "trackA",
      verifierTrace: [],
      contradicts_slot_key: null,
    },
  ],
  diff_actions: [],
};

const SNAPSHOT_BEFORE_CHANGE =
  "Aroma Bakery — Scope Sign-Off\n\nConfirmed Scope:\n- Deliverable: 4-page bakery website\n- Budget: ₹30,000\n\nExplicitly Excluded:\n- No online payments\n\nTo Be Confirmed:\n- Pages & Scope: To be confirmed\n- Core Features: To be confirmed\n- Target Deadline: To be confirmed\n- Content & Copy: To be confirmed\n- Brand & Design Style: To be confirmed\n- Responsibilities: To be confirmed\n- Platform & Tools: To be confirmed\n- Hosting & Launch Setup: To be confirmed\n- Acceptance & Sign-Off: To be confirmed\n\nRevisions: 2 rounds of revisions included.";

describe("r2p2a: buildBriefText, composeSignOff with edits, normalizeFieldEdit", () => {
  it("a. buildBriefText includes only verbatim source substrings, labels, header, TBC, or Added by you", () => {
    const source = "Need a 4-page bakery website. Budget is ₹30,000.";
    const { ledger } = analyzeDeterministic(source, { projectType: "website" });
    const text = buildBriefText(ledger, {});
    const lines = text.split("\n");

    expect(lines[0]).toBe("Project brief");
    expect(lines).toHaveLength(1 + DECISION_ORDER.length);
    expect(text).not.toContain("|");

    for (let i = 0; i < DECISION_ORDER.length; i++) {
      const decision = DECISION_ORDER[i];
      const label = DECISION_RUBRIC[decision].label;
      const line = lines[i + 1];
      expect(line.startsWith(`${label}: `)).toBe(true);
      const rest = line.slice(`${label}: `.length);
      if (rest === TBC || rest.startsWith(`${ADDED_BY_YOU}: `)) continue;

      const parts = rest.split(" · ");
      for (const part of parts) {
        expect(part.startsWith("“") && part.endsWith("”")).toBe(true);
        const quote = part.slice(1, -1);
        expect(source.includes(quote)).toBe(true);
      }
    }
  });

  it("b. edited content field renders as 'Content & Copy: Added by you: Client provides text and photos'", () => {
    const draftFields: Partial<Record<DecisionKey, DraftField>> = {
      content: {
        decision: "content",
        label: DECISION_RUBRIC.content.label,
        value: "Client provides text and photos",
        status: "Missing",
        edited: true,
        source_requirement_ids: [],
      },
    };
    const text = buildBriefText(BASE_LEDGER, draftFields);
    expect(text).toContain(
      `Content & Copy: ${ADDED_BY_YOU}: Client provides text and photos`
    );
  });

  it("c. composeSignOff without draftFields is byte-identical to pre-change output", () => {
    const out = composeSignOff(BASE_LEDGER, {
      projectTitle: "Aroma Bakery",
      includeRevisions: true,
      revisionsCount: 2,
    });
    expect(out).toBe(SNAPSHOT_BEFORE_CHANGE);
  });

  it("d. composeSignOff with edited field lists it under SIGNOFF_ADDED and removes it from Confirmed and To Be Confirmed", () => {
    const draftFields: Partial<Record<DecisionKey, DraftField>> = {
      content: {
        decision: "content",
        label: DECISION_RUBRIC.content.label,
        value: "Client provides text and photos",
        status: "Missing",
        edited: true,
        source_requirement_ids: [],
      },
      budget: {
        decision: "budget",
        label: DECISION_RUBRIC.budget.label,
        value: "₹35,000 fixed",
        status: "Confirmed",
        edited: true,
        source_requirement_ids: ["r2"],
      },
    };

    const out = composeSignOff(
      BASE_LEDGER,
      { projectTitle: "Aroma Bakery" },
      draftFields
    );

    expect(out).toContain(`${SIGNOFF_ADDED}:`);
    expect(out).toContain("Content & Copy: Client provides text and photos");
    expect(out).toContain("Budget: ₹35,000 fixed");

    const confirmedSection = out.split("Confirmed Scope:")[1].split("\n\n")[0];
    const tbcSection = out.split("To Be Confirmed:")[1];
    expect(confirmedSection).not.toContain("Client provides text and photos");
    expect(confirmedSection).not.toContain("Budget:");
    expect(tbcSection).not.toContain("Content & Copy");
    expect(tbcSection).not.toContain("Client provides text and photos");
    expect(tbcSection).not.toContain("Budget:");
  });

  it("e. draft field with value TBC and edited false changes nothing in composeSignOff", () => {
    const draftFields: Partial<Record<DecisionKey, DraftField>> = {
      content: {
        decision: "content",
        label: DECISION_RUBRIC.content.label,
        value: TBC,
        status: "Missing",
        edited: false,
        source_requirement_ids: [],
      },
    };
    const out = composeSignOff(
      BASE_LEDGER,
      {
        projectTitle: "Aroma Bakery",
        includeRevisions: true,
        revisionsCount: 2,
      },
      draftFields
    );
    expect(out).toBe(SNAPSHOT_BEFORE_CHANGE);
  });

  it("f. normalizeFieldEdit and fieldInputValue handle empty, TBC, and trimmed edits", () => {
    expect(normalizeFieldEdit("")).toEqual({ value: TBC, edited: false });
    expect(normalizeFieldEdit("  To be confirmed ")).toEqual({
      value: TBC,
      edited: false,
    });
    expect(normalizeFieldEdit("abc ")).toEqual({ value: "abc", edited: true });
    expect(fieldInputValue(TBC)).toBe("");
    expect(fieldInputValue("abc")).toBe("abc");
  });

  it("g. intentional-PII source quotes stay raw in buildBriefText", () => {
    const source = "Send files to baker@example.com for a 4-page bakery website.";
    const piiLedger: ScopeLedger = {
      id: "l-pii",
      project_type: "website",
      turns: [
        {
          turn_id: 0,
          raw_source: source,
          masked_source:
            "Send files to [EMAIL_1] for a 4-page bakery website.",
          created_at: "2026-01-01T00:00:00.000Z",
        },
      ],
      requirements: [
        {
          id: "r-pii",
          decision: "content",
          slot_key: "content:email",
          facet: "requirement",
          summary: "Send files to [EMAIL_1]",
          evidence_quote: "Send files to baker@example.com",
          span: { startChar: 0, endChar: 31 },
          origin_turn_id: 0,
          superseded_by_turn: null,
          proposed_status: "Confirmed",
          verification_status: "verified_exact",
          final_status: "Confirmed",
          source: "trackA",
          verifierTrace: [],
          contradicts_slot_key: null,
        },
      ],
      diff_actions: [],
    };
    const text = buildBriefText(piiLedger, {});
    expect(text).toContain("Content & Copy: “Send files to baker@example.com”");
  });
});
