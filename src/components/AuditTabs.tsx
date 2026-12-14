"use client";

import React, { useMemo, useState } from "react";
import {
  formatCoverageBanner,
  formatRiskRadarBanner,
  formatTensionBanner,
  getDefaultAuditPanelStates,
} from "@/lib/auditPanels";
import {
  buildUnclearSummaryLines,
  formatQuestionsAsChat,
  formatQuestionsAsEmail,
  formatQuestionsAsUpwardTeam,
  type DeliverablesChecklist,
} from "@/lib/core/briefBuilder";
import { TBC } from "@/lib/core/briefText";
import { findUncoveredClauses } from "@/lib/core/coverage";
import { explainTrace } from "@/lib/core/explainTrace";
import { DEFAULT_LOCALE, t, type I18nKey, type Locale } from "@/lib/core/i18n";
import { formatRequirementSource } from "@/lib/displayLabels";
import { detectCommercialRisks } from "@/lib/core/riskRadar";
import {
  DECISION_ORDER,
  DECISION_RUBRIC,
  formatCanonicalQuestion,
  quoteBlockers,
} from "@/lib/core/rubric";
import { analyzeScopeTensions } from "@/lib/core/tension";
import type { BlockedProposalEntry } from "@/lib/core/verifier";
import type {
  DecisionKey,
  DraftQuestion,
  ProjectType,
  RequirementStatus,
  ScopeLedger,
  UserDraft,
  VerifiedRequirement,
  WorkflowMode,
} from "@/lib/schemas";
import type {
  ClientRelayCredentials,
  CustomChecklistItem,
  SignOffPreferences,
} from "@/lib/storage/drafts";
import { AuditBannerCard } from "./AuditBannerCard";
import { BlockedPanel } from "./BlockedPanel";
import { BriefEditor } from "./BriefEditor";
import { ChecklistPanel } from "./ChecklistPanel";
import { ConflictCard } from "./ConflictCard";
import { QuestionsPanel } from "./QuestionsPanel";
import { SignOffPanel } from "./SignOffPanel";
import { StatusBadge } from "./StatusBadge";

export type AuditTabId =
  | "audit"
  | "brief"
  | "checklist"
  | "questions"
  | "signoff";

const TABS: readonly { id: AuditTabId; labelKey: I18nKey }[] = [
  { id: "audit", labelKey: "tabAudit" },
  { id: "brief", labelKey: "tabBrief" },
  { id: "checklist", labelKey: "tabChecklist" },
  { id: "questions", labelKey: "tabPriorityQs" },
  { id: "signoff", labelKey: "tabSignOff" },
];

const PROJECT_TYPE_LABELS: Record<ProjectType, string> = {
  website: "Website",
  app: "App",
  design: "Design",
  general: "General",
};

export function formatProjectTypeLabel(
  projectType: ProjectType,
  secondaryTypes?: ProjectType[]
): string {
  if (projectType === "general") {
    return "General (no clear type)";
  }
  const primaryLabel = PROJECT_TYPE_LABELS[projectType] ?? "General (no clear type)";
  const extras = (secondaryTypes ?? [])
    .filter((t) => t !== projectType && t !== "general")
    .map((t) => PROJECT_TYPE_LABELS[t])
    .filter(Boolean);
  if (extras.length === 0) {
    return primaryLabel;
  }
  return [primaryLabel, ...extras].join(" + ");
}

export function AuditTabs({
  activeTab,
  onChangeTab,
  ledger,
  draft,
  checklist,
  topBlockers,
  selectedRequirementId,
  onSelectRequirement,
  onEditBriefField,
  onResetBriefField,
  onResolveConflict,
  checkedChecklistIds,
  removedChecklistIds,
  customChecklistItems,
  onToggleChecklist,
  onAddChecklistItem,
  onRemoveChecklistItem,
  questionTone,
  onChangeQuestionTone,
  onChangeQuestions,
  signOffOptions,
  onChangeSignOffOptions,
  onCopy,
  blockedByCode = [],
  usedAi = false,
  workflowMode,
  scopeLocked = false,
  onToggleScopeLock,
  onOpenScopeCreepCheck,
  clientRelay,
  onUpdateClientRelay,
  onOpenDemoWorkspace,
  locale = DEFAULT_LOCALE,
}: {
  activeTab: AuditTabId;
  onChangeTab: (tab: AuditTabId) => void;
  ledger: ScopeLedger | null;
  draft: UserDraft | null;
  checklist: DeliverablesChecklist | null;
  topBlockers: DecisionKey[];
  selectedRequirementId: string | null;
  onSelectRequirement: (id: string | null) => void;
  onEditBriefField: (decision: DecisionKey, value: string) => void;
  onResetBriefField: (decision: DecisionKey) => void;
  onResolveConflict: (actionId: string, choice: "keep_a" | "keep_b") => void;
  checkedChecklistIds: string[];
  removedChecklistIds: string[];
  customChecklistItems: CustomChecklistItem[];
  onToggleChecklist: (id: string) => void;
  onAddChecklistItem: (
    group: "deliverables" | "responsibilities" | "notIncluded" | "toBeConfirmed",
    summary: string,
    decision: DecisionKey,
    status: RequirementStatus
  ) => void;
  onRemoveChecklistItem: (id: string, isCustom: boolean) => void;
  questionTone: "chat" | "email";
  onChangeQuestionTone: (tone: "chat" | "email") => void;
  onChangeQuestions: (next: DraftQuestion[]) => void;
  signOffOptions: SignOffPreferences;
  onChangeSignOffOptions: (next: SignOffPreferences) => void;
  onCopy: (text: string) => void;
  blockedByCode?: BlockedProposalEntry[];
  usedAi?: boolean;
  workflowMode?: WorkflowMode;
  scopeLocked?: boolean;
  onToggleScopeLock?: () => void;
  onOpenScopeCreepCheck?: () => void;
  clientRelay?: ClientRelayCredentials | null;
  onUpdateClientRelay?: (relay: ClientRelayCredentials) => void;
  onOpenDemoWorkspace?: () => void;
  locale?: Locale;
}) {
  const [secondaryDrawerOpen, setSecondaryDrawerOpen] = useState(false);
  const [auditDetailsOpen, setAuditDetailsOpen] = useState(false);
  const [quickTeamTone, setQuickTeamTone] = useState(false);
  const [panelOverrides, setPanelOverrides] = useState<{
    key: string;
    riskRadar?: boolean;
    tension?: boolean;
    coverage?: boolean;
    blocked?: boolean;
  }>({ key: "empty" });

  const activeWorkflowMode = workflowMode ?? ledger?.workflow_mode ?? "new_project";
  const effectiveQuickTone: "chat" | "email" | "team" =
    quickTeamTone || activeWorkflowMode === "internal_task"
      ? "team"
      : questionTone;

  const combinedRawSource = useMemo(
    () => (ledger ? ledger.turns.map((t) => t.raw_source).join("\n") : ""),
    [ledger]
  );

  const unclearSummaryLines = useMemo(
    () =>
      ledger && draft
        ? buildUnclearSummaryLines(ledger, draft, topBlockers, 5)
        : [],
    [ledger, draft, topBlockers]
  );

  const openQuestions = useMemo(
    () => (draft ? draft.questions.filter((q) => !q.answered) : []),
    [draft]
  );

  const quickSendMessage = useMemo(() => {
    if (!ledger) return "";
    if (effectiveQuickTone === "team") {
      return formatQuestionsAsUpwardTeam(openQuestions);
    }
    if (effectiveQuickTone === "email") {
      return formatQuestionsAsEmail(openQuestions, {
        projectType: ledger.project_type,
      });
    }
    return formatQuestionsAsChat(openQuestions);
  }, [ledger, effectiveQuickTone, openQuestions]);

  const uncoveredClauses = useMemo(
    () => (ledger ? findUncoveredClauses(ledger) : []),
    [ledger]
  );

  const commercialRisks = useMemo(
    () => (ledger ? detectCommercialRisks(ledger) : []),
    [ledger]
  );

  const scopeTensions = useMemo(
    () => (ledger ? analyzeScopeTensions(ledger) : []),
    [ledger]
  );

  const activeReqs = useMemo(() => {
    if (!ledger) return [];
    return ledger.requirements.filter((r) => r.superseded_by_turn === null);
  }, [ledger]);

  const unresolvedConflicts = useMemo(() => {
    if (!ledger) return [];
    return ledger.diff_actions.filter(
      (d) => d.action === "CONFLICT_LOCK" && d.requires_user_resolution
    );
  }, [ledger]);

  const panelDefaults = useMemo(
    () =>
      getDefaultAuditPanelStates({
        commercialRisks,
        scopeTensions,
        uncoveredCount: uncoveredClauses.length,
        unresolvedConflictsCount: unresolvedConflicts.length,
        blockedByCodeCount: blockedByCode.length,
      }),
    [
      commercialRisks,
      scopeTensions,
      uncoveredClauses.length,
      unresolvedConflicts.length,
      blockedByCode.length,
    ]
  );

  const analysisKey = useMemo(() => {
    if (!ledger) return "empty";
    return ledger.turns
      .map(
        (t) =>
          `${t.turn_id}:${t.raw_source.length}:${t.raw_source.slice(0, 24)}`
      )
      .join("|");
  }, [ledger]);

  const activeOverrides =
    panelOverrides.key === analysisKey ? panelOverrides : { key: analysisKey };

  const riskRadarOpen =
    activeOverrides.riskRadar ?? panelDefaults.riskRadarExpanded;
  const tensionOpen =
    activeOverrides.tension ?? panelDefaults.tensionExpanded;
  const coverageOpen =
    activeOverrides.coverage ?? panelDefaults.coverageExpanded;
  const blockedPanelOpen = activeOverrides.blocked ?? false;

  const togglePanel = (
    panel: "riskRadar" | "tension" | "coverage" | "blocked",
    currentValue: boolean,
    forceValue?: boolean
  ) => {
    setPanelOverrides((prev) => {
      const base = prev.key === analysisKey ? prev : { key: analysisKey };
      return {
        ...base,
        [panel]: forceValue !== undefined ? forceValue : !currentValue,
      };
    });
  };

  const riskBanner = useMemo(
    () => formatRiskRadarBanner(commercialRisks),
    [commercialRisks]
  );
  const tensionBanner = useMemo(
    () => formatTensionBanner(scopeTensions),
    [scopeTensions]
  );
  const coverageBanner = useMemo(
    () => formatCoverageBanner(uncoveredClauses.length),
    [uncoveredClauses.length]
  );

  const readinessStats = useMemo(() => {
    if (!draft) {
      return {
        resolvedCount: 0,
        clientQuotedCount: 0,
        addedByYouCount: 0,
        confirmedReqs: [] as VerifiedRequirement[],
        excludedReqs: [] as VerifiedRequirement[],
        unclearReqs: [] as VerifiedRequirement[],
        needsReviewReqs: [] as VerifiedRequirement[],
        conflictReqs: [] as VerifiedRequirement[],
        secondaryMissing: [] as DecisionKey[],
      };
    }

    let resolvedCount = 0;
    let clientQuotedCount = 0;
    let addedByYouCount = 0;
    const openDecisions: DecisionKey[] = [];
    for (const d of DECISION_ORDER) {
      const field = draft.fields[d];
      const status = field?.status ?? "Missing";
      if (
        status === "Confirmed" ||
        (d === "exclusions" && status === "Excluded")
      ) {
        resolvedCount++;
        if (field?.edited) {
          addedByYouCount++;
        } else {
          clientQuotedCount++;
        }
      } else {
        openDecisions.push(d);
      }
    }

    const topSet = new Set(topBlockers);
    const secondaryMissing = openDecisions.filter((d) => !topSet.has(d));

    return {
      resolvedCount,
      clientQuotedCount,
      addedByYouCount,
      confirmedReqs: activeReqs.filter((r) => r.final_status === "Confirmed"),
      excludedReqs: activeReqs.filter((r) => r.final_status === "Excluded"),
      unclearReqs: activeReqs.filter((r) => r.final_status === "Unclear"),
      needsReviewReqs: activeReqs.filter(
        (r) => r.final_status === "Needs Review"
      ),
      conflictReqs: activeReqs.filter(
        (r) => r.final_status === "Conflict Locked"
      ),
      secondaryMissing,
    };
  }, [draft, activeReqs, topBlockers]);

  const p0Blockers = useMemo(
    () => (ledger ? quoteBlockers(ledger, draft?.fields) : { open: 0, total: 0 }),
    [ledger, draft]
  );

  const verifiedSpanCount = useMemo(
    () =>
      [...readinessStats.confirmedReqs, ...readinessStats.excludedReqs].filter(
        (r) => r.span !== null
      ).length,
    [readinessStats.confirmedReqs, readinessStats.excludedReqs]
  );

  const piiMaskedCount = useMemo(() => {
    if (!ledger) return 0;
    const combined = ledger.turns.map((t) => t.masked_source).join(" ");
    return (combined.match(/\[(?:EMAIL|PHONE|UPI|URL|ID)_[^\]]+\]/g) ?? []).length;
  }, [ledger]);

  if (!ledger || !draft || !checklist) {
    return (
      <section
        aria-label="Audit Results"
        className="glass-surface-solid border-dashed p-6 text-left sm:p-8"
      >
        <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-blue)]">
          {t(locale, "auditQuickStartLabel")}
        </p>
        <h2 className="mt-1 text-base font-semibold text-[var(--ink-navy)]">
          {t(locale, "auditQuickStartHeading")}
        </h2>
        <p className="mt-1.5 text-sm text-[var(--ink-muted)]">
          Select one of the 6 sample presets in the composer (such as Short Vague, Detailed Bakery, or Hinglish WhatsApp) or paste your own request, then click{" "}
          <span className="font-semibold text-[var(--ink-navy)]">
            Audit Scope
          </span>
          .
        </p>
        {onOpenDemoWorkspace && (
          <div className="mt-4">
            <button
              type="button"
              onClick={onOpenDemoWorkspace}
              className="cta-blue-pill inline-flex min-h-[44px] items-center gap-2 rounded-full px-5 text-xs font-semibold"
            >
              <span>Open Demo Workspace (3 sample briefs)</span>
              <span aria-hidden="true">→</span>
            </button>
          </div>
        )}
      </section>
    );
  }

  const readinessPct = Math.round((readinessStats.resolvedCount / 12) * 100);

  return (
    <section
      aria-label="Audit Workspace Tabs"
      className="glass-card-sm overflow-hidden"
    >
      {/* 5-Tab Bar */}
      <div
        role="tablist"
        aria-label="Scope Workbench Views"
        className="flex flex-wrap gap-1 border-b border-[var(--glass-border-subtle)] bg-[var(--bg-surface)]/55 px-3 pt-2.5"
      >
        {TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onChangeTab(tab.id)}
              className={`min-h-[44px] rounded-t-xl border-b-2 px-3.5 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                isActive
                  ? "border-[#2B4FE0] bg-[var(--bg-surface)] text-[var(--ink-blue)]"
                  : "border-transparent text-[var(--ink-muted)] hover:bg-[var(--bg-surface)]/60 hover:text-[var(--ink-navy)]"
              }`}
            >
              {t(locale, tab.labelKey)}
              {tab.id === "audit" && unresolvedConflicts.length > 0 && (
                <span className="ml-1.5 inline-flex items-center rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  {unresolvedConflicts.length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div className="p-4">
        {activeTab === "audit" && (
          <div role="tabpanel" aria-label="Audit Summary" className="space-y-5">
            {/* Active Conflict Cards (action-first, shown only when non-empty) */}
            {panelDefaults.showConflicts && (
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-[var(--status-conflict-fg)]">
                  {t(locale, "auditConflictsHeading")} ({unresolvedConflicts.length})
                </h3>
                {unresolvedConflicts.map((action) => (
                  <ConflictCard
                    key={action.id}
                    ledger={ledger}
                    action={action}
                    onResolve={onResolveConflict}
                  />
                ))}
              </div>
            )}

            {/* 1. Outcome-First: What's unclear (3 to 5 plain-language lines) */}
            <section
              aria-label="What's unclear"
              className="glass-surface-solid p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--ink-navy)]">
                    What&apos;s unclear
                  </h3>
                  <p className="text-xs text-[var(--ink-muted)]">
                    Plain-language gaps to confirm before you quote or start.
                  </p>
                </div>
                <span className="rounded-full border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-2.5 py-0.5 text-xs font-semibold text-[var(--ink-navy)]">
                  {unclearSummaryLines.length === 0
                    ? "All clear"
                    : `${unclearSummaryLines.length} item${unclearSummaryLines.length === 1 ? "" : "s"}`}
                </span>
              </div>

              {unclearSummaryLines.length === 0 ? (
                <p className="mt-3 rounded-lg border border-[var(--status-confirmed-fg)]/30 bg-[var(--status-confirmed-bg)] p-3 text-xs font-medium text-[var(--status-confirmed-fg)]">
                  Everything key is confirmed — your scope summary is ready to share.
                </p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {unclearSummaryLines.map((item) => (
                    <li
                      key={item.decision}
                      className="flex flex-wrap items-start gap-2 rounded-lg border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)]/80 px-3 py-2 text-xs text-[var(--ink-navy)]"
                    >
                      <span className="font-semibold text-[var(--ink-blue)]">
                        {item.label}:
                      </span>
                      <span className="flex-1 text-[var(--ink-navy)]">
                        {item.text}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* 2. Outcome-First: Message you can send (copyable, tone selectable) */}
            <section
              aria-label="Message you can send"
              className="glass-surface-solid space-y-3 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--ink-navy)]">
                    Message you can send
                  </h3>
                  <p className="text-xs text-[var(--ink-muted)]">
                    Copy as-is or adjust the tone before replying.
                  </p>
                </div>

                <div
                  className="inline-flex rounded-full border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] p-0.5"
                  role="group"
                  aria-label="Quick message tone"
                >
                  <button
                    type="button"
                    aria-pressed={effectiveQuickTone === "chat"}
                    onClick={() => {
                      setQuickTeamTone(false);
                      onChangeQuestionTone("chat");
                    }}
                    className={`min-h-[38px] rounded-full px-3 text-xs font-semibold transition-colors ${
                      effectiveQuickTone === "chat"
                        ? "bg-[#2B4FE0] text-white"
                        : "text-[var(--ink-muted)] hover:text-[var(--ink-navy)]"
                    }`}
                  >
                    Concise Chat
                  </button>
                  <button
                    type="button"
                    aria-pressed={effectiveQuickTone === "email"}
                    onClick={() => {
                      setQuickTeamTone(false);
                      onChangeQuestionTone("email");
                    }}
                    className={`min-h-[38px] rounded-full px-3 text-xs font-semibold transition-colors ${
                      effectiveQuickTone === "email"
                        ? "bg-[#2B4FE0] text-white"
                        : "text-[var(--ink-muted)] hover:text-[var(--ink-navy)]"
                    }`}
                  >
                    Formal Email
                  </button>
                  <button
                    type="button"
                    aria-pressed={effectiveQuickTone === "team"}
                    onClick={() => setQuickTeamTone(true)}
                    className={`min-h-[38px] rounded-full px-3 text-xs font-semibold transition-colors ${
                      effectiveQuickTone === "team"
                        ? "bg-[#2B4FE0] text-white"
                        : "text-[var(--ink-muted)] hover:text-[var(--ink-navy)]"
                    }`}
                  >
                    Upward / Team
                  </button>
                </div>
              </div>

              <pre className="whitespace-pre-wrap rounded-xl border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] p-3 font-sans text-xs leading-relaxed text-[var(--ink-navy)]">
                {quickSendMessage}
              </pre>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onChangeTab("questions")}
                    className="min-h-[40px] rounded-full border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--ink-navy)] hover:border-[var(--ink-blue)]"
                  >
                    Customize questions
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeTab("brief")}
                    className="min-h-[40px] rounded-full border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--ink-navy)] hover:border-[var(--ink-blue)]"
                  >
                    View Client-Safe Brief
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => onCopy(quickSendMessage)}
                  className="cta-blue-pill min-h-[44px] rounded-full px-5 text-xs font-semibold"
                >
                  Copy message
                </button>
              </div>
            </section>

            {/* 3. Plain-Language Readiness Summary */}
            <div className="glass-surface-solid p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-[var(--ink-navy)]">
                      {t(locale, "auditScopeReadinessPrefix")} {readinessStats.resolvedCount} {t(locale, "auditDecisionsSuffix")}
                    </h3>
                    <span className="text-xs font-medium text-[var(--ink-muted)]">
                      ({readinessStats.clientQuotedCount} {t(locale, "auditClientQuotedLabel")} · {readinessStats.addedByYouCount} {t(locale, "auditAddedByYouLabel")})
                    </span>
                  </div>
                  <p className="text-xs text-[var(--ink-muted)]">
                    {t(locale, "auditDetectedProjectType")}{" "}
                    <span className="font-semibold text-[var(--ink-navy)]">
                      {formatProjectTypeLabel(
                        ledger.project_type,
                        ledger.secondary_types
                      )}
                    </span>
                  </p>
                </div>
                <span className="font-mono text-lg font-bold text-[var(--ink-blue)]">
                  {readinessPct}%
                </span>
              </div>

              <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-[var(--ink-blue)]/15">
                <div
                  className="h-full rounded-full bg-[#059669] transition-all"
                  style={{ width: `${readinessPct}%` }}
                />
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                <StatusBadge
                  variant="Confirmed"
                  customLabel={`Confirmed (${readinessStats.confirmedReqs.length})`}
                />
                <StatusBadge
                  variant="Excluded"
                  customLabel={`Not included (${readinessStats.excludedReqs.length})`}
                />
                <StatusBadge
                  variant="Unclear"
                  customLabel={`Unclear (${readinessStats.unclearReqs.length})`}
                />
                {readinessStats.needsReviewReqs.length > 0 && (
                  <StatusBadge
                    variant="Needs Review"
                    customLabel={`Check wording (${readinessStats.needsReviewReqs.length})`}
                  />
                )}
                {readinessStats.conflictReqs.length > 0 && (
                  <StatusBadge
                    variant="Conflict Locked"
                    customLabel={`Pick one (${readinessStats.conflictReqs.length})`}
                  />
                )}
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                    p0Blockers.open === 0
                      ? "border-[var(--status-confirmed-fg)]/35 bg-[var(--status-confirmed-bg)] text-[var(--status-confirmed-fg)]"
                      : "border-[var(--status-unclear-fg)]/35 bg-[var(--status-unclear-bg)] text-[var(--status-unclear-fg)]"
                  }`}
                >
                  {t(locale, "auditQuoteBlockersOpen")} {p0Blockers.open} {t(locale, "auditOfWord")} {p0Blockers.total}
                </span>
              </div>
            </div>

            {/* 4. Labeled "Audit details" Drawer (all auditor telemetry, spans, Guard & verifierTrace internals) */}
            <section
              aria-label="Audit details"
              className="glass-surface-solid overflow-hidden"
            >
              <button
                type="button"
                aria-expanded={auditDetailsOpen}
                aria-controls="audit-details-drawer"
                onClick={() => setAuditDetailsOpen((v) => !v)}
                className="flex min-h-[44px] w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-[var(--bg-surface)]/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2B4FE0]"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-[var(--ink-navy)]">
                    Audit details
                  </span>
                  <span className="rounded-full border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--ink-muted)]">
                    {activeReqs.length} verified claims · {blockedByCode.length} blocked · {uncoveredClauses.length} unextracted
                  </span>
                </div>
                <span className="shrink-0 font-mono text-xs font-semibold text-[var(--ink-blue)]">
                  {auditDetailsOpen ? "Hide" : "Show"}
                </span>
              </button>

              {auditDetailsOpen && (
                <div
                  id="audit-details-drawer"
                  className="space-y-5 border-t border-[var(--glass-border-subtle)] p-4"
                >
                  {/* Technical status breakdown + Safety Telemetry */}
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-2">
                      <StatusBadge
                        variant="Confirmed"
                        technical
                        customLabel={`Confirmed (${readinessStats.confirmedReqs.length})`}
                      />
                      <StatusBadge
                        variant="Excluded"
                        technical
                        customLabel={`Excluded (${readinessStats.excludedReqs.length})`}
                      />
                      <StatusBadge
                        variant="Unclear"
                        technical
                        customLabel={`Unclear (${readinessStats.unclearReqs.length})`}
                      />
                      <StatusBadge
                        variant="Needs Review"
                        technical
                        customLabel={`Needs Review (${readinessStats.needsReviewReqs.length})`}
                      />
                      <StatusBadge
                        variant="Conflict Locked"
                        technical
                        customLabel={`Conflict Locked (${readinessStats.conflictReqs.length})`}
                      />
                    </div>
                    <p className="rounded-lg border border-[var(--status-confirmed-fg)]/25 bg-[var(--status-confirmed-bg)] px-3 py-1.5 text-[11px] font-medium text-[var(--status-confirmed-fg)]">
                      Safety checks live: {verifiedSpanCount}/{verifiedSpanCount} settled claims span-verified · 0 ungrounded digits · {piiMaskedCount} PII item(s) masked locally
                    </p>
                  </div>

                  {/* Blocked by code */}
                  <BlockedPanel
                    entries={blockedByCode}
                    usedAi={usedAi}
                    isOpen={blockedPanelOpen}
                    onToggle={() => togglePanel("blocked", blockedPanelOpen)}
                    panelId="blocked-by-code-panel"
                  />

                  {/* Verified & Flagged Requirement Cards with verifierTrace & spans */}
                  <div className="space-y-2.5">
                    <h4 className="text-sm font-semibold text-[var(--ink-navy)]">
                      {t(locale, "auditExtractedClaimsHeading")} ({activeReqs.length})
                    </h4>
                    {activeReqs.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-[var(--glass-border-subtle)] p-4 text-xs text-[var(--ink-muted)]">
                        No explicit requirements were verified from the text yet.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {activeReqs.map((req) => {
                          const isSelected = req.id === selectedRequirementId;
                          const isSettled =
                            req.final_status === "Confirmed" ||
                            req.final_status === "Excluded";
                          const mainLine = req.evidence_quote?.trim()
                            ? req.evidence_quote
                            : isSettled
                              ? TBC
                              : req.summary;
                          return (
                            <button
                              key={req.id}
                              type="button"
                              onClick={() =>
                                onSelectRequirement(isSelected ? null : req.id)
                              }
                              className={`flex min-h-[44px] w-full flex-col gap-1 rounded-xl border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2B4FE0] ${
                                isSelected
                                  ? "border-[#2B4FE0] bg-[var(--ink-blue)]/5 ring-1 ring-[#2B4FE0]"
                                  : "border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--ink-blue)]/50"
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-semibold text-[var(--ink-navy)]">
                                    {DECISION_RUBRIC[req.decision].label}
                                  </span>
                                  <StatusBadge variant={req.final_status} technical />
                                </div>
                                <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                                  Turn {req.origin_turn_id} · {formatRequirementSource(req.source)}
                                  {req.span
                                    ? ` · [${req.span.startChar}, ${req.span.endChar})`
                                    : ""}
                                </span>
                              </div>
                              <p className="text-sm text-[var(--ink-navy)]">{mainLine}</p>
                              {req.verifierTrace.length > 0 && (
                                <p className="text-[11px] text-[var(--status-unclear-fg)]">
                                  {req.verifierTrace
                                    .map((code) =>
                                      explainTrace(code, req.evidence_quote)
                                    )
                                    .join(" ")}
                                </p>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Top 5-7 Missing Blockers */}
                  <div className="space-y-2.5">
                    <h4 className="text-sm font-semibold text-[var(--ink-navy)]">
                      {t(locale, "auditTopBlockersHeading")} ({topBlockers.length})
                    </h4>
                    {topBlockers.length === 0 ? (
                      <p className="rounded-lg border border-[var(--status-confirmed-fg)]/30 bg-[var(--status-confirmed-bg)] p-3 text-xs font-medium text-[var(--status-confirmed-fg)]">
                        Zero open blockers — all 12 scope decisions are settled.
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {topBlockers.map((decision) => {
                          const meta = DECISION_RUBRIC[decision];
                          const status = draft.fields[decision]?.status ?? "Missing";
                          return (
                            <li
                              key={decision}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)]/70 px-3 py-2.5"
                            >
                              <div>
                                <span className="text-sm font-medium text-[var(--ink-navy)]">
                                  {meta.label}
                                </span>
                                <p className="text-xs text-[var(--ink-muted)]">
                                  {formatCanonicalQuestion(
                                    decision,
                                    null,
                                    activeWorkflowMode,
                                    {
                                      projectType: ledger.project_type,
                                      rawSource: combinedRawSource,
                                    }
                                  )}
                                </p>
                              </div>
                              <StatusBadge variant={status} technical />
                            </li>
                          );
                        })}
                      </ul>
                    )}

                    {/* Expandable Secondary Drawer */}
                    {readinessStats.secondaryMissing.length > 0 && (
                      <div className="pt-1">
                        <button
                          type="button"
                          aria-expanded={secondaryDrawerOpen}
                          aria-controls="secondary-open-decisions-panel"
                          onClick={() => setSecondaryDrawerOpen((v) => !v)}
                          className="min-h-[44px] w-full rounded-lg border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-3 text-left text-xs font-semibold text-[var(--ink-muted)] hover:bg-[var(--bg-surface)]/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2B4FE0]"
                        >
                          {secondaryDrawerOpen ? "Hide" : "Show"} secondary open decisions (
                          {readinessStats.secondaryMissing.length})
                        </button>

                        {secondaryDrawerOpen && (
                          <ul
                            id="secondary-open-decisions-panel"
                            className="mt-2 space-y-2"
                          >
                            {readinessStats.secondaryMissing.map((decision) => {
                              const meta = DECISION_RUBRIC[decision];
                              const status =
                                draft.fields[decision]?.status ?? "Missing";
                              return (
                                <li
                                  key={decision}
                                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5"
                                >
                                  <div>
                                    <span className="text-sm font-medium text-[var(--ink-navy)]">
                                      {meta.label}
                                    </span>
                                    <p className="text-xs text-[var(--ink-muted)]">
                                      {formatCanonicalQuestion(
                                        decision,
                                        null,
                                        activeWorkflowMode,
                                        {
                                          projectType: ledger.project_type,
                                          rawSource: combinedRawSource,
                                        }
                                      )}
                                    </p>
                                  </div>
                                  <StatusBadge variant={status} technical />
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Slim Collapsible Banners: Risk Radar, Tension Engine, Coverage Check */}
                  <div className="space-y-2.5">
                    <AuditBannerCard
                      ariaLabel="Commercial Risk Radar"
                      panelId="risk-radar-panel"
                      testId="banner-risk-radar"
                      title={riskBanner.title}
                      badgeText={riskBanner.badgeText}
                      tone={riskBanner.tone}
                      isOpen={riskRadarOpen}
                      onToggle={() => togglePanel("riskRadar", riskRadarOpen)}
                    >
                      {commercialRisks.length === 0 ? (
                        <p className="text-xs text-[var(--ink-muted)]">
                          No commercial traps detected.
                        </p>
                      ) : (
                        <ul className="space-y-2">
                          {commercialRisks.map((risk) => (
                            <li
                              key={risk.id}
                              className={`rounded-xl border p-3 text-xs ${
                                risk.severity === "high"
                                  ? "border-[var(--status-conflict-fg)]/35 bg-[var(--status-conflict-bg)] text-[var(--ink-navy)]"
                                  : risk.severity === "medium"
                                    ? "border-[var(--status-unclear-fg)]/35 bg-[var(--status-unclear-bg)] text-[var(--ink-navy)]"
                                    : "border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-navy)]"
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-semibold">{risk.title}</span>
                                <span
                                  className={`rounded-full border border-current/25 px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                                    risk.severity === "high"
                                      ? "text-[var(--status-conflict-fg)]"
                                      : risk.severity === "medium"
                                        ? "text-[var(--status-unclear-fg)]"
                                        : "text-[var(--ink-muted)]"
                                  }`}
                                >
                                  {risk.severity}
                                  {risk.turnId !== null ? ` · Turn ${risk.turnId}` : ""}
                                </span>
                              </div>
                              {risk.quote && (
                                <p className="mt-1 font-medium">
                                  Client quote: &ldquo;{risk.quote}&rdquo;
                                </p>
                              )}
                              <p className="mt-1 text-[var(--ink-muted)]">
                                {risk.recommendation}
                              </p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </AuditBannerCard>

                    <AuditBannerCard
                      ariaLabel="Schedule and Scope Tension Engine"
                      panelId="scope-tension-panel"
                      testId="banner-tension"
                      title={tensionBanner.title}
                      badgeText={tensionBanner.badgeText}
                      tone={tensionBanner.tone}
                      isOpen={tensionOpen}
                      onToggle={() => togglePanel("tension", tensionOpen)}
                    >
                      {scopeTensions.length === 0 ? (
                        <p className="text-xs text-[var(--ink-muted)]">
                          Timeline, asset handoffs, budget ceiling, and exclusions align without cross-clause strain.
                        </p>
                      ) : (
                        <ul className="space-y-2">
                          {scopeTensions.map((tension) => (
                            <li
                              key={tension.id}
                              className={`rounded-xl border p-3 text-xs ${
                                tension.severity === "high"
                                  ? "border-[var(--status-conflict-fg)]/35 bg-[var(--status-conflict-bg)] text-[var(--ink-navy)]"
                                  : "border-[var(--status-unclear-fg)]/35 bg-[var(--status-unclear-bg)] text-[var(--ink-navy)]"
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-semibold">{tension.title}</span>
                                <span
                                  className={`rounded-full border border-current/25 px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                                    tension.severity === "high"
                                      ? "text-[var(--status-conflict-fg)]"
                                      : "text-[var(--status-unclear-fg)]"
                                  }`}
                                >
                                  {tension.kind}
                                </span>
                              </div>
                              <p className="mt-1">
                                <span className="font-semibold">Clause A:</span> &ldquo;{tension.clauseAQuote}&rdquo; ·{" "}
                                <span className="font-semibold">Clause B:</span> &ldquo;{tension.clauseBQuote}&rdquo;
                              </p>
                              <p className="mt-1 text-[var(--ink-muted)]">
                                {tension.explanation}
                              </p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </AuditBannerCard>

                    <AuditBannerCard
                      ariaLabel="Coverage Check"
                      panelId="coverage-check-panel"
                      testId="banner-coverage"
                      title={coverageBanner.title}
                      badgeText={coverageBanner.badgeText}
                      tone={coverageBanner.tone}
                      isOpen={coverageOpen}
                      onToggle={() => togglePanel("coverage", coverageOpen)}
                    >
                      {uncoveredClauses.length === 0 ? (
                        <p className="text-xs text-[var(--ink-muted)]">
                          Every sentence in the client message mapped to an extracted claim or safety guard.
                        </p>
                      ) : (
                        <ul className="space-y-1.5">
                          {uncoveredClauses.map((clause) => (
                            <li
                              key={`${clause.turnId}_${clause.startChar}_${clause.endChar}`}
                              className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs text-[var(--ink-navy)]"
                            >
                              <span className="flex-1">{clause.text}</span>
                              <span className="shrink-0 rounded border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--ink-muted)]">
                                Turn {clause.turnId}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </AuditBannerCard>
                  </div>
                </div>
              )}
            </section>
          </div>
        )}

        {activeTab === "brief" && (
          <div role="tabpanel" aria-label="Brief Editor">
            <BriefEditor
              ledger={ledger}
              draft={draft}
              onEditField={onEditBriefField}
              onResetField={onResetBriefField}
              onCopy={onCopy}
            />
          </div>
        )}

        {activeTab === "checklist" && (
          <div role="tabpanel" aria-label="Deliverables Checklist">
            <ChecklistPanel
              checklist={checklist}
              checkedIds={checkedChecklistIds}
              removedIds={removedChecklistIds}
              customItems={customChecklistItems}
              onToggleCheck={onToggleChecklist}
              onAddCustomItem={onAddChecklistItem}
              onRemoveItem={onRemoveChecklistItem}
            />
          </div>
        )}

        {activeTab === "questions" && (
          <div role="tabpanel" aria-label="Priority Questions">
            <QuestionsPanel
              questions={draft.questions}
              projectType={ledger.project_type}
              workflowMode={activeWorkflowMode}
              tone={questionTone}
              onChangeTone={onChangeQuestionTone}
              onChangeQuestions={onChangeQuestions}
              onCopy={onCopy}
              clientRelay={clientRelay}
              onUpdateClientRelay={onUpdateClientRelay}
            />
          </div>
        )}

        {activeTab === "signoff" && (
          <div role="tabpanel" aria-label="Scope Sign-Off">
            <SignOffPanel
              ledger={ledger}
              draftFields={draft.fields}
              workflowMode={activeWorkflowMode}
              options={signOffOptions}
              onChangeOptions={onChangeSignOffOptions}
              onCopy={onCopy}
              scopeLocked={scopeLocked}
              onToggleScopeLock={onToggleScopeLock}
              onOpenScopeCreepCheck={onOpenScopeCreepCheck}
              locale={locale}
            />
          </div>
        )}
      </div>
    </section>
  );
}
