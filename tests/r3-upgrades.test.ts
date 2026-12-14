import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GapSection } from "@/components/landing/GapSection";
import { HeroSection } from "@/components/landing/HeroSection";
import { TrustSection } from "@/components/landing/TrustSection";
import {
  computeScopeReceiptSha256,
  formatShortFingerprint,
} from "@/lib/client/receiptHash";
import { buildCanonicalScopeReceipt } from "@/lib/core/signoff";
import { analyzeDeterministic } from "@/lib/core/trackA";
import { formatFallbackBadgeText } from "@/lib/displayLabels";
import metrics from "@/lib/generated/metrics.json";

const ROOT = path.resolve(__dirname, "..");

function readProjectFile(relPath: string): string {
  return readFileSync(path.join(ROOT, relPath), "utf8");
}

describe("Round 3 Focused Upgrades — Failing-First Test Suite", () => {
  it("1. TrustSection SSR shows real eval/REPORT.md metrics from generated metrics.json (never 0.0% baseline on initial render) and removes stale 30-case copy", () => {
    const html = renderToStaticMarkup(React.createElement(TrustSection));

    expect(html).toContain(metrics.dev.rawGemini.fcr);
    expect(html).toContain(metrics.blind.rawGemini.fcr);
    expect(html).toContain(metrics.dev.rawGemini.falseConfirmed);
    expect(html).toContain(metrics.blind.rawGemini.falseConfirmed);
    expect(html).toContain(metrics.dev.fullHybrid.falseConfirmed);
    expect(html).toContain(metrics.blind.fullHybrid.falseConfirmed);
    expect(html).toContain(String(metrics.totalCases));
    expect(html).toContain(
      `${metrics.vitest.passedTests}/${metrics.vitest.totalTests}`
    );
    expect(html).toContain(`Across ${metrics.vitest.totalSuites} verification suites`);
    expect(html).not.toContain("8 recall misses");
    expect(html).not.toContain("6 of 30");
    expect(html).not.toContain("0.0% (4/74");
    expect(html).not.toMatch(/judges/i);

    // Collapsible technical engine details
    expect(html).toContain("How the verification engine works");
    expect(html).toContain("UTF-16 Lock");
    expect(html).toContain("Hard Digit Lock");
    expect(html).toContain("Track A");
    expect(html).toContain("Guard #7");
    expect(html).toContain("5-Stage Firewall");
    expect(html).toContain("FCR");
  });

  it("2. HeroSection and GapSection lead with plain user language, drop Judges:, and disclose media & localStorage privacy", () => {
    const heroHtml = renderToStaticMarkup(React.createElement(HeroSection));
    const gapHtml = renderToStaticMarkup(React.createElement(GapSection));

    expect(heroHtml).toContain("Client sent something vague?");
    expect(heroHtml).toContain(
      "Paste it, get the questions to ask and a safe scope summary."
    );
    expect(heroHtml).toContain("No login needed");
    expect(heroHtml).not.toContain("Judges:");
    expect(heroHtml).toMatch(/localStorage/i);
    expect(heroHtml).toMatch(/screenshots.*voice notes.*unmasked/i);
    expect(gapHtml).not.toContain("UTF-16 span proof");
  });

  it("3. formatFallbackBadgeText maps raw fallback codes to plain-English messages", () => {
    expect(formatFallbackBadgeText("http_429")).toBe(
      "Offline Rules — API busy, switched to instant local check"
    );
    expect(formatFallbackBadgeText("rate_limited_429")).toBe(
      "Offline Rules — API busy, switched to instant local check"
    );
    expect(formatFallbackBadgeText("missing_api_key")).toBe(
      "Offline Rules — local mode"
    );
    expect(formatFallbackBadgeText("simulated_outage")).toBe(
      "Offline Rules — simulated outage"
    );
    expect(formatFallbackBadgeText("network_error")).toBe(
      "Offline Rules — connection unavailable, running local check"
    );
    expect(formatFallbackBadgeText("http_429")).not.toContain("http_429");
    expect(formatFallbackBadgeText("missing_api_key")).not.toContain(
      "missing_api_key"
    );
  });

  it("4. buildCanonicalScopeReceipt & computeScopeReceiptSha256 produce deterministic canonical receipts and matching SHA-256 digests", async () => {
    const source =
      "Need a 4-page bakery website. Budget is ₹30,000. Exclude blog.";
    const { ledger } = analyzeDeterministic(source, { projectType: "website" });

    const r1 = buildCanonicalScopeReceipt(ledger, undefined, {
      projectTitle: "Aroma Bakery",
      includeExcluded: true,
      includeRevisions: false,
    });
    const r2 = buildCanonicalScopeReceipt(ledger, undefined, {
      projectTitle: "Aroma Bakery",
      includeExcluded: true,
      includeRevisions: false,
    });

    expect(r1.canonicalText).toBe(r2.canonicalText);
    expect(r1.metadata.projectTitle).toBe("Aroma Bakery");
    expect(r1.metadata.confirmedCount).toBeGreaterThan(0);

    const hash1 = await computeScopeReceiptSha256(r1.canonicalText);
    const expected = createHash("sha256")
      .update(r1.canonicalText, "utf8")
      .digest("hex");
    expect(hash1).toBe(expected);
    expect(hash1).toMatch(/^[0-9a-f]{64}$/);
    expect(formatShortFingerprint(hash1)).toContain(hash1.slice(0, 12));

    const modified = buildCanonicalScopeReceipt(ledger, undefined, {
      projectTitle: "Aroma Bakery v2",
      includeExcluded: true,
      includeRevisions: false,
    });
    const hash2 = await computeScopeReceiptSha256(modified.canonicalText);
    expect(hash2).not.toBe(hash1);
  });

  it("5. CSP & external theme-init.js avoid inline theme script and allow media-src blob:", () => {
    const themeScriptPath = path.join(ROOT, "public/theme-init.js");
    expect(existsSync(themeScriptPath)).toBe(true);
    const themeScript = readFileSync(themeScriptPath, "utf8");
    expect(themeScript).toContain("briefready:theme");
    expect(themeScript).toContain("prefers-color-scheme: dark");
    expect(themeScript).toContain("data-theme");

    const layout = readProjectFile("src/app/layout.tsx");
    expect(layout).toContain('src="/theme-init.js"');
    expect(layout).not.toContain("{THEME_INIT_SCRIPT}");

    const nextConfig = readProjectFile("next.config.ts");
    expect(nextConfig).toContain("media-src 'self' blob:");
    expect(nextConfig).toContain("cacheComponents: true");
  });

  it("6. Workspace includes 3-step cue bar, Demo / Tools header popover, Tour step 5 wiring, and mobile Source Message toggle", () => {
    const workspace = readProjectFile("src/components/Workspace.tsx");
    expect(workspace).toContain("1. Paste &amp; Audit");
    expect(workspace).toContain("2. Ask Client");
    expect(workspace).toContain("3. Sign-Off");
    expect(workspace).toContain("Demo / Tools");
    expect(workspace).toContain("Source Message");
    expect(workspace).toContain("data-fallback-reason");
    expect(workspace).toContain('data-tour="outage-fallback"');
  });

  it("7. InputComposer retains session-only media previews, revokes object URLs, shows unmasked notice, and pre-checks offline state", () => {
    const composer = readProjectFile("src/components/InputComposer.tsx");
    expect(composer).toContain("URL.createObjectURL");
    expect(composer).toContain("URL.revokeObjectURL");
    expect(composer).toContain("<audio");
    expect(composer).toContain(
      "Sent unmasked to Gemini — and to Groq only on failover when configured"
    );
    expect(composer).toContain("navigator.onLine");
  });

  it("8. QuestionsPanel renders /api/relay status chip and SignOffPanel renders verifiable receipt fingerprint", () => {
    const questions = readProjectFile("src/components/QuestionsPanel.tsx");
    expect(questions).toContain("/api/relay?status=1");
    expect(questions).toContain("Encrypted Cross-Device Relay Active");
    expect(questions).toContain("Stateless Link Mode — client copies reply code");

    const signoff = readProjectFile("src/components/SignOffPanel.tsx");
    expect(signoff).toContain("computeScopeReceiptSha256");
    expect(signoff).toContain("buildCanonicalScopeReceipt");
    expect(signoff).toContain("Scope Receipt");
  });

  it("9. package.json is v3.0.0, eval/REPORT.md & eval/run.ts use /r# (never #r=), and HeroSection has zero Judges wording", () => {
    const pkg = JSON.parse(readProjectFile("package.json")) as {
      version: string;
    };
    expect(pkg.version).toBe("3.0.0");

    const heroSource = readProjectFile("src/components/landing/HeroSection.tsx");
    expect(heroSource).not.toMatch(/judges/i);

    const report = readProjectFile("eval/REPORT.md");
    const evalRunner = readProjectFile("eval/run.ts");
    expect(report).toContain("/r#");
    expect(report).not.toContain("#r=");
    expect(evalRunner).toContain("/r#");
    expect(evalRunner).not.toContain("#r=");
  });
});
