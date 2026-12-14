"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  formatQuestionsAsChat,
  formatQuestionsAsEmail,
  formatQuestionsAsUpwardTeam,
} from "@/lib/core/briefBuilder";
import { generateRelayCredentials } from "@/lib/client/relayCrypto";
import {
  encodeClientLinkPayload,
  MAX_CLIENT_LINK_FRAGMENT_CHARS,
} from "@/lib/core/clientLink";
import type { ClientRelayCredentials } from "@/lib/storage/drafts";
import { DECISION_RUBRIC, getDecisionPriority } from "@/lib/core/rubric";
import type { DraftQuestion, ProjectType, WorkflowMode } from "@/lib/schemas";
import { StatusBadge } from "./StatusBadge";

export function QuestionsPanel({
  questions,
  projectType,
  workflowMode = "new_project",
  tone,
  onChangeTone,
  onChangeQuestions,
  onCopy,
  clientRelay,
  onUpdateClientRelay,
}: {
  questions: DraftQuestion[];
  projectType: ProjectType;
  workflowMode?: WorkflowMode;
  tone: "chat" | "email";
  onChangeTone: (tone: "chat" | "email") => void;
  onChangeQuestions: (next: DraftQuestion[]) => void;
  onCopy: (text: string) => void;
  clientRelay?: ClientRelayCredentials | null;
  onUpdateClientRelay?: (relay: ClientRelayCredentials) => void;
}) {
  const [teamToneSelected, setTeamToneSelected] = useState(
    workflowMode === "internal_task"
  );
  useEffect(() => {
    setTeamToneSelected(workflowMode === "internal_task");
  }, [workflowMode]);
  const effectiveTone: "chat" | "email" | "team" = teamToneSelected
    ? "team"
    : tone;
  const isInternalTask =
    workflowMode === "internal_task" || effectiveTone === "team";
  const [clientName, setClientName] = useState("");
  const [senderName, setSenderName] = useState("");
  const [includeOptionCodes, setIncludeOptionCodes] = useState(true);
  const [linkWarning, setLinkWarning] = useState<string | null>(null);
  const [relayMode, setRelayMode] = useState<"upstash" | "memory" | "stateless" | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/relay?status=1")
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { mode?: unknown } | null) => {
        if (cancelled || !json) return;
        if (
          json.mode === "upstash" ||
          json.mode === "memory" ||
          json.mode === "stateless"
        ) {
          setRelayMode(json.mode);
        }
      })
      .catch(() => {
        if (!cancelled) setRelayMode("stateless");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const clientLinkResult = useMemo(
    () =>
      encodeClientLinkPayload(
        questions,
        projectType,
        MAX_CLIENT_LINK_FRAGMENT_CHARS,
        undefined,
        clientRelay ?? undefined
      ),
    [questions, projectType, clientRelay]
  );

  const activeQuestions = useMemo(
    () => questions.filter((q) => !q.answered),
    [questions]
  );

  const { p0Count, kickoffCount } = useMemo(() => {
    let p0 = 0;
    let kickoff = 0;
    for (const q of activeQuestions) {
      if (getDecisionPriority(q.decision, projectType, workflowMode) === "P0") {
        p0 += 1;
      } else {
        kickoff += 1;
      }
    }
    return { p0Count: p0, kickoffCount: kickoff };
  }, [activeQuestions, projectType, workflowMode]);

  const formattedMessage = useMemo(() => {
    if (effectiveTone === "team") {
      return formatQuestionsAsUpwardTeam(activeQuestions, {
        recipientName: clientName,
        senderName,
        includeOptionCodes,
      });
    }
    if (effectiveTone === "chat") {
      return formatQuestionsAsChat(activeQuestions, clientName, {
        includeOptionCodes,
      });
    }
    return formatQuestionsAsEmail(activeQuestions, {
      projectType,
      recipientName: clientName,
      senderName,
      includeOptionCodes,
    });
  }, [effectiveTone, activeQuestions, clientName, projectType, senderName, includeOptionCodes]);

  const handleEditQuestion = (id: string, text: string) => {
    onChangeQuestions(
      questions.map((q) => (q.id === id ? { ...q, question: text } : q))
    );
  };

  const handleToggleAnswered = (id: string) => {
    onChangeQuestions(
      questions.map((q) =>
        q.id === id ? { ...q, answered: !q.answered } : q
      )
    );
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= questions.length) return;
    const copy = [...questions];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    onChangeQuestions(copy);
  };

  const ensureRelayCredentials = (): ClientRelayCredentials | undefined => {
    if (clientRelay) return clientRelay;
    try {
      const next = generateRelayCredentials();
      onUpdateClientRelay?.(next);
      return next;
    } catch {
      return undefined;
    }
  };

  const handleGenerateClientLink = () => {
    if (clientLinkResult.includedCount === 0) {
      setLinkWarning(clientLinkResult.warning);
      return;
    }
    const activeRelay = ensureRelayCredentials();
    const encoded = activeRelay
      ? encodeClientLinkPayload(
          questions,
          projectType,
          MAX_CLIENT_LINK_FRAGMENT_CHARS,
          undefined,
          activeRelay
        )
      : clientLinkResult;
    if (!encoded.fragment) {
      setLinkWarning(encoded.warning);
      return;
    }
    const origin =
      typeof window !== "undefined" ? window.location.origin : "";
    const url = `${origin}/r#${encoded.fragment}`;
    setLinkWarning(encoded.warning);
    onCopy(url);
  };

  const handleShareWhatsApp = () => {
    if (typeof window === "undefined") return;
    if (isInternalTask) {
      window.open(
        `https://wa.me/?text=${encodeURIComponent(formattedMessage)}`,
        "_blank",
        "noopener,noreferrer"
      );
      return;
    }
    const activeRelay =
      clientLinkResult.includedCount > 0 ? ensureRelayCredentials() : undefined;
    const encoded = activeRelay
      ? encodeClientLinkPayload(
          questions,
          projectType,
          MAX_CLIENT_LINK_FRAGMENT_CHARS,
          undefined,
          activeRelay
        )
      : clientLinkResult;
    const linkPart = encoded.fragment
      ? `\n\nTap to answer quickly: ${window.location.origin}/r#${encoded.fragment}`
      : "";
    const shareText = `${formattedMessage}${linkPart}`;
    window.open(
      `https://wa.me/?text=${encodeURIComponent(shareText)}`,
      "_blank",
      "noopener,noreferrer"
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[var(--ink-navy)]">
            Top Priority Questions ({activeQuestions.length} open / {questions.length} total)
          </h3>
          <p className="text-xs font-medium text-[var(--ink-muted)]">
            {isInternalTask
              ? `${p0Count} key alignment · ${kickoffCount} follow-up details`
              : `${p0Count} before quoting (P0) · ${kickoffCount} before kickoff (P1/P2)`}
          </p>
          <p className="text-xs text-[var(--ink-muted)]">
            {isInternalTask
              ? "Edit, reorder, or mark items resolved before copying to share with your manager or team."
              : "Edit, reorder, or mark questions answered before copying to send to your client."}
          </p>
        </div>

        {/* Concise Chat / Formal Email / Upward / Team Toggle */}
        <div
          className="inline-flex rounded-full border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] p-1"
          role="group"
          aria-label="Message tone"
        >
          <button
            type="button"
            onClick={() => {
              setTeamToneSelected(false);
              onChangeTone("chat");
            }}
            aria-pressed={effectiveTone === "chat"}
            className={`min-h-[44px] rounded-full px-3.5 text-xs font-semibold transition-colors ${
              effectiveTone === "chat"
                ? "bg-[#2B4FE0] text-white shadow-sm"
                : "text-[var(--ink-muted)] hover:text-[var(--ink-navy)]"
            }`}
          >
            Concise Chat
          </button>
          <button
            type="button"
            onClick={() => {
              setTeamToneSelected(false);
              onChangeTone("email");
            }}
            aria-pressed={effectiveTone === "email"}
            className={`min-h-[44px] rounded-full px-3.5 text-xs font-semibold transition-colors ${
              effectiveTone === "email"
                ? "bg-[#2B4FE0] text-white shadow-sm"
                : "text-[var(--ink-muted)] hover:text-[var(--ink-navy)]"
            }`}
          >
            Formal Email
          </button>
          <button
            type="button"
            onClick={() => setTeamToneSelected(true)}
            aria-pressed={effectiveTone === "team"}
            className={`min-h-[44px] rounded-full px-3.5 text-xs font-semibold transition-colors ${
              effectiveTone === "team"
                ? "bg-[#2B4FE0] text-white shadow-sm"
                : "text-[var(--ink-muted)] hover:text-[var(--ink-navy)]"
            }`}
          >
            Upward / Team
          </button>
        </div>
      </div>

      {/* Editable Ranked Questions */}
      {questions.length === 0 ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-sm text-emerald-900">
          All key scope decisions are confirmed — no open questions needed.
        </div>
      ) : (
        <ol className="space-y-2.5">
          {questions.map((q, idx) => {
            const isP0 =
              getDecisionPriority(q.decision, projectType, workflowMode) === "P0";
            return (
              <li
                key={q.id}
                className={`rounded-xl border p-3 ${
                  q.answered
                    ? "border-emerald-200 bg-emerald-50/40"
                    : "border-[var(--glass-border-subtle)] bg-[var(--bg-surface)]"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">
                      {idx + 1}
                    </span>
                    <span className="text-xs font-semibold text-[var(--ink-muted)]">
                      {DECISION_RUBRIC[q.decision].label}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                        isP0
                          ? "border-amber-300 bg-amber-50 text-amber-800"
                          : "border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-muted)]"
                      }`}
                    >
                      {isInternalTask
                        ? isP0
                          ? "Key blocker"
                          : "Before starting"
                        : isP0
                          ? "Ask before quoting"
                          : "Ask before kickoff"}
                    </span>
                    {q.answered ? (
                      <StatusBadge
                        variant="Confirmed"
                        customLabel={
                          q.answered_in_turn !== null
                            ? `Answered (Turn ${q.answered_in_turn})`
                            : "Answered"
                        }
                      />
                    ) : (
                      <StatusBadge variant="Unclear" customLabel="Open" />
                    )}
                  </div>

                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => handleMove(idx, -1)}
                    aria-label={`Move question ${idx + 1} up`}
                    className="min-h-[44px] min-w-[44px] rounded-lg border border-[var(--glass-border-subtle)] px-2 text-xs font-medium text-[var(--ink-muted)] hover:bg-[var(--bg-surface)]/80 disabled:opacity-40"
                  >
                    Up
                  </button>
                  <button
                    type="button"
                    disabled={idx === questions.length - 1}
                    onClick={() => handleMove(idx, 1)}
                    aria-label={`Move question ${idx + 1} down`}
                    className="min-h-[44px] min-w-[44px] rounded-lg border border-[var(--glass-border-subtle)] px-2 text-xs font-medium text-[var(--ink-muted)] hover:bg-[var(--bg-surface)]/80 disabled:opacity-40"
                  >
                    Down
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleAnswered(q.id)}
                    className="min-h-[44px] rounded-lg border border-[var(--glass-border-subtle)] px-3 text-xs font-medium text-[var(--ink-muted)] hover:bg-[var(--bg-surface)]/80"
                  >
                    {q.answered ? "Reopen" : "Mark Answered"}
                  </button>
                </div>
              </div>

              <textarea
                value={q.question}
                onChange={(e) => handleEditQuestion(q.id, e.target.value)}
                rows={q.options && q.options.length > 0 ? 5 : 2}
                aria-label={`Question ${idx + 1} text`}
                className="mt-2 w-full rounded-lg border border-slate-300 bg-[var(--bg-surface)] p-2.5 text-sm text-[var(--ink-navy)] focus:border-[var(--ink-blue)] focus:outline-none"
              />
                {q.options && q.options.length > 0 && (
                  <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
                    Options are examples only — none assumed until confirmed.
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {/* Optional Names + Formatted Copy Preview */}
      <div className="rounded-xl border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor="q-client-name"
              className="block text-xs font-medium text-[var(--ink-muted)]"
            >
              {isInternalTask
                ? "Manager / Stakeholder Name (optional)"
                : "Client Name (optional)"}
            </label>
            <input
              id="q-client-name"
              type="text"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder={isInternalTask ? "e.g. Aditi" : "e.g. Rohan"}
              className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink-navy)]"
            />
          </div>
          {(effectiveTone === "email" || effectiveTone === "team") && (
            <div>
              <label
                htmlFor="q-sender-name"
                className="block text-xs font-medium text-[var(--ink-muted)]"
              >
                Your Name (optional)
              </label>
              <input
                id="q-sender-name"
                type="text"
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                placeholder="e.g. Priya"
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink-navy)]"
              />
            </div>
          )}
        </div>

        <pre className="mt-3 whitespace-pre-wrap rounded-lg border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] p-3 font-sans text-xs leading-relaxed text-[var(--ink-navy)]">
          {formattedMessage}
        </pre>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--ink-muted)]">
              <input
                type="checkbox"
                checked={includeOptionCodes}
                onChange={(e) => setIncludeOptionCodes(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[var(--ink-navy)]"
              />
              Include option codes (1A, 1B...)
            </label>
            {!isInternalTask && relayMode !== null && (
              <span
                role="status"
                data-relay-mode={relayMode}
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                  relayMode === "stateless"
                    ? "border-[var(--status-unclear-fg)]/35 bg-[var(--status-unclear-bg)] text-[var(--status-unclear-fg)]"
                    : "border-[var(--status-confirmed-fg)]/35 bg-[var(--status-confirmed-bg)] text-[var(--status-confirmed-fg)]"
                }`}
              >
                {relayMode === "stateless"
                  ? "Stateless Link Mode — client copies reply code"
                  : "Encrypted Cross-Device Relay Active"}
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {!isInternalTask && (
              <>
                <button
                  type="button"
                  disabled={clientLinkResult.includedCount === 0}
                  onClick={handleGenerateClientLink}
                  className="min-h-[44px] rounded-full border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[var(--ink-navy)] transition-colors hover:border-[var(--ink-blue)] disabled:opacity-40"
                >
                  Generate client link
                </button>
                {clientLinkResult.fragment ? (
                  <a
                    href={`/r#${clientLinkResult.fragment}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[var(--ink-navy)] transition-colors hover:border-[var(--ink-blue)]"
                  >
                    Preview as Client
                  </a>
                ) : (
                  <span
                    aria-disabled="true"
                    className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-4 text-sm font-semibold text-[var(--ink-muted)] opacity-40"
                  >
                    Preview as Client
                  </span>
                )}
              </>
            )}
            <button
              type="button"
              disabled={
                activeQuestions.length === 0 &&
                (isInternalTask || !clientLinkResult.fragment)
              }
              onClick={handleShareWhatsApp}
              className="min-h-[44px] rounded-full border border-emerald-500/50 bg-emerald-600/10 px-4 text-sm font-semibold text-emerald-700 transition-colors hover:bg-emerald-600/20 disabled:opacity-40 dark:text-emerald-300"
            >
              Share on WhatsApp
            </button>
            <button
              type="button"
              onClick={() => onCopy(formattedMessage)}
              className="cta-blue-pill min-h-[44px] rounded-full px-5 text-sm font-semibold"
            >
              Copy{" "}
              {effectiveTone === "team"
                ? "Team Message"
                : effectiveTone === "chat"
                  ? "Chat Message"
                  : "Email Draft"}
            </button>
          </div>
        </div>

        {(linkWarning || clientLinkResult.truncated) && (
          <p className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            {linkWarning ?? clientLinkResult.warning}
          </p>
        )}
      </div>
    </div>
  );
}
