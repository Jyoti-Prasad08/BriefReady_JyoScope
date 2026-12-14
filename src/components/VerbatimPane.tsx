"use client";

import React, { useMemo } from "react";
import { explainTrace } from "@/lib/core/explainTrace";
import { DECISION_RUBRIC } from "@/lib/core/rubric";
import {
  formatRequirementSource,
  formatVerificationStatus,
} from "@/lib/displayLabels";
import {
  formatTimestampSeconds,
  matchAudioAnchor,
  matchImageAnchor,
  type AudioTranscriptSegment,
  type ImageRegion,
} from "@/lib/mediaAnchors";
import type {
  RequirementStatus,
  ScopeLedger,
  VerifiedRequirement,
} from "@/lib/schemas";
import { StatusBadge } from "./StatusBadge";

const STATUS_HIGHLIGHT_PRIORITY: Record<RequirementStatus, number> = {
  "Conflict Locked": 5,
  Confirmed: 4,
  "Needs Review": 3,
  Unclear: 2,
  Excluded: 1,
  Missing: 0,
};

function getHighlightClasses(
  status: RequirementStatus,
  isSelected: boolean
): string {
  const ring = isSelected ? "ring-2 ring-slate-900 ring-offset-1" : "";
  switch (status) {
    case "Confirmed":
      return `bg-emerald-100/80 text-emerald-950 border-b-2 border-emerald-600 hover:bg-emerald-200/80 ${ring}`;
    case "Unclear":
      return `bg-amber-100/80 text-amber-950 border-b-2 border-dashed border-amber-600 hover:bg-amber-200/80 ${ring}`;
    case "Needs Review":
      return `bg-orange-100/80 text-orange-950 border-b-2 border-dashed border-orange-600 hover:bg-orange-200/80 ${ring}`;
    case "Excluded":
      return `bg-slate-200/80 text-slate-800 border-b-2 border-slate-500 line-through decoration-slate-500/70 hover:bg-slate-300/80 ${ring}`;
    case "Conflict Locked":
      return `bg-rose-100/90 text-rose-950 border-b-2 border-double border-rose-600 hover:bg-rose-200/80 ${ring}`;
    default:
      return "";
  }
}

interface TextSegment {
  start: number;
  end: number;
  text: string;
  matchingReqs: VerifiedRequirement[];
  primaryReq: VerifiedRequirement | null;
}

function buildSegments(
  rawSource: string,
  reqs: VerifiedRequirement[],
  selectedRequirementId: string | null
): TextSegment[] {
  const withSpans = reqs.filter(
    (r) =>
      r.span !== null &&
      r.span.startChar >= 0 &&
      r.span.endChar > r.span.startChar &&
      r.span.endChar <= rawSource.length &&
      r.final_status !== "Missing"
  );

  if (withSpans.length === 0) {
    return [
      {
        start: 0,
        end: rawSource.length,
        text: rawSource,
        matchingReqs: [],
        primaryReq: null,
      },
    ];
  }

  const boundarySet = new Set<number>([0, rawSource.length]);
  for (const r of withSpans) {
    if (r.span) {
      boundarySet.add(r.span.startChar);
      boundarySet.add(r.span.endChar);
    }
  }
  const boundaries = [...boundarySet].sort((a, b) => a - b);

  const segments: TextSegment[] = [];
  for (let i = 0; i < boundaries.length - 1; i++) {
    const start = boundaries[i];
    const end = boundaries[i + 1];
    if (end <= start) continue;

    const matchingReqs = withSpans.filter(
      (r) => r.span && r.span.startChar <= start && end <= r.span.endChar
    );

    let primaryReq: VerifiedRequirement | null = null;
    if (matchingReqs.length > 0) {
      primaryReq = [...matchingReqs].sort((a, b) => {
        if (a.id === selectedRequirementId) return -1;
        if (b.id === selectedRequirementId) return 1;
        return (
          STATUS_HIGHLIGHT_PRIORITY[b.final_status] -
          STATUS_HIGHLIGHT_PRIORITY[a.final_status]
        );
      })[0];
    }

    segments.push({
      start,
      end,
      text: rawSource.slice(start, end),
      matchingReqs,
      primaryReq,
    });
  }

  return segments;
}

export function VerbatimPane({
  ledger,
  selectedRequirementId,
  onSelectRequirement,
  audioSegments = [],
  imageRegions = [],
  onJumpToAudio,
  onHighlightImageRegion,
}: {
  ledger: ScopeLedger | null;
  selectedRequirementId: string | null;
  onSelectRequirement: (id: string | null) => void;
  audioSegments?: AudioTranscriptSegment[];
  imageRegions?: ImageRegion[];
  onJumpToAudio?: (startSec: number) => void;
  onHighlightImageRegion?: (region: ImageRegion | null) => void;
}) {
  const turns = useMemo(() => {
    if (!ledger) return [];
    return [...ledger.turns].sort((a, b) => a.turn_id - b.turn_id);
  }, [ledger]);

  const selectedReq = useMemo(() => {
    if (!ledger || !selectedRequirementId) return null;
    return (
      ledger.requirements.find((r) => r.id === selectedRequirementId) ?? null
    );
  }, [ledger, selectedRequirementId]);

  const selectedTurnRaw = useMemo(() => {
    if (!ledger || !selectedReq) return "";
    return (
      ledger.turns.find((t) => t.turn_id === selectedReq.origin_turn_id)
        ?.raw_source ?? ""
    );
  }, [ledger, selectedReq]);

  const matchedAudio = useMemo(
    () =>
      selectedReq
        ? matchAudioAnchor(
            selectedReq.evidence_quote ?? selectedReq.summary,
            audioSegments
          )
        : null,
    [selectedReq, audioSegments]
  );

  const matchedRegion = useMemo(
    () =>
      selectedReq
        ? matchImageAnchor(
            selectedReq.evidence_quote ?? selectedReq.summary,
            imageRegions
          )
        : null,
    [selectedReq, imageRegions]
  );

  const handleSelectReq = (req: VerifiedRequirement | null) => {
    const nextId = req ? req.id : null;
    onSelectRequirement(nextId);
    if (!req) {
      onHighlightImageRegion?.(null);
      return;
    }
    const quoteText = req.evidence_quote ?? req.summary;
    const audioMatch = matchAudioAnchor(quoteText, audioSegments);
    if (audioMatch) {
      onJumpToAudio?.(audioMatch.startSec);
    }
    const regionMatch = matchImageAnchor(quoteText, imageRegions);
    onHighlightImageRegion?.(regionMatch);
  };

  if (!ledger) {
    return (
      <section
        aria-label="Verbatim Source View"
        className="glass-surface-solid border-dashed p-6 text-center"
      >
        <p className="text-sm font-medium text-[var(--ink-navy)]">
          Verbatim Evidence View
        </p>
        <p className="mt-1 text-xs text-[var(--ink-muted)]">
          Paste a client message above and click Audit Scope to inspect color-coded evidence spans and firewall rules.
        </p>
      </section>
    );
  }

  return (
    <section
      aria-label="Verbatim Source View"
      data-tour="verbatim-trace"
      className="glass-card-sm p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--glass-border-subtle)] pb-3">
        <div>
          <h2 className="text-sm font-semibold text-[var(--ink-navy)]">
            Immutable Verbatim Source (Turn 0..{turns.length - 1})
          </h2>
          <p className="text-xs text-[var(--ink-muted)]">
            Click any highlighted phrase to inspect the exact span and firewall trace.
          </p>
        </div>

        {/* Highlight Legend */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <StatusBadge variant="Confirmed" />
          <StatusBadge variant="Unclear" />
          <StatusBadge variant="Excluded" />
          <StatusBadge variant="Conflict Locked" />
        </div>
      </div>

      {/* Turn 0..N blocks */}
      <div className="mt-3 space-y-4">
        {turns.map((turn) => {
          const turnReqs = ledger.requirements.filter(
            (r) =>
              r.origin_turn_id === turn.turn_id &&
              (r.superseded_by_turn === null ||
                r.final_status === "Conflict Locked")
          );
          const segments = buildSegments(
            turn.raw_source,
            turnReqs,
            selectedRequirementId
          );

          return (
            <div
              key={turn.turn_id}
              className="rounded-xl border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)]/85 p-3.5"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="inline-flex items-center rounded-md bg-[var(--ink-blue)]/10 px-2 py-0.5 text-[11px] font-semibold text-[var(--ink-blue)]">
                  Turn {turn.turn_id} ·{" "}
                  {turn.turn_id === 0 ? "Original Request" : "Client Reply"}
                </span>
                <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                  {turn.raw_source.length} chars · Read-only
                </span>
              </div>

              <div className="whitespace-pre-wrap break-words font-mono text-[13px] leading-7 text-[var(--ink-navy)]">
                {segments.map((seg, idx) => {
                  const req = seg.primaryReq;
                  if (!req) {
                    return <span key={idx}>{seg.text}</span>;
                  }
                  const isSelected = seg.matchingReqs.some(
                    (m) => m.id === selectedRequirementId
                  );
                  return (
                    <button
                      key={`${req.id}_${idx}`}
                      type="button"
                      onClick={() =>
                        handleSelectReq(isSelected ? null : req)
                      }
                      title={`${DECISION_RUBRIC[req.decision].label} (${req.final_status}) — click to inspect firewall details`}
                      className={`inline min-h-[28px] cursor-pointer rounded-sm px-0.5 text-left transition-colors focus:outline-none focus:ring-2 focus:ring-slate-900 ${getHighlightClasses(
                        req.final_status,
                        isSelected
                      )}`}
                    >
                      {seg.text}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Click-to-inspect verifierTrace[] Popover */}
      {selectedReq && (
        <div
          role="region"
          aria-label="Verifier Trace Inspector"
          className="mt-4 rounded-2xl border border-[#2B4FE0]/40 bg-[#0B1230] p-4 text-slate-100 shadow-lg"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                  {DECISION_RUBRIC[selectedReq.decision].label}
                </span>
                <StatusBadge variant={selectedReq.final_status} />
              </div>
              <p className="text-sm font-medium text-white">
                {selectedReq.summary}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectRequirement(null)}
              className="min-h-[44px] min-w-[44px] rounded-lg border border-slate-700 bg-slate-800 px-3 text-xs font-medium text-slate-200 hover:bg-slate-700"
            >
              Close
            </button>
          </div>

          <div className="mt-3 grid gap-2 rounded-lg bg-slate-800/80 p-3 text-xs sm:grid-cols-2">
            <div>
              <span className="text-slate-400">Source & Method:</span>{" "}
              <span className="text-slate-100">
                {formatRequirementSource(selectedReq.source)} /{" "}
                {formatVerificationStatus(selectedReq.verification_status)}
              </span>
            </div>
            <div>
              <span className="text-slate-400">Turn & Exact Span:</span>{" "}
              <span className="font-mono text-slate-100">
                Turn {selectedReq.origin_turn_id} ·{" "}
                {selectedReq.span
                  ? `[${selectedReq.span.startChar}, ${selectedReq.span.endChar})`
                  : "none"}
              </span>
            </div>
          </div>

          {selectedReq.span && (
            <div className="mt-2 rounded-lg border border-slate-700 bg-slate-950/60 p-2.5 text-xs">
              <span className="text-slate-400">Raw Verbatim Slice: </span>
              <span className="font-mono text-emerald-300">
                &ldquo;
                {selectedTurnRaw.slice(
                  selectedReq.span.startChar,
                  selectedReq.span.endChar
                )}
                &rdquo;
              </span>
            </div>
          )}

          {(matchedAudio || matchedRegion) && (
            <div className="mt-2 flex flex-wrap gap-2">
              {matchedAudio && (
                <button
                  type="button"
                  onClick={() => onJumpToAudio?.(matchedAudio.startSec)}
                  className="min-h-[36px] rounded-full border border-sky-400/50 bg-sky-950/60 px-3 text-xs font-semibold text-sky-200 hover:bg-sky-900/70"
                >
                  Jump to audio ({formatTimestampSeconds(matchedAudio.startSec)})
                </button>
              )}
              {matchedRegion && (
                <button
                  type="button"
                  onClick={() => onHighlightImageRegion?.(matchedRegion)}
                  className="min-h-[36px] rounded-full border border-amber-400/50 bg-amber-950/60 px-3 text-xs font-semibold text-amber-200 hover:bg-amber-900/70"
                >
                  Highlight on screenshot
                </button>
              )}
            </div>
          )}

          <div className="mt-3">
            <p className="text-xs font-semibold text-slate-300">
              Firewall Checks ({selectedReq.verifierTrace.length})
            </p>
            {selectedReq.verifierTrace.length === 0 ? (
              <p className="mt-1 text-xs text-emerald-300">
                Passed all 5 firewall checks without downgrades.
              </p>
            ) : (
              <ul className="mt-1.5 space-y-1">
                {selectedReq.verifierTrace.map((rule, idx) => (
                  <li
                    key={`${rule}_${idx}`}
                    className="rounded border border-amber-500/40 bg-amber-950/60 px-2.5 py-1 text-xs text-amber-100"
                  >
                    {explainTrace(rule, selectedReq.evidence_quote)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
