"use client";

import React, { useState } from "react";
import type { ChecklistItem, DeliverablesChecklist } from "@/lib/core/briefBuilder";
import { TBC } from "@/lib/core/briefText";
import type { DecisionKey, RequirementStatus } from "@/lib/schemas";
import type { CustomChecklistItem } from "@/lib/storage/drafts";
import { StatusBadge } from "./StatusBadge";

type GroupKey = "deliverables" | "responsibilities" | "notIncluded" | "toBeConfirmed";

const GROUP_CONFIG: readonly {
  key: GroupKey;
  title: string;
  subtitle: string;
  allowCheckboxes: boolean;
  defaultDecision: DecisionKey;
  defaultStatus: RequirementStatus;
}[] = [
  {
    key: "deliverables",
    title: "Deliverables",
    subtitle: "Confirmed build outputs and features.",
    allowCheckboxes: true,
    defaultDecision: "deliverable",
    defaultStatus: "Confirmed",
  },
  {
    key: "responsibilities",
    title: "Responsibilities",
    subtitle: "Handoffs, content ownership, hosting, and acceptance terms.",
    allowCheckboxes: true,
    defaultDecision: "responsibilities",
    defaultStatus: "Confirmed",
  },
  {
    key: "notIncluded",
    title: "Not Included",
    subtitle: "Explicitly left out by the client (no checkboxes — never tick as deliverables).",
    allowCheckboxes: false,
    defaultDecision: "exclusions",
    defaultStatus: "Excluded",
  },
  {
    key: "toBeConfirmed",
    title: "To Be Confirmed",
    subtitle: "Open, unclear, or conflict-locked gaps to resolve before final sign-off.",
    allowCheckboxes: true,
    defaultDecision: "features",
    defaultStatus: "Unclear",
  },
];

export function ChecklistPanel({
  checklist,
  checkedIds,
  removedIds,
  customItems,
  onToggleCheck,
  onAddCustomItem,
  onRemoveItem,
}: {
  checklist: DeliverablesChecklist;
  checkedIds: string[];
  removedIds: string[];
  customItems: CustomChecklistItem[];
  onToggleCheck: (id: string) => void;
  onAddCustomItem: (
    group: GroupKey,
    summary: string,
    decision: DecisionKey,
    status: RequirementStatus
  ) => void;
  onRemoveItem: (id: string, isCustom: boolean) => void;
}) {
  const [draftInputs, setDraftInputs] = useState<Record<GroupKey, string>>({
    deliverables: "",
    responsibilities: "",
    notIncluded: "",
    toBeConfirmed: "",
  });

  const checkedSet = new Set(checkedIds);
  const removedSet = new Set(removedIds);

  const handleAdd = (
    group: GroupKey,
    decision: DecisionKey,
    status: RequirementStatus
  ) => {
    const text = draftInputs[group].trim();
    if (!text) return;
    onAddCustomItem(group, text, decision, status);
    setDraftInputs((prev) => ({ ...prev, [group]: "" }));
  };

  return (
    <div className="space-y-4">
      {GROUP_CONFIG.map((group) => {
        const baseItems: (ChecklistItem & {
          displayText: string;
          isCustom?: boolean;
        })[] = checklist[group.key]
          .filter((item) => !removedSet.has(item.id))
          .map((item) => ({
            ...item,
            displayText: item.evidence_quote?.trim() || TBC,
            isCustom: false,
          }));

        const addedItems: (ChecklistItem & {
          displayText: string;
          isCustom?: boolean;
        })[] = customItems
          .filter((c) => c.group === group.key)
          .map((c) => ({
            id: c.id,
            decision: c.decision,
            label: c.label,
            summary: c.summary,
            displayText: c.summary,
            status: c.status,
            sourceRequirementId: "",
            isCustom: true,
          }));

        const items = [...baseItems, ...addedItems];

        return (
          <section
            key={group.key}
            aria-label={group.title}
            className={`rounded-2xl border p-4 ${
              group.key === "notIncluded"
                ? "border-[var(--glass-border-subtle)] bg-[var(--status-excluded-bg)]/55"
                : "border-[var(--glass-border-subtle)] bg-[var(--bg-surface)]"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[var(--ink-navy)]">
                  {group.title} ({items.length})
                </h3>
                <p className="text-xs text-[var(--ink-muted)]">{group.subtitle}</p>
              </div>
              {group.key === "notIncluded" && (
                <StatusBadge variant="Excluded" customLabel="Zero Checkboxes" />
              )}
            </div>

            {items.length === 0 ? (
              <p className="mt-3 rounded-lg border border-dashed border-[var(--glass-border-subtle)] bg-[var(--bg-surface)]/60 px-3 py-2.5 text-xs text-[var(--ink-muted)]">
                No items in {group.title.toLowerCase()} yet.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {items.map((item) => {
                  const isChecked = checkedSet.has(item.id);
                  return (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-3 py-2"
                    >
                      {group.allowCheckboxes ? (
                        <label className="flex min-h-[44px] flex-1 cursor-pointer items-center gap-3 text-sm text-[var(--ink-navy)]">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => onToggleCheck(item.id)}
                            className="h-5 w-5 shrink-0 rounded border-slate-300 text-[var(--ink-navy)] focus:ring-[var(--ink-blue)]"
                          />
                          <span
                            className={
                              isChecked ? "line-through text-[var(--ink-muted)]" : ""
                            }
                          >
                            <span className="font-medium text-[var(--ink-muted)]">
                              {item.label}:
                            </span>{" "}
                            {item.displayText}
                          </span>
                        </label>
                      ) : (
                        <div className="flex min-h-[44px] flex-1 items-center gap-2.5 text-sm text-[var(--ink-navy)]">
                          <StatusBadge variant="Excluded" />
                          <span>{item.displayText}</span>
                        </div>
                      )}

                      <div className="flex items-center gap-2">
                        {group.allowCheckboxes && (
                          <StatusBadge variant={item.status} />
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            onRemoveItem(item.id, Boolean(item.isCustom))
                          }
                          aria-label={`Remove ${item.displayText}`}
                          className="min-h-[44px] min-w-[44px] rounded-lg border border-[var(--glass-border-subtle)] px-2.5 text-xs font-medium text-[var(--ink-muted)] hover:bg-rose-50 hover:text-rose-700"
                        >
                          Remove
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {/* Add custom item */}
            <div className="mt-3 flex flex-wrap gap-2">
              <input
                type="text"
                value={draftInputs[group.key]}
                onChange={(e) =>
                  setDraftInputs((prev) => ({
                    ...prev,
                    [group.key]: e.target.value,
                  }))
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAdd(
                      group.key,
                      group.defaultDecision,
                      group.defaultStatus
                    );
                  }
                }}
                placeholder={`Add ${group.title.toLowerCase()} item...`}
                aria-label={`Add item to ${group.title}`}
                className="min-h-[44px] flex-1 rounded-lg border border-slate-300 bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink-navy)] placeholder:text-slate-400 focus:border-[var(--ink-blue)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() =>
                  handleAdd(
                    group.key,
                    group.defaultDecision,
                    group.defaultStatus
                  )
                }
                className="min-h-[44px] rounded-full border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--ink-navy)] hover:border-[var(--ink-blue)]"
              >
                Add
              </button>
            </div>
          </section>
        );
      })}
    </div>
  );
}
