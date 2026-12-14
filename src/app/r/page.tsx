"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  decodeClientLinkFragment,
  encodeClientReplyFragment,
  formatClientReplyCode,
  type ClientAnswerInput,
  type DecodeClientLinkResult,
} from "@/lib/core/clientLink";
import {
  DEFAULT_LOCALE,
  formatI18nTemplate,
  isLocale,
  t,
  type Locale,
} from "@/lib/core/i18n";
import { encryptRelayReply } from "@/lib/client/relayCrypto";
import { copyWithFallback, ManualCopyModal } from "@/components/ManualCopyModal";
import { ThemeToggle } from "@/components/ThemeToggle";

const LOCALE_STORAGE_KEY = "briefready:v3:locale";

export default function ClientAnswerPage() {
  const [hashReady, setHashReady] = useState(false);
  const [decoded, setDecoded] = useState<DecodeClientLinkResult | null>(null);
  const [locale, setLocale] = useState<Locale>(DEFAULT_LOCALE);
  const [answers, setAnswers] = useState<Record<number, ClientAnswerInput>>({});
  const [copied, setCopied] = useState(false);
  const [manualCopyText, setManualCopyText] = useState<string | null>(null);
  const [relayStatus, setRelayStatus] = useState<
    "idle" | "sending" | "sent" | "fallback"
  >("idle");

  useEffect(() => {
    const syncFromHash = () => {
      const res = decodeClientLinkFragment(window.location.hash);
      setDecoded(res);
      setRelayStatus("idle");
      if (res.ok && res.payload.lang) {
        setLocale(res.payload.lang);
      } else {
        try {
          const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
          if (isLocale(saved)) {
            setLocale(saved);
          }
        } catch {
          // Ignore storage errors
        }
      }
      setHashReady(true);
    };
    syncFromHash();
    window.addEventListener("hashchange", syncFromHash);
    return () => window.removeEventListener("hashchange", syncFromHash);
  }, []);

  const handleChangeLocale = (nextLocale: Locale) => {
    setLocale(nextLocale);
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, nextLocale);
    } catch {
      // Ignore storage errors
    }
  };

  const questions = useMemo(
    () => (decoded?.ok ? decoded.payload.q : []),
    [decoded]
  );

  const replyCode = useMemo(
    () => formatClientReplyCode(questions, answers),
    [questions, answers]
  );

  const replyFragment = useMemo(
    () => encodeClientReplyFragment(replyCode),
    [replyCode]
  );

  const workspaceReturnHref = replyFragment
    ? `/workspace${replyFragment}`
    : "/workspace";

  const whatsappHref = replyCode
    ? `https://wa.me/?text=${encodeURIComponent(replyCode)}`
    : "";

  const answeredCount = useMemo(
    () =>
      questions.filter((q) => {
        const a = answers[q.n];
        if (!a) return false;
        if (q.o && q.o.length > 0) return Boolean(a.letter);
        return Boolean(a.text && a.text.trim());
      }).length,
    [questions, answers]
  );

  const handleSelectOption = (n: number, letter: "A" | "B" | "C" | "D") => {
    setCopied(false);
    setRelayStatus("idle");
    setAnswers((prev) => {
      const current = prev[n];
      if (current?.letter === letter) {
        const next = { ...prev };
        delete next[n];
        return next;
      }
      return {
        ...prev,
        [n]: { ...current, letter },
      };
    });
  };

  const handleTextChange = (n: number, text: string) => {
    setCopied(false);
    setRelayStatus("idle");
    setAnswers((prev) => ({
      ...prev,
      [n]: { ...prev[n], text },
    }));
  };

  const handleCopyReplyCode = () => {
    if (!replyCode) return;
    void copyWithFallback(
      replyCode,
      () => setCopied(true),
      (blocked) => setManualCopyText(blocked)
    );
  };

  const relayCreds =
    decoded?.ok && decoded.payload.rid && decoded.payload.rk
      ? { rid: decoded.payload.rid, rk: decoded.payload.rk }
      : null;

  const handleSendEncrypted = async () => {
    if (!replyCode || !relayCreds) return;
    setRelayStatus("sending");
    try {
      const { iv, ct } = await encryptRelayReply(replyCode, relayCreds.rk);
      const res = await fetch("/api/relay", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: relayCreds.rid, iv, ct }),
      });
      if (!res.ok) {
        setRelayStatus("fallback");
        return;
      }
      setRelayStatus("sent");
    } catch {
      setRelayStatus("fallback");
    }
  };

  return (
    <div className="bg-arch-grid min-h-screen text-[var(--ink-navy)]">
      <header className="glass-pill sticky top-0 z-30 rounded-none border-x-0 border-t-0">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#1E3FD8] text-xs font-bold text-white shadow-sm">
              BR
            </div>
            <div>
              <h1 className="font-display text-lg leading-tight tracking-tight text-[var(--ink-navy)]">
                {t(locale, "rTitle")}
              </h1>
              <p className="text-[11px] text-[var(--ink-muted)]">
                {t(locale, "rSubtitle")}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label={t(locale, "rLanguageLabel")}
              className="glass-surface-solid inline-flex min-h-[40px] items-center rounded-full p-0.5 text-xs font-semibold"
            >
              <button
                type="button"
                aria-pressed={locale === "en"}
                onClick={() => handleChangeLocale("en")}
                className={`min-h-[34px] rounded-full px-2.5 transition-colors ${
                  locale === "en"
                    ? "bg-[#2B4FE0] text-white"
                    : "text-[var(--ink-navy)] hover:text-[var(--ink-blue)]"
                }`}
              >
                EN
              </button>
              <button
                type="button"
                aria-pressed={locale === "hi"}
                onClick={() => handleChangeLocale("hi")}
                className={`min-h-[34px] rounded-full px-2.5 transition-colors ${
                  locale === "hi"
                    ? "bg-[#2B4FE0] text-white"
                    : "text-[var(--ink-navy)] hover:text-[var(--ink-blue)]"
                }`}
              >
                हिंदी/Hinglish
              </button>
            </div>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main id="main-content" className="mx-auto max-w-2xl px-4 py-6 pb-28">
        {!hashReady ? (
          <div className="glass-surface-solid p-6 text-center text-sm text-[var(--ink-muted)]">
            {t(locale, "rLoading")}
          </div>
        ) : !decoded || !decoded.ok ? (
          <div className="glass-surface-solid space-y-3 p-6">
            <h2 className="text-base font-semibold text-[var(--ink-navy)]">
              {t(locale, "rInvalidTitle")}
            </h2>
            <p className="text-sm text-[var(--ink-muted)]">
              {locale === "hi"
                ? t(locale, "rInvalidDefault")
                : (decoded?.error ?? t(locale, "rInvalidDefault"))}
            </p>
            <p className="text-xs text-[var(--ink-muted)]">
              {t(locale, "rInvalidHint")}
            </p>
            <div className="pt-2">
              <Link
                href="/"
                className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--ink-navy)] hover:border-[var(--ink-blue)]"
              >
                {t(locale, "rGoHome")}
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-xs text-[var(--ink-muted)]">
              {t(locale, "rIntroPrefix")} ({answeredCount} of {questions.length}{" "}
              {t(locale, "rAnsweredWord")}). {t(locale, "rIntroSuffix")}
            </div>

            <ol className="space-y-4">
              {questions.map((q) => {
                const selected = answers[q.n];
                const hasOptions = Boolean(q.o && q.o.length > 0);
                return (
                  <li
                    key={q.n}
                    className="glass-surface-solid space-y-3 p-4 sm:p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">
                          {q.n}
                        </span>
                        <span className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
                          {q.l}
                        </span>
                      </div>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                          q.p === "P0"
                            ? "border-amber-300 bg-amber-50 text-amber-800"
                            : "border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-muted)]"
                        }`}
                      >
                        {q.p === "P0"
                          ? t(locale, "rNeededForQuote")
                          : t(locale, "rNeededBeforeKickoff")}
                      </span>
                    </div>

                    <p className="text-sm font-medium leading-relaxed text-[var(--ink-navy)]">
                      {q.t}
                    </p>

                    {hasOptions ? (
                      <div className="space-y-2" role="group" aria-label={formatI18nTemplate(t(locale, "rOptionsForQuestion"), { n: q.n })}>
                        {q.o!.map(([letter, text]) => {
                          const isSelected = selected?.letter === letter;
                          const code = `${q.n}${letter}`;
                          return (
                            <button
                              key={code}
                              type="button"
                              onClick={() => handleSelectOption(q.n, letter)}
                              aria-pressed={isSelected}
                              className={`flex min-h-[48px] w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm transition-colors ${
                                isSelected
                                  ? "border-[#2B4FE0] bg-[#2B4FE0]/10 font-semibold text-[var(--ink-navy)]"
                                  : "border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-navy)] hover:border-[var(--ink-blue)]"
                              }`}
                            >
                              <span
                                className={`inline-flex h-7 min-w-[2.25rem] shrink-0 items-center justify-center rounded-lg font-mono text-xs font-bold ${
                                  isSelected
                                    ? "bg-[#2B4FE0] text-white"
                                    : "border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] text-[var(--ink-muted)]"
                                }`}
                              >
                                {code}
                              </span>
                              <span className="flex-1 leading-snug">{text}</span>
                            </button>
                          );
                        })}

                        {selected?.letter === "D" && (
                          <div className="pt-1">
                            <label
                              htmlFor={`q-note-${q.n}`}
                              className="block text-xs font-medium text-[var(--ink-muted)]"
                            >
                              {t(locale, "rDescribeOptional")}
                            </label>
                            <input
                              id={`q-note-${q.n}`}
                              type="text"
                              value={selected.text ?? ""}
                              onChange={(e) =>
                                handleTextChange(q.n, e.target.value)
                              }
                              placeholder={t(locale, "rTypePreference")}
                              className="mt-1 min-h-[44px] w-full rounded-xl border border-slate-300 bg-[var(--bg-surface)] px-3 text-sm text-[var(--ink-navy)] focus:border-[var(--ink-blue)] focus:outline-none"
                            />
                          </div>
                        )}
                      </div>
                    ) : (
                      <div>
                        <label
                          htmlFor={`q-text-${q.n}`}
                          className="sr-only"
                        >
                          {formatI18nTemplate(t(locale, "rAnswerFor"), {
                            label: q.l,
                          })}
                        </label>
                        <textarea
                          id={`q-text-${q.n}`}
                          rows={2}
                          value={selected?.text ?? ""}
                          onChange={(e) =>
                            handleTextChange(q.n, e.target.value)
                          }
                          placeholder={t(locale, "rTypeAnswer")}
                          className="w-full rounded-xl border border-slate-300 bg-[var(--bg-surface)] p-3 text-sm text-[var(--ink-navy)] focus:border-[var(--ink-blue)] focus:outline-none"
                        />
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>

            {/* Reply Code Box */}
            <section className="glass-surface-solid space-y-3 p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--ink-navy)]">
                  {t(locale, "rYourReplyCode")}
                </h2>
                <span className="text-xs text-[var(--ink-muted)]">
                  {answeredCount} / {questions.length} {t(locale, "rAnsweredWord")}
                </span>
              </div>

              <pre className="min-h-[48px] whitespace-pre-wrap rounded-xl border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] p-3 font-mono text-xs text-[var(--ink-navy)]">
                {replyCode || t(locale, "rReplyPlaceholder")}
              </pre>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-[var(--ink-muted)]">
                  {copied ? t(locale, "rCopiedHint") : t(locale, "rDefaultHint")}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {relayCreds && (
                    <button
                      type="button"
                      disabled={!replyCode || relayStatus === "sending"}
                      onClick={() => void handleSendEncrypted()}
                      className="cta-blue-pill min-h-[48px] rounded-full px-5 text-sm font-semibold disabled:opacity-40"
                    >
                      {relayStatus === "sending"
                        ? t(locale, "rSendingEncrypted")
                        : t(locale, "rSendEncrypted")}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!replyCode}
                    onClick={handleCopyReplyCode}
                    className="min-h-[48px] rounded-full border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-5 text-sm font-semibold text-[var(--ink-navy)] hover:border-[var(--ink-blue)] disabled:opacity-40"
                  >
                    {copied
                      ? t(locale, "rCopiedReplyCode")
                      : t(locale, "rCopyReplyCode")}
                  </button>
                  {replyCode ? (
                    <a
                      href={whatsappHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[48px] items-center justify-center rounded-full border border-emerald-500/50 bg-emerald-600/10 px-5 text-sm font-semibold text-emerald-700 hover:bg-emerald-600/20 dark:text-emerald-300"
                    >
                      {t(locale, "rSendWhatsApp")}
                    </a>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="inline-flex min-h-[48px] items-center justify-center rounded-full border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-5 text-sm font-semibold text-[var(--ink-muted)] opacity-40"
                    >
                      {t(locale, "rSendWhatsApp")}
                    </button>
                  )}
                  {replyFragment ? (
                    <Link
                      href={workspaceReturnHref}
                      className="inline-flex min-h-[48px] items-center justify-center rounded-full border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-5 text-sm font-semibold text-[var(--ink-navy)] hover:border-[var(--ink-blue)]"
                    >
                      {t(locale, "rReturnToWorkspace")}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      disabled
                      className="inline-flex min-h-[48px] items-center justify-center rounded-full border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-5 text-sm font-semibold text-[var(--ink-muted)] opacity-40"
                    >
                      {t(locale, "rReturnToWorkspace")}
                    </button>
                  )}
                </div>
              </div>

              {relayStatus === "sent" && (
                <div
                  role="status"
                  className="rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900 dark:border-emerald-700/60 dark:bg-emerald-950/50 dark:text-emerald-200"
                >
                  {t(locale, "rEncryptedSent")}
                </div>
              )}

              {relayStatus === "fallback" && (
                <div
                  role="status"
                  className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200"
                >
                  {t(locale, "rRelayFallbackNotice")}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      <ManualCopyModal
        text={manualCopyText}
        title={t(locale, "rManualCopyTitle")}
        onClose={() => setManualCopyText(null)}
      />
    </div>
  );
}
