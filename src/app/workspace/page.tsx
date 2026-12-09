import { Suspense } from "react";
import { WorkspacePresetBridge } from "./WorkspacePresetBridge";

function WorkspaceLoadingFallback() {
  return (
    <main
      id="main-content"
      className="bg-arch-grid flex min-h-screen items-center justify-center px-4 py-12"
    >
      <div className="glass-card-sm px-6 py-4 text-sm font-medium text-[var(--ink-navy)]">
        Preparing BriefReady workbench...
      </div>
    </main>
  );
}

export default function WorkspacePage() {
  return (
    <Suspense fallback={<WorkspaceLoadingFallback />}>
      <WorkspacePresetBridge />
    </Suspense>
  );
}
