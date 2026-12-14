"use client";

import React from "react";
import metrics from "@/lib/generated/metrics.json";

const PIPELINE_STAGES = [
  {
    step: "01",
    title: "Privacy Shield",
    module: "privacy.ts",
    detail: "Masks phones, emails, UPI IDs, URLs, and IDs in the browser with UTF-16 offset maps.",
  },
  {
    step: "02",
    title: "Track A (<20 ms)",
    module: "trackA.ts",
    detail: `${metrics.dev.trackA.medianLatency} median deterministic fallback runs locally — ${metrics.dev.trackA.faultResilience.replace(/\.0%$/, "%")} resilient on 429/503 outages.`,
  },
  {
    step: "03",
    title: "Track B (Gemini, untrusted)",
    module: "gemini.ts",
    detail: "Receives masked text only. Proposes structured claims with strict Zod v4 JSON schema.",
  },
  {
    step: "04",
    title: "5-stage firewall",
    module: "verifier.ts",
    detail: "Aligns exact UTF-16 spans, enforces Hard Digit Lock, flips negations, and blocks guesses.",
  },
  {
    step: "05",
    title: "Verbatim output",
    module: "briefBuilder.ts",
    detail: "Projects spans back to rawSource. Renders exact client quotes or To be confirmed.",
  },
] as const;

export function HowItWorksSection({
  stickmanSlot,
}: {
  stickmanSlot?: React.ReactNode;
}) {
  return (
    <section id="how-it-works" className="relative py-20 sm:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="max-w-3xl">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ink-blue)]">
            How it works
          </p>
          <h2 className="font-display mt-3 text-4xl leading-[1.06] tracking-tight text-[var(--ink-navy)] sm:text-5xl">
            AI proposes behind glass.{" "}
            <span className="italic text-[var(--ink-blue)]">
              Deterministic code decides.
            </span>
          </h2>
        </div>

        {/* Animated Token Flow Track */}
        <div className="glass-card relative mt-10 p-5 sm:p-7">
          {stickmanSlot}

          <div className="glass-text-guard p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--glass-border-subtle)] pb-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[var(--ink-blue)]/10 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--ink-blue)]">
                  Verbatim Token Flow
                </span>
                <span className="font-mono text-xs text-[var(--ink-navy)]">
                  &ldquo;Budget lagbhag ₹18,000-₹22,000 hai.&rdquo;
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[var(--status-conflict-bg)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--status-conflict-fg)]">
                  AI guess: &ldquo;₹5,00,000 Confirmed&rdquo; → Blocked at Stage 4
                </span>
                <span className="rounded-full bg-[var(--status-confirmed-bg)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--status-confirmed-fg)]">
                  span [193, 223) → Unclear
                </span>
              </div>
            </div>

            {/* 5-stage horizontal / vertical pipeline */}
            <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-5">
              {PIPELINE_STAGES.map((stage, idx) => {
                const isFirewall = idx === 3;
                return (
                  <div
                    key={stage.step}
                    className={`relative rounded-2xl border p-4 ${
                      isFirewall
                        ? "border-[#F59E0B]/60 bg-[var(--status-unclear-bg)]/45"
                        : "border-[var(--glass-border-subtle)] bg-[var(--bg-surface)]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-[var(--ink-blue)]">
                        {stage.step}
                      </span>
                      <span className="rounded-md bg-[var(--ink-blue)]/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--ink-blue)]">
                        {stage.module}
                      </span>
                    </div>

                    <h3 className="mt-2.5 text-sm font-bold text-[var(--ink-navy)]">
                      {stage.title}
                    </h3>

                    <p className="mt-1.5 text-xs leading-relaxed text-[var(--ink-muted)]">
                      {stage.detail}
                    </p>

                    {idx < PIPELINE_STAGES.length - 1 && (
                      <span
                        aria-hidden="true"
                        className="mt-2 block text-center font-mono text-xs font-bold text-[var(--ink-blue)] lg:absolute lg:-right-3 lg:top-1/2 lg:mt-0 lg:-translate-y-1/2"
                      >
                        →
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
