"use client";

import React, { useState } from "react";
import Link from "next/link";
import { DemoModal } from "./DemoModal";
import { FirewallSlab } from "./FirewallSlab";

const HERO_PRESETS = [
  {
    id: "hinglish_whatsapp",
    label: "Hinglish WhatsApp",
    tag: "Hinglish + PII",
  },
  {
    id: "contradictory",
    label: "Contradictory",
    tag: "Conflict",
  },
  {
    id: "prompt_injection",
    label: "Prompt Injection",
    tag: "Adversarial",
  },
] as const;

export function HeroSection({
  stickmanSlot,
}: {
  stickmanSlot?: React.ReactNode;
}) {
  const [demoOpen, setDemoOpen] = useState(false);

  return (
    <section
      id="overview"
      className="relative overflow-hidden pb-10 pt-6 sm:pt-10 lg:pb-14 lg:pt-12"
    >
      {/* Desktop Diagonal Blue Slab (Right ~55%) */}
      <div
        aria-hidden="true"
        className="bg-diagonal-slab pointer-events-none absolute inset-y-0 right-0 hidden w-[58%] lg:block"
        style={{
          clipPath: "polygon(18% 0%, 100% 0%, 100% 100%, 0% 100%)",
        }}
      >
        {/* Soft pastel-blue radial orb inside slab */}
        <div className="absolute -left-16 top-20 h-80 w-80 rounded-full bg-[#93B4FF]/25 blur-3xl" />
        <div className="absolute bottom-8 right-12 h-72 w-72 rounded-full bg-[#6E8BFF]/20 blur-3xl" />
        {/* Delicate radial SVG fan-line arcs */}
        <svg
          width="680"
          height="680"
          viewBox="0 0 680 680"
          fill="none"
          className="absolute right-0 top-0 h-full w-full opacity-25"
        >
          {Array.from({ length: 14 }).map((_, idx) => {
            const angle = -20 + idx * 7.5;
            const rad = (angle * Math.PI) / 180;
            // const x2 = 540 - Math.cos(rad) * 520;
            // const y2 = 120 + Math.sin(rad) * 520;
            const x2 = Number((540 + Math.cos(rad) * 520).toFixed(2));
            const y2 = Number((120 + Math.sin(rad) * 520).toFixed(2));
            return (
              <line
                key={idx}
                x1="540"
                y1="120"
                x2={x2}
                y2={y2}
                stroke="#FFFFFF"
                strokeOpacity="0.32"
                strokeWidth="1"
              />
            );
          })}
          <circle cx="540" cy="120" r="220" stroke="#FFFFFF" strokeOpacity="0.14" strokeWidth="1" />
          <circle cx="540" cy="120" r="360" stroke="#FFFFFF" strokeOpacity="0.1" strokeWidth="1" />
        </svg>
      </div>

      {/* Main Hero Container */}
      <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-8">
          {/* Left Column: Headline, Subcopy, CTAs, Quick Preset Card */}
          <div className="relative lg:col-span-6">
            <p className="font-mono text-xs font-semibold uppercase tracking-[0.18em] text-[var(--ink-blue)]">
              BriefReady v3.0 · Clear Scope Before You Commit
            </p>

            <h1 className="font-display mt-3 text-[2.4rem] leading-[1.06] tracking-tight text-[var(--ink-navy)] sm:text-[3.25rem] lg:text-[3.7rem]">
              <span className="block italic text-[var(--ink-blue)]">
                Client sent something vague?
              </span>
              <span className="block">
                Paste it, get the questions to ask and a safe scope summary.
              </span>
            </h1>

            <p className="mt-4 max-w-xl text-base leading-relaxed text-[var(--ink-muted)] sm:text-[17px]">
              Turn messy WhatsApp, Hinglish, or email messages into ready-to-send questions and a brief where every line is the client&apos;s exact words,{" "}
              <span className="font-medium text-[var(--ink-navy)]">
                &ldquo;Added by you&rdquo;
              </span>
              , or{" "}
              <span className="font-medium text-[var(--ink-navy)]">
                &ldquo;To be confirmed&rdquo;
              </span>
              .
            </p>

            {/* Primary & Secondary CTAs + Hero Stickman Slot */}
            <div className="relative mt-7 flex flex-wrap items-center gap-3">
              <Link
                href="/workspace"
                className="cta-blue-pill inline-flex min-h-[44px] items-center gap-2 rounded-full px-6 py-2.5 text-sm font-semibold"
              >
                <span>Audit a request</span>
                <span aria-hidden="true">→</span>
              </Link>

              <Link
                href="/workspace?demo=1"
                className="glass-surface-solid inline-flex min-h-[44px] items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold text-[var(--ink-navy)] transition-colors hover:border-[var(--ink-blue)]"
              >
                <span>Open Demo Workspace</span>
              </Link>

              <button
                type="button"
                onClick={() => setDemoOpen(true)}
                className="glass-surface-solid inline-flex min-h-[44px] items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold text-[var(--ink-navy)] transition-colors hover:border-[var(--ink-blue)]"
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[var(--ink-blue)] text-[10px] text-white">
                  ▶
                </span>
                <span>60-sec Demo</span>
              </button>

              <Link
                href="/workspace?tour=1"
                className="inline-flex min-h-[44px] items-center gap-1 rounded-full px-3 text-xs font-semibold text-[var(--ink-blue)] underline-offset-4 hover:underline"
              >
                <span>60s Interactive Tour</span>
                <span aria-hidden="true">→</span>
              </Link>

              {stickmanSlot}
            </div>

            {/* Quick Preset Card */}
            <div className="glass-card-sm mt-7 max-w-xl p-4 sm:p-5">
              <div className="glass-text-guard px-3.5 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--ink-navy)]">
                    No login needed — paste a message and audit in seconds
                  </span>
                  <span className="text-xs font-semibold text-[var(--ink-blue)]">
                    Try a live preset →
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  {HERO_PRESETS.map((preset) => (
                    <Link
                      key={preset.id}
                      href={`/workspace?preset=${preset.id}`}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink-navy)] shadow-xs transition-colors hover:border-[var(--ink-blue)] hover:text-[var(--ink-blue)]"
                    >
                      <span>{preset.label}</span>
                      <span className="rounded-md bg-[var(--ink-blue)]/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--ink-blue)]">
                        {preset.tag}
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Diagonal Slab Visual + Giant CLARITY + Firewall Slab + Floating Hinglish Card */}
          <div className="relative lg:col-span-6">
            {/* Mobile angled blue slab wrapper so mobile looks crisp without overflow */}
            <div className="bg-diagonal-slab relative overflow-hidden rounded-3xl px-4 pb-8 pt-10 lg:overflow-visible lg:rounded-none lg:bg-none lg:p-0">
              {/* Giant Outlined CLARITY Backdrop Word */}
              <div
                aria-hidden="true"
                className="outline-clarity-word pointer-events-none select-none text-center font-sans text-[3.5rem] font-extrabold uppercase leading-none sm:text-[5rem] lg:text-[6.25rem]"
              >
                CLARITY
              </div>

              {/* Tilted Glass Firewall Slab */}
              <div className="relative -mt-4 sm:-mt-6">
                <FirewallSlab />
              </div>

              {/* Floating Glass Hinglish Audit Result Card */}
              <div className="glass-card relative mx-auto mt-4 max-w-sm p-4 sm:p-5 lg:ml-auto lg:mr-2 lg:-mt-8">
                <div className="glass-text-guard p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center rounded-full bg-[var(--status-unclear-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--status-unclear-fg)]">
                      Needs confirmation
                    </span>
                    <span className="rounded-md border border-[var(--glass-border-subtle)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--ink-navy)]">
                      Question ready
                    </span>
                  </div>

                  <p className="mt-2.5 font-mono text-xs font-medium text-[var(--ink-navy)]">
                    &lsquo;Budget lagbhag ₹18,000–₹22,000&rsquo;
                  </p>

                  <p className="mt-1.5 text-xs text-[var(--ink-muted)]">
                    Flagged:{" "}
                    <span className="font-medium text-[var(--ink-navy)]">
                      &ldquo;estimate, not a fixed budget — ask client to lock cap or range&rdquo;
                    </span>
                  </p>

                  <Link
                    href="/workspace?preset=hinglish_whatsapp"
                    className="mt-3 inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-[var(--ink-blue)] hover:underline"
                  >
                    <span>Inspect in workbench</span>
                    <span aria-hidden="true">→</span>
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Hero Footer Strip */}
        <div className="mt-10 border-t border-[var(--glass-border-subtle)] pt-4">
          <p className="font-mono text-xs font-medium tracking-wide text-[var(--ink-muted)]">
            Pasted text is PII-masked locally &amp; server-side before Gemini · Screenshots &amp; voice notes go to Gemini unmasked (redact sensitive details first) · Raw text stays in browser localStorage until Clear Saved Data
          </p>
        </div>
      </div>

      <DemoModal isOpen={demoOpen} onClose={() => setDemoOpen(false)} />
    </section>
  );
}
