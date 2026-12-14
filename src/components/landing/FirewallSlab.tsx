"use client";

import React from "react";

export function FirewallSlab() {
  return (
    <div className="relative mx-auto flex w-full max-w-[380px] items-center justify-center py-4 sm:py-6">
      {/* Soft luminous ambient halo behind the slab */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-4 rounded-full bg-[#6E8BFF]/35 blur-3xl"
      />

      {/* Tilted CSS 3D Glass Firewall Pane */}
      <div
        className="glass-card-dark relative w-full overflow-hidden p-5 sm:p-6"
        style={{
          transform: "perspective(900px) rotateX(8deg) rotateY(-12deg) rotateZ(-4deg)",
        }}
      >
        {/* Specular top bevel highlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/70 to-transparent"
        />

        {/* Inline SVG Structural Grid + Firewall Gate Geometry */}
        <svg
          width="340"
          height="190"
          viewBox="0 0 340 190"
          fill="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-45"
        >
          <defs>
            <linearGradient id="slab-bevel" x1="0" y1="0" x2="340" y2="190" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.45" />
              <stop offset="50%" stopColor="#93B4FF" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.3" />
            </linearGradient>
          </defs>
          <rect x="8" y="8" width="324" height="174" rx="18" stroke="url(#slab-bevel)" strokeWidth="1.2" />
          <line x1="20" y1="62" x2="320" y2="62" stroke="#FFFFFF" strokeOpacity="0.14" strokeDasharray="4 4" />
          <line x1="20" y1="128" x2="320" y2="128" stroke="#FFFFFF" strokeOpacity="0.14" strokeDasharray="4 4" />
        </svg>

        {/* Animated Amber Firewall Scan Line */}
        <div
          aria-hidden="true"
          className="firewall-scan-sweep pointer-events-none absolute inset-x-3 top-1/2 z-10 h-1 -translate-y-1/2 rounded-full bg-gradient-to-r from-transparent via-[#F59E0B] to-transparent shadow-[0_0_24px_4px_rgba(245,158,11,0.75)]"
        >
          <div className="mx-auto h-full w-2/3 rounded-full bg-[#FDE68A]" />
        </div>

        {/* Pane Content: Client Quote -> Safe Question & Scope Outcome */}
        <div className="relative z-20 space-y-3.5 text-[#F4F7FF]">
          <div className="flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-[#C9D6FF]">
            <span>No-Guess Scope Check</span>
            <span className="rounded-full border border-white/25 bg-white/10 px-2 py-0.5 text-[10px]">
              Exact Words Only
            </span>
          </div>

          {/* Raw Quote Passing In */}
          <div className="rounded-xl border border-white/20 bg-[#070B1D]/45 p-3">
            <div className="flex items-center justify-between text-[10px] font-mono text-[#C9D6FF]">
              <span>CLIENT MESSAGE</span>
              <span>PII MASKED</span>
            </div>
            <p className="mt-1.5 font-mono text-xs leading-relaxed text-white">
              &ldquo;Budget lagbhag ₹18,000-₹22,000 hai.&rdquo;
            </p>
          </div>

          {/* Plain-Language Outcome Chip */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#FDE68A]/45 bg-[#070B1D]/65 px-3 py-2.5">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center rounded-full bg-[#FFFBEB] px-2 py-0.5 text-[11px] font-semibold text-[#D97706]">
                Unclear
              </span>
              <span className="font-mono text-[11px] text-[#FDE68A]">
                Estimate, not fixed
              </span>
            </div>
            <span className="font-mono text-[10px] text-[#34D399]">
              Question ready
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
