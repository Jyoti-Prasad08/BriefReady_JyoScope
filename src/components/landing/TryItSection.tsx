"use client";

import React from "react";
import Link from "next/link";

export function TryItSection({
  stickmanSlot,
}: {
  stickmanSlot?: React.ReactNode;
}) {
  return (
    <section id="try-it" className="relative overflow-hidden py-24 sm:py-28">
      {/* Matching Deep-Blue Diagonal Slab Backdrop */}
      <div
        aria-hidden="true"
        className="bg-diagonal-slab pointer-events-none absolute inset-0"
        style={{
          clipPath: "polygon(0 12%, 100% 0%, 100% 88%, 0% 100%)",
        }}
      >
        <div className="absolute left-1/4 top-10 h-72 w-72 rounded-full bg-[#93B4FF]/25 blur-3xl" />
        <div className="absolute bottom-6 right-1/4 h-72 w-72 rounded-full bg-[#6E8BFF]/20 blur-3xl" />
      </div>

      <div className="relative z-10 mx-auto max-w-4xl px-4 text-center sm:px-6">
        <div className="glass-card-dark relative mx-auto px-6 py-12 sm:px-12 sm:py-14">
          {stickmanSlot}

          <p className="font-mono text-xs font-semibold uppercase tracking-[0.2em] text-[#C9D6FF]">
            BriefReady v3.0
          </p>
          <h2 className="font-display mt-3 text-4xl leading-tight text-white sm:text-6xl">
            Clarity before commitment.
          </h2>
          <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-[#C9D6FF] sm:text-base">
            Paste a messy client thread, get the exact questions to ask, and send a clean scope summary with zero guessed defaults.
          </p>

          <div className="relative mt-8 inline-flex flex-col items-center">
            <div className="relative flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/workspace"
                className="cta-blue-pill relative inline-flex min-h-[48px] items-center gap-2 rounded-full px-7 py-3 text-sm font-semibold sm:text-base"
              >
                <span>Open the workbench</span>
                <span aria-hidden="true">→</span>
              </Link>
              <Link
                href="/workspace?demo=1"
                className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-white/40 bg-white/10 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/20 sm:text-base"
              >
                <span>Open Demo Workspace</span>
              </Link>
            </div>
            <span className="mt-3 font-mono text-xs text-[#C9D6FF]">
              no login, no database
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
