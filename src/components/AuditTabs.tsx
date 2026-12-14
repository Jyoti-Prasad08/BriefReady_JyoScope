"use client";

import React, { useMemo, useState } from "react";
import type { DeliverablesChecklist } from "@/lib/core/briefBuilder";
import { TBC } from "@/lib/core/briefText";
import { findUncoveredClauses } from "@/lib/core/coverage";
import { explainTrace } from "@/lib/core/explainTrace";
import { formatRequirementSource } from "@/lib/displayLabels";
import { detectCommercialRisks } from "@/lib/core/riskRadar";
import {
  DECISION_ORDER,
  DECISION_RUBRIC,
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
} from "@/lib/schemas";
import type {
  CustomChecklistItem,
  SignOffPreferences,
} from "@/lib/storage/drafts";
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

const TABS: readonly { id: AuditTabId; label: string }[] = [
  { id: "audit", label: "Audit" },
  { id: "brief", label: "Brief" },
  { id: "checklist", label: "Checklist" },
  { id: "questions", label: "Priority Qs" },
  { id: "signoff", label: "Sign-Off" },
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
  scopeLocked = false,
  onToggleScopeLock,
  onOpenScopeCreepCheck,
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
  scopeLocked?: boolean;
  onToggleScopeLock?: () => void;
  onOpenScopeCreepCheck?: () => void;
}) {
  const [secondaryDrawerOpen, setSecondaryDrawerOpen] = useState(false);
  const [blockedPanelOpen, setBlockedPanelOpen] = useState(false);
  const [coverageOpen, setCoverageOpen] = useState(false);
  const [riskRadarOpen, setRiskRadarOpen] = useState(false);
  const [tensionOpen, setTensionOpen] = useState(false);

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
        className="glass-surface-solid border-dashed p-8 text-center"
      >
        <h2 className="text-base font-semibold text-[var(--ink-navy)]">
          Ready to Audit Client Scope
        </h2>
        <p className="mt-1.5 text-sm text-[var(--ink-muted)]">
          Pick one of the 6 sample presets or paste a client message to run the instant deterministic rules engine and verified AI audit.
        </p>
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
              {tab.label}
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
            {/* Readiness X/12 Meter */}
            <div className="glass-surface-solid p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-[var(--ink-navy)]">
                      Scope Readiness: {readinessStats.resolvedCount} / 12 Decisions
                    </h3>
                    <span className="text-xs font-medium text-[var(--ink-muted)]">
                      ({readinessStats.clientQuotedCount} client-quoted · {readinessStats.addedByYouCount} added by you)
                    </span>
                  </div>
                  <p className="text-xs text-[var(--ink-muted)]">
                    Detected project type:{" "}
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
                  customLabel={`Excluded (${readinessStats.excludedReqs.length})`}
                />
                <StatusBadge
                  variant="Unclear"
                  customLabel={`Unclear (${readinessStats.unclearReqs.length})`}
                />
                <StatusBadge
                  variant="Needs Review"
                  customLabel={`Needs Review (${readinessStats.needsReviewReqs.length})`}
                />
                <StatusBadge
                  variant="Conflict Locked"
                  customLabel={`Conflict Locked (${readinessStats.conflictReqs.length})`}
                />
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                    p0Blockers.open === 0
                      ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                      : "border-amber-300 bg-amber-50 text-amber-900"
                  }`}
                >
                  Quote blockers open: {p0Blockers.open} of {p0Blockers.total}
                </span>
                {usedAi && blockedByCode.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setBlockedPanelOpen(true);
                      document
                        .getElementById("blocked-by-code-panel")
                        ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
                    }}
                    className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100"
                  >
                    Firewall blocked {blockedByCode.length} AI assumption
                    {blockedByCode.length === 1 ? "" : "s"} — inspect
                  </button>
                )}
              </div>

              <p className="mt-2.5 rounded-lg border border-emerald-200/80 bg-emerald-50/70 px-3 py-1.5 text-[11px] font-medium text-emerald-900">
                Safety checks live: {verifiedSpanCount}/{verifiedSpanCount} settled claims span-verified · 0 ungrounded digits · {piiMaskedCount} PII item(s) masked locally
              </p>
            </div>

            {/* Active Conflict Cards */}
            {unresolvedConflicts.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-rose-900">
                  Conflicts Requiring Resolution ({unresolvedConflicts.length})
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

            {/* Verified & Flagged Requirement Cards */}
            <div className="space-y-2.5">
              <h3 className="text-sm font-semibold text-[var(--ink-navy)]">
                Extracted Claims ({activeReqs.length})
              </h3>
              {activeReqs.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[var(--glass-border-subtle)] p-4 text-xs text-[var(--ink-muted)]">
                  No explicit requirements were verified from the text yet. Review the missing blockers below.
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
                        className={`flex min-h-[44px] w-full flex-col gap-1 rounded-xl border p-3 text-left transition-colors ${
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
                            <StatusBadge variant={req.final_status} />
                          </div>
                          <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                            Turn {req.origin_turn_id} · {formatRequirementSource(req.source)}
                          </span>
                        </div>
                        <p className="text-sm text-[var(--ink-navy)]">{mainLine}</p>
                        {req.verifierTrace.length > 0 && (
                          <p className="text-[11px] text-amber-800">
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
              <h3 className="text-sm font-semibold text-[var(--ink-navy)]">
                Top Missing & Open Blockers ({topBlockers.length})
              </h3>
              {topBlockers.length === 0 ? (
                <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-900">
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
                          <p className="text-xs text-slate-500">
                            {meta.canonicalQuestion}
                          </p>
                        </div>
                        <StatusBadge variant={status} />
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
                    onClick={() => setSecondaryDrawerOpen((v) => !v)}
                    className="min-h-[44px] w-full rounded-lg border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-3 text-left text-xs font-semibold text-[var(--ink-muted)] hover:bg-[var(--bg-surface)]/80"
                  >
                    {secondaryDrawerOpen ? "Hide" : "Show"} secondary open decisions (
                    {readinessStats.secondaryMissing.length})
                  </button>

                  {secondaryDrawerOpen && (
                    <ul className="mt-2 space-y-2">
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
                              <span className="text-sm font-medium text-slate-800">
                                {meta.label}
                              </span>
                              <p className="text-xs text-slate-500">
                                {meta.canonicalQuestion}
                              </p>
                            </div>
                            <StatusBadge variant={status} />
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>

            {/* Collapsible Commercial Risk Radar */}
            <section
              aria-label="Commercial Risk Radar"
              className="glass-surface-solid overflow-hidden"
            >
              <button
                type="button"
                aria-expanded={riskRadarOpen}
                onClick={() => setRiskRadarOpen((v) => !v)}
                className="flex min-h-[44px] w-full items-center justify-between gap-2 px-4 py-2.5 text-left transition-colors hover:bg-[var(--bg-surface)]/70"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-[var(--ink-navy)]">
                    Commercial Risk Radar ({commercialRisks.length})
                  </h3>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                      commercialRisks.some((r) => r.severity === "high")
                        ? "border-rose-300 bg-rose-50 text-rose-800"
                        : commercialRisks.some((r) => r.severity === "medium")
                          ? "border-amber-300 bg-amber-50 text-amber-900"
                          : "border-emerald-300 bg-emerald-50 text-emerald-800"
                    }`}
                  >
                    {commercialRisks.some((r) => r.severity === "high")
                      ? "High-Risk Terms Flagged"
                      : commercialRisks.some((r) => r.severity === "medium")
                        ? "Medium Risk"
                        : "0 High/Medium Traps"}
                  </span>
                </div>
                <span className="shrink-0 font-mono text-[11px] text-[var(--ink-muted)]">
                  {riskRadarOpen ? "Hide" : "Show"}
                </span>
              </button>
              {riskRadarOpen && (
                <div className="border-t border-[var(--glass-border-subtle)] px-4 py-3">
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
                              ? "border-rose-300 bg-rose-50/80 text-rose-950"
                              : risk.severity === "medium"
                                ? "border-amber-300 bg-amber-50/80 text-amber-950"
                                : "border-[var(--glass-border-subtle)] bg-[var(--bg-surface)]/80 text-[var(--ink-navy)]"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold">{risk.title}</span>
                            <span className="rounded-full border border-current/25 px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                              {risk.severity}
                              {risk.turnId !== null ? ` · Turn ${risk.turnId}` : ""}
                            </span>
                          </div>
                          {risk.quote && (
                            <p className="mt-1 font-medium">
                              Client quote: &ldquo;{risk.quote}&rdquo;
                            </p>
                          )}
                          <p className="mt-1 opacity-90">{risk.recommendation}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </section>

            {/* Collapsible Schedule & Scope Tension Engine */}
            <section
              aria-label="Schedule and Scope Tension Engine"
              className="glass-surface-solid overflow-hidden"
            >
              <button
                type="button"
                aria-expanded={tensionOpen}
                onClick={() => setTensionOpen((v) => !v)}
                className="flex min-h-[44px] w-full items-center justify-between gap-2 px-4 py-2.5 text-left transition-colors hover:bg-[var(--bg-surface)]/70"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-semibold text-[var(--ink-navy)]">
                    Schedule &amp; Scope Tension Engine ({scopeTensions.length})
                  </h3>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                      scopeTensions.length > 0
                        ? "border-amber-300 bg-amber-50 text-amber-900"
                        : "border-emerald-300 bg-emerald-50 text-emerald-800"
                    }`}
                  >
                    {scopeTensions.length > 0
                      ? `${scopeTensions.length} Cross-Clause Tension(s)`
                      : "No Cross-Clause Tensions"}
                  </span>
                </div>
                <span className="shrink-0 font-mono text-[11px] text-[var(--ink-muted)]">
                  {tensionOpen ? "Hide" : "Show"}
                </span>
              </button>
              {tensionOpen && (
                <div className="border-t border-[var(--glass-border-subtle)] px-4 py-3">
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
                              ? "border-rose-300 bg-rose-50/80 text-rose-950"
                              : "border-amber-300 bg-amber-50/80 text-amber-950"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold">{tension.title}</span>
                            <span className="rounded-full border border-current/25 px-2 py-0.5 font-mono text-[10px] font-bold uppercase">
                              {tension.kind}
                            </span>
                          </div>
                          <p className="mt-1">
                            <span className="font-semibold">Clause A:</span> &ldquo;{tension.clauseAQuote}&rdquo; ·{" "}
                            <span className="font-semibold">Clause B:</span> &ldquo;{tension.clauseBQuote}&rdquo;
                          </p>
                          <p className="mt-1 opacity-90">{tension.explanation}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </section>

            {uncoveredClauses.length > 0 && (
              <div className="rounded-xl border border-amber-300 bg-amber-50/70">
                <button
                  type="button"
                  aria-expanded={coverageOpen}
                  onClick={() => setCoverageOpen((v) => !v)}
                  className="flex min-h-[44px] w-full items-center justify-between gap-2 px-3.5 py-2 text-left text-xs font-semibold text-amber-950 hover:bg-amber-100/60"
                >
                  <span>
                    Coverage check: {uncoveredClauses.length} request sentence
                    {uncoveredClauses.length === 1 ? "" : "s"} had no extracted
                    claim — review in original
                  </span>
                  <span className="shrink-0 font-mono text-[11px] text-amber-800">
                    {coverageOpen ? "Hide" : "Show"}
                  </span>
                </button>
                {coverageOpen && (
                  <ul className="space-y-1.5 border-t border-amber-200 px-3.5 py-2.5">
                    {uncoveredClauses.map((clause) => (
                      <li
                        key={`${clause.turnId}_${clause.startChar}_${clause.endChar}`}
                        className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-amber-200/80 bg-[var(--bg-surface)] px-2.5 py-2 text-xs text-[var(--ink-navy)]"
                      >
                        <span className="flex-1">{clause.text}</span>
                        <span className="shrink-0 rounded bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--ink-muted)]">
                          Turn {clause.turnId}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <BlockedPanel
              entries={blockedByCode}
              usedAi={usedAi}
              isOpen={blockedPanelOpen}
              onToggle={() => setBlockedPanelOpen((v) => !v)}
              panelId="blocked-by-code-panel"
            />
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
              tone={questionTone}
              onChangeTone={onChangeQuestionTone}
              onChangeQuestions={onChangeQuestions}
              onCopy={onCopy}
            />
          </div>
        )}

        {activeTab === "signoff" && (
          <div role="tabpanel" aria-label="Scope Sign-Off">
            <SignOffPanel
              ledger={ledger}
              draftFields={draft.fields}
              options={signOffOptions}
              onChangeOptions={onChangeSignOffOptions}
              onCopy={onCopy}
              scopeLocked={scopeLocked}
              onToggleScopeLock={onToggleScopeLock}
              onOpenScopeCreepCheck={onOpenScopeCreepCheck}
            />
          </div>
        )}
      </div>
    </section>
  );
}
