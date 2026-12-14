"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { decryptRelayReply } from "@/lib/client/relayCrypto";
import {
  DIFF_ACTION_DISPLAY_LABELS,
  formatFallbackBadgeText,
} from "@/lib/displayLabels";
import type { ClientRelayCredentials } from "@/lib/storage/drafts";
import { parseOptionReply, type OptionPick } from "@/lib/core/optionReply";
import {
  maskWithOffsetMap,
  projectMaskedSpanToRaw,
  type OffsetSegment,
} from "@/lib/core/privacy";
import { DECISION_RUBRIC } from "@/lib/core/rubric";
import {
  evaluatePostSignOffCreep,
  type ScopeCreepReport,
} from "@/lib/core/scopeCreep";
import { analyzeDeterministic } from "@/lib/core/trackA";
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

export type ReplyModalMode = "diff" | "creep";

export function ReplyLoopModal({
  isOpen,
  initialMode = "diff",
  apiLedger,
  lockedLedger,
  existingDraft,
  questions,
  simulateOutage,
  prefilledReplyText,
  loadedFromLink = false,
  clientRelay = null,
  namesToHide = [],
  onClearPrefill,
  onClose,
  onApply,
  onCopy,
}: {
  isOpen: boolean;
  initialMode?: ReplyModalMode;
  apiLedger: ScopeLedger | null;
  lockedLedger?: ScopeLedger | null;
  existingDraft: UserDraft | null;
  questions: DraftQuestion[];
  simulateOutage: boolean;
  prefilledReplyText?: string | null;
  loadedFromLink?: boolean;
  clientRelay?: ClientRelayCredentials | null;
  namesToHide?: readonly string[];
  onClearPrefill?: () => void;
  onClose: () => void;
  onApply: (payload: ReconcilePreviewPayload) => void | Promise<void>;
  onCopy?: (text: string) => void;
}) {
  const [modeOverride, setModeOverride] = useState<ReplyModalMode | null>(null);
  const modalMode = modeOverride ?? initialMode;
  const [replyText, setReplyText] = useState("");
  const [loading, setLoading] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const applyingRef = useRef(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [preview, setPreview] = useState<ReconcilePreviewPayload | null>(null);
  const [creepReport, setCreepReport] = useState<ScopeCreepReport | null>(null);
  const [relayChecking, setRelayChecking] = useState(false);
  const [relayNotice, setRelayNotice] = useState<{
    kind: "ok" | "info" | "error";
    text: string;
  } | null>(null);
  const autoCheckedRidRef = useRef<string | null>(null);

  const handleCheckClientReply = useCallback(
    async (silent = false) => {
      if (!clientRelay?.rid || !clientRelay?.rk) return;
      setRelayChecking(true);
      if (!silent) {
        setRelayNotice(null);
      }
      try {
        const res = await fetch(
          `/api/relay?id=${encodeURIComponent(clientRelay.rid)}`
        );
        if (res.status === 404) {
          if (!silent) {
            setRelayNotice({
              kind: "info",
              text: "No client reply received at the relay yet.",
            });
          }
          return;
        }
        if (!res.ok) {
          if (!silent) {
            setRelayNotice({
              kind: "error",
              text: "Encrypted relay unavailable — paste the client's reply code manually.",
            });
          }
          return;
        }
        const json = (await res.json()) as { iv?: unknown; ct?: unknown };
        if (typeof json.iv !== "string" || typeof json.ct !== "string") {
          if (!silent) {
            setRelayNotice({
              kind: "error",
              text: "Malformed encrypted relay payload.",
            });
          }
          return;
        }
        const plaintext = await decryptRelayReply(
          json.iv,
          json.ct,
          clientRelay.rk
        );
        setReplyText(plaintext);
        setModeOverride("diff");
        setPreview(null);
        setErrorMsg(null);
        setRelayNotice({
          kind: "ok",
          text: "Encrypted client reply decrypted — click Preview Diff",
        });
      } catch {
        if (!silent) {
          setRelayNotice({
            kind: "error",
            text: "Could not decrypt or reach relay — paste the client's reply code manually.",
          });
        }
      } finally {
        setRelayChecking(false);
      }
    },
    [clientRelay]
  );

  useEffect(() => {
    if (!isOpen) {
      autoCheckedRidRef.current = null;
      return;
    }
    if (
      modalMode === "diff" &&
      clientRelay?.rid &&
      !prefilledReplyText &&
      !replyText &&
      autoCheckedRidRef.current !== clientRelay.rid
    ) {
      autoCheckedRidRef.current = clientRelay.rid;
      void handleCheckClientReply(true);
    }
  }, [
    isOpen,
    modalMode,
    clientRelay?.rid,
    prefilledReplyText,
    replyText,
    handleCheckClientReply,
  ]);

  useEffect(() => {
    if (isOpen && prefilledReplyText) {
      setReplyText(prefilledReplyText);
      setModeOverride(initialMode);
      setPreview(null);
      setCreepReport(null);
      setErrorMsg(null);
    }
  }, [isOpen, prefilledReplyText, initialMode]);

  useEffect(() => {
    if (!isOpen) {
      applyingRef.current = false;
      setIsApplying(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        applyingRef.current = false;
        setIsApplying(false);
        setModeOverride(null);
        setPreview(null);
        setCreepReport(null);
        setErrorMsg(null);
        setRelayNotice(null);
        onClearPrefill?.();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose, onClearPrefill]);

  const replyPiiCount = useMemo(() => {
    if (!replyText) return 0;
    const masked = maskWithOffsetMap(replyText, { namesToHide });
    return (
      masked.counts.PHONE +
      masked.counts.EMAIL +
      masked.counts.UPI +
      masked.counts.URL +
      masked.counts.ID +
      masked.counts.NAME
    );
  }, [replyText, namesToHide]);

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
      const maskRes = maskWithOffsetMap(replyText, { namesToHide });
      const requestBody = buildReconcileRequestBody({
        apiLedger,
        replyText,
        existingDraft,
        simulateOutage,
        maskRes,
        namesToHide,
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
        if (res.status === 429) {
          const retryRaw = res.headers.get("Retry-After");
          const waitSec = retryRaw ? Number.parseInt(retryRaw, 10) : NaN;
          setErrorMsg(
            Number.isFinite(waitSec) && waitSec > 0
              ? `Too many requests — please wait ${waitSec}s before previewing again.`
              : "Too many requests — please wait a few seconds before previewing again."
          );
        } else if (res.status === 413) {
          setErrorMsg(
            "Reply exceeds the 8,000-character limit. Please shorten or split it into two replies."
          );
        } else {
          setErrorMsg(json.error || "Failed to reconcile client reply.");
        }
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

      if (modalMode === "creep") {
        const turnId = json.nextTurnId ?? 1;
        const incomingTurnReqs = json.previewLedger.requirements
          .filter((r) => r.origin_turn_id === turnId)
          .map((r) => {
            if (!r.span) return r;
            const proj = projectMaskedSpanToRaw(
              maskRes.segments,
              r.span.startChar,
              r.span.endChar
            );
            return {
              ...r,
              evidence_quote: replyText.slice(proj.startChar, proj.endChar),
              span: { startChar: proj.startChar, endChar: proj.endChar },
            };
          });
        const baseLedger = lockedLedger ?? apiLedger;
        setCreepReport(
          evaluatePostSignOffCreep(
            baseLedger,
            incomingTurnReqs,
            replyText,
            existingDraft?.fields
          )
        );
        return;
      }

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
      if (modalMode === "creep") {
        const localFollowUp = analyzeDeterministic(replyText, {
          projectType: (lockedLedger ?? apiLedger).project_type,
          turnId: nextTurnId,
        });
        setCreepReport(
          evaluatePostSignOffCreep(
            lockedLedger ?? apiLedger,
            localFollowUp.ledger.requirements,
            replyText,
            existingDraft?.fields
          )
        );
      } else {
        setErrorMsg("Network error while previewing reply diff.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResetAndClose = () => {
    applyingRef.current = false;
    setIsApplying(false);
    setModeOverride(null);
    setPreview(null);
    setCreepReport(null);
    setErrorMsg(null);
    setRelayNotice(null);
    onClearPrefill?.();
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
              {modalMode === "creep"
                ? "Post-Sign-Off Scope-Creep Check"
                : `Client Reply Diff Loop (Turn 0 → Turn ${nextTurnId})`}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
              {modalMode === "creep"
                ? "Check a post-sign-off follow-up against your locked baseline without modifying the signed-off scope."
                : `Paste the client's WhatsApp or email reply to preview ${DIFF_ACTION_DISPLAY_LABELS.PROMOTE}, ${DIFF_ACTION_DISPLAY_LABELS.SUPERSEDE}, ${DIFF_ACTION_DISPLAY_LABELS.CONFLICT_LOCK}, and ${DIFF_ACTION_DISPLAY_LABELS.PROTECTED_DIFF} updates before applying.`}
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

        <div
          role="tablist"
          aria-label="Reply analysis mode"
          className="mt-3 flex flex-wrap gap-2"
        >
          <button
            type="button"
            role="tab"
            aria-selected={modalMode === "diff"}
            onClick={() => {
              setModeOverride("diff");
              setCreepReport(null);
              setPreview(null);
            }}
            className={`min-h-[38px] rounded-full border px-3.5 text-xs font-semibold ${
              modalMode === "diff"
                ? "border-[#2B4FE0] bg-[#2B4FE0] text-white"
                : "border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-navy)]"
            }`}
          >
            Turn Diff Loop
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={modalMode === "creep"}
            onClick={() => {
              setModeOverride("creep");
              setPreview(null);
              setCreepReport(null);
            }}
            className={`min-h-[38px] rounded-full border px-3.5 text-xs font-semibold ${
              modalMode === "creep"
                ? "border-[#2B4FE0] bg-[#2B4FE0] text-white"
                : "border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-navy)]"
            }`}
          >
            Post-Sign-Off Scope-Creep Mode
          </button>
        </div>

        {modalMode === "creep" && creepReport ? (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap gap-2">
              <span className="inline-flex items-center rounded-full border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-800">
                {creepReport.counts.reopensExclusion} Reopened Exclusion(s)
              </span>
              <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900">
                {creepReport.counts.baselineChanges} Baseline Change(s)
              </span>
              <span className="inline-flex items-center rounded-full border border-sky-300 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-900">
                {creepReport.counts.newAdditions} Unbudgeted Addition(s)
              </span>
              <span className="inline-flex items-center rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                {creepReport.counts.withinScope} Within Locked Scope
              </span>
            </div>

            {creepReport.findings.length === 0 ? (
              <p className="rounded-xl border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] p-4 text-xs text-[var(--ink-muted)]">
                No new scope additions or baseline changes detected in this follow-up.
              </p>
            ) : (
              <ul className="space-y-2">
                {creepReport.findings.map((finding) => (
                  <li
                    key={finding.id}
                    className={`rounded-xl border p-3 text-xs ${
                      finding.kind === "REOPENS_EXCLUSION"
                        ? "border-rose-300 bg-rose-50/80 text-rose-950"
                        : finding.kind === "CHANGES_LOCKED_BASELINE"
                          ? "border-amber-300 bg-amber-50/80 text-amber-950"
                          : finding.kind === "NEW_UNBUDGETED_ADDITION"
                            ? "border-sky-300 bg-sky-50/80 text-sky-950"
                            : "border-emerald-300 bg-emerald-50/80 text-emerald-950"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold">
                        {DECISION_RUBRIC[finding.decision].label}
                      </span>
                      <span className="rounded-full border border-current/25 px-2 py-0.5 font-mono text-[10px] font-bold">
                        {finding.kind}
                      </span>
                    </div>
                    <p className="mt-1">
                      <strong>Follow-up:</strong> &ldquo;{finding.followUpQuote}&rdquo;
                    </p>
                    {finding.lockedQuote && (
                      <p className="mt-0.5">
                        <strong>Locked baseline:</strong> &ldquo;{finding.lockedQuote}&rdquo;
                      </p>
                    )}
                    <p className="mt-0.5 opacity-90">{finding.explanation}</p>
                  </li>
                ))}
              </ul>
            )}

            <div className="space-y-2 rounded-xl border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--ink-navy)]">
                  Deterministic Change-Order Reply
                </span>
                {onCopy && (
                  <button
                    type="button"
                    onClick={() => onCopy(creepReport.changeOrderReply)}
                    className="min-h-[36px] rounded-full bg-[#2B4FE0] px-3.5 text-xs font-semibold text-white hover:opacity-95"
                  >
                    Copy Reply
                  </button>
                )}
              </div>
              <pre className="whitespace-pre-wrap font-sans text-xs text-[var(--ink-navy)]">
                {creepReport.changeOrderReply}
              </pre>
            </div>

            <div className="flex justify-between gap-3 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setCreepReport(null)}
                className="min-h-[44px] rounded-lg border border-slate-300 px-4 text-sm font-medium text-[var(--ink-muted)] hover:bg-[var(--bg-surface)]/80"
              >
                Check Another Follow-Up
              </button>
              <button
                type="button"
                onClick={handleResetAndClose}
                className="min-h-[44px] rounded-lg border border-slate-300 px-4 text-sm font-medium text-[var(--ink-muted)] hover:bg-[var(--bg-surface)]/80"
              >
                Done
              </button>
            </div>
          </div>
        ) : !preview ? (
          <div className="mt-4 space-y-3">
            {loadedFromLink && (
              <div
                role="status"
                className="rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-xs font-medium text-sky-900 dark:border-sky-700/60 dark:bg-sky-950/50 dark:text-sky-200"
              >
                Client answers loaded from link — click Preview Diff
              </div>
            )}
            {relayNotice && (
              <div
                role="status"
                className={`rounded-xl border px-3 py-2 text-xs font-medium ${
                  relayNotice.kind === "ok"
                    ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700/60 dark:bg-emerald-950/50 dark:text-emerald-200"
                    : relayNotice.kind === "info"
                      ? "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-700/60 dark:bg-sky-950/50 dark:text-sky-200"
                      : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200"
                }`}
              >
                {relayNotice.text}
              </div>
            )}
            <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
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
              className="w-full rounded-xl border border-slate-300 bg-[var(--bg-surface)] p-3 text-sm text-[var(--ink-navy)] focus:border-[var(--ink-blue)] focus:outline-none"
            />

            {errorMsg && (
              <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
                {errorMsg}
              </p>
            )}

            <div className="flex flex-wrap justify-end gap-3">
              {clientRelay?.rid && clientRelay?.rk && modalMode === "diff" && (
                <button
                  type="button"
                  disabled={relayChecking || loading}
                  onClick={() => void handleCheckClientReply(false)}
                  className="min-h-[44px] rounded-full border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[var(--ink-navy)] hover:border-[var(--ink-blue)] disabled:opacity-40"
                >
                  {relayChecking ? "Checking..." : "Check Client Reply"}
                </button>
              )}
              <button
                type="button"
                onClick={handleResetAndClose}
                className="min-h-[44px] rounded-lg border border-slate-300 px-4 text-sm font-medium text-[var(--ink-muted)] hover:bg-[var(--bg-surface)]/80"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!canPreview}
                onClick={handlePreviewDiff}
                className="cta-blue-pill min-h-[44px] rounded-full px-5 text-sm font-semibold disabled:bg-slate-300 disabled:text-slate-500 disabled:shadow-none"
              >
                {loading
                  ? "Analyzing..."
                  : modalMode === "creep"
                    ? "Check Against Locked Scope"
                    : "Preview Diff"}
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--ink-muted)]">
              <span>
                Mode:{" "}
                <strong>
                  {preview.mode === "hybrid_verified"
                    ? "Hybrid Verified"
                    : formatFallbackBadgeText(preview.fallbackReason)}
                </strong>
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
              <div className="rounded-xl border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] p-4 text-sm text-[var(--ink-muted)]">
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
                            customLabel="Option picked"
                          />
                          <span className="text-sm font-semibold text-[var(--ink-navy)]">
                            {meta.label}
                          </span>
                        </div>
                        <span className="font-mono text-xs text-[var(--ink-muted)]">
                          Code: “{pick.code}”
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-[var(--ink-navy)]">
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
                                : "border-slate-300 bg-[var(--bg-surface)] text-[var(--ink-muted)] hover:bg-[var(--bg-surface)]/80"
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
                      className="rounded-xl border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] p-3.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge variant={action.action} />
                          <span className="text-sm font-semibold text-[var(--ink-navy)]">
                            {meta.label}
                          </span>
                        </div>
                        {action.note && (
                          <span className="text-xs text-[var(--ink-muted)]">
                            {action.note}
                          </span>
                        )}
                      </div>

                      {existing && (
                        <p className="mt-2 text-xs text-[var(--ink-muted)]">
                          <span className="font-semibold">Previous:</span>{" "}
                          {existing.summary}
                        </p>
                      )}
                      {incoming && (
                        <p className="mt-1 text-xs text-[var(--ink-navy)]">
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
                                : "border-slate-300 bg-[var(--bg-surface)] text-[var(--ink-muted)]"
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
                                : "border-slate-300 bg-[var(--bg-surface)] text-[var(--ink-muted)]"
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

            <div className="flex flex-wrap justify-between gap-3 border-t border-[var(--glass-border-subtle)] pt-3">
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="min-h-[44px] rounded-lg border border-slate-300 px-4 text-sm font-medium text-[var(--ink-muted)] hover:bg-[var(--bg-surface)]/80"
              >
                Back to Edit Reply
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleResetAndClose}
                  className="min-h-[44px] rounded-lg border border-slate-300 px-4 text-sm font-medium text-[var(--ink-muted)] hover:bg-[var(--bg-surface)]/80"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isApplying}
                  onClick={async () => {
                    if (applyingRef.current || isApplying) return;
                    applyingRef.current = true;
                    setIsApplying(true);
                    try {
                      await Promise.resolve(onApply(preview));
                      setPreview(null);
                      setReplyText("");
                      onClearPrefill?.();
                    } catch {
                      applyingRef.current = false;
                      setIsApplying(false);
                    }
                  }}
                  className="min-h-[44px] rounded-lg bg-emerald-700 px-5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isApplying ? "Applying..." : "Apply Updates"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
