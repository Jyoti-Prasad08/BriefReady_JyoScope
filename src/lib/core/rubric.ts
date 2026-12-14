import type {
  DecisionKey,
  DraftField,
  ProjectType,
  RequirementStatus,
  ScopeLedger,
  WorkflowMode,
} from "../schemas";

export type PriorityTier = "P0" | "P1" | "P2";

export type ChecklistGroup = "deliverables" | "responsibilities" | "not_included";

export interface DecisionRubricEntry {
  key: DecisionKey;
  label: string;
  checklistGroup: ChecklistGroup;
  basePriority: PriorityTier;
  priorityByProjectType: Record<ProjectType, PriorityTier>;
  canonicalQuestion: string;
}

export const DECISION_ORDER: readonly DecisionKey[] = [
  "deliverable",
  "pages_scope",
  "features",
  "exclusions",
  "deadline",
  "budget",
  "content",
  "assets_design",
  "responsibilities",
  "platform_tech",
  "hosting_deploy",
  "terms_acceptance",
] as const;

export const DECISION_RUBRIC: Record<DecisionKey, DecisionRubricEntry> = {
  deliverable: {
    key: "deliverable",
    label: "Deliverable",
    checklistGroup: "deliverables",
    basePriority: "P0",
    priorityByProjectType: {
      website: "P0",
      app: "P0",
      design: "P0",
      general: "P0",
    },
    canonicalQuestion: "What exact final product or deliverable should we build for you?",
  },
  pages_scope: {
    key: "pages_scope",
    label: "Pages & Scope",
    checklistGroup: "deliverables",
    basePriority: "P0",
    priorityByProjectType: {
      website: "P0",
      app: "P1",
      design: "P0",
      general: "P1",
    },
    canonicalQuestion: "Which specific pages, screens, or sections need to be included?",
  },
  features: {
    key: "features",
    label: "Core Features",
    checklistGroup: "deliverables",
    basePriority: "P0",
    priorityByProjectType: {
      website: "P0",
      app: "P0",
      design: "P2",
      general: "P0",
    },
    canonicalQuestion: "Which specific features must be working in this first version?",
  },
  exclusions: {
    key: "exclusions",
    label: "Not Included",
    checklistGroup: "not_included",
    basePriority: "P1",
    priorityByProjectType: {
      website: "P1",
      app: "P1",
      design: "P1",
      general: "P1",
    },
    canonicalQuestion: "Is there anything you want to explicitly leave out of this project?",
  },
  deadline: {
    key: "deadline",
    label: "Target Deadline",
    checklistGroup: "deliverables",
    basePriority: "P0",
    priorityByProjectType: {
      website: "P0",
      app: "P0",
      design: "P0",
      general: "P0",
    },
    canonicalQuestion: "What exact target date are you aiming to launch or receive this by?",
  },
  budget: {
    key: "budget",
    label: "Budget",
    checklistGroup: "deliverables",
    basePriority: "P0",
    priorityByProjectType: {
      website: "P0",
      app: "P0",
      design: "P0",
      general: "P0",
    },
    canonicalQuestion: "What is your confirmed budget or spending limit for this project?",
  },
  content: {
    key: "content",
    label: "Content & Copy",
    checklistGroup: "responsibilities",
    basePriority: "P1",
    priorityByProjectType: {
      website: "P1",
      app: "P2",
      design: "P1",
      general: "P1",
    },
    canonicalQuestion: "Who will provide the text, photos, or product details, and when will they be ready?",
  },
  assets_design: {
    key: "assets_design",
    label: "Brand & Design Style",
    checklistGroup: "deliverables",
    basePriority: "P1",
    priorityByProjectType: {
      website: "P1",
      app: "P2",
      design: "P0",
      general: "P2",
    },
    canonicalQuestion: "Do you already have a logo, colors, or reference examples you like, or should we design them?",
  },
  responsibilities: {
    key: "responsibilities",
    label: "Responsibilities",
    checklistGroup: "responsibilities",
    basePriority: "P1",
    priorityByProjectType: {
      website: "P2",
      app: "P1",
      design: "P1",
      general: "P0",
    },
    canonicalQuestion: "Which parts will your team handle versus what you need us to take care of?",
  },
  platform_tech: {
    key: "platform_tech",
    label: "Platform & Tools",
    checklistGroup: "deliverables",
    basePriority: "P2",
    priorityByProjectType: {
      website: "P2",
      app: "P0",
      design: "P2",
      general: "P2",
    },
    canonicalQuestion: "Do you need this built on a specific platform or tool, or should we suggest the best fit?",
  },
  hosting_deploy: {
    key: "hosting_deploy",
    label: "Hosting & Launch Setup",
    checklistGroup: "responsibilities",
    basePriority: "P1",
    priorityByProjectType: {
      website: "P1",
      app: "P1",
      design: "P2",
      general: "P2",
    },
    canonicalQuestion: "Where should this be published, and who will set up the web address and hosting account?",
  },
  terms_acceptance: {
    key: "terms_acceptance",
    label: "Acceptance & Sign-Off",
    checklistGroup: "responsibilities",
    basePriority: "P2",
    priorityByProjectType: {
      website: "P2",
      app: "P2",
      design: "P1",
      general: "P1",
    },
    canonicalQuestion: "How many rounds of changes should be included, and what confirms the work is complete?",
  },
};

const TIER_WEIGHT: Record<PriorityTier, number> = {
  P0: 0,
  P1: 1,
  P2: 2,
};

const STATUS_URGENCY: Record<RequirementStatus, number> = {
  "Conflict Locked": 0,
  "Needs Review": 1,
  Unclear: 2,
  Missing: 3,
  Confirmed: 99,
  Excluded: 99,
};

const WEB_SCOPE_SIGNAL_RE =
  /\b(?:website|web\s*site|web\s*app|landing\s+page|pages?|screens?|hosting|domain|dns|ssl|cloudflare|vercel|godaddy|cpanel|wordpress|shopify|webflow|wix|url)\b/i;

export function isNonWebGeneralProject(
  projectType: ProjectType,
  rawSource?: string
): boolean {
  if (projectType !== "general" || !rawSource || !rawSource.trim()) {
    return false;
  }
  return !WEB_SCOPE_SIGNAL_RE.test(rawSource);
}

export function isDecisionSuppressed(
  decision: DecisionKey,
  status: RequirementStatus | undefined,
  projectType: ProjectType,
  options?: { workflowMode?: WorkflowMode; rawSource?: string }
): boolean {
  const mode = options?.workflowMode ?? "new_project";
  const isUnmentioned = !status || status === "Missing";

  if (mode === "revision_feedback") {
    if (
      isUnmentioned &&
      (decision === "budget" ||
        decision === "hosting_deploy" ||
        decision === "platform_tech")
    ) {
      return true;
    }
  }

  if (mode === "internal_task") {
    if (decision === "budget" || decision === "terms_acceptance") {
      return true;
    }
    if (isUnmentioned && decision === "hosting_deploy") {
      return true;
    }
  }

  if (isNonWebGeneralProject(projectType, options?.rawSource) && isUnmentioned) {
    if (decision === "pages_scope" || decision === "hosting_deploy") {
      return true;
    }
  }

  return false;
}

export function getDecisionPriority(
  decision: DecisionKey,
  projectType: ProjectType,
  workflowMode: WorkflowMode = "new_project"
): PriorityTier {
  if (workflowMode === "revision_feedback") {
    if (
      decision === "pages_scope" ||
      decision === "terms_acceptance" ||
      decision === "assets_design"
    ) {
      return "P0";
    }
    if (
      decision === "budget" ||
      decision === "hosting_deploy" ||
      decision === "platform_tech"
    ) {
      return "P2";
    }
  }
  return DECISION_RUBRIC[decision].priorityByProjectType[projectType];
}

export function getOrderedDecisions(
  projectType: ProjectType,
  workflowMode: WorkflowMode = "new_project"
): DecisionRubricEntry[] {
  return [...DECISION_ORDER]
    .map((key) => DECISION_RUBRIC[key])
    .sort((a, b) => {
      const tierDiff =
        TIER_WEIGHT[getDecisionPriority(a.key, projectType, workflowMode)] -
        TIER_WEIGHT[getDecisionPriority(b.key, projectType, workflowMode)];
      if (tierDiff !== 0) return tierDiff;
      return DECISION_ORDER.indexOf(a.key) - DECISION_ORDER.indexOf(b.key);
    });
}

const REVISION_CANONICAL_QUESTIONS: Partial<Record<DecisionKey, string>> = {
  pages_scope:
    "Which specific pages, screens, or sections should this update apply to?",
  terms_acceptance:
    "Should this update fit within existing revision rounds, or be scoped separately?",
  assets_design:
    "Which specific visual elements (colors, typography, spacing, or layout) should change, or can you share 1-2 reference examples?",
};

const INTERNAL_CANONICAL_QUESTIONS: Partial<Record<DecisionKey, string>> = {
  deliverable:
    "What exact final output or format do you need from this task?",
  responsibilities:
    "Which parts should I own versus what another team or stakeholder will provide?",
  deadline:
    "What exact target date or milestone do we need this ready by?",
};

export function formatCanonicalQuestion(
  decision: DecisionKey,
  vagueQuote?: string | null,
  workflowMode: WorkflowMode = "new_project"
): string {
  const modeOverride =
    workflowMode === "revision_feedback"
      ? REVISION_CANONICAL_QUESTIONS[decision]
      : workflowMode === "internal_task"
        ? INTERNAL_CANONICAL_QUESTIONS[decision]
        : undefined;
  const base = modeOverride ?? DECISION_RUBRIC[decision].canonicalQuestion;
  const trimmed = vagueQuote?.trim();
  if (!trimmed) return base;
  return `You mentioned "${trimmed}" — ${base}`;
}

export function selectTopBlockers(
  statuses: Partial<Record<DecisionKey, RequirementStatus>>,
  projectType: ProjectType,
  options?: { max?: number; workflowMode?: WorkflowMode; rawSource?: string }
): DecisionKey[] {
  const max = Math.max(1, Math.min(12, options?.max ?? 7));
  const workflowMode = options?.workflowMode ?? "new_project";

  const openDecisions = DECISION_ORDER.filter((key) => {
    const status = statuses[key] ?? "Missing";
    if (status === "Confirmed" || status === "Excluded") return false;
    return !isDecisionSuppressed(key, status, projectType, {
      workflowMode,
      rawSource: options?.rawSource,
    });
  });

  openDecisions.sort((a, b) => {
    const tierDiff =
      TIER_WEIGHT[getDecisionPriority(a, projectType, workflowMode)] -
      TIER_WEIGHT[getDecisionPriority(b, projectType, workflowMode)];
    if (tierDiff !== 0) return tierDiff;

    const sa = statuses[a] ?? "Missing";
    const sb = statuses[b] ?? "Missing";
    const urgencyDiff = STATUS_URGENCY[sa] - STATUS_URGENCY[sb];
    if (urgencyDiff !== 0) return urgencyDiff;

    return DECISION_ORDER.indexOf(a) - DECISION_ORDER.indexOf(b);
  });

  return openDecisions.slice(0, max);
}

/**
 * Counts how many P0 rubric decisions for the ledger's project_type are still open
 * (neither Confirmed nor Excluded for exclusions, or Conflict Locked).
 * Treats any P0 decision whose draftFields[decision] has edited === true and
 * status === "Confirmed" as resolved.
 */
export function quoteBlockers(
  ledger: ScopeLedger,
  draftFields?: Partial<Record<DecisionKey, DraftField>>,
  options?: { workflowMode?: WorkflowMode }
): {
  open: number;
  total: number;
} {
  const workflowMode =
    options?.workflowMode ?? ledger.workflow_mode ?? "new_project";
  const rawSource = ledger.turns.map((t) => t.raw_source).join("\n");
  const activeReqs = ledger.requirements.filter(
    (r) => r.superseded_by_turn === null
  );
  const p0Decisions = DECISION_ORDER.filter((d) => {
    if (getDecisionPriority(d, ledger.project_type, workflowMode) !== "P0") {
      return false;
    }
    const forKey = activeReqs.filter((r) => r.decision === d);
    const derivedStatus: RequirementStatus = forKey.some(
      (r) => r.final_status === "Conflict Locked"
    )
      ? "Conflict Locked"
      : forKey.some((r) => r.final_status === "Confirmed")
        ? "Confirmed"
        : d === "exclusions" && forKey.some((r) => r.final_status === "Excluded")
          ? "Excluded"
          : forKey.some((r) => r.final_status === "Needs Review")
            ? "Needs Review"
            : forKey.some((r) => r.final_status === "Unclear")
              ? "Unclear"
              : "Missing";
    return !isDecisionSuppressed(d, derivedStatus, ledger.project_type, {
      workflowMode,
      rawSource,
    });
  });
  let open = 0;

  for (const decision of p0Decisions) {
    const field = draftFields?.[decision];
    if (field?.edited === true && field.status === "Confirmed") {
      continue;
    }
    const forKey = activeReqs.filter((r) => r.decision === decision);
    const hasConflict = forKey.some(
      (r) => r.final_status === "Conflict Locked"
    );
    const hasConfirmed = forKey.some((r) => r.final_status === "Confirmed");
    const hasExcluded =
      decision === "exclusions" &&
      forKey.some((r) => r.final_status === "Excluded");
    if (hasConflict || (!hasConfirmed && !hasExcluded)) {
      open += 1;
    }
  }

  return { open, total: p0Decisions.length };
}
