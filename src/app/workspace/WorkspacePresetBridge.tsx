"use client";

import React, { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { SAMPLE_PRESETS } from "@/components/InputComposer";
import { Workspace } from "@/components/Workspace";
import { buildDemoBriefIndex } from "@/lib/demoWorkspace";
import { saveBriefIndex, saveDraft } from "@/lib/storage/drafts";

function E2ECrashTrigger(): React.ReactNode {
  throw new Error("Simulated E2E workspace render crash");
}

export function WorkspacePresetBridge({
  allowTestCrash = false,
}: {
  allowTestCrash?: boolean;
}) {
  const searchParams = useSearchParams();
  const presetParam = searchParams.get("preset");
  const demoParam = searchParams.get("demo");
  const shouldCrash = allowTestCrash && searchParams.get("__e2e_crash") === "1";
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (demoParam === "1") {
      saveBriefIndex(buildDemoBriefIndex());
      if (typeof window !== "undefined") {
        window.history.replaceState(null, "", "/workspace");
      }
    } else if (presetParam) {
      const matched = SAMPLE_PRESETS.find((p) => p.id === presetParam);
      if (matched) {
        saveDraft({
          rawText: matched.text,
          analyzedRawText: null,
          projectTypeChoice: matched.projectType,
          workflowMode: "new_project",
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
          clientRelay: null,
          scopeLocked: false,
          demoFollowUpText: null,
        });
      }
      if (typeof window !== "undefined") {
        const keepTour = searchParams.get("tour") === "1";
        window.history.replaceState(
          null,
          "",
          keepTour ? "/workspace?tour=1" : "/workspace"
        );
      }
    }
    const frame = window.requestAnimationFrame(() => {
      setReady(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [presetParam, demoParam, searchParams]);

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
      {shouldCrash ? <E2ECrashTrigger /> : <Workspace />}
    </ErrorBoundary>
  );
}
