"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  computeScopeReceiptSha256,
  formatShortFingerprint,
} from "@/lib/client/receiptHash";
import {
  composeMilestoneInvoiceDraft,
  computeMilestonePlan,
  MILESTONE_PRESETS,
  type MilestonePresetId,
} from "@/lib/core/milestones";
import { DEFAULT_LOCALE, t, type Locale } from "@/lib/core/i18n";
import { maskWithOffsetMap } from "@/lib/core/privacy";
import {
  buildCanonicalScopeReceipt,
  composeClientSafeSignOff,
  composeSignOff,
} from "@/lib/core/signoff";
import type { ScopeLedger, UserDraft, WorkflowMode } from "@/lib/schemas";
import type { SignOffPreferences } from "@/lib/storage/drafts";

export function SignOffPanel({
  ledger,
  draftFields,
  options,
  onChangeOptions,
  onCopy,
  scopeLocked = false,
  onToggleScopeLock,
  onOpenScopeCreepCheck,
  workflowMode,
  locale,
}: {
  ledger: ScopeLedger;
  draftFields?: UserDraft["fields"];
  options: SignOffPreferences;
  onChangeOptions: (next: SignOffPreferences) => void;
  onCopy: (text: string) => void;
  scopeLocked?: boolean;
  onToggleScopeLock?: () => void;
  onOpenScopeCreepCheck?: () => void;
  workflowMode?: WorkflowMode;
  locale?: Locale;
}) {
  const effectiveWorkflowMode: WorkflowMode =
    workflowMode ?? ledger.workflow_mode ?? "new_project";
  const isInternalTask = effectiveWorkflowMode === "internal_task";
  const workspaceLocale: Locale = locale ?? DEFAULT_LOCALE;
  const [signOffLocale, setSignOffLocale] = useState<Locale>(workspaceLocale);
  const [maskPii, setMaskPii] = useState(true);
  const [clientSafePreview, setClientSafePreview] = useState(false);

  useEffect(() => {
    setSignOffLocale(workspaceLocale);
  }, [workspaceLocale]);

  const signOffText = useMemo(
    () =>
      (clientSafePreview ? composeClientSafeSignOff : composeSignOff)(
        ledger,
        {
          includeExcluded: options.includeExcluded,
          includeRevisions: options.includeRevisions,
          revisionsCount: options.revisionsCount,
          projectTitle: options.projectTitle,
          locale: signOffLocale,
        },
        draftFields
      ),
    [clientSafePreview, ledger, options, draftFields, signOffLocale]
  );

  const displaySignOffText = useMemo(
    () => (maskPii ? maskWithOffsetMap(signOffText).maskedText : signOffText),
    [signOffText, maskPii]
  );

  const canonicalReceipt = useMemo(
    () =>
      buildCanonicalScopeReceipt(
        ledger,
        draftFields ? { fields: draftFields } : null,
        {
          includeExcluded: options.includeExcluded,
          includeRevisions: options.includeRevisions,
          revisionsCount: options.revisionsCount,
          projectTitle: options.projectTitle,
          maskPii,
        }
      ),
    [ledger, draftFields, options, maskPii]
  );

  const [receiptHash, setReceiptHash] = useState<string>("");

  useEffect(() => {
    let cancelled = false;
    void computeScopeReceiptSha256(canonicalReceipt.canonicalText)
      .then((hash) => {
        if (!cancelled) setReceiptHash(hash);
      })
      .catch(() => {
        if (!cancelled) setReceiptHash("");
      });
    return () => {
      cancelled = true;
    };
  }, [canonicalReceipt.canonicalText]);

  const shortFingerprint = receiptHash
    ? formatShortFingerprint(receiptHash)
    : "computing…";

  const milestonePreset: MilestonePresetId = options.milestonePreset ?? "50_50";
  const paidMilestoneIds = useMemo(
    () => options.paidMilestoneIds ?? [],
    [options.paidMilestoneIds]
  );
  const milestoneClientName = options.milestoneClientName ?? "";
  const milestoneBuilderName = options.milestoneBuilderName ?? "";
  const milestonePaymentNote = options.milestonePaymentNote ?? "";

  const milestonePlan = useMemo(
    () =>
      computeMilestonePlan(
        ledger,
        milestonePreset,
        paidMilestoneIds,
        draftFields
      ),
    [ledger, milestonePreset, paidMilestoneIds, draftFields]
  );

  const invoiceDraftText = useMemo(
    () =>
      composeMilestoneInvoiceDraft(
        ledger,
        milestonePlan,
        {
          projectTitle: options.projectTitle,
          clientName: milestoneClientName,
          builderName: milestoneBuilderName,
          paymentNote: milestonePaymentNote,
          maskPii,
        },
        draftFields
      ),
    [
      ledger,
      milestonePlan,
      options.projectTitle,
      milestoneClientName,
      milestoneBuilderName,
      milestonePaymentNote,
      maskPii,
      draftFields,
    ]
  );

  const handleToggleMilestonePaid = (key: string) => {
    const next = paidMilestoneIds.includes(key)
      ? paidMilestoneIds.filter((id) => id !== key)
      : [...paidMilestoneIds, key];
    onChangeOptions({ ...options, paidMilestoneIds: next });
  };

  const downloadMarkdownFile = (filename: string, content: string) => {
    const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDownloadMd = () => {
    const rawTitle = options.projectTitle.trim() || "Project";
    const title = maskPii ? maskWithOffsetMap(rawTitle).maskedText : rawTitle;
    const content = `# ${title} — ${t(signOffLocale, "signOffTitle")}\n\n${displaySignOffText}\n`;
    downloadMarkdownFile("scope-signoff.md", content);
  };

  const handleDownloadInvoiceMd = () => {
    downloadMarkdownFile("milestone-invoice-draft.md", `${invoiceDraftText}\n`);
  };

  return (
    <div className="space-y-4">
      <div className="print-hide glass-surface-solid p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[var(--ink-navy)]">
              Safe Scope Sign-Off
            </h3>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Every line is the client&apos;s exact quote, marked &ldquo;Added by builder, please confirm&rdquo;, or &ldquo;To be confirmed&rdquo; — revisions appear only if you opt in below.
            </p>
          </div>
          <div
            role="group"
            aria-label="Sign-off view mode"
            className="inline-flex rounded-full border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] p-0.5"
          >
            <button
              type="button"
              aria-pressed={!clientSafePreview}
              onClick={() => setClientSafePreview(false)}
              className={`min-h-[38px] rounded-full px-3 text-xs font-semibold transition-colors ${
                !clientSafePreview
                  ? "bg-[#2B4FE0] text-white"
                  : "text-[var(--ink-navy)] hover:text-[var(--ink-blue)]"
              }`}
            >
              Builder View
            </button>
            <button
              type="button"
              aria-pressed={clientSafePreview}
              onClick={() => setClientSafePreview(true)}
              className={`min-h-[38px] rounded-full px-3 text-xs font-semibold transition-colors ${
                clientSafePreview
                  ? "bg-[#2B4FE0] text-white"
                  : "text-[var(--ink-navy)] hover:text-[var(--ink-blue)]"
              }`}
            >
              Client-Safe Preview
            </button>
          </div>
          <div
            role="group"
            aria-label={t(signOffLocale, "rLanguageLabel")}
            className="inline-flex rounded-full border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] p-0.5"
          >
            <button
              type="button"
              aria-pressed={signOffLocale === "en"}
              onClick={() => setSignOffLocale("en")}
              className={`min-h-[38px] rounded-full px-3 text-xs font-semibold transition-colors ${
                signOffLocale === "en"
                  ? "bg-[#2B4FE0] text-white"
                  : "text-[var(--ink-navy)] hover:text-[var(--ink-blue)]"
              }`}
            >
              EN
            </button>
            <button
              type="button"
              aria-pressed={signOffLocale === "hi"}
              onClick={() => setSignOffLocale("hi")}
              className={`min-h-[38px] rounded-full px-3 text-xs font-semibold transition-colors ${
                signOffLocale === "hi"
                  ? "bg-[#2B4FE0] text-white"
                  : "text-[var(--ink-navy)] hover:text-[var(--ink-blue)]"
              }`}
            >
              हिंदी/Hinglish
            </button>
          </div>
        </div>

        <div className="mt-3 space-y-3">
          <div>
            <label
              htmlFor="signoff-title"
              className="block text-xs font-medium text-slate-700"
            >
              Project Title (optional)
            </label>
            <input
              id="signoff-title"
              type="text"
              value={options.projectTitle}
              onChange={(e) =>
                onChangeOptions({ ...options, projectTitle: e.target.value })
              }
              placeholder="e.g. Aroma Bakery Website"
              className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
            />
          </div>

          <div className="flex flex-wrap gap-3">
            <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800">
              <input
                type="checkbox"
                checked={options.includeExcluded}
                onChange={(e) =>
                  onChangeOptions({
                    ...options,
                    includeExcluded: e.target.checked,
                  })
                }
                className="h-4 w-4 rounded border-slate-300"
              />
              <span>Include Not Included Section</span>
            </label>

            <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800">
              <input
                type="checkbox"
                checked={options.includeRevisions}
                onChange={(e) =>
                  onChangeOptions({
                    ...options,
                    includeRevisions: e.target.checked,
                  })
                }
                className="h-4 w-4 rounded border-slate-300"
              />
              <span>Opt-in: Include Revisions Clause</span>
            </label>

            <label className="flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800">
              <input
                type="checkbox"
                checked={maskPii}
                onChange={(e) => setMaskPii(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300"
              />
              <span>Mask PII in sign-off / export</span>
            </label>

            {options.includeRevisions && (
              <div className="flex items-center gap-2">
                <label
                  htmlFor="revisions-count"
                  className="text-xs font-medium text-slate-700"
                >
                  Rounds:
                </label>
                <select
                  id="revisions-count"
                  value={options.revisionsCount}
                  onChange={(e) =>
                    onChangeOptions({
                      ...options,
                      revisionsCount: Number(e.target.value),
                    })
                  }
                  className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900"
                >
                  <option value={1}>1 round</option>
                  <option value={2}>2 rounds</option>
                  <option value={3}>3 rounds</option>
                  <option value={5}>5 rounds</option>
                </select>
              </div>
            )}
          </div>
        </div>
      </div>

      <pre className="print-receipt-body whitespace-pre-wrap rounded-2xl border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] p-4 font-mono text-xs leading-relaxed text-[var(--ink-navy)]">
        {displaySignOffText}
      </pre>

      {!clientSafePreview && (
        <>
          {/* Deterministic SHA-256 Scope Receipt Fingerprint */}
          <div
            aria-label="Verifiable Scope Receipt Fingerprint"
            className="print-receipt-card rounded-2xl border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] p-4 text-xs"
          >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[var(--ink-navy)]">
              Verifiable Scope Receipt (SHA-256)
            </span>
            <span className="rounded-full border border-[var(--status-confirmed-fg)]/35 bg-[var(--status-confirmed-bg)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--status-confirmed-fg)]">
              {shortFingerprint}
            </span>
          </div>
          {receiptHash && (
            <button
              type="button"
              onClick={() => onCopy(receiptHash)}
              className="print-hide min-h-[36px] rounded-full border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-3 text-[11px] font-semibold text-[var(--ink-navy)] hover:border-[var(--ink-blue)]"
            >
              Copy Receipt Hash
            </button>
          )}
        </div>
        <p className="mt-1.5 text-[11px] text-[var(--ink-muted)]">
          Snapshot: {canonicalReceipt.metadata.turnCount} turn(s) ·{" "}
          {canonicalReceipt.metadata.confirmedCount} confirmed ·{" "}
          {canonicalReceipt.metadata.excludedCount} excluded ·{" "}
          {canonicalReceipt.metadata.editedCount} added by you ·{" "}
          {canonicalReceipt.metadata.tbcCount} to be confirmed
        </p>
        {receiptHash && (
          <code className="mt-2 block break-all rounded-lg border border-[var(--glass-border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--ink-navy)]">
            {receiptHash}
          </code>
        )}
      </div>

      {onOpenScopeCreepCheck && (
        <div className="print-hide flex flex-wrap items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-xs text-indigo-950">
          <div>
            <strong>Post-Sign-Off Scope-Creep Mode:</strong>{" "}
            {scopeLocked
              ? "Baseline scope is locked. Check any client follow-up message for unbudgeted additions or reopened exclusions without modifying the baseline."
              : "Lock this signed-off brief, then check post-sign-off client follow-ups for scope creep."}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onToggleScopeLock && (
              <button
                type="button"
                aria-pressed={scopeLocked}
                onClick={onToggleScopeLock}
                className={`min-h-[44px] rounded-full border px-3.5 text-xs font-semibold transition-colors ${
                  scopeLocked
                    ? "border-emerald-600 bg-emerald-700 text-white"
                    : "border-indigo-300 bg-white text-indigo-900 hover:border-indigo-500"
                }`}
              >
                {scopeLocked ? "Scope Locked ✓" : "Lock Signed-Off Scope"}
              </button>
            )}
            <button
              type="button"
              onClick={onOpenScopeCreepCheck}
              className="cta-blue-pill min-h-[44px] rounded-full px-4 text-xs font-semibold"
            >
              Check Follow-Up (Scope Creep)
            </button>
          </div>
        </div>
      )}
        </>
      )}

      <div className="print-hide flex flex-wrap justify-end gap-3">
        <button
          type="button"
          onClick={() => window.print()}
          className="min-h-[44px] rounded-full border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[var(--ink-navy)] hover:border-[var(--ink-blue)]"
        >
          Print / Save as PDF
        </button>
        <button
          type="button"
          onClick={handleDownloadMd}
          className="min-h-[44px] rounded-full border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[var(--ink-navy)] hover:border-[var(--ink-blue)]"
        >
          Download .md
        </button>
        <button
          type="button"
          onClick={() => onCopy(displaySignOffText)}
          className="cta-blue-pill min-h-[44px] rounded-full px-5 text-sm font-semibold"
        >
          Copy Sign-Off
        </button>
      </div>

      {/* Payment Milestones & Invoice Draft (suppressed in internal_task mode) */}
      {!isInternalTask && (
      <section
        aria-label="Payment Milestones and Invoice Draft"
        className="glass-surface-solid space-y-4 p-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[var(--ink-navy)]">
              Payment Milestones &amp; Invoice Draft
            </h3>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Deterministic split calculated strictly from a Confirmed budget — zero AI pricing or guessed totals.
            </p>
          </div>
          <div className="rounded-full border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-semibold text-[var(--ink-navy)]">
            Budget:{" "}
            {milestonePlan.budgetConfirmed
              ? milestonePlan.formattedTotal
              : "To be confirmed"}
          </div>
        </div>

        {!milestonePlan.canCalculateMath && (
          <div className="rounded-xl border border-amber-300 bg-amber-50/80 px-3 py-2 text-xs text-amber-950">
            {milestonePlan.budgetConfirmed
              ? `Confirmed budget (${milestonePlan.budgetDisplay}) is not a single fixed amount — currency split math is disabled.`
              : "Confirmed budget is To be confirmed — confirm a fixed budget to enable currency split math."}
          </div>
        )}

        <div className="print-hide grid gap-3 sm:grid-cols-3">
          <div>
            <label
              htmlFor="milestone-preset"
              className="block text-xs font-medium text-[var(--ink-muted)]"
            >
              Milestone Split
            </label>
            <select
              id="milestone-preset"
              value={milestonePreset}
              onChange={(e) =>
                onChangeOptions({
                  ...options,
                  milestonePreset: e.target.value as MilestonePresetId,
                })
              }
              className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--ink-navy)]"
            >
              {Object.values(MILESTONE_PRESETS).map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="milestone-client-name"
              className="block text-xs font-medium text-[var(--ink-muted)]"
            >
              Client Name (optional)
            </label>
            <input
              id="milestone-client-name"
              type="text"
              value={milestoneClientName}
              onChange={(e) =>
                onChangeOptions({
                  ...options,
                  milestoneClientName: e.target.value,
                })
              }
              placeholder="e.g. Rohan"
              className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-[var(--bg-surface)] px-3 text-xs text-[var(--ink-navy)]"
            />
          </div>
          <div>
            <label
              htmlFor="milestone-builder-name"
              className="block text-xs font-medium text-[var(--ink-muted)]"
            >
              Builder Name (optional)
            </label>
            <input
              id="milestone-builder-name"
              type="text"
              value={milestoneBuilderName}
              onChange={(e) =>
                onChangeOptions({
                  ...options,
                  milestoneBuilderName: e.target.value,
                })
              }
              placeholder="e.g. Priya"
              className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-[var(--bg-surface)] px-3 text-xs text-[var(--ink-navy)]"
            />
          </div>
        </div>

        <div className="print-hide">
          <label
            htmlFor="milestone-payment-note"
            className="block text-xs font-medium text-[var(--ink-muted)]"
          >
            UPI / Payment Note (optional, masked when Mask PII is on)
          </label>
          <input
            id="milestone-payment-note"
            type="text"
            value={milestonePaymentNote}
            onChange={(e) =>
              onChangeOptions({
                ...options,
                milestonePaymentNote: e.target.value,
              })
            }
            placeholder="e.g. UPI: builder@okbank · Due within 3 days of milestone"
            className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-[var(--bg-surface)] px-3 text-xs text-[var(--ink-navy)]"
          />
        </div>

        <ul className="space-y-2">
          {milestonePlan.rows.map((row) => (
            <li
              key={row.key}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs"
            >
              <label className="flex min-h-[36px] cursor-pointer items-center gap-2.5 font-medium text-[var(--ink-navy)]">
                <input
                  type="checkbox"
                  checked={row.paid}
                  onChange={() => handleToggleMilestonePaid(row.key)}
                  className="h-4 w-4 rounded border-slate-300"
                />
                <span>
                  {row.label} ({row.percent}%)
                </span>
              </label>
              <div className="flex items-center gap-2">
                <span className="font-mono font-semibold text-[var(--ink-navy)]">
                  {row.formattedAmount}
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                    row.paid
                      ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                      : "border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-muted)]"
                  }`}
                >
                  {row.paid ? "Paid" : "Unpaid"}
                </span>
              </div>
            </li>
          ))}
        </ul>

        <pre className="whitespace-pre-wrap rounded-2xl border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] p-4 font-mono text-xs leading-relaxed text-[var(--ink-navy)]">
          {invoiceDraftText}
        </pre>

        <div className="print-hide flex flex-wrap justify-end gap-3">
          <button
            type="button"
            onClick={handleDownloadInvoiceMd}
            className="min-h-[44px] rounded-full border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[var(--ink-navy)] hover:border-[var(--ink-blue)]"
          >
            Download Invoice .md
          </button>
          <button
            type="button"
            onClick={() => onCopy(invoiceDraftText)}
            className="cta-blue-pill min-h-[44px] rounded-full px-5 text-sm font-semibold"
          >
            Copy Invoice Draft
          </button>
        </div>
      </section>
      )}
    </div>
  );
}
