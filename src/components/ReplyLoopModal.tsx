"use client";

import React, { useEffect, useMemo, useState } from "react";
import { parseOptionReply, type OptionPick } from "@/lib/core/optionReply";
import { maskWithOffsetMap, type OffsetSegment } from "@/lib/core/privacy";
import { DECISION_RUBRIC } from "@/lib/core/rubric";
import { buildReconcileRequestBody } from "@/lib/reconcileRequest";
import type {
  DiffAction,
  DraftQuestion,
  ScopeLedger,
  UserDraft,
} from "@/lib/schemas";
import { StatusBadge } from "./StatusBadge";

export interface ReconcilePreviewPayload {
  rawReplyText: string;
  maskedReplyText: string;
  replySegments: OffsetSegment[];
  mode: "hybrid_verified" | "deterministic_fallback";
  fallbackReason?: string;
  diff: DiffAction[];
  previewLedger: ScopeLedger;
  nextTurnId: number;
  promptInjectionDetected: boolean;
  protectedChoices: Record<string, "keep_edit" | "replace_with_incoming">;
  optionPicks: OptionPick[];
  acceptedOptionPicks: Record<string, boolean>;
}

export function ReplyLoopModal({
  isOpen,
  apiLedger,
  existingDraft,
  questions,
  simulateOutage,
  onClose,
  onApply,
}: {
  isOpen: boolean;
  apiLedger: ScopeLedger | null;
  existingDraft: UserDraft | null;
  questions: DraftQuestion[];
  simulateOutage: boolean;
  onClose: () => void;
  onApply: (payload: ReconcilePreviewPayload) => void;
}) {
  const [replyText, setReplyText] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [preview, setPreview] = useState<ReconcilePreviewPayload | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  const replyPiiCount = useMemo(() => {
    if (!replyText) return 0;
    const masked = maskWithOffsetMap(replyText);
    return (
      masked.counts.PHONE +
      masked.counts.EMAIL +
      masked.counts.UPI +
      masked.counts.URL +
      masked.counts.ID
    );
  }, [replyText]);

  if (!isOpen || !apiLedger) return null;

  const nextTurnId =
    preview?.nextTurnId ??
    Math.max(...apiLedger.turns.map((t) => t.turn_id), 0) + 1;

  const overLimit = replyText.length > 8000;
  const canPreview = replyText.trim().length > 0 && !overLimit && !loading;

  const handlePreviewDiff = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const maskRes = maskWithOffsetMap(replyText);
      const requestBody = buildReconcileRequestBody({
        apiLedger,
        replyText,
        existingDraft,
        simulateOutage,
        maskRes,
      });
      const res = await fetch("/api/reconcile-reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
      });
      const json = (await res.json()) as {
        error?: string;
        mode?: "hybrid_verified" | "deterministic_fallback";
        fallbackReason?: string;
        diff?: DiffAction[];
        previewLedger?: ScopeLedger;
        nextTurnId?: number;
        promptInjectionDetected?: boolean;
      };
      if (!res.ok || !json.previewLedger || !json.diff) {
        setErrorMsg(json.error || "Failed to reconcile client reply.");
        return;
      }

      const initialProtectedChoices: Record<
        string,
        "keep_edit" | "replace_with_incoming"
      > = {};
      for (const action of json.diff) {
        if (action.action === "PROTECTED_DIFF") {
          initialProtectedChoices[action.id] = "keep_edit";
        }
      }

      const optionPicks = parseOptionReply(replyText, questions);

      setPreview({
        rawReplyText: replyText,
        maskedReplyText: maskRes.maskedText,
        replySegments: maskRes.segments,
        mode: json.mode ?? "deterministic_fallback",
        fallbackReason: json.fallbackReason,
        diff: json.diff,
        previewLedger: json.previewLedger,
        nextTurnId: json.nextTurnId ?? 1,
        promptInjectionDetected: Boolean(json.promptInjectionDetected),
        protectedChoices: initialProtectedChoices,
        optionPicks,
        acceptedOptionPicks: {},
      });
    } catch {
      setErrorMsg("Network error while previewing reply diff.");
    } finally {
      setLoading(false);
    }
  };

  const handleResetAndClose = () => {
    setPreview(null);
    setErrorMsg(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#070B1D]/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reply-loop-title"
    >
      <div className="glass-surface-solid max-h-[90vh] w-full max-w-2xl overflow-y-auto p-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--glass-border-subtle)] pb-3">
          <div>
            <h2
              id="reply-loop-title"
              className="text-base font-semibold text-[var(--ink-navy)]"
            >
              Client Reply Diff Loop (Turn 0 → Turn {nextTurnId})
            </h2>
            <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
              Paste the client&apos;s WhatsApp or email reply to preview PROMOTE, SUPERSEDE, CONFLICT_LOCK, and manual-edit protections before applying.
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetAndClose}
            className="min-h-[44px] min-w-[44px] rounded-full border border-[var(--glass-border-subtle)] px-3 text-xs font-semibold text-[var(--ink-navy)] hover:border-[var(--ink-blue)]"
          >
            Close
          </button>
        </div>

        {!preview ? (
          <div className="mt-4 space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>
                {replyPiiCount > 0
                  ? `${replyPiiCount} PII item(s) will be masked locally before API call.`
                  : "PII is masked locally before any API call."}
              </span>
              <span
                className={`font-mono ${
                  overLimit ? "font-semibold text-rose-700" : ""
                }`}
              >
                {replyText.length.toLocaleString()} / 8,000
              </span>
            </div>

            <textarea
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              rows={7}
              placeholder="Paste the client's reply here (e.g., 'Actually make it 5 pages, budget is ₹35,000, launch by 20 March 2026')..."
              aria-label="Client reply text"
              className="w-full rounded-xl border border-slate-300 p-3 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            />

            {errorMsg && (
              <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
                {errorMsg}
              </p>
            )}

            <div className="flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={handleResetAndClose}
                className="min-h-[44px] rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!canPreview}
                onClick={handlePreviewDiff}
                className="cta-blue-pill min-h-[44px] rounded-full px-5 text-sm font-semibold disabled:bg-slate-300 disabled:text-slate-500 disabled:shadow-none"
              >
                {loading ? "Computing Diff..." : "Preview Diff"}
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
              <span>
                Mode:{" "}
                <strong>
                  {preview.mode === "hybrid_verified"
                    ? "Hybrid Verified"
                    : "Deterministic Fallback"}
                </strong>
                {preview.fallbackReason ? ` (${preview.fallbackReason})` : ""}
              </span>
              <span>{preview.diff.length} ledger diff action(s)</span>
            </div>

            {preview.promptInjectionDetected && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                Prompt-injection phrasing detected in reply — firewall guards remain strictly enforced.
              </div>
            )}

            {preview.diff.some((d) => d.action === "PROTECTED_DIFF") && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-950">
                <strong>Manual-Edit Protection Active:</strong> One or more fields were manually edited by you. Choose <em>Keep Edit</em> or <em>Replace with Client Reply</em> below before applying.
              </div>
            )}

            {preview.diff.length === 0 && preview.optionPicks.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
                No new confirmed, superseded, or conflicting scope updates were detected in this reply. You can still apply to record Turn {preview.nextTurnId} verbatim.
              </div>
            ) : (
              <ul className="space-y-2.5">
                {preview.optionPicks.map((pick) => {
                  const meta = DECISION_RUBRIC[pick.decision];
                  const accepted = Boolean(preview.acceptedOptionPicks[pick.code]);
                  return (
                    <li
                      key={`opt-${pick.code}`}
                      className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge
                            variant="Edited by you"
                            customLabel="OPTION_PICKED"
                          />
                          <span className="text-sm font-semibold text-slate-900">
                            {meta.label}
                          </span>
                        </div>
                        <span className="font-mono text-xs text-slate-600">
                          Code: “{pick.code}”
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-slate-800">
                        {pick.other
                          ? "Other (please describe) — not applied automatically."
                          : pick.optionText}
                      </p>
                      {!pick.other && (
                        <div className="mt-2.5 flex justify-end">
                          <button
                            type="button"
                            onClick={() =>
                              setPreview((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      acceptedOptionPicks: {
                                        ...prev.acceptedOptionPicks,
                                        [pick.code]: !accepted,
                                      },
                                    }
                                  : prev
                              )
                            }
                            className={`min-h-[44px] rounded-lg border px-3 text-xs font-semibold ${
                              accepted
                                ? "border-indigo-700 bg-indigo-700 text-white"
                                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                            }`}
                          >
                            {accepted ? "Accepted" : "Accept"}
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
                {preview.diff.map((action) => {
                  const incoming = preview.previewLedger.requirements.find(
                    (r) => r.id === action.incoming_requirement_id
                  );
                  const existing = action.existing_requirement_id
                    ? preview.previewLedger.requirements.find(
                        (r) => r.id === action.existing_requirement_id
                      )
                    : undefined;
                  const meta = DECISION_RUBRIC[action.decision];

                  return (
                    <li
                      key={action.id}
                      className="rounded-xl border border-slate-200 bg-white p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge variant={action.action} />
                          <span className="text-sm font-semibold text-slate-900">
                            {meta.label}
                          </span>
                        </div>
                        {action.note && (
                          <span className="text-xs text-slate-500">
                            {action.note}
                          </span>
                        )}
                      </div>

                      {existing && (
                        <p className="mt-2 text-xs text-slate-600">
                          <span className="font-semibold">Previous:</span>{" "}
                          {existing.summary}
                        </p>
                      )}
                      {incoming && (
                        <p className="mt-1 text-xs text-slate-900">
                          <span className="font-semibold">Client Reply:</span>{" "}
                          {incoming.summary}
                        </p>
                      )}

                      {action.action === "PROTECTED_DIFF" && (
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setPreview((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      protectedChoices: {
                                        ...prev.protectedChoices,
                                        [action.id]: "keep_edit",
                                      },
                                    }
                                  : prev
                              )
                            }
                            className={`min-h-[44px] rounded-lg border px-3 text-xs font-semibold ${
                              preview.protectedChoices[action.id] !==
                              "replace_with_incoming"
                                ? "border-indigo-700 bg-indigo-700 text-white"
                                : "border-slate-300 bg-white text-slate-700"
                            }`}
                          >
                            Keep Manual Edit
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setPreview((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      protectedChoices: {
                                        ...prev.protectedChoices,
                                        [action.id]: "replace_with_incoming",
                                      },
                                    }
                                  : prev
                              )
                            }
                            className={`min-h-[44px] rounded-lg border px-3 text-xs font-semibold ${
                              preview.protectedChoices[action.id] ===
                              "replace_with_incoming"
                                ? "border-slate-900 bg-slate-900 text-white"
                                : "border-slate-300 bg-white text-slate-700"
                            }`}
                          >
                            Replace with Client Reply
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="flex flex-wrap justify-between gap-3 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="min-h-[44px] rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700 hover:bg-slate-100"
              >
                Back to Edit Reply
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleResetAndClose}
                  className="min-h-[44px] rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-700 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onApply(preview);
                    setPreview(null);
                    setReplyText("");
                  }}
                  className="min-h-[44px] rounded-lg bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800"
                >
                  Apply Updates
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
