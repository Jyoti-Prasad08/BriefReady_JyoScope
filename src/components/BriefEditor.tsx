"use client";

import React, { useState } from "react";
import {
  ADDED_BY_YOU,
  buildBriefText,
  buildClientSafeBriefText,
  fieldInputValue,
  normalizeFieldEdit,
  TBC,
} from "@/lib/core/briefText";
import { maskWithOffsetMap } from "@/lib/core/privacy";
import { DECISION_ORDER, DECISION_RUBRIC } from "@/lib/core/rubric";
import type {
  DecisionKey,
  DraftField,
  ScopeLedger,
  UserDraft,
} from "@/lib/schemas";
import { AutoSizeTextarea } from "./AutoSizeTextarea";
import { StatusBadge } from "./StatusBadge";

export function BriefEditor({
  ledger,
  draft,
  onEditField,
  onResetField,
  onCopy,
}: {
  ledger: ScopeLedger;
  draft: UserDraft;
  onEditField: (decision: DecisionKey, newValue: string) => void;
  onResetField: (decision: DecisionKey) => void;
  onCopy: (text: string) => void;
}) {
  const [maskPiiOnExport, setMaskPiiOnExport] = useState(true);
  const [clientSafePreview, setClientSafePreview] = useState(false);
  const activeReqs = ledger.requirements.filter(
    (r) => r.superseded_by_turn === null
  );
  const rawBriefText = clientSafePreview
    ? buildClientSafeBriefText(ledger, draft.fields)
    : buildBriefText(ledger, draft.fields);
  const exportBriefText = maskPiiOnExport
    ? maskWithOffsetMap(rawBriefText).maskedText
    : rawBriefText;

  return (
    <div className="space-y-3">
      <div className="print-hide flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)]/80 px-3 py-2 text-xs text-[var(--ink-muted)]">
        <span>
          Only verified confirmed or not-included details are auto-filled. Anything open or conflicting remains <strong>{TBC}</strong>.
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Brief view mode"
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
              Edit Brief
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
          <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-full border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--ink-navy)]">
            <input
              type="checkbox"
              checked={maskPiiOnExport}
              onChange={(e) => setMaskPiiOnExport(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300"
            />
            <span>Mask PII on copy / print</span>
          </label>
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[44px] shrink-0 rounded-full border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-3.5 text-xs font-semibold text-[var(--ink-navy)] hover:border-[var(--ink-blue)]"
          >
            Print / Save as PDF
          </button>
          <button
            type="button"
            onClick={() => onCopy(exportBriefText)}
            className="cta-blue-pill min-h-[44px] shrink-0 rounded-full px-4 text-xs font-semibold"
          >
            {clientSafePreview ? "Copy Client-Safe Preview" : "Copy Brief"}
          </button>
        </div>
      </div>

      <pre className="hidden whitespace-pre-wrap font-sans text-sm leading-relaxed text-[var(--ink-navy)] print:block print:text-black">
        {exportBriefText}
      </pre>

      {clientSafePreview ? (
        <div
          aria-label="Client-Safe Brief Preview"
          className="print-hide rounded-2xl border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5"
        >
          <p className="mb-2 text-xs text-[var(--ink-muted)]">
            Clean client-facing summary with internal status tags and trace data hidden.
          </p>
          <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-[var(--ink-navy)]">
            {exportBriefText}
          </pre>
        </div>
      ) : (
        <div className="print-hide space-y-2.5">
        {DECISION_ORDER.map((decision) => {
          const meta = DECISION_RUBRIC[decision];
          const field: DraftField = draft.fields[decision] ?? {
            decision,
            label: meta.label,
            value: TBC,
            status: "Missing",
            edited: false,
            source_requirement_ids: [],
          };

          const isUnresolved =
            !field.edited &&
            (field.status === "Missing" ||
              field.status === "Unclear" ||
              field.status === "Needs Review" ||
              field.status === "Conflict Locked");

          const displayValue = isUnresolved ? TBC : field.value;
          const quotes = activeReqs
            .filter(
              (r) =>
                r.decision === decision &&
                r.verification_status !== "unverified_flagged" &&
                !r.verifierTrace.includes("REJECT_INSTRUCTION_QUARANTINE") &&
                (r.final_status === "Confirmed" ||
                  (decision === "exclusions" &&
                    r.final_status === "Excluded") ||
                  r.final_status === "Conflict Locked") &&
                Boolean(r.evidence_quote?.trim())
            )
            .map((r) => r.evidence_quote as string);

          return (
            <div
              key={decision}
              data-tour={decision === DECISION_ORDER[0] ? "added-by-you" : undefined}
              className={`rounded-xl border p-3.5 transition-colors ${
                isUnresolved
                  ? "border-dashed border-amber-400/70 bg-[var(--status-unclear-bg)]/45"
                  : "border-[var(--glass-border-subtle)] bg-[var(--bg-surface)]"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <label
                    htmlFor={`brief-field-${decision}`}
                    className="text-sm font-semibold text-[var(--ink-navy)]"
                  >
                    {meta.label}
                  </label>
                  {field.edited ? (
                    <StatusBadge
                      variant="Edited by you"
                      customLabel={ADDED_BY_YOU}
                    />
                  ) : (
                    <>
                      <StatusBadge variant={field.status} />
                      {field.status === "Confirmed" && (
                        <StatusBadge variant="Verified from text" />
                      )}
                    </>
                  )}
                </div>

                {field.edited && (
                  <button
                    type="button"
                    onClick={() => onResetField(decision)}
                    className="min-h-[44px] rounded-lg border border-slate-300 bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--ink-muted)] hover:bg-[var(--bg-surface)]/80"
                  >
                    Reset
                  </button>
                )}
              </div>

              <AutoSizeTextarea
                id={`brief-field-${decision}`}
                value={fieldInputValue(displayValue)}
                onChange={(e) => onEditField(decision, e.target.value)}
                onBlur={(e) => {
                  const normalized = normalizeFieldEdit(e.target.value);
                  if (
                    normalized.edited !== field.edited ||
                    normalized.value !== field.value
                  ) {
                    onEditField(decision, normalized.value);
                  }
                }}
                placeholder={TBC}
                className={`mt-2 min-h-[44px] w-full rounded-xl border px-3 py-2 text-sm focus:border-[var(--ink-blue)] focus:outline-none ${
                  isUnresolved
                    ? "border-dashed border-amber-400/70 bg-[var(--bg-surface)]/80 italic text-[var(--ink-muted)]"
                    : "border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-navy)]"
                }`}
              />

              {quotes.length > 0 && (
                <p className="mt-1.5 text-xs text-[var(--ink-muted)]">
                  Client quote: {quotes.map((q) => `“${q}”`).join(" · ")}
                </p>
              )}
            </div>
          );
        })}
        </div>
      )}
    </div>
  );
}
