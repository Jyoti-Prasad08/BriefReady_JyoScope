import { buildBrief } from "@/lib/core/briefBuilder";
import { assertSafetyInvariants } from "@/lib/core/invariants";
import { reconcileTurn } from "@/lib/core/ledger";
import { maskWithOffsetMap } from "@/lib/core/privacy";
import { analyzeDeterministic } from "@/lib/core/trackA";
import type { ProjectType, WorkflowMode } from "@/lib/schemas";
import {
  createEmptyWorkspaceDraft,
  type BriefIndex,
  type StoredBriefEntry,
} from "@/lib/storage/drafts";

function buildTurn0DemoEntry(params: {
  id: string;
  title: string;
  rawText: string;
  projectType: ProjectType;
  workflowMode: WorkflowMode;
  projectTitle?: string;
}): StoredBriefEntry {
  const maskRes = maskWithOffsetMap(params.rawText);
  const trackA = analyzeDeterministic(params.rawText, {
    projectType: params.projectType,
    workflowMode: params.workflowMode,
    maskedSource: maskRes.maskedText,
  });
  const built = buildBrief(trackA.ledger, {
    workflowMode: params.workflowMode,
    signOffOptions: {
      includeExcluded: true,
      includeRevisions: false,
      revisionsCount: 2,
      projectTitle: params.projectTitle ?? "",
    },
  });
  assertSafetyInvariants(trackA.ledger, built.draft);

  const now = new Date().toISOString();
  return {
    id: params.id,
    title: params.title,
    updatedAt: now,
    snapshot: {
      ...createEmptyWorkspaceDraft(),
      savedAt: now,
      rawText: params.rawText,
      analyzedRawText: params.rawText,
      projectTypeChoice: params.projectType,
      workflowMode: params.workflowMode,
      analysisMode: "deterministic_fallback",
      fallbackReason: "demo_workspace",
      ledger: trackA.ledger,
      apiLedger: trackA.ledger,
      draft: built.draft,
      signOffOptions: {
        includeExcluded: true,
        includeRevisions: false,
        revisionsCount: 2,
        projectTitle: params.projectTitle ?? "",
      },
    },
  };
}

function buildMultiTurnDemoEntry(params: {
  id: string;
  title: string;
  turn0Text: string;
  turn1Reply: string;
  projectType: ProjectType;
  workflowMode: WorkflowMode;
  projectTitle: string;
  scopeLocked?: boolean;
  includeRevisions?: boolean;
  demoFollowUpText?: string;
}): StoredBriefEntry {
  const mask0 = maskWithOffsetMap(params.turn0Text);
  const turn0 = analyzeDeterministic(params.turn0Text, {
    projectType: params.projectType,
    workflowMode: params.workflowMode,
    maskedSource: mask0.maskedText,
  });
  const built0 = buildBrief(turn0.ledger, {
    workflowMode: params.workflowMode,
  });
  assertSafetyInvariants(turn0.ledger, built0.draft);

  const mask1 = maskWithOffsetMap(params.turn1Reply);
  const turn1 = analyzeDeterministic(params.turn1Reply, {
    projectType: turn0.ledger.project_type,
    workflowMode: params.workflowMode,
    turnId: 1,
    maskedSource: mask1.maskedText,
  });
  const reconciled = reconcileTurn(
    turn0.ledger,
    1,
    params.turn1Reply,
    turn1.ledger.requirements,
    {
      maskedReply: mask1.maskedText,
      existingDraft: built0.draft,
    }
  );
  const built1 = buildBrief(reconciled.previewLedger, {
    existingDraft: built0.draft,
    workflowMode: params.workflowMode,
    signOffOptions: {
      includeExcluded: true,
      includeRevisions: Boolean(params.includeRevisions),
      revisionsCount: 2,
      projectTitle: params.projectTitle,
    },
  });
  assertSafetyInvariants(reconciled.previewLedger, built1.draft);

  const now = new Date().toISOString();
  return {
    id: params.id,
    title: params.title,
    updatedAt: now,
    snapshot: {
      ...createEmptyWorkspaceDraft(),
      savedAt: now,
      rawText: params.turn0Text,
      analyzedRawText: params.turn0Text,
      projectTypeChoice: params.projectType,
      workflowMode: params.workflowMode,
      analysisMode: "deterministic_fallback",
      fallbackReason: "demo_workspace",
      ledger: reconciled.previewLedger,
      apiLedger: reconciled.previewLedger,
      draft: built1.draft,
      signOffOptions: {
        includeExcluded: true,
        includeRevisions: Boolean(params.includeRevisions),
        revisionsCount: 2,
        projectTitle: params.projectTitle,
        milestonePreset: "50_50",
        paidMilestoneIds: params.scopeLocked ? ["50_50:m1"] : [],
      },
      scopeLocked: Boolean(params.scopeLocked),
      demoFollowUpText: params.demoFollowUpText ?? null,
    },
  };
}

/**
 * Builds 3 invariant-verified demo briefs covering:
 * 1) New Turn 0 non-web copywriting brief
 * 2) Mid-reply-loop website brief (Turn 0 + Turn 1 reconciled)
 * 3) Post-sign-off scope-creep brief (Turn 0 + Turn 1 locked + follow-up creep)
 */
export function buildDemoBriefIndex(): BriefIndex {
  const newNonWebBrief = buildTurn0DemoEntry({
    id: "demo_new_copywriting",
    title: "1. Launch Copy (New · Non-Web)",
    rawText:
      "Need product launch copy and 5 email drip sequences — something punchy, not too salesy, by end of month-ish. Budget around ₹25,000. No paid ad copy.",
    projectType: "general",
    workflowMode: "new_project",
    projectTitle: "Product Launch Copy",
  });

  const midReplyBrief = buildMultiTurnDemoEntry({
    id: "demo_mid_reply_loop",
    title: "2. Dental Clinic Site (Turn 1 Reply)",
    turn0Text:
      "Need a 4-page dental clinic website with appointment booking. Budget around ₹30,000. Exclude blog.",
    turn1Reply:
      "Confirmed budget is ₹32,000 fixed. Launch by 25 May 2026. Client will provide doctor photos and clinic copy by 5 May 2026.",
    projectType: "website",
    workflowMode: "new_project",
    projectTitle: "Dental Clinic Website",
  });

  const postSignOffCreepBrief = buildMultiTurnDemoEntry({
    id: "demo_post_signoff_creep",
    title: "3. Aroma Bakery (Post-Sign-Off Creep)",
    turn0Text:
      "Need a 5-page bakery website with order inquiry form by 20 June 2026. Budget is ₹45,000. No online payments or blog section.",
    turn1Reply:
      "Confirmed budget is ₹45,000 fixed and launch on 20 June 2026. Include 2 rounds of revisions.",
    projectType: "website",
    workflowMode: "new_project",
    projectTitle: "Aroma Bakery Website",
    scopeLocked: true,
    includeRevisions: true,
    demoFollowUpText:
      "Also add a blog section and Razorpay online payments by the same launch date.",
  });

  return {
    version: 3,
    activeId: newNonWebBrief.id,
    briefs: [newNonWebBrief, midReplyBrief, postSignOffCreepBrief],
  };
}
