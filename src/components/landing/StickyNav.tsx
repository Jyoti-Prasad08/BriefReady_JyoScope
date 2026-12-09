"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";

const NAV_LINKS = [
  { href: "#overview", label: "Overview" },
  { href: "#problem", label: "Problem" },
  { href: "#product", label: "Product" },
  { href: "#how-it-works", label: "How it works" },
  { href: "#trust", label: "Trust" },
  { href: "#try-it", label: "Try it" },
] as const;

const THEME_STORAGE_KEY = "briefready:theme";

export function StickyNav() {
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [mounted, setMounted] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    let initial: "light" | "dark" = "light";
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === "dark" || saved === "light") {
        initial = saved;
      } else if (
        window.matchMedia &&
        window.matchMedia("(prefers-color-scheme: dark)").matches
      ) {
        initial = "dark";
      }
    } catch {
      // Ignore storage access failures
    }
    document.documentElement.setAttribute("data-theme", initial);
    const frame = window.requestAnimationFrame(() => {
      setTheme(initial);
      setMounted(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const toggleTheme = () => {
    const next: "light" | "dark" = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage access failures
    }
  };

  return (
    <header className="sticky top-0 z-40 w-full px-4 pt-3 sm:px-6">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
        {/* Brand Emblem */}
        <a
          href="#overview"
          className="inline-flex min-h-[44px] items-center gap-2.5 rounded-full px-2 py-1 text-[var(--ink-navy)] transition-opacity hover:opacity-85"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1E3FD8] text-xs font-bold tracking-tight text-white shadow-sm">
            BR
          </span>
          <span className="text-base font-bold tracking-tight text-[var(--ink-navy)]">
            BriefReady
          </span>
        </a>

        {/* Center Floating Glass Nav Pill (Desktop) */}
        <nav
          aria-label="Primary sections"
          className="glass-pill hidden items-center gap-1 rounded-full px-2 py-1 md:flex"
        >
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="inline-flex min-h-[44px] items-center rounded-full px-3 text-xs font-medium text-[var(--ink-navy)] transition-colors hover:bg-[var(--ink-blue)]/10 hover:text-[var(--ink-blue)]"
            >
              {item.label}
            </a>
          ))}
        </nav>

        {/* Right Controls: Theme Toggle + Open Workbench CTA */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle color theme"
            aria-pressed={mounted ? theme === "dark" : false}
            className="glass-surface-solid inline-flex h-11 w-11 items-center justify-center rounded-full text-[var(--ink-navy)] transition-colors hover:border-[var(--ink-blue)]"
          >
            {mounted && theme === "dark" ? (
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
              </svg>
            ) : (
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79Z" />
              </svg>
            )}
          </button>

          <Link
            href="/workspace"
            className="cta-blue-pill inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-4 text-xs font-semibold sm:px-5 sm:text-sm"
          >
            <span>Open workbench</span>
            <span aria-hidden="true">→</span>
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-controls="mobile-landing-nav"
            aria-label="Toggle navigation menu"
            className="glass-surface-solid inline-flex h-11 w-11 items-center justify-center rounded-full text-[var(--ink-navy)] md:hidden"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              {mobileOpen ? (
                <path d="M6 6l12 12M18 6L6 18" />
              ) : (
                <path d="M4 7h16M4 12h16M4 17h16" />
              )}
            </svg>
          </button>
        </div>
      </div>

      {/* Mobile Collapsible Nav Strip */}
      {mobileOpen && (
        <nav
          id="mobile-landing-nav"
          aria-label="Mobile sections"
          className="glass-surface-solid mx-auto mt-2 grid max-w-7xl grid-cols-3 gap-1.5 p-2 md:hidden"
        >
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl px-2 text-xs font-medium text-[var(--ink-navy)] hover:bg-[var(--ink-blue)]/10 hover:text-[var(--ink-blue)]"
            >
              {item.label}
            </a>
          ))}
        </nav>
      )}
    </header>
  );
}
