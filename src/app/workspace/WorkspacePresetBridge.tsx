"use client";

import React, { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { SAMPLE_PRESETS } from "@/components/InputComposer";
import { Workspace } from "@/components/Workspace";
import { saveDraft } from "@/lib/storage/drafts";

export function WorkspacePresetBridge() {
  const searchParams = useSearchParams();
  const presetParam = searchParams.get("preset");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (presetParam) {
      const matched = SAMPLE_PRESETS.find((p) => p.id === presetParam);
      if (matched) {
        saveDraft({
          rawText: matched.text,
          analyzedRawText: null,
          projectTypeChoice: matched.projectType,
          simulateOutage: false,
          analysisMode: "idle",
          fallbackReason: null,
          promptInjectionDetected: false,
          ledger: null,
          apiLedger: null,
          draft: null,
          questionTone: "chat",
          checkedChecklistIds: [],
          removedChecklistIds: [],
          customChecklistItems: [],
          signOffOptions: {
            includeExcluded: true,
            includeRevisions: false,
            revisionsCount: 2,
            projectTitle: "",
          },
        });
      }
      if (typeof window !== "undefined") {
        window.history.replaceState(null, "", "/workspace");
      }
    }
    const frame = window.requestAnimationFrame(() => {
      setReady(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [presetParam]);

  if (!ready) {
    return (
      <main
        id="main-content"
        className="bg-arch-grid flex min-h-screen items-center justify-center px-4 py-12"
      >
        <div className="glass-card-sm px-6 py-4 text-sm font-medium text-[var(--ink-navy)]">
          Loading BriefReady workbench...
        </div>
      </main>
    );
  }

  return (
    <ErrorBoundary>
      <Workspace />
    </ErrorBoundary>
  );
}
