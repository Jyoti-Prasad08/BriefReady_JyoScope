"use client";

import { useEffect, useRef, useState } from "react";

export interface ScrollProgressState {
  docProgress: number;
  sections: Record<string, number>;
  reducedMotion: boolean;
}

export function useScrollProgress(sectionIds: readonly string[]): ScrollProgressState {
  const [state, setState] = useState<ScrollProgressState>(() => ({
    docProgress: 0,
    sections: Object.fromEntries(sectionIds.map((id) => [id, 0])),
    reducedMotion: false,
  }));

  const visibleSetRef = useRef<Set<string>>(new Set());
  const idsRef = useRef(sectionIds);
  useEffect(() => {
    idsRef.current = sectionIds;
  }, [sectionIds]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (media.matches) {
      const frame = window.requestAnimationFrame(() => {
        setState({
          docProgress: 0,
          sections: Object.fromEntries(idsRef.current.map((id) => [id, 0.5])),
          reducedMotion: true,
        });
      });
      return () => window.cancelAnimationFrame(frame);
    }

    let rafId = 0;

    const compute = () => {
      rafId = 0;
      const docEl = document.documentElement;
      const maxScroll = Math.max(1, docEl.scrollHeight - window.innerHeight);
      const docProgress = Math.min(1, Math.max(0, window.scrollY / maxScroll));
      const vh = Math.max(1, window.innerHeight);

      setState((prev) => {
        const nextSections: Record<string, number> = { ...prev.sections };
        for (const id of idsRef.current) {
          const el = document.getElementById(id);
          if (!el) continue;
          if (!visibleSetRef.current.has(id) && id !== "overview") {
            const rect = el.getBoundingClientRect();
            if (rect.top >= vh) {
              nextSections[id] = 0;
            } else if (rect.bottom <= 0) {
              nextSections[id] = 1;
            }
            continue;
          }
          const rect = el.getBoundingClientRect();
          const travel = vh + rect.height;
          const raw = travel > 0 ? (vh - rect.top) / travel : 0;
          nextSections[id] = Math.min(1, Math.max(0, raw));
        }

        return {
          docProgress,
          sections: nextSections,
          reducedMotion: false,
        };
      });
    };

    const scheduleCompute = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(compute);
    };

    const observer =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              for (const entry of entries) {
                const id = entry.target.id;
                if (!id) continue;
                if (entry.isIntersecting) {
                  visibleSetRef.current.add(id);
                } else {
                  visibleSetRef.current.delete(id);
                }
              }
              scheduleCompute();
            },
            { rootMargin: "120px 0px 120px 0px" }
          )
        : null;

    if (observer) {
      for (const id of idsRef.current) {
        const el = document.getElementById(id);
        if (el) observer.observe(el);
      }
    }

    window.addEventListener("scroll", scheduleCompute, { passive: true });
    window.addEventListener("resize", scheduleCompute, { passive: true });
    scheduleCompute();

    return () => {
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener("scroll", scheduleCompute);
      window.removeEventListener("resize", scheduleCompute);
    };
  }, []);

  return state;
}
