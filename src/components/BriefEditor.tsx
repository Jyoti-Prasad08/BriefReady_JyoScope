"use client";

import React from "react";
import { TBC_TEXT } from "@/lib/core/briefBuilder";
import { DECISION_ORDER, DECISION_RUBRIC } from "@/lib/core/rubric";
import type { DecisionKey, DraftField, UserDraft } from "@/lib/schemas";
import { StatusBadge } from "./StatusBadge";

export function BriefEditor({
  draft,
  onEditField,
  onResetField,
}: {
  draft: UserDraft;
  onEditField: (decision: DecisionKey, newValue: string) => void;
  onResetField: (decision: DecisionKey) => void;
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
        <span>
          Only verified Confirmed or Excluded details are auto-filled. Unresolved or Conflict Locked items remain <strong>To be confirmed</strong>.
        </span>
      </div>

      <div className="space-y-2.5">
        {DECISION_ORDER.map((decision) => {
          const meta = DECISION_RUBRIC[decision];
          const field: DraftField = draft.fields[decision] ?? {
            decision,
            label: meta.label,
            value: TBC_TEXT,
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

          const displayValue = isUnresolved ? TBC_TEXT : field.value;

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
                  <StatusBadge variant={field.status} />
                  {field.edited ? (
                    <StatusBadge variant="Edited by you" />
                  ) : field.status === "Confirmed" ? (
                    <StatusBadge variant="Verified from text" />
                  ) : null}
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
                value={displayValue}
                onChange={(e) => onEditField(decision, e.target.value)}
                placeholder={TBC_TEXT}
                className={`mt-2 min-h-[44px] w-full rounded-lg border px-3 py-2 text-sm focus:border-slate-900 focus:outline-none ${
                  isUnresolved
                    ? "border-dashed border-amber-300 bg-white/80 italic text-slate-500"
                    : "border-slate-300 bg-white text-slate-900"
                }`}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
