"use client";

import React from "react";
import {
  ADDED_BY_YOU,
  buildBriefText,
  fieldInputValue,
  normalizeFieldEdit,
  TBC,
} from "@/lib/core/briefText";
import { DECISION_ORDER, DECISION_RUBRIC } from "@/lib/core/rubric";
import type {
  DecisionKey,
  DraftField,
  ScopeLedger,
  UserDraft,
} from "@/lib/schemas";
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
  const activeReqs = ledger.requirements.filter(
    (r) => r.superseded_by_turn === null
  );

  return (
    <div className="space-y-3">
      <div className="print-hide flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
        <span>
          Only verified Confirmed or Excluded details are auto-filled. Unresolved or Conflict Locked items remain <strong>{TBC}</strong>.
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[44px] shrink-0 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
          >
            Print / Save as PDF
          </button>
          <button
            type="button"
            onClick={() => onCopy(buildBriefText(ledger, draft.fields))}
            className="min-h-[44px] shrink-0 rounded-lg bg-slate-900 px-3.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Copy Brief
          </button>
        </div>
      </div>

      <pre className="hidden whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-900 print:block">
        {buildBriefText(ledger, draft.fields)}
      </pre>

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
              className={`rounded-xl border p-3.5 transition-colors ${
                isUnresolved
                  ? "border-dashed border-amber-300 bg-amber-50/30"
                  : "border-slate-200 bg-white"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <label
                    htmlFor={`brief-field-${decision}`}
                    className="text-sm font-semibold text-slate-900"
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
                    className="min-h-[44px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Reset
                  </button>
                )}
              </div>

              <input
                id={`brief-field-${decision}`}
                type="text"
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
                className={`mt-2 min-h-[44px] w-full rounded-lg border px-3 py-2 text-sm focus:border-slate-900 focus:outline-none ${
                  isUnresolved
                    ? "border-dashed border-amber-300 bg-white/80 italic text-slate-500"
                    : "border-slate-300 bg-white text-slate-900"
                }`}
              />

              {quotes.length > 0 && (
                <p className="mt-1.5 text-xs text-slate-500">
                  Client quote: {quotes.map((q) => `“${q}”`).join(" · ")}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
