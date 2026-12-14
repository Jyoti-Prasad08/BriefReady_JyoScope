import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { POST as analyzePost } from "../src/app/api/analyze/route";
import {
  buildBrief,
  formatQuestionsAsUpwardTeam,
} from "../src/lib/core/briefBuilder";
import { buildOptionQuestion } from "../src/lib/core/options";
import { applyOptionPick, parseOptionReply } from "../src/lib/core/optionReply";
import {
  analyzeDeterministic,
  detectWorkflowModeHint,
} from "../src/lib/core/trackA";
import {
  hasUnquantifiedVagueTerm,
  verifyRequirement,
} from "../src/lib/core/verifier";
import { WorkflowModeSchema } from "../src/lib/schemas";

describe("BriefReady Broader Audience & Vague-Language Upgrades", () => {
  it("1. revision_feedback: flags 'pop', generates concrete A/B/C/D options, skips unmentioned budget/hosting", () => {
    const input = "make it pop, you know what I mean";
    expect(detectWorkflowModeHint(input)).toBe("revision_feedback");

    const parsedMode = WorkflowModeSchema.parse("revision_feedback");
    const trackA = analyzeDeterministic(input, { workflowMode: parsedMode });
    const popReq = trackA.ledger.requirements.find(
      (r) =>
        r.final_status === "Unclear" &&
        (r.evidence_quote ?? "").toLowerCase().includes("pop")
    );
    expect(popReq).toBeDefined();
    expect(popReq?.span).not.toBeNull();
    if (popReq?.span) {
      expect(input.slice(popReq.span.startChar, popReq.span.endChar)).toBe(
        popReq.evidence_quote
      );
    }

    const brief = buildBrief(trackA.ledger, { workflowMode: parsedMode });
    expect(brief.topBlockers).not.toContain("budget");
    expect(brief.topBlockers).not.toContain("hosting_deploy");
    expect(brief.topBlockers).not.toContain("platform_tech");

    const popQuestion = brief.draft.questions.find(
      (q) => q.decision === popReq?.decision
    );
    expect(popQuestion).toBeDefined();
    expect(popQuestion?.options).toHaveLength(4);
    expect(popQuestion?.question).toMatch(/Examples only, none assumed/i);

    if (popQuestion) {
      const picksA = parseOptionReply("1A", [popQuestion]);
      expect(picksA).toHaveLength(1);
      expect(picksA[0]?.code).toBe("1A");

      const picksD = parseOptionReply("1D", [popQuestion]);
      expect(picksD).toHaveLength(1);
      expect(picksD[0]?.code).toBe("1D");
      expect(picksD[0]?.other).toBe(false);
      const applied = applyOptionPick(brief.draft.fields, picksD[0], [
        popQuestion,
      ]);
      expect(applied[popQuestion.decision]?.status).toBe("Confirmed");
    }
  });

  it("2. general non-web: flags 'punchy', 'not too salesy', and 'end of month-ish' as Unclear, skips web hosting/pages", () => {
    const input =
      "Need something punchy for the launch, not too salesy, by end of month-ish.";
    const trackA = analyzeDeterministic(input, { projectType: "general" });

    const unclearQuotes = trackA.ledger.requirements
      .filter((r) => r.final_status === "Unclear")
      .map((r) => (r.evidence_quote ?? "").toLowerCase());

    expect(unclearQuotes.some((q) => q.includes("punchy"))).toBe(true);
    expect(unclearQuotes.some((q) => q.includes("not too salesy"))).toBe(true);
    expect(unclearQuotes.some((q) => q.includes("end of month-ish"))).toBe(
      true
    );

    const brief = buildBrief(trackA.ledger);
    expect(brief.topBlockers).not.toContain("pages_scope");
    expect(brief.topBlockers).not.toContain("hosting_deploy");

    const toneQuestion = brief.draft.questions.find(
      (q) => q.decision === "content"
    );
    expect(toneQuestion?.options?.length).toBeGreaterThanOrEqual(3);
    const dlQuestion = brief.draft.questions.find(
      (q) => q.decision === "deadline"
    );
    expect(dlQuestion?.options?.length).toBeGreaterThanOrEqual(3);
  });

  it("3. internal_task: flags 'better' and 'before the board meeting', produces Upward / Team tone with zero invoice/budget jargon", () => {
    const input =
      "Make the vendor report better before the board meeting. You know what I want.";
    expect(detectWorkflowModeHint(input)).toBe("internal_task");

    const parsedMode = WorkflowModeSchema.parse("internal_task");
    const trackA = analyzeDeterministic(input, { workflowMode: parsedMode });

    const unclearQuotes = trackA.ledger.requirements
      .filter((r) => r.final_status === "Unclear")
      .map((r) => (r.evidence_quote ?? "").toLowerCase());

    expect(unclearQuotes.some((q) => q.includes("better"))).toBe(true);
    expect(
      unclearQuotes.some((q) => q.includes("before the board meeting"))
    ).toBe(true);

    const brief = buildBrief(trackA.ledger, { workflowMode: parsedMode });
    expect(brief.topBlockers).not.toContain("budget");
    expect(brief.draft.questions.some((q) => q.decision === "budget")).toBe(
      false
    );
    expect(brief.draft.questions.length).toBeGreaterThan(0);

    const upwardMsg = formatQuestionsAsUpwardTeam(brief.draft.questions, {
      recipientName: "Aditi",
    });
    expect(upwardMsg).toMatch(/Aditi/);
    expect(upwardMsg).not.toMatch(/\b(?:invoice|quote|budget|freelancer)\b/i);
    expect(upwardMsg).not.toContain("/r#");
  });

  it("4. Hinglish + budget + speed: flags 'fresh', approximate budget, 'jaldi', generates concrete options", () => {
    const input =
      "Bhaiya logo thoda fresh sa chahiye, budget lagbhag 10k, jaldi chahiye.";
    const trackA = analyzeDeterministic(input);

    const freshReq = trackA.ledger.requirements.find(
      (r) =>
        r.final_status === "Unclear" &&
        (r.evidence_quote ?? "").toLowerCase().includes("fresh")
    );
    const budgetReq = trackA.ledger.requirements.find(
      (r) => r.decision === "budget" && r.final_status === "Unclear"
    );
    const jaldiReq = trackA.ledger.requirements.find(
      (r) =>
        r.decision === "deadline" &&
        r.final_status === "Unclear" &&
        (r.evidence_quote ?? "").toLowerCase().includes("jaldi")
    );

    expect(freshReq).toBeDefined();
    expect(budgetReq).toBeDefined();
    expect(jaldiReq).toBeDefined();

    const brief = buildBrief(trackA.ledger);
    const styleQ = brief.draft.questions.find(
      (q) => q.decision === "assets_design"
    );
    const budgetQ = brief.draft.questions.find((q) => q.decision === "budget");
    const speedQ = brief.draft.questions.find((q) => q.decision === "deadline");

    expect(styleQ?.options?.length).toBeGreaterThanOrEqual(3);
    expect(budgetQ?.options?.length).toBeGreaterThanOrEqual(3);
    expect(speedQ?.options?.length).toBeGreaterThanOrEqual(3);

    const styleOpt = buildOptionQuestion("assets_design", "fresh", input);
    expect(styleOpt?.options).toHaveLength(4);
  });

  it("5. Compound noun non-regression & verifier temporal/Hinglish guards", () => {
    const safeInput =
      "Need a clean energy website with a pop-up modal and modern art gallery by 20 March 2026.";
    const trackA = analyzeDeterministic(safeInput);

    const falseVague = trackA.ledger.requirements.filter(
      (r) =>
        r.final_status === "Unclear" &&
        /\b(?:pop|clean|modern)\b/i.test(r.evidence_quote ?? "")
    );
    expect(falseVague).toHaveLength(0);

    const popupVerified = verifyRequirement(
      "Add a pop-up modal for newsletter signup.",
      {
        decision: "features",
        slot_key: "feat_popup",
        proposed_status: "Confirmed",
        facet: "requirement",
        summary: "pop-up modal",
        evidence_quote: "pop-up modal",
        contradicts_slot_key: null,
      },
      [],
      0
    );
    expect(popupVerified.final_status).toBe("Confirmed");

    expect(hasUnquantifiedVagueTerm("thoda aur acha")).toBe(true);
    expect(hasUnquantifiedVagueTerm("jhakaas")).toBe(true);
    expect(hasUnquantifiedVagueTerm("solid")).toBe(true);

    const ishVerified = verifyRequirement(
      "Launch by Friday-ish if possible.",
      {
        decision: "deadline",
        slot_key: "target_deadline",
        proposed_status: "Confirmed",
        facet: "constraint",
        summary: "Friday-ish",
        evidence_quote: "Friday-ish",
        contradicts_slot_key: null,
      },
      [],
      0
    );
    expect(ishVerified.final_status).toBe("Unclear");

    const soonishVerified = verifyRequirement(
      "We need the landing page soonish.",
      {
        decision: "deadline",
        slot_key: "target_deadline",
        proposed_status: "Confirmed",
        facet: "constraint",
        summary: "soonish",
        evidence_quote: "soonish",
        contradicts_slot_key: null,
      },
      [],
      0
    );
    expect(soonishVerified.final_status).toBe("Unclear");
  });

  it("6. /api/analyze threads optional workflowMode cleanly in deterministic fallback", async () => {
    const req = new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.42" },
      body: JSON.stringify({
        text: "make it pop, you know what I mean",
        workflowMode: "revision_feedback",
        simulateOutage: true,
      }),
    });
    const res = await analyzePost(req);
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ledger: { workflow_mode?: string };
      draft: { workflow_mode?: string };
      topBlockers: string[];
    };
    expect(json.ledger.workflow_mode).toBe("revision_feedback");
    expect(json.draft.workflow_mode).toBe("revision_feedback");
    expect(json.topBlockers).not.toContain("budget");
    expect(json.topBlockers).not.toContain("hosting_deploy");
  });

  it("7. 'make it pop, you know what I mean' in revision_feedback produces A/B/C/D options without budget/hosting questions and is wired end-to-end", async () => {
    const req = new Request("http://localhost/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": "10.0.0.43" },
      body: JSON.stringify({
        maskedText: "make it pop, you know what I mean",
        workflowMode: "revision_feedback",
        simulateOutage: true,
      }),
    });
    const res = await analyzePost(req);
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      draft: {
        workflow_mode?: string;
        questions: Array<{
          decision: string;
          question: string;
          options?: Array<{ letter: string; text: string }>;
        }>;
      };
      topBlockers: string[];
    };
    expect(json.draft.workflow_mode).toBe("revision_feedback");
    expect(json.topBlockers).not.toContain("budget");
    expect(json.topBlockers).not.toContain("hosting_deploy");
    const decisions = json.draft.questions.map((q) => q.decision);
    expect(decisions).not.toContain("budget");
    expect(decisions).not.toContain("hosting_deploy");

    const popQ = json.draft.questions.find((q) => q.decision === "assets_design");
    expect(popQ).toBeDefined();
    expect(popQ?.options?.map((o) => o.letter)).toEqual(["A", "B", "C", "D"]);

    const workspaceSrc = readFileSync(
      path.resolve(__dirname, "../src/components/Workspace.tsx"),
      "utf8"
    );
    const auditTabsSrc = readFileSync(
      path.resolve(__dirname, "../src/components/AuditTabs.tsx"),
      "utf8"
    );
    expect(workspaceSrc).toContain("workflowMode={workflowMode}");
    expect(workspaceSrc).toContain("onChangeWorkflowMode={handleChangeWorkflowMode}");
    expect(auditTabsSrc).toContain("workflowMode={activeWorkflowMode}");
  });
});
