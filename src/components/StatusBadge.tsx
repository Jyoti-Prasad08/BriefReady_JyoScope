"use client";

import React from "react";
import {
  DIFF_ACTION_DISPLAY_LABELS,
  formatStatusLabel,
} from "@/lib/displayLabels";
import type { DiffActionType, RequirementStatus } from "@/lib/schemas";

const REQUIREMENT_STATUS_SET = new Set<string>([
  "Confirmed",
  "Excluded",
  "Unclear",
  "Needs Review",
  "Conflict Locked",
  "Missing",
]);

type BadgeVariant =
  | RequirementStatus
  | DiffActionType
  | "Edited by you"
  | "Confirmed by you"
  | "Verified from text";

interface BadgeStyle {
  bg: string;
  text: string;
  border: string;
  label: string;
}

const BADGE_STYLES: Record<BadgeVariant, BadgeStyle> = {
  Confirmed: {
    bg: "bg-[var(--status-confirmed-bg)]",
    text: "text-[var(--status-confirmed-fg)]",
    border: "border-emerald-300/70",
    label: "Confirmed",
  },
  Excluded: {
    bg: "bg-[var(--status-excluded-bg)]",
    text: "text-[var(--status-excluded-fg)]",
    border: "border-slate-300/70",
    label: "Excluded",
  },
  Unclear: {
    bg: "bg-[var(--status-unclear-bg)]",
    text: "text-[var(--status-unclear-fg)]",
    border: "border-amber-300/70",
    label: "Unclear",
  },
  "Needs Review": {
    bg: "bg-orange-50",
    text: "text-orange-900",
    border: "border-orange-300",
    label: "Needs Review",
  },
  "Conflict Locked": {
    bg: "bg-[var(--status-conflict-bg)]",
    text: "text-[var(--status-conflict-fg)]",
    border: "border-rose-300/70",
    label: "Conflict Locked",
  },
  Missing: {
    bg: "bg-zinc-100",
    text: "text-zinc-700",
    border: "border-zinc-300",
    label: "Missing",
  },
  PROMOTE: {
    bg: "bg-emerald-50",
    text: "text-emerald-800",
    border: "border-emerald-300",
    label: DIFF_ACTION_DISPLAY_LABELS.PROMOTE,
  },
  SUPERSEDE: {
    bg: "bg-sky-50",
    text: "text-sky-800",
    border: "border-sky-300",
    label: DIFF_ACTION_DISPLAY_LABELS.SUPERSEDE,
  },
  CONFLICT_LOCK: {
    bg: "bg-rose-50",
    text: "text-rose-800",
    border: "border-rose-300",
    label: DIFF_ACTION_DISPLAY_LABELS.CONFLICT_LOCK,
  },
  PROTECTED_DIFF: {
    bg: "bg-amber-50",
    text: "text-amber-900",
    border: "border-amber-300",
    label: DIFF_ACTION_DISPLAY_LABELS.PROTECTED_DIFF,
  },
  "Edited by you": {
    bg: "bg-indigo-50",
    text: "text-indigo-800",
    border: "border-indigo-300",
    label: "Edited by you",
  },
  "Confirmed by you": {
    bg: "bg-teal-50",
    text: "text-teal-800",
    border: "border-teal-300",
    label: "Confirmed by you",
  },
  "Verified from text": {
    bg: "bg-emerald-50",
    text: "text-emerald-800",
    border: "border-emerald-300",
    label: "Verified from text",
  },
};

function BadgeIcon({ variant }: { variant: BadgeVariant }) {
  switch (variant) {
    case "Confirmed":
    case "Verified from text":
    case "Confirmed by you":
    case "PROMOTE":
      return (
        <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path
            d="M13.25 4.75L6 12L2.75 8.75"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "Excluded":
      return (
        <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.5" />
          <path d="M4.5 11.5L11.5 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case "Unclear":
    case "Needs Review":
    case "PROTECTED_DIFF":
      return (
        <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path
            d="M8 2.5L14 13H2L8 2.5Z"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path d="M8 6.5V9.25" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="8" cy="11.2" r="0.7" fill="currentColor" />
        </svg>
      );
    case "Conflict Locked":
    case "CONFLICT_LOCK":
      return (
        <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <rect x="3.5" y="7" width="9" height="6.5" rx="1.5" stroke="currentColor" strokeWidth="1.5" />
          <path d="M5.5 7V5a2.5 2.5 0 015 0v2" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      );
    case "SUPERSEDE":
      return (
        <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path
            d="M3 8h9m0 0L9 5m3 3l-3 3"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "Edited by you":
      return (
        <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <path
            d="M11.2 2.8a1.5 1.5 0 012.1 2.1L6 12.2l-3 .8.8-3 7.4-7.2z"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "Missing":
    default:
      return (
        <svg className="h-3.5 w-3.5 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2.5 2" />
        </svg>
      );
  }
}

export function StatusBadge({
  variant,
  customLabel,
  technical = false,
  className = "",
}: {
  variant: BadgeVariant;
  customLabel?: string;
  technical?: boolean;
  className?: string;
}) {
  const style = BADGE_STYLES[variant];
  const resolvedLabel =
    customLabel ??
    (REQUIREMENT_STATUS_SET.has(variant)
      ? formatStatusLabel(variant as RequirementStatus, technical)
      : style.label);
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${style.bg} ${style.text} ${style.border} ${className}`}
    >
      <BadgeIcon variant={variant} />
      <span>{resolvedLabel}</span>
    </span>
  );
}
