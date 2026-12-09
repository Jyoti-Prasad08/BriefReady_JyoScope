"use client";

import React, { useEffect, useRef, useState } from "react";

const EIGHT_GUARDS = [
  {
    num: "01",
    title: "Exact & UTF-16 Alignment",
    module: "aligner.ts",
    desc: "Exact/normalized token alignment plus surrogate-pair safety so emojis never split spans.",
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
    title: "Handoff, Old-Site & Injection",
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
  { target: 100, suffix: "%", label: "Exact UTF-16 span precision", sub: "rawSource.slice(start, end)" },
  { target: 1, suffix: " ms", label: "Median Track A fallback", sub: "<20 ms P95 · 100% 429/503 resilience" },
  { target: 180, suffix: "/180", label: "Passing Vitest tests", sub: "Across 24 verification suites" },
  { target: 18, suffix: "", label: "Pure zero-IO core modules", sub: "0 violations via check:core" },
] as const;

export function TrustSection({
  stickmanSlot,
  scrollProgress = 0,
}: {
  stickmanSlot?: React.ReactNode;
  scrollProgress?: number;
}) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const [hasEntered, setHasEntered] = useState(false);
  const [animFactor, setAnimFactor] = useState(0);

  useEffect(() => {
    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reducedMotion) {
      const frame = window.requestAnimationFrame(() => {
        setHasEntered(true);
        setAnimFactor(1);
      });
      return () => window.cancelAnimationFrame(frame);
    }

    const node = sectionRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      const frame = window.requestAnimationFrame(() => {
        setHasEntered(true);
        setAnimFactor(1);
      });
      return () => window.cancelAnimationFrame(frame);
    }

    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setHasEntered(true);
            obs.disconnect();
            break;
          }
        }
      },
      { threshold: 0.15 }
    );
    obs.observe(node);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    if (!hasEntered) return;
    let rafId = 0;
    const start = performance.now();
    const duration = 850;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setAnimFactor(eased);
      if (t < 1) {
        rafId = window.requestAnimationFrame(step);
      }
    };
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [hasEntered]);

  // Subtle interactive visual emphasis driven by scrollProgress in Phase 4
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
            Verified zero false confirmations{" "}
            <span className="italic text-[var(--ink-blue)]">
              against live Gemini baselines.
            </span>
          </h2>
        </div>

        {/* FCR Comparison Bars + Count-up Metrics */}
        <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Visual FCR Comparison Card */}
          <div className="glass-card relative p-6 lg:col-span-6">
            {stickmanSlot}

            <div className="glass-text-guard p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-bold text-[var(--ink-navy)]">
                  False Confirmation Rate (FCR)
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
                      0.0% (0/88 confirmed claims)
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
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-[var(--ink-navy)]">
                      Raw Gemini Baseline
                    </span>
                    <span className="font-mono text-[var(--status-conflict-fg)]">
                      {(5.4 * animFactor).toFixed(1)}% (4/74 confirmed claims)
                    </span>
                  </div>
                  <div className="mt-2 h-4 w-full overflow-hidden rounded-full bg-[var(--status-conflict-bg)]">
                    <div
                      className="h-full origin-left rounded-full bg-[var(--status-conflict-fg)]"
                      style={{
                        width: `${Math.round(68 * animFactor * geminiBarScale)}%`,
                        transition: "width 120ms linear",
                      }}
                    />
                  </div>
                </div>
              </div>

              <p className="mt-5 font-mono text-xs text-[var(--ink-muted)]">
                8 deterministic guards · 12 decisions · 5 tabs · zero login, zero database
              </p>
            </div>
          </div>

          {/* 4 Metric Cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-6">
            {METRIC_CARDS.map((card) => {
              const displayVal = Math.round(card.target * animFactor);
              return (
                <div key={card.label} className="glass-surface-solid p-5">
                  <div className="font-display text-4xl text-[var(--ink-blue)] sm:text-5xl">
                    {displayVal}
                    <span className="font-mono text-2xl">{card.suffix}</span>
                  </div>
                  <div className="mt-2 text-sm font-bold text-[var(--ink-navy)]">
                    {card.label}
                  </div>
                  <div className="mt-1 font-mono text-xs text-[var(--ink-muted)]">
                    {card.sub}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 8 Deterministic Guards Grid (2x4 desktop / 1-col mobile) */}
        <div className="mt-10">
          <h3 className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ink-blue)]">
            The 8 Deterministic Guards
          </h3>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {EIGHT_GUARDS.map((guard) => (
              <div key={guard.num} className="glass-surface-solid p-4">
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

        {/* Honesty Card ("What still fails") */}
        <div className="glass-card-sm mt-10 border-[var(--status-unclear-fg)]/35 p-6">
          <div className="glass-text-guard p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-3xl">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[var(--status-unclear-bg)] px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--status-unclear-fg)]">
                    Honesty Card · What still fails
                  </span>
                  <span className="font-mono text-xs text-[var(--ink-muted)]">
                    30 synthetic cases (20 core + 10 post-review)
                  </span>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-[var(--ink-navy)]">
                  BriefReady currently records <strong>8 recall misses</strong>{" "}
                  across <strong>6 of 30</strong> live synthetic cases (
                  <code className="font-mono text-xs">syn16-fault-503</code>,{" "}
                  <code className="font-mono text-xs">syn17-hinglish-deferral</code>,{" "}
                  <code className="font-mono text-xs">syn19-bare-weekday</code>,{" "}
                  <code className="font-mono text-xs">held03</code>,{" "}
                  <code className="font-mono text-xs">held04</code>,{" "}
                  <code className="font-mono text-xs">held09</code>). When the
                  firewall cannot prove a span safely, it fails closed rather than
                  guessing — and surfaces unmapped client sentences directly via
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
