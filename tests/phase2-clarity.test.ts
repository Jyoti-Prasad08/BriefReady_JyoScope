import { readFileSync } from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AuditTabs } from "@/components/AuditTabs";
import { BriefEditor } from "@/components/BriefEditor";
import { SignOffPanel } from "@/components/SignOffPanel";
import { StatusBadge } from "@/components/StatusBadge";
import { GapSection } from "@/components/landing/GapSection";
import { HeroSection } from "@/components/landing/HeroSection";
import { HowItWorksSection } from "@/components/landing/HowItWorksSection";
import { TrustSection } from "@/components/landing/TrustSection";
import { TryItSection } from "@/components/landing/TryItSection";
import { buildBrief } from "@/lib/core/briefBuilder";
import { DEFAULT_LOCALE, t } from "@/lib/core/i18n";
import { assertSafetyInvariants } from "@/lib/core/invariants";
import {
  DECISION_ORDER,
  formatCanonicalQuestion,
  getDecisionPriority,
} from "@/lib/core/rubric";
import { evaluatePostSignOffCreep } from "@/lib/core/scopeCreep";
import { analyzeDeterministic } from "@/lib/core/trackA";
import { buildDemoBriefIndex } from "@/lib/demoWorkspace";
import { formatStatusLabel } from "@/lib/displayLabels";

const ROOT = path.resolve(__dirname, "..");

function readProjectFile(relPath: string): string {
  return readFileSync(path.join(ROOT, relPath), "utf8");
}

describe("Phase 2 — First-Run Clarity, Client-Safe Preview, Landing Copy, Demo Workspace & Non-Web Support", () => {
  it("Item 9: keeps 12 decision keys while giving writers, marketers, and internal tasks tailored non-web questions without hosting/domain/pages", () => {
    expect(DECISION_ORDER).toHaveLength(12);

    const copywritingText =
      "Need product launch email copy and 5 blog articles — punchy, not too salesy, by end of month-ish.";
    const copyTrackA = analyzeDeterministic(copywritingText, {
      projectType: "general",
    });
    const copyBrief = buildBrief(copyTrackA.ledger);

    expect(copyBrief.topBlockers).not.toContain("hosting_deploy");
    expect(copyBrief.topBlockers).not.toContain("pages_scope");
    expect(copyBrief.topBlockers).not.toContain("platform_tech");

    const copyQuestionsText = copyBrief.draft.questions
      .map((q) => q.question)
      .join("\n");
    expect(copyQuestionsText).not.toMatch(/\b(?:hosting|web address|domain)\b/i);
    expect(copyQuestionsText).not.toMatch(/\bpages, screens\b/i);

    const copyPriorityDeliverable = getDecisionPriority(
      "deliverable",
      "general",
      "new_project",
      copywritingText
    );
    const copyPriorityHosting = getDecisionPriority(
      "hosting_deploy",
      "general",
      "new_project",
      copywritingText
    );
    expect(copyPriorityDeliverable).toBe("P0");
    expect(copyPriorityHosting).toBe("P2");

    const marketingText =
      "Need an Instagram reels and Meta ad campaign for our Diwali sale, budget around ₹30,000.";
    const marketingTrackA = analyzeDeterministic(marketingText, {
      projectType: "general",
    });
    const marketingBrief = buildBrief(marketingTrackA.ledger);
    expect(marketingBrief.topBlockers).not.toContain("hosting_deploy");
    expect(marketingBrief.topBlockers).not.toContain("pages_scope");

    const internalText =
      "Prepare the Q3 vendor comparison deck for our manager before the board meeting.";
    const internalTrackA = analyzeDeterministic(internalText, {
      workflowMode: "internal_task",
    });
    const internalBrief = buildBrief(internalTrackA.ledger, {
      workflowMode: "internal_task",
    });
    expect(internalBrief.topBlockers).not.toContain("hosting_deploy");
    expect(internalBrief.topBlockers).not.toContain("pages_scope");
    expect(internalBrief.topBlockers).not.toContain("budget");

    const copyDelivQ = formatCanonicalQuestion(
      "deliverable",
      null,
      "new_project",
      { projectType: "general", rawSource: copywritingText }
    );
    expect(copyDelivQ).not.toMatch(/\bbuild\b/i);
    expect(copyDelivQ).toMatch(/\b(?:copy|asset|deliverable)\b/i);
  });

  it("Item 8: buildDemoBriefIndex returns 3 valid briefs at distinct turns including a non-web brief and post-sign-off scope-creep", () => {
    const index = buildDemoBriefIndex();
    expect(index.version).toBe(3);
    expect(index.briefs).toHaveLength(3);

    const [bNew, bMid, bCreep] = index.briefs;
    expect(index.activeId).toBe(bNew.id);

    // 1. New (Turn 0) non-web copywriting brief
    expect(bNew.snapshot.ledger?.turns).toHaveLength(1);
    expect(bNew.snapshot.ledger?.project_type).toBe("general");
    assertSafetyInvariants(bNew.snapshot.ledger!, bNew.snapshot.draft!);

    // 2. Mid-reply-loop (Turn 0 + Turn 1)
    expect(bMid.snapshot.ledger?.turns.length).toBeGreaterThanOrEqual(2);
    assertSafetyInvariants(bMid.snapshot.ledger!, bMid.snapshot.draft!);

    // 3. Post-sign-off scope-creep brief
    expect(bCreep.snapshot.scopeLocked).toBe(true);
    expect(bCreep.snapshot.demoFollowUpText?.trim().length).toBeGreaterThan(10);
    assertSafetyInvariants(bCreep.snapshot.ledger!, bCreep.snapshot.draft!);

    const followUp = bCreep.snapshot.demoFollowUpText!;
    const followTrackA = analyzeDeterministic(followUp, {
      projectType: bCreep.snapshot.ledger!.project_type,
      turnId: 2,
    });
    const creepReport = evaluatePostSignOffCreep(
      bCreep.snapshot.ledger!,
      followTrackA.ledger.requirements,
      followUp,
      bCreep.snapshot.draft!.fields
    );
    expect(creepReport.hasCreep).toBe(true);

    const bridgeSrc = readProjectFile("src/app/workspace/WorkspacePresetBridge.tsx");
    expect(bridgeSrc).toContain("demo");
    expect(bridgeSrc).toContain("buildDemoBriefIndex");
  });

  it("Item 5: Audit tab shows What's unclear (3-5 plain lines) and Message you can send first, moving telemetry into Audit details drawer", () => {
    const raw =
      "Hi, we need a modern website quickly for our studio. Maybe around 25k. Exclude blog.";
    const { ledger } = analyzeDeterministic(raw, { projectType: "website" });
    const built = buildBrief(ledger);

    const html = renderToStaticMarkup(
      React.createElement(AuditTabs, {
        activeTab: "audit",
        onChangeTab: () => {},
        ledger,
        draft: built.draft,
        checklist: built.checklist,
        topBlockers: built.topBlockers,
        selectedRequirementId: null,
        onSelectRequirement: () => {},
        onEditBriefField: () => {},
        onResetBriefField: () => {},
        onResolveConflict: () => {},
        checkedChecklistIds: [],
        removedChecklistIds: [],
        customChecklistItems: [],
        onToggleChecklist: () => {},
        onAddChecklistItem: () => {},
        onRemoveChecklistItem: () => {},
        questionTone: "chat",
        onChangeQuestionTone: () => {},
        onChangeQuestions: () => {},
        signOffOptions: {
          includeExcluded: true,
          includeRevisions: false,
          revisionsCount: 2,
          projectTitle: "",
        },
        onChangeSignOffOptions: () => {},
        onCopy: () => {},
        blockedByCode: [
          {
            category: "budget",
            code: "DOWNGRADE_VAGUE_ESTIMATE",
            claimed_status: "Confirmed",
            result_status: "Unclear",
            quote: "around 25k",
          },
        ],
        usedAi: true,
      })
    );

    expect(html).toContain("What&#x27;s unclear");
    expect(html).toContain("Message you can send");
    expect(html).toContain("Audit details");

    const unclearIdx = html.indexOf("What&#x27;s unclear");
    const msgIdx = html.indexOf("Message you can send");
    const drawerIdx = html.indexOf("Audit details");
    expect(unclearIdx).toBeGreaterThan(-1);
    expect(msgIdx).toBeGreaterThan(unclearIdx);
    expect(drawerIdx).toBeGreaterThan(msgIdx);

    // Technical telemetry must NOT be rendered outside the collapsed Audit details drawer
    expect(html).not.toContain("Blocked by code");
    expect(html).not.toContain("Coverage Check");
    expect(html).not.toContain("Safety checks live");
  });

  it("Item 6: replaces technical jargon in main flow with plain labels and provides Client-Safe Preview in BriefEditor & SignOffPanel", () => {
    expect(formatStatusLabel("Excluded")).toBe("Not included");
    expect(formatStatusLabel("Needs Review")).toBe("Check wording");
    expect(formatStatusLabel("Excluded", true)).toBe("Excluded");
    expect(formatStatusLabel("Needs Review", true)).toBe("Needs Review");

    const excludedBadge = renderToStaticMarkup(
      React.createElement(StatusBadge, { variant: "Excluded" })
    );
    expect(excludedBadge).toContain("Not included");
    expect(excludedBadge).not.toContain("Excluded");

    const reviewBadge = renderToStaticMarkup(
      React.createElement(StatusBadge, { variant: "Needs Review" })
    );
    expect(reviewBadge).toContain("Check wording");
    expect(reviewBadge).not.toContain("Needs Review");

    expect(t(DEFAULT_LOCALE, "instantTrackA")).not.toMatch(/Track A/i);

    const raw =
      "Need a 4-page bakery website. Budget is ₹30,000. Exclude blog.";
    const { ledger } = analyzeDeterministic(raw, { projectType: "website" });
    const built = buildBrief(ledger);

    const briefHtml = renderToStaticMarkup(
      React.createElement(BriefEditor, {
        ledger,
        draft: built.draft,
        onEditField: () => {},
        onResetField: () => {},
        onCopy: () => {},
      })
    );
    expect(briefHtml).toContain("Client-Safe Preview");

    const signOffHtml = renderToStaticMarkup(
      React.createElement(SignOffPanel, {
        ledger,
        draftFields: built.draft.fields,
        options: {
          includeExcluded: true,
          includeRevisions: false,
          revisionsCount: 2,
          projectTitle: "Aroma Bakery",
        },
        onChangeOptions: () => {},
        onCopy: () => {},
      })
    );
    expect(signOffHtml).toContain("Client-Safe Preview");
  });

  it("Item 7: HeroSection and GapSection lead with user pain, drop FCR/UTF-16/Guard details to HowItWorks/Trust, and keep Honesty Card", () => {
    const heroHtml = renderToStaticMarkup(React.createElement(HeroSection));
    const gapHtml = renderToStaticMarkup(React.createElement(GapSection));
    const howHtml = renderToStaticMarkup(React.createElement(HowItWorksSection));
    const trustHtml = renderToStaticMarkup(React.createElement(TrustSection));
    const tryItHtml = renderToStaticMarkup(React.createElement(TryItSection));

    expect(heroHtml).toContain("Client sent something vague?");
    expect(heroHtml).toContain(
      "Paste it, get the questions to ask and a safe scope summary"
    );
    expect(heroHtml).toContain("Open Demo Workspace");
    expect(heroHtml).toContain("/workspace?demo=1");

    expect(heroHtml).not.toMatch(/\bFCR\b/);
    expect(heroHtml).not.toContain("UTF-16");
    expect(heroHtml).not.toContain("Guard #");
    expect(gapHtml).not.toMatch(/\bFCR\b/);
    expect(gapHtml).not.toContain("UTF-16");
    expect(tryItHtml).not.toContain("UTF-16");

    expect(howHtml).toContain("UTF-16");
    expect(trustHtml).toContain("Honesty Card");
    expect(trustHtml).toContain("FCR");
    expect(trustHtml).toContain("UTF-16");
  });
});
