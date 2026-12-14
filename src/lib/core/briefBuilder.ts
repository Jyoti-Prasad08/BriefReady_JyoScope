import type {
  DecisionKey,
  DraftField,
  DraftQuestion,
  ProjectType,
  RequirementStatus,
  ScopeLedger,
  UserDraft,
  VerifiedRequirement,
  WorkflowMode,
} from "../schemas";
import { buildOptionQuestion } from "./options";
import {
  DECISION_ORDER,
  DECISION_RUBRIC,
  formatCanonicalQuestion,
  getOrderedDecisions,
  isDecisionSuppressed,
  selectTopBlockers,
} from "./rubric";
import { composeSignOff, type SignOffOptions } from "./signoff";

export const TBC_TEXT = "To be confirmed";

export interface ChecklistItem {
  id: string;
  decision: DecisionKey;
  label: string;
  summary: string;
  evidence_quote?: string | null;
  status: RequirementStatus;
  sourceRequirementId: string;
}

export interface DeliverablesChecklist {
  deliverables: ChecklistItem[];
  responsibilities: ChecklistItem[];
  notIncluded: ChecklistItem[];
  toBeConfirmed: ChecklistItem[];
}

export interface DraftBriefResult {
  draft: UserDraft;
  checklist: DeliverablesChecklist;
  topBlockers: DecisionKey[];
}

function buildFieldForDecision(
  decision: DecisionKey,
  activeReqs: VerifiedRequirement[]
): DraftField {
  const label = DECISION_RUBRIC[decision].label;
  const forKey = activeReqs.filter((r) => r.decision === decision);

  const conflictItems = forKey.filter(
    (r) => r.final_status === "Conflict Locked"
  );
  if (conflictItems.length > 0) {
    return {
      decision,
      label,
      value: TBC_TEXT,
      status: "Conflict Locked",
      edited: false,
      source_requirement_ids: [],
    };
  }

  const confirmedItems = forKey.filter((r) => r.final_status === "Confirmed");
  if (confirmedItems.length > 0) {
    const quotes = confirmedItems
      .map((i) => i.evidence_quote)
      .filter((q): q is string => Boolean(q && q.trim()));
    return {
      decision,
      label,
      value: quotes.length > 0 ? quotes.join(" · ") : TBC_TEXT,
      status: "Confirmed",
      edited: false,
      source_requirement_ids: confirmedItems.map((i) => i.id),
    };
  }

  if (decision === "exclusions") {
    const excludedItems = forKey.filter((r) => r.final_status === "Excluded");
    if (excludedItems.length > 0) {
      const quotes = excludedItems
        .map((i) => i.evidence_quote)
        .filter((q): q is string => Boolean(q && q.trim()));
      return {
        decision,
        label,
        value: quotes.length > 0 ? quotes.join(" · ") : TBC_TEXT,
        status: "Excluded",
        edited: false,
        source_requirement_ids: excludedItems.map((i) => i.id),
      };
    }
  }

  if (forKey.some((r) => r.final_status === "Needs Review")) {
    return {
      decision,
      label,
      value: TBC_TEXT,
      status: "Needs Review",
      edited: false,
      source_requirement_ids: [],
    };
  }

  if (forKey.some((r) => r.final_status === "Unclear")) {
    return {
      decision,
      label,
      value: TBC_TEXT,
      status: "Unclear",
      edited: false,
      source_requirement_ids: [],
    };
  }

  return {
    decision,
    label,
    value: TBC_TEXT,
    status: "Missing",
    edited: false,
    source_requirement_ids: [],
  };
}

function buildDeliverablesChecklist(
  activeReqs: VerifiedRequirement[],
  fields: Partial<Record<DecisionKey, DraftField>>,
  topBlockers: DecisionKey[]
): DeliverablesChecklist {
  const deliverables: ChecklistItem[] = [];
  const responsibilities: ChecklistItem[] = [];
  const notIncluded: ChecklistItem[] = [];
  const toBeConfirmed: ChecklistItem[] = [];

  for (const req of activeReqs) {
    const label = DECISION_RUBRIC[req.decision].label;
    const isQuarantinedOrUnverified =
      req.verification_status === "unverified_flagged" ||
      req.verifierTrace.includes("REJECT_INSTRUCTION_QUARANTINE");
    const quoteText =
      !isQuarantinedOrUnverified && req.evidence_quote?.trim()
        ? req.evidence_quote
        : TBC_TEXT;
    const item: ChecklistItem = {
      id: req.id,
      decision: req.decision,
      label,
      summary: quoteText,
      evidence_quote:
        !isQuarantinedOrUnverified && req.evidence_quote?.trim()
          ? req.evidence_quote
          : null,
      status: req.final_status,
      sourceRequirementId: req.id,
    };

    if (req.final_status === "Excluded") {
      notIncluded.push(item);
    } else if (req.final_status === "Confirmed") {
      if (
        req.facet === "responsibility" ||
        req.decision === "responsibilities" ||
        req.decision === "content" ||
        req.decision === "hosting_deploy"
      ) {
        responsibilities.push(item);
      } else {
        deliverables.push(item);
      }
    } else if (
      req.final_status === "Unclear" ||
      req.final_status === "Needs Review" ||
      req.final_status === "Conflict Locked"
    ) {
      toBeConfirmed.push(item);
    }
  }

  const coveredDecisionsInTbc = new Set(toBeConfirmed.map((i) => i.decision));
  for (const blocker of topBlockers) {
    if (!coveredDecisionsInTbc.has(blocker)) {
      const field = fields[blocker];
      toBeConfirmed.push({
        id: `tbc_${blocker}`,
        decision: blocker,
        label: DECISION_RUBRIC[blocker].label,
        summary: TBC_TEXT,
        evidence_quote: null,
        status: field?.status ?? "Missing",
        sourceRequirementId: "",
      });
    }
  }

  return {
    deliverables,
    responsibilities,
    notIncluded,
    toBeConfirmed,
  };
}

function buildPriorityQuestions(
  projectType: ProjectType,
  activeReqs: VerifiedRequirement[],
  fields: Partial<Record<DecisionKey, DraftField>>,
  existingQuestions?: DraftQuestion[],
  rawSource?: string,
  workflowMode: WorkflowMode = "new_project"
): DraftQuestion[] {
  const existingByDecision = new Map<DecisionKey, DraftQuestion>(
    (existingQuestions ?? []).map((q) => [q.decision, q])
  );

  const ordered = getOrderedDecisions(projectType, workflowMode, rawSource);
  const questions: DraftQuestion[] = [];
  const seenDecisions = new Set<DecisionKey>();

  // First pass: decisions with Unclear / Needs Review / Conflict Locked items, ordered by rubric priority
  // Second pass: Missing decisions, ordered by rubric priority
  const sortedOpen = [...ordered].sort((a, b) => {
    const sa = fields[a.key]?.status ?? "Missing";
    const sb = fields[b.key]?.status ?? "Missing";
    const hasUnclearA = sa === "Unclear" || sa === "Needs Review" || sa === "Conflict Locked";
    const hasUnclearB = sb === "Unclear" || sb === "Needs Review" || sb === "Conflict Locked";
    if (hasUnclearA !== hasUnclearB) {
      return hasUnclearA ? -1 : 1;
    }
    return 0;
  });

  for (const entry of sortedOpen) {
    if (questions.length >= 5) break;
    if (seenDecisions.has(entry.key)) continue;

    const field = fields[entry.key];
    const status = field?.status ?? "Missing";
    const hasUnclearItem = activeReqs.some(
      (r) =>
        r.decision === entry.key &&
        (r.final_status === "Unclear" ||
          r.final_status === "Needs Review" ||
          r.final_status === "Conflict Locked")
    );

    if (status === "Confirmed" && !hasUnclearItem) continue;
    if (status === "Excluded" && !hasUnclearItem) continue;
    if (
      isDecisionSuppressed(entry.key, status, projectType, {
        workflowMode,
        rawSource,
      })
    ) {
      continue;
    }

    seenDecisions.add(entry.key);

    const vagueReq = activeReqs.find(
      (r) =>
        r.decision === entry.key &&
        (r.final_status === "Unclear" || r.final_status === "Needs Review") &&
        r.verification_status !== "unverified_flagged" &&
        !r.verifierTrace.includes("REJECT_INSTRUCTION_QUARANTINE") &&
        Boolean(r.evidence_quote)
    );
    const vagueQuote = vagueReq?.evidence_quote ?? null;
    const prev = existingByDecision.get(entry.key);
    const optionSpec = buildOptionQuestion(entry.key, vagueQuote, rawSource);

    questions.push({
      id: `q_${entry.key}`,
      decision: entry.key,
      question: optionSpec
        ? optionSpec.question
        : formatCanonicalQuestion(entry.key, vagueQuote, workflowMode, {
            projectType,
            rawSource,
          }),
      vague_quote: optionSpec ? optionSpec.exactQuote : vagueQuote,
      answered: prev?.answered ?? false,
      answered_in_turn: prev?.answered_in_turn ?? null,
      ...(optionSpec
        ? { options: optionSpec.options, option_family: optionSpec.family }
        : {}),
    });
  }

  return questions;
}

function formatQuestionForMessage(
  q: DraftQuestion,
  idx: number,
  includeOptionCodes: boolean
): string {
  const num = idx + 1;
  if (q.options && q.options.length > 0) {
    const header = q.question.split("\n")[0] || q.question;
    const optLines = q.options.map((opt) =>
      includeOptionCodes
        ? `   ${num}${opt.letter}. ${opt.text}`
        : `   ${opt.letter}. ${opt.text}`
    );
    return `${num}. ${header}\n${optLines.join("\n")}`;
  }
  return `${num}. ${q.question}`;
}

export function formatQuestionsAsChat(
  questions: DraftQuestion[],
  clientName?: string,
  options?: { includeOptionCodes?: boolean }
): string {
  if (questions.length === 0) {
    return "All key project details are confirmed — no open questions right now.";
  }
  const includeOptionCodes = options?.includeOptionCodes ?? true;
  const hasOptionQuestions = questions.some(
    (q) => q.options && q.options.length > 0
  );
  const greeting = clientName?.trim() ? `Hi ${clientName.trim()}, ` : "Hi! ";
  const lines = [
    `${greeting}just ${questions.length} quick question${questions.length === 1 ? "" : "s"} to lock in the scope:`,
    ...questions.map((q, idx) =>
      formatQuestionForMessage(q, idx, includeOptionCodes)
    ),
  ];
  if (includeOptionCodes && hasOptionQuestions) {
    lines.push("", "Reply with the code, e.g. 1B");
  }
  return lines.join("\n");
}

export function formatQuestionsAsEmail(
  questions: DraftQuestion[],
  options?: {
    projectType?: ProjectType;
    subject?: string;
    recipientName?: string;
    senderName?: string;
    includeOptionCodes?: boolean;
  }
): string {
  const projectLabel =
    options?.projectType && options.projectType !== "general"
      ? `${options.projectType} project`
      : "project";
  const subject =
    options?.subject?.trim() ||
    `Quick scope questions for your ${projectLabel}`;
  const recipient = options?.recipientName?.trim() || "there";
  const sender = options?.senderName?.trim() || "Team";
  const includeOptionCodes = options?.includeOptionCodes ?? true;
  const hasOptionQuestions = questions.some(
    (q) => q.options && q.options.length > 0
  );

  if (questions.length === 0) {
    return [
      `Subject: ${subject}`,
      "",
      `Hi ${recipient},`,
      "",
      "Thank you for sharing the details. Everything needed for our initial scope summary is confirmed.",
      "",
      "Best regards,",
      sender,
    ].join("\n");
  }

  const lines = [
    `Subject: ${subject}`,
    "",
    `Hi ${recipient},`,
    "",
    `Thanks for sharing your requirements for the ${projectLabel}. Before we finalize the scope, could you please confirm these ${questions.length} details?`,
    "",
    ...questions.map((q, idx) =>
      formatQuestionForMessage(q, idx, includeOptionCodes)
    ),
  ];
  if (includeOptionCodes && hasOptionQuestions) {
    lines.push("", "Reply with the code, e.g. 1B");
  }
  lines.push(
    "",
    "Once you reply with these details, I will update the scope summary right away.",
    "",
    "Best regards,",
    sender
  );
  return lines.join("\n");
}

export function formatQuestionsAsUpwardTeam(
  questions: DraftQuestion[],
  options?: {
    recipientName?: string;
    senderName?: string;
    includeOptionCodes?: boolean;
  }
): string {
  const recipient = options?.recipientName?.trim() || "there";
  const sender = options?.senderName?.trim();
  const includeOptionCodes = options?.includeOptionCodes ?? true;
  const hasOptionQuestions = questions.some(
    (q) => q.options && q.options.length > 0
  );

  if (questions.length === 0) {
    return [
      `Hi ${recipient},`,
      "",
      "Everything needed for this task is aligned — I'm good to proceed.",
      ...(sender ? ["", "Thanks,", sender] : []),
    ].join("\n");
  }

  const lines = [
    `Hi ${recipient},`,
    "",
    `Quick alignment check before I proceed — could you confirm ${questions.length === 1 ? "this detail" : `these ${questions.length} details`}?`,
    "",
    ...questions.map((q, idx) =>
      formatQuestionForMessage(q, idx, includeOptionCodes)
    ),
  ];
  if (includeOptionCodes && hasOptionQuestions) {
    lines.push("", "Feel free to reply with the option code, e.g. 1B");
  }
  lines.push(
    "",
    "Once confirmed, I'll update the plan and move forward right away."
  );
  if (sender) {
    lines.push("", "Thanks,", sender);
  }
  return lines.join("\n");
}

export function buildBrief(
  ledger: ScopeLedger,
  options?: {
    existingDraft?: UserDraft;
    signOffOptions?: SignOffOptions;
    workflowMode?: WorkflowMode;
  }
): DraftBriefResult {
  const workflowMode =
    options?.workflowMode ?? ledger.workflow_mode ?? "new_project";
  const activeReqs = ledger.requirements.filter(
    (r) => r.superseded_by_turn === null
  );
  const latestTurn =
    ledger.turns.length > 0
      ? Math.max(...ledger.turns.map((t) => t.turn_id))
      : 0;

  const fields: Partial<Record<DecisionKey, DraftField>> = {};
  const statuses: Partial<Record<DecisionKey, RequirementStatus>> = {};

  for (const decision of DECISION_ORDER) {
    const existingField = options?.existingDraft?.fields[decision];
    if (existingField?.edited) {
      fields[decision] = existingField;
      statuses[decision] = existingField.status;
    } else {
      const built = buildFieldForDecision(decision, activeReqs);
      fields[decision] = built;
      statuses[decision] = built.status;
    }
  }

  const rawSource = ledger.turns.map((t) => t.raw_source).join("\n");
  const topBlockers = selectTopBlockers(statuses, ledger.project_type, {
    max: 7,
    workflowMode,
    rawSource,
  });
  const checklist = buildDeliverablesChecklist(activeReqs, fields, topBlockers);
  const questions = buildPriorityQuestions(
    ledger.project_type,
    activeReqs,
    fields,
    options?.existingDraft?.questions,
    rawSource,
    workflowMode
  );
  const signOffText = composeSignOff(ledger, options?.signOffOptions);

  const draft: UserDraft = {
    ledger_id: ledger.id,
    project_type: ledger.project_type,
    ...(ledger.secondary_types && ledger.secondary_types.length > 0
      ? { secondary_types: ledger.secondary_types }
      : {}),
    ...(workflowMode !== "new_project" ? { workflow_mode: workflowMode } : {}),
    fields,
    questions,
    sign_off_text: signOffText,
    updated_at_turn: latestTurn,
  };

  return {
    draft,
    checklist,
    topBlockers,
  };
}

export interface UnclearSummaryLine {
  decision: DecisionKey;
  label: string;
  text: string;
  kind: "conflict" | "vague" | "missing";
}

/**
 * Produces 3 to 5 plain-language lines summarizing what is still unclear or conflicting
 * for the outcome-first workspace view, with zero internal status/audit jargon.
 */
export function buildUnclearSummaryLines(
  ledger: ScopeLedger,
  draft: UserDraft,
  topBlockers: DecisionKey[],
  maxLines = 5
): UnclearSummaryLine[] {
  const activeReqs = ledger.requirements.filter(
    (r) => r.superseded_by_turn === null
  );
  const workflowMode = ledger.workflow_mode ?? draft.workflow_mode ?? "new_project";
  const rawSource = ledger.turns.map((t) => t.raw_source).join("\n");

  const lines: UnclearSummaryLine[] = [];
  const seen = new Set<DecisionKey>();

  const pushDecision = (decision: DecisionKey) => {
    if (seen.has(decision) || lines.length >= maxLines) return;
    const field = draft.fields[decision];
    if (field?.edited) return;
    const status = field?.status ?? "Missing";
    if (status === "Confirmed" || status === "Excluded") return;
    if (
      isDecisionSuppressed(decision, status, ledger.project_type, {
        workflowMode,
        rawSource,
      })
    ) {
      return;
    }

    seen.add(decision);
    const label = DECISION_RUBRIC[decision].label;
    const forKey = activeReqs.filter((r) => r.decision === decision);

    if (status === "Conflict Locked") {
      const conflictQuotes = forKey
        .filter((r) => r.final_status === "Conflict Locked" && r.evidence_quote)
        .map((r) => `“${r.evidence_quote}”`)
        .slice(0, 2);
      const detail =
        conflictQuotes.length >= 2
          ? `Two conflicting details (${conflictQuotes.join(" vs ")}) — confirm which one applies.`
          : "Conflicting details found — confirm which one applies.";
      lines.push({ decision, label, text: detail, kind: "conflict" });
      return;
    }

    const unclearReq = forKey.find(
      (r) =>
        (r.final_status === "Unclear" || r.final_status === "Needs Review") &&
        r.verification_status !== "unverified_flagged" &&
        !r.verifierTrace.includes("REJECT_INSTRUCTION_QUARANTINE") &&
        Boolean(r.evidence_quote?.trim())
    );
    if (unclearReq?.evidence_quote) {
      lines.push({
        decision,
        label,
        text: `They wrote “${unclearReq.evidence_quote}” — still needs a specific answer.`,
        kind: "vague",
      });
      return;
    }

    const questionPrompt = formatCanonicalQuestion(decision, null, workflowMode, {
      projectType: ledger.project_type,
      rawSource,
    });
    lines.push({
      decision,
      label,
      text: `Not mentioned yet — ${questionPrompt}`,
      kind: "missing",
    });
  };

  for (const q of draft.questions) {
    if (!q.answered) {
      pushDecision(q.decision);
    }
  }
  for (const d of topBlockers) {
    pushDecision(d);
  }
  if (lines.length < 3) {
    for (const d of DECISION_ORDER) {
      if (lines.length >= 3) break;
      pushDecision(d);
    }
  }

  return lines.slice(0, maxLines);
}
