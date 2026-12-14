import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DiffActionTypeSchema } from "../src/lib/schemas";
import {
  DIFF_ACTION_DISPLAY_LABELS,
  formatDiffActionLabel,
  formatRequirementSource,
  formatVerificationStatus,
} from "../src/lib/displayLabels";
import {
  resolveInitialTheme,
  THEME_INIT_SCRIPT,
  THEME_STORAGE_KEY,
} from "../src/lib/theme";

const ROOT = path.resolve(__dirname, "..");

function readComponent(relPath: string): string {
  return readFileSync(path.join(ROOT, relPath), "utf8");
}

describe("P3 UI — Display mapping, theme persistence, auto-size textarea, token migration, and double-click guards", () => {
  it("1. maps diff actions and technical provenance/verification values to plain display labels without renaming core enums", () => {
    expect(DiffActionTypeSchema.options).toEqual([
      "PROMOTE",
      "SUPERSEDE",
      "CONFLICT_LOCK",
      "PROTECTED_DIFF",
    ]);

    expect(DIFF_ACTION_DISPLAY_LABELS).toEqual({
      PROMOTE: "Answered",
      SUPERSEDE: "Replaced",
      CONFLICT_LOCK: "Conflict - pick one",
      PROTECTED_DIFF: "Your edit kept",
    });

    expect(formatDiffActionLabel("PROMOTE")).toBe("Answered");
    expect(formatDiffActionLabel("SUPERSEDE")).toBe("Replaced");
    expect(formatDiffActionLabel("CONFLICT_LOCK")).toBe("Conflict - pick one");
    expect(formatDiffActionLabel("PROTECTED_DIFF")).toBe("Your edit kept");

    const trackALabel = formatRequirementSource("trackA");
    expect(trackALabel).not.toMatch(/trackA/i);
    expect(trackALabel.length).toBeGreaterThan(3);

    const exactLabel = formatVerificationStatus("verified_exact");
    expect(exactLabel).not.toContain("verified_exact");
    expect(exactLabel.length).toBeGreaterThan(3);
  });

  it("2. resolves stored light/dark theme preference and respects prefers-color-scheme with a no-flash init script", () => {
    expect(THEME_STORAGE_KEY).toBeTruthy();
    expect(resolveInitialTheme("dark", false)).toBe("dark");
    expect(resolveInitialTheme("light", true)).toBe("light");
    expect(resolveInitialTheme(null, true)).toBe("dark");
    expect(resolveInitialTheme(null, false)).toBe("light");
    expect(resolveInitialTheme("invalid", true)).toBe("dark");

    expect(THEME_INIT_SCRIPT).toContain(THEME_STORAGE_KEY);
    expect(THEME_INIT_SCRIPT).toContain("prefers-color-scheme: dark");
    expect(THEME_INIT_SCRIPT).toContain("data-theme");
  });

  it("3. removes hardcoded light-only Tailwind classes from the 7 target components", () => {
    const targetFiles = [
      "src/components/AuditTabs.tsx",
      "src/components/BriefEditor.tsx",
      "src/components/QuestionsPanel.tsx",
      "src/components/ChecklistPanel.tsx",
      "src/components/ConflictCard.tsx",
      "src/components/QuoteAuditModal.tsx",
      "src/components/ReplyLoopModal.tsx",
    ];
    const forbidden = /\b(?:bg-white|bg-slate-50|text-slate-900|text-slate-700|border-slate-200)\b/;

    for (const file of targetFiles) {
      const content = readComponent(file);
      expect(content, `${file} still contains hardcoded slate/white token`).not.toMatch(
        forbidden
      );
    }
  });

  it("4. uses shared AutoSizeTextarea in BriefEditor instead of single-line text inputs", () => {
    const briefEditor = readComponent("src/components/BriefEditor.tsx");
    expect(briefEditor).toContain("AutoSizeTextarea");
    expect(briefEditor).not.toMatch(/<input[^>]*id=\{`brief-field-/);
  });

  it("5. includes double-click isApplying/disabled guards on Apply Updates and Keep A / Keep B", () => {
    const replyModal = readComponent("src/components/ReplyLoopModal.tsx");
    expect(replyModal).toContain("isApplying");
    expect(replyModal).toMatch(/disabled=\{isApplying\}/);

    const conflictCard = readComponent("src/components/ConflictCard.tsx");
    expect(conflictCard).toContain("isApplying");
    expect(conflictCard).toMatch(/disabled=\{isApplying\}/);
  });

  it("6. routes StatusBadge, ReplyLoopModal, and VerbatimPane through the single displayLabels module", () => {
    const statusBadge = readComponent("src/components/StatusBadge.tsx");
    const replyModal = readComponent("src/components/ReplyLoopModal.tsx");
    const verbatimPane = readComponent("src/components/VerbatimPane.tsx");

    expect(statusBadge).toContain("@/lib/displayLabels");
    expect(replyModal).toContain("@/lib/displayLabels");
    expect(verbatimPane).toContain("@/lib/displayLabels");

    expect(statusBadge).not.toContain('label: "PROMOTE"');
    expect(statusBadge).not.toContain('label: "SUPERSEDE"');
    expect(statusBadge).not.toContain('label: "CONFLICT_LOCK"');
    expect(statusBadge).not.toContain('label: "PROTECTED_DIFF"');
  });

  it("7. wires ThemeToggle in Workspace header and external no-flash script in layout", () => {
    const workspace = readComponent("src/components/Workspace.tsx");
    const layout = readComponent("src/app/layout.tsx");
    const publicThemeScript = readComponent("public/theme-init.js");
    expect(workspace).toContain("ThemeToggle");
    expect(layout).toContain('src="/theme-init.js"');
    expect(publicThemeScript).toContain("briefready:theme");
    expect(layout).toContain("suppressHydrationWarning");
  });
});
