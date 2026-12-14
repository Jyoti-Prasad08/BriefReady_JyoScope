"use client";

import React from "react";

const COMPARISON_ROWS = [
  {
    category: "AI Chatbots",
    owns: "Polished summaries from messy WhatsApp threads and email chains.",
    stops:
      "Fills in blanks on its own — turns a rough estimate or wish into a confident budget, deadline, or deliverable you never agreed to.",
  },
  {
    category: "CRM & Task Tools",
    owns: "Deal stages, contact records, reminders, and due dates.",
    stops:
      "Tracks pipeline status, not exact client wording like \"Online payment mat lagana\" or two conflicting budgets in the same thread.",
  },
  {
    category: "Formal Contracts",
    owns: "Final legal agreements once every scope detail is already settled.",
    stops:
      "Comes too late — before you send a quote or start work, you first need the 3–5 right questions to ask the client.",
  },
] as const;

export function GapSection({
  stickmanSlot,
}: {
  stickmanSlot?: React.ReactNode;
}) {
  return (
    <section id="problem" className="relative py-20 sm:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-12 lg:gap-10">
          {/* Left Column: Eyebrow, Serif Headline, Pull Quote */}
          <div className="lg:col-span-5">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ink-blue)]">
              Why it matters
            </p>
            <h2 className="font-display mt-3 text-4xl leading-[1.06] tracking-tight text-[var(--ink-navy)] sm:text-5xl">
              Guessing a vague message{" "}
              <span className="italic text-[var(--ink-blue)]">
                creates scope creep before day one.
              </span>
            </h2>

            <blockquote className="mt-8 border-l-2 border-[var(--ink-blue)] pl-5">
              <p className="font-display text-2xl italic leading-snug text-[var(--ink-navy)] sm:text-[1.65rem]">
                &ldquo;Client message said{" "}
                <span className="not-italic font-mono text-base text-[var(--status-excluded-fg)]">
                  &lsquo;Online payment mat lagana&rsquo;
                </span>
                . Your draft quote still listed{" "}
                <span className="not-italic font-mono text-base text-[var(--status-conflict-fg)]">
                  &lsquo;Razorpay payment&rsquo;
                </span>{" "}
                — caught locally before you hit send.&rdquo;
              </p>
            </blockquote>
          </div>

          {/* Right Column: Large Frosted Glass Comparison Table + Blobs + Radial Fan Lines */}
          <div className="relative lg:col-span-7">
            {/* Soft pastel-blue orbs + radial SVG fan-lines behind top-right */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-8 -top-12 h-72 w-72 rounded-full bg-[#93B4FF]/45 blur-3xl"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-8 left-10 h-56 w-56 rounded-full bg-[#6E8BFF]/25 blur-3xl"
            />
            <svg
              width="360"
              height="320"
              viewBox="0 0 360 320"
              fill="none"
              aria-hidden="true"
              className="pointer-events-none absolute -right-4 -top-10 h-72 w-80 opacity-60"
            >
              {Array.from({ length: 16 }).map((_, idx) => {
                const angle = 115 + idx * 7.2;
                const rad = (angle * Math.PI) / 180;
                // const x2 = 270 + Math.cos(rad) * 260;
                // const y2 = 40 + Math.sin(rad) * 260;
                const x2 = Number((270 + Math.cos(rad) * 260).toFixed(2));
                const y2 = Number((40 + Math.sin(rad) * 260).toFixed(2));
                return (
                  <line
                    key={idx}
                    x1="270"
                    y1="40"
                    x2={x2}
                    y2={y2}
                    stroke="#FFFFFF"
                    strokeOpacity="0.65"
                    strokeWidth="1"
                  />
                );
              })}
            </svg>

            {/* Stickman mounted on top-left rim of glass table */}
            {stickmanSlot}

            <div className="glass-card relative overflow-hidden p-5 sm:p-8">
              <div className="glass-text-guard divide-y divide-[var(--glass-border-subtle)] px-4 py-2 sm:px-6">
                {COMPARISON_ROWS.map((row) => (
                  <div
                    key={row.category}
                    className="grid grid-cols-1 gap-3 py-5 sm:grid-cols-12 sm:gap-5"
                  >
                    <div className="sm:col-span-4">
                      <h3 className="text-base font-bold text-[var(--ink-navy)]">
                        {row.category}
                      </h3>
                    </div>
                    <div className="space-y-2.5 sm:col-span-8">
                      <p className="text-sm leading-relaxed text-[var(--ink-navy)]">
                        <span className="mr-2 font-mono text-xs font-bold uppercase tracking-wider text-[var(--ink-blue)]">
                          Owns
                        </span>
                        {row.owns}
                      </p>
                      <p className="text-sm leading-relaxed text-[var(--ink-muted)]">
                        <span className="mr-2 font-mono text-xs font-bold uppercase tracking-wider text-[var(--status-conflict-fg)]">
                          Stops
                        </span>
                        {row.stops}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
