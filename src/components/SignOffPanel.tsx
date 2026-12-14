"use client";

import React, { useMemo, useState } from "react";
import { maskWithOffsetMap } from "@/lib/core/privacy";
import { composeSignOff } from "@/lib/core/signoff";
import type { ScopeLedger, UserDraft } from "@/lib/schemas";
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
}: {
  ledger: ScopeLedger;
  draftFields?: UserDraft["fields"];
  options: SignOffPreferences;
  onChangeOptions: (next: SignOffPreferences) => void;
  onCopy: (text: string) => void;
  scopeLocked?: boolean;
  onToggleScopeLock?: () => void;
  onOpenScopeCreepCheck?: () => void;
}) {
  const [maskPii, setMaskPii] = useState(true);

  const signOffText = useMemo(
    () =>
      composeSignOff(
        ledger,
        {
          includeExcluded: options.includeExcluded,
          includeRevisions: options.includeRevisions,
          revisionsCount: options.revisionsCount,
          projectTitle: options.projectTitle,
        },
        draftFields
      ),
    [ledger, options, draftFields]
  );

  const displaySignOffText = useMemo(
    () => (maskPii ? maskWithOffsetMap(signOffText).maskedText : signOffText),
    [signOffText, maskPii]
  );

  const handleDownloadMd = () => {
    const rawTitle = options.projectTitle.trim() || "Project";
    const title = maskPii ? maskWithOffsetMap(rawTitle).maskedText : rawTitle;
    const content = `# ${title} — Scope Sign-Off\n\n${displaySignOffText}\n`;
    const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "scope-signoff.md";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="print-hide glass-surface-solid p-4">
        <h3 className="text-sm font-semibold text-[var(--ink-navy)]">
          Deterministic Default-Free Sign-Off
        </h3>
        <p className="mt-1 text-xs text-[var(--ink-muted)]">
          Zero AI-invented text: every line is a verbatim client quote, explicitly marked &ldquo;Added by builder, please confirm&rdquo;, or &ldquo;To be confirmed&rdquo;. Generated 100% deterministically from verified ledger facts, and revisions appear only if opted in below.
        </p>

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
              <span>Include Explicitly Excluded Section</span>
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

      <pre className="whitespace-pre-wrap rounded-2xl border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] p-4 font-mono text-xs leading-relaxed text-[var(--ink-navy)]">
        {displaySignOffText}
      </pre>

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
    </div>
  );
}
