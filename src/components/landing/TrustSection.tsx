"use client";

import React, { useRef } from "react";
import metrics from "@/lib/generated/metrics.json";

interface Blind2Metrics {
  cases: number;
  labelledMisses: number;
  rawGemini: { fcr: string; falseConfirmed: string };
  fullHybrid: { fcr: string; falseConfirmed: string };
}

const blind2 = (metrics as unknown as { blind2?: Blind2Metrics }).blind2;

function formatWholePct(pct: string): string {
  return pct.replace(/\.0%$/, "%");
}

function casesLabel(): string {
  const base = `${metrics.dev.cases} dev + ${metrics.blind.cases} SHA-256-locked blind`;
  return blind2 ? `${base} + ${blind2.cases} blind2 (mock)` : base;
}

const EIGHT_GUARDS = [
  {
    num: "01",
    title: "Exact & UTF-16 Lock",
    module: "aligner.ts",
    desc: "Exact/normalized token alignment plus UTF-16 Lock surrogate-pair safety so emojis never split spans.",
  },
  {
    num: "02",
    title: "Hard Digit Lock",
    module: "verifier.ts",
    desc: "Zero invented numbers across Western & Indian units (k, hazaar, lakh, crore).",
  },
  {
    num: "03",
    title: "Full-Clause Negation",
    module: "segmenter.ts · verifier.ts",
    desc: "Catches English and Hinglish post-negations (mat lagana, nahi chahiye) across the full clause.",
  },
  {
    num: "04",
    title: "Repeated-Quote Polarity",
    module: "verifier.ts",
    desc: "Opposite-polarity repeats in the same message route immediately to Needs Review.",
  },
  {
    num: "05",
    title: "Quantity & Non-Budget Filter",
    module: "verifier.ts · trackA.ts",
    desc: "Downgrades estimates (around 25k, ~6 pages) and filters product unit prices/revenue.",
  },
  {
    num: "06",
    title: "±20-Char Vague Filter",
    module: "verifier.ts",
    desc: "Flags subjective words (modern, quickly) while exempting domain compounds (fast food, clean energy).",
  },
  {
    num: "07",
    title: "Guard #7: Handoff, Old-Site & Injection",
    module: "verifier.ts · trackA.ts",
    desc: "Blocks handoff dates as deadlines, ignores legacy site context, quarantines prompt injection.",
  },
  {
    num: "08",
    title: "Shared Conflict Lock & Invariants",
    module: "conflicts.ts · merge.ts · invariants.ts",
    desc: "Monotonic merge, intra-turn conflict lock, and runtime assertSafetyInvariants().",
  },
] as const;

const METRIC_CARDS = [
  {
    value: formatWholePct(metrics.dev.fullHybrid.spanPrecision),
    label: "Exact quote span precision",
    sub: `Synthetic cases: ${casesLabel()}`,
  },
  {
    value: metrics.dev.trackA.medianLatency,
    label: "Median offline rule check",
    sub: `${metrics.dev.trackA.p95Latency} P95 dev · ${formatWholePct(metrics.dev.trackA.faultResilience)} outage resilience`,
  },
  {
    value: `${metrics.vitest.passedTests}/${metrics.vitest.totalTests}`,
    label: "Passing Vitest tests",
    sub: `Across ${metrics.vitest.totalSuites} verification suites`,
  },
  {
    value: String(metrics.coreModules),
    label: "Pure zero-IO core modules",
    sub: "0 violations via check:core",
  },
] as const;

export function TrustSection({
  stickmanSlot,
  scrollProgress = 0,
}: {
  stickmanSlot?: React.ReactNode;
  scrollProgress?: number;
}) {
  const sectionRef = useRef<HTMLElement | null>(null);

  const geminiBarScale = Math.max(0.38, 1 - scrollProgress * 0.45);
  const hybridLift = Math.min(8, scrollProgress * 10);

  return (
    <section ref={sectionRef} id="trust" className="relative py-20 sm:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="max-w-3xl">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ink-blue)]">
            Trust & Verification
          </p>
          <h2 className="font-display mt-3 text-4xl leading-[1.06] tracking-tight text-[var(--ink-navy)] sm:text-5xl">
            Zero false confirmations{" "}
            <span className="italic text-[var(--ink-blue)]">
              across {metrics.totalCases} synthetic evaluation cases.
            </span>
          </h2>
        </div>

        {/* Comparison Bars + Final Metric Cards */}
        <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="glass-card relative p-6 lg:col-span-6">
            {stickmanSlot}

            <div className="glass-text-guard p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-bold text-[var(--ink-navy)]">
                  Unverified Assumptions (False Confirmation Rate)
                </h3>
                <span className="font-mono text-xs text-[var(--ink-muted)]">
                  eval/REPORT.md
                </span>
              </div>

              <div className="mt-6 space-y-5">
                {/* BriefReady Full Hybrid Bar */}
                <div
                  style={{
                    transform: `translateY(${-hybridLift}px)`,
                    transition: "transform 160ms ease-out",
                  }}
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-[var(--ink-navy)]">
                      BriefReady Full Hybrid
                    </span>
                    <span className="font-mono text-[var(--status-confirmed-fg)]">
                      {metrics.dev.fullHybrid.fcr} ({metrics.dev.fullHybrid.falseConfirmed} dev ·{" "}
                      {metrics.blind.fullHybrid.falseConfirmed} blind
                      {blind2 ? ` · ${blind2.fullHybrid.falseConfirmed} blind2 (mock)` : ""})
                    </span>
                  </div>
                  <div className="mt-2 h-4 w-full overflow-hidden rounded-full bg-[var(--status-confirmed-bg)]">
                    <div
                      className="h-full rounded-full bg-[var(--status-confirmed-fg)]"
                      style={{ width: "3%" }}
                    />
                  </div>
                </div>

                {/* Raw Gemini Baseline Bar */}
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-1 text-xs font-semibold">
                    <span className="text-[var(--ink-navy)]">
                      Raw Gemini Baseline
                    </span>
                    <span className="font-mono text-[var(--status-conflict-fg)]">
                      {metrics.dev.rawGemini.fcr} ({metrics.dev.rawGemini.falseConfirmed} dev) ·{" "}
                      {metrics.blind.rawGemini.fcr} ({metrics.blind.rawGemini.falseConfirmed} blind)
                      {blind2
                        ? ` · ${blind2.rawGemini.fcr} (${blind2.rawGemini.falseConfirmed} blind2 mock)`
                        : ""}
                    </span>
                  </div>
                  <div className="mt-2 h-4 w-full overflow-hidden rounded-full bg-[var(--status-conflict-bg)]">
                    <div
                      className="h-full origin-left rounded-full bg-[var(--status-conflict-fg)]"
                      style={{
                        width: `${Math.round(68 * geminiBarScale)}%`,
                        transition: "width 120ms linear",
                      }}
                    />
                  </div>
                </div>
              </div>

              <p className="mt-5 font-mono text-xs text-[var(--ink-muted)]">
                {metrics.totalCases} synthetic cases ({casesLabel()}) ·{" "}
                {metrics.labelledMisses} labelled miss lines · {metrics.liveApiFailures} live API failures
              </p>
            </div>
          </div>

          {/* 4 Metric Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-6">
            {METRIC_CARDS.map((card) => (
              <div key={card.label} className="glass-surface-solid p-5">
                <div className="font-display text-4xl text-[var(--ink-blue)] sm:text-5xl">
                  {card.value}
                </div>
                <div className="mt-2 text-sm font-bold text-[var(--ink-navy)]">
                  {card.label}
                </div>
                <div className="mt-1 font-mono text-xs text-[var(--ink-muted)]">
                  {card.sub}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Privacy & Local Storage Card */}
        <div className="glass-surface-solid mt-8 p-5">
          <h3 className="text-sm font-bold text-[var(--ink-navy)]">
            How your client data is handled
          </h3>
          <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-muted)]">
            Pasted text is PII-masked locally in your browser (and re-masked server-side) before reaching Gemini. Uploaded screenshots and voice notes are sent directly to Gemini unmasked — crop or redact phone numbers, emails, and UPI IDs first. Raw text stays stored locally in your browser&apos;s <code className="font-mono">localStorage</code> until you click <strong>Clear Saved Data</strong>.
          </p>
        </div>

        {/* Collapsible Technical Verification Engine Details */}
        <details className="glass-surface-solid mt-6 p-5">
          <summary className="cursor-pointer list-none text-sm font-bold text-[var(--ink-navy)]">
            <span className="inline-flex items-center gap-2">
              <span className="font-mono text-xs text-[var(--ink-blue)]">▸</span>
              <span>How the verification engine works</span>
            </span>
          </summary>

          <div className="mt-4 space-y-4">
            <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
              BriefReady pairs a deterministic rule engine (<strong>Track A</strong>) with Gemini extraction, then passes every AI proposal through a <strong>5-Stage Firewall</strong> before anything can become Confirmed. Only exact quotes passing <strong>UTF-16 Lock</strong>, <strong>Hard Digit Lock</strong>, and <strong>Guard #7</strong> settle - lowering False Confirmation Rate (<strong>FCR</strong>) from {metrics.dev.rawGemini.fcr} dev / {metrics.blind.rawGemini.fcr} blind{blind2 ? ` / ${blind2.rawGemini.fcr} blind2 (mock)` : ""} on raw Gemini down to {metrics.dev.fullHybrid.fcr} dev / {metrics.blind.fullHybrid.fcr} blind{blind2 ? ` / ${blind2.fullHybrid.fcr} blind2 (mock)` : ""}.
            </p>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {EIGHT_GUARDS.map((guard) => (
                <div
                  key={guard.num}
                  className="rounded-xl border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] p-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-[var(--ink-blue)]">
                      #{guard.num}
                    </span>
                    <span className="rounded-md bg-[var(--ink-blue)]/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--ink-blue)]">
                      {guard.module}
                    </span>
                  </div>
                  <h4 className="mt-2 text-sm font-bold text-[var(--ink-navy)]">
                    {guard.title}
                  </h4>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-muted)]">
                    {guard.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </details>

        {/* Honesty Card ("What still fails") */}
        <div className="glass-card-sm mt-8 border-[var(--status-unclear-fg)]/35 p-6">
          <div className="glass-text-guard p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-3xl">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[var(--status-unclear-bg)] px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--status-unclear-fg)]">
                    Honesty Card · Bounded evidence
                  </span>
                  <span className="font-mono text-xs text-[var(--ink-muted)]">
                    {metrics.totalCases} synthetic cases ({casesLabel()})
                  </span>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-[var(--ink-navy)]">
                  Full Hybrid Verified records <strong>{metrics.labelledMisses} labelled miss lines</strong> and{" "}
                  <strong>{metrics.liveApiFailures} live API failures</strong> across {metrics.totalCases} synthetic cases
                  ({metrics.dev.cases} dev + {metrics.blind.cases} live blind
                  {blind2 ? ` + ${blind2.cases} blind2 run once with --mock` : ""}; versus{" "}
                  {metrics.dev.rawGemini.falseConfirmed} dev,{" "}
                  {metrics.blind.rawGemini.falseConfirmed} blind
                  {blind2 ? `, and ${blind2.rawGemini.falseConfirmed} blind2 (mock)` : ""} false confirmations on Raw Gemini).
                  {blind2
                    ? ` The blind2 Full Hybrid FCR was ${blind2.fullHybrid.fcr}; its misses remain recorded in eval/REPORT.md rather than being tuned away.`
                    : ""}{" "}
                  Synthetic coverage is bounded evidence, not a guarantee on unseen
                  slang or mixed scripts — when the firewall cannot prove a quote
                  safely, it fails closed and surfaces unmapped client sentences in
                  the <strong>Clause Coverage Check</strong> (
                  <code className="font-mono text-xs">coverage.ts</code>).
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <a
                  href="https://github.com/Jyoti-Prasad08/BriefReady_JyoScope"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--ink-navy)] hover:border-[var(--ink-blue)] hover:text-[var(--ink-blue)]"
                >
                  GitHub Repo ↗
                </a>
                <a
                  href="https://github.com/Jyoti-Prasad08/BriefReady_JyoScope/blob/main/eval/REPORT.md"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--ink-navy)] hover:border-[var(--ink-blue)] hover:text-[var(--ink-blue)]"
                >
                  eval/REPORT.md ↗
                </a>
                <a
                  href="https://github.com/Jyoti-Prasad08/BriefReady_JyoScope/blob/main/docs/DECISIONS.md"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center rounded-full border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--ink-navy)] hover:border-[var(--ink-blue)] hover:text-[var(--ink-blue)]"
                >
                  docs/DECISIONS.md ↗
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
