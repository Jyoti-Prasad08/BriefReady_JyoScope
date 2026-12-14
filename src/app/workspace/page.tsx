import { Suspense } from "react";
import { connection } from "next/server";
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

async function WorkspaceRuntimeBridge() {
  await connection();
  const allowTestCrash = process.env.ALLOW_E2E_FAULT_INJECTION === "1";
  return <WorkspacePresetBridge allowTestCrash={allowTestCrash} />;
}

export default function WorkspacePage() {
  return (
    <Suspense fallback={<WorkspaceLoadingFallback />}>
      <WorkspaceRuntimeBridge />
    </Suspense>
  );
}
