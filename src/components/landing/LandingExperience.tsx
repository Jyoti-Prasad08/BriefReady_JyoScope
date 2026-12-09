"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useScrollProgress } from "@/hooks/useScrollProgress";
import { GapSection } from "./GapSection";
import { HeroSection } from "./HeroSection";
import { HowItWorksSection } from "./HowItWorksSection";
import {
  ProductSection,
  SHOWCASE_TABS,
  type ShowcaseTabId,
} from "./ProductSection";
import { Stickman } from "./Stickman";
import { StickyNav } from "./StickyNav";
import { TrustSection } from "./TrustSection";
import { TryItSection } from "./TryItSection";

const LANDING_SECTION_IDS = [
  "overview",
  "problem",
  "product",
  "how-it-works",
  "trust",
  "try-it",
] as const;

export function LandingExperience() {
  const { docProgress, sections, reducedMotion } =
    useScrollProgress(LANDING_SECTION_IDS);

  const [manualTab, setManualTab] = useState<ShowcaseTabId | null>(null);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    };
  }, []);

  const handleUserTabInteract = () => {
    if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    resumeTimerRef.current = setTimeout(() => {
      setManualTab(null);
    }, 6000);
  };

  const heroP = reducedMotion ? 0.5 : (sections["overview"] ?? 0.35);
  const gapP = reducedMotion ? 0.85 : (sections["problem"] ?? 0);
  const productP = reducedMotion ? 0.25 : (sections["product"] ?? 0);
  const pipelineP = reducedMotion ? 0.8 : (sections["how-it-works"] ?? 0);
  const trustP = reducedMotion ? 0.85 : (sections["trust"] ?? 0);
  const tryItP = reducedMotion ? 0.9 : (sections["try-it"] ?? 0);

  // Sync active Product tab sequentially while scrolling unless paused by user interaction
  const scrollDrivenTab = useMemo<ShowcaseTabId>(() => {
    const idx = Math.min(
      SHOWCASE_TABS.length - 1,
      Math.max(0, Math.floor(productP * SHOWCASE_TABS.length))
    );
    return SHOWCASE_TABS[idx].id;
  }, [productP]);

  const activeProductTab = manualTab ?? scrollDrivenTab;

  return (
    <div className="bg-arch-grid relative min-h-screen overflow-x-clip text-[var(--ink-navy)]">
      <StickyNav />

      {/* Right-Edge Vertical Progress Rail (Desktop md+) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed right-3 top-24 z-30 hidden h-[calc(100vh-8rem)] w-9 flex-col items-center md:flex"
      >
        <div className="relative h-full w-[2px] rounded-full bg-[var(--ink-blue)]/20">
          <div
            className="w-full rounded-full bg-[var(--ink-blue)]"
            style={{
              height: "100%",
              transformOrigin: "top",
              transform: `scaleY(${Math.max(0.06, docProgress)})`,
            }}
          />
          <div
            className="absolute -left-5 top-0 text-[var(--ink-navy)]"
            style={{
              transform: `translateY(${Math.round(docProgress * 360)}px)`,
              willChange: reducedMotion ? undefined : "transform",
            }}
          >
            <Stickman scene="rail" progress={docProgress} width={40} height={54} />
          </div>
        </div>
      </div>

      <main id="main-content">
        {/* 1. Hero + Stickman waving & pivoting to point at Hinglish card */}
        <HeroSection
          stickmanSlot={
            <div
              aria-hidden="true"
              className="pointer-events-none hidden sm:inline-flex items-end"
              style={{
                transform: `translateX(${Math.round(heroP * 14)}px)`,
                willChange: reducedMotion ? undefined : "transform",
              }}
            >
              <Stickman scene="hero" progress={heroP} width={52} height={72} />
            </div>
          }
        />

        {/* 2. The Gap + Stickman hanging & climbing onto comparison table rim */}
        <GapSection
          stickmanSlot={
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -left-8 top-2 z-20 hidden text-[var(--ink-navy)] sm:block"
              style={{
                transform: `translateY(${Math.round((1 - gapP) * 28 - 18)}px)`,
                willChange: reducedMotion ? undefined : "transform",
              }}
            >
              <Stickman scene="gap" progress={gapP} width={56} height={76} />
            </div>
          }
        />

        {/* 3. Product + Stickman walking across the 5-tab bar */}
        <ProductSection
          activeTab={activeProductTab}
          onSelectTab={(tab) => setManualTab(tab)}
          onUserInteract={handleUserTabInteract}
          stickmanSlot={
            <div
              aria-hidden="true"
              className="pointer-events-none relative hidden h-12 sm:block"
            >
              <div
                className="absolute bottom-0 left-0 text-[var(--ink-navy)]"
                style={{
                  transform: `translateX(${Math.round(productP * 380)}px)`,
                  willChange: reducedMotion ? undefined : "transform",
                }}
              >
                <Stickman scene="product" progress={productP} width={48} height={66} />
              </div>
            </div>
          }
        />

        {/* 4. How It Works + Stickman carrying quote block & throwing up stop hand at Stage 4 */}
        <HowItWorksSection
          stickmanSlot={
            <div
              aria-hidden="true"
              className="pointer-events-none relative mb-1 hidden h-14 overflow-hidden sm:block"
            >
              <div
                className="absolute bottom-0 left-2 flex items-center gap-1.5 text-[var(--ink-navy)]"
                style={{
                  transform: `translateX(${Math.round(Math.min(0.68, pipelineP) * 520)}px)`,
                  willChange: reducedMotion ? undefined : "transform",
                }}
              >
                <Stickman scene="pipeline" progress={pipelineP} width={48} height={66} />
                <span className="rounded-md border border-[var(--ink-blue)]/40 bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--ink-blue)] shadow-xs">
                  {pipelineP >= 0.65 ? "STOP: AI guess" : "\"Budget lagbhag...\""}
                </span>
              </div>
            </div>
          }
        />

        {/* 5. Trust + Stickman hoisting 0.0% BriefReady flag & pressing 5.4% Raw Gemini bar */}
        <TrustSection
          scrollProgress={trustP}
          stickmanSlot={
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-9 right-6 z-20 hidden text-[var(--ink-navy)] sm:block"
              style={{
                transform: `translateY(${Math.round((1 - trustP) * 10)}px)`,
                willChange: reducedMotion ? undefined : "transform",
              }}
            >
              <Stickman scene="trust" progress={trustP} width={54} height={74} />
            </div>
          }
        />

        {/* 6. Try It + Stickman leaping onto CTA button */}
        <TryItSection
          stickmanSlot={
            <div
              aria-hidden="true"
              className="pointer-events-none mx-auto mb-1 hidden h-14 w-16 justify-center text-white sm:flex"
              style={{
                transform: `translateY(${Math.round((1 - tryItP) * -18)}px)`,
                willChange: reducedMotion ? undefined : "transform",
              }}
            >
              <Stickman scene="tryit" progress={tryItP} width={52} height={72} />
            </div>
          }
        />
      </main>
    </div>
  );
}
