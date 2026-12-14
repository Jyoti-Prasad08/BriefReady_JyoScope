"use client";

import React, { useEffect, useRef, useState } from "react";
import { DECISION_RUBRIC } from "@/lib/core/rubric";
import type { DiffAction, ScopeLedger, VerifiedRequirement } from "@/lib/schemas";
import { StatusBadge } from "./StatusBadge";

function getQuoteForReq(
  ledger: ScopeLedger,
  req: VerifiedRequirement | undefined
): string {
  if (!req) return "Unavailable";
  if (req.span) {
    const turn = ledger.turns.find((t) => t.turn_id === req.origin_turn_id);
    if (turn) {
      return turn.raw_source.slice(req.span.startChar, req.span.endChar);
    }
  }
  return req.evidence_quote ?? req.summary;
}

export function ConflictCard({
  ledger,
  action,
  onResolve,
}: {
  ledger: ScopeLedger;
  action: DiffAction;
  onResolve: (actionId: string, choice: "keep_a" | "keep_b") => void | Promise<void>;
}) {
  const [isApplying, setIsApplying] = useState(false);
  const applyingRef = useRef(false);

  useEffect(() => {
    applyingRef.current = false;
    setIsApplying(false);
  }, [action.id]);

  const handleResolve = async (choice: "keep_a" | "keep_b") => {
    if (applyingRef.current || isApplying) return;
    applyingRef.current = true;
    setIsApplying(true);
    try {
      await Promise.resolve(onResolve(action.id, choice));
    } catch {
      applyingRef.current = false;
      setIsApplying(false);
    }
  };

  const reqA = ledger.requirements.find(
    (r) => r.id === action.existing_requirement_id
  );
  const reqB = ledger.requirements.find(
    (r) => r.id === action.incoming_requirement_id
  );

  if (!reqA || !reqB) return null;

  const quoteA = getQuoteForReq(ledger, reqA);
  const quoteB = getQuoteForReq(ledger, reqB);
  const label = DECISION_RUBRIC[action.decision].label;

  return (
    <div className="rounded-2xl border-2 border-rose-300 bg-[var(--status-conflict-bg)] p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge variant="Conflict Locked" />
          <h3 className="text-sm font-semibold text-[var(--status-conflict-fg)]">{label}</h3>
        </div>
        <span className="text-xs font-medium text-[var(--status-conflict-fg)]">
          Brief field locked as &ldquo;To be confirmed&rdquo; until resolved
        </span>
      </div>

      {action.note && (
        <p className="mt-1.5 text-xs text-[var(--status-conflict-fg)]">{action.note}</p>
      )}

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {/* Option A */}
        <div className="flex flex-col justify-between rounded-lg border border-rose-200 bg-[var(--bg-surface)] p-3">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wide text-[var(--ink-muted)]">
                Option A · Turn {reqA.origin_turn_id}
              </span>
              <span className="text-[11px] font-medium text-[var(--ink-muted)]">
                {reqA.proposed_status}
              </span>
            </div>
            <p className="mt-1.5 text-sm font-semibold text-[var(--ink-navy)]">
              {reqA.summary}
            </p>
            <p className="mt-1 rounded bg-[var(--bg-surface)] p-2 font-mono text-xs text-[var(--ink-muted)]">
              &ldquo;{quoteA}&rdquo;
            </p>
          </div>
          <button
            type="button"
            disabled={isApplying}
            onClick={() => void handleResolve("keep_a")}
            className="cta-blue-pill mt-3 min-h-[44px] w-full rounded-full px-3 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isApplying ? "Applying..." : "Keep A"}
          </button>
        </div>

        {/* Option B */}
        <div className="flex flex-col justify-between rounded-lg border border-rose-200 bg-[var(--bg-surface)] p-3">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wide text-[var(--ink-muted)]">
                Option B · Turn {reqB.origin_turn_id}
              </span>
              <span className="text-[11px] font-medium text-[var(--ink-muted)]">
                {reqB.proposed_status}
              </span>
            </div>
            <p className="mt-1.5 text-sm font-semibold text-[var(--ink-navy)]">
              {reqB.summary}
            </p>
            <p className="mt-1 rounded bg-[var(--bg-surface)] p-2 font-mono text-xs text-[var(--ink-muted)]">
              &ldquo;{quoteB}&rdquo;
            </p>
          </div>
          <button
            type="button"
            disabled={isApplying}
            onClick={() => void handleResolve("keep_b")}
            className="mt-3 min-h-[44px] w-full rounded-full border border-rose-700 bg-rose-700 px-3 text-xs font-semibold text-white hover:bg-rose-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isApplying ? "Applying..." : "Keep B"}
          </button>
        </div>
      </div>
    </div>
  );
}
