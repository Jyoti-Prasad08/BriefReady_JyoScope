import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { buildBrief } from "../src/lib/core/briefBuilder";
import { assertSafetyInvariants } from "../src/lib/core/invariants";
import { reconcileTurn } from "../src/lib/core/ledger";
import { analyzeDeterministic } from "../src/lib/core/trackA";
import type { ProjectType, ScopeLedger, UserDraft } from "../src/lib/schemas";

const INITIAL_BRIEF =
  "Need a 5-page bakery website with online ordering by 20 April 2026. Budget is ₹45,000. Exclude blog and newsletter.";

const FOLLOWUP_REPLY =
  "Actually budget is ₹55,000 and launch by 30 April 2026.";

const EDITED_CONTENT_NOTE =
  "Client will supply all bakery photos and menu copy.";

async function mockGeminiRoutes(page: Page) {
  await page.route("**/api/analyze", async (route) => {
    const body = route.request().postDataJSON() as {
      maskedText?: string;
      projectType?: ProjectType;
      simulateOutage?: boolean;
    };
    const text = body.maskedText ?? "";
    const trackA = analyzeDeterministic(text, {
      projectType: body.projectType,
      maskedSource: text,
    });
    assertSafetyInvariants(trackA.ledger);
    const { draft, checklist, topBlockers } = buildBrief(trackA.ledger);
    const simulateOutage = body.simulateOutage === true;

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        mode: simulateOutage ? "deterministic_fallback" : "hybrid_verified",
        ...(simulateOutage ? { fallbackReason: "simulated_outage" } : {}),
        ledger: trackA.ledger,
        draft,
        checklist,
        topBlockers,
        promptInjectionDetected: false,
        blocked_by_code: [],
      }),
    });
  });

  await page.route("**/api/reconcile-reply", async (route) => {
    const body = route.request().postDataJSON() as {
      ledger: ScopeLedger;
      maskedReplyText?: string;
      replyText?: string;
      existingDraft?: UserDraft;
      simulateOutage?: boolean;
    };
    const replyText = body.maskedReplyText ?? body.replyText ?? "";
    const ledger = body.ledger;
    const nextTurnId =
      ledger.turns.length > 0
        ? Math.max(...ledger.turns.map((t) => t.turn_id)) + 1
        : 1;

    const replyTrackA = analyzeDeterministic(replyText, {
      projectType: ledger.project_type,
      turnId: nextTurnId,
      maskedSource: replyText,
    });
    const reconciled = reconcileTurn(
      ledger,
      nextTurnId,
      replyText,
      replyTrackA.ledger.requirements,
      {
        maskedReply: replyText,
        existingDraft: body.existingDraft,
      }
    );
    assertSafetyInvariants(reconciled.previewLedger);
    const simulateOutage = body.simulateOutage === true;

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        mode: simulateOutage ? "deterministic_fallback" : "hybrid_verified",
        ...(simulateOutage ? { fallbackReason: "simulated_outage" } : {}),
        diff: reconciled.diffActions,
        previewLedger: reconciled.previewLedger,
        nextTurnId,
        promptInjectionDetected: false,
      }),
    });
  });
}

async function expectNoSeriousA11yViolations(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
  const severe = results.violations.filter(
    (v) => v.impact === "critical" || v.impact === "serious"
  );
  expect(
    severe,
    severe.map((v) => `${v.id} (${v.impact}): ${v.help}`).join("\n")
  ).toEqual([]);
}

test("workspace smoke: paste -> analyze -> edit -> reply diff -> reload -> outage toggle", async ({
  page,
}, testInfo) => {
  await mockGeminiRoutes(page);
  await page.goto("/workspace");

  const expectedTheme = testInfo.project.name.endsWith("dark")
    ? "dark"
    : "light";
  if (expectedTheme === "dark") {
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await expect(
      page.getByRole("button", { name: "Switch to light mode" })
    ).toBeVisible();
  } else {
    await expect(
      page.getByRole("button", { name: "Switch to dark mode" })
    ).toBeVisible();
  }

  await expectNoSeriousA11yViolations(page);

  // 1. Paste & Analyze
  await page.getByLabel("Client message text").fill(INITIAL_BRIEF);
  await page.getByRole("button", { name: /^Audit Scope$/i }).click();
  await expect(page.getByText("Hybrid Verified")).toBeVisible();

  // 2. Edit field in Brief tab
  await page.getByRole("tab", { name: "Brief" }).click();
  const contentField = page.locator("#brief-field-content");
  await contentField.fill(EDITED_CONTENT_NOTE);
  await contentField.blur();
  await expect(page.getByText("Added by you").first()).toBeVisible();

  // 3. Reply diff loop
  await page.getByRole("button", { name: /Paste Client Reply/i }).click();
  await page.getByLabel("Client reply text").fill(FOLLOWUP_REPLY);
  await page.getByRole("button", { name: "Preview Diff" }).click();
  await expect(
    page.getByRole("button", { name: "Apply Updates" })
  ).toBeVisible();
  await page.getByRole("button", { name: "Apply Updates" }).click();
  await expect(
    page.getByRole("button", { name: /Paste Client Reply/i })
  ).toContainText("Turn 2");

  // 4. Reload & confirm persistence
  await page.reload();
  await expect(page.getByRole("button", { name: /Paste Client Reply/i })).toContainText(
    "Turn 2"
  );
  await page.getByRole("tab", { name: "Brief" }).click();
  await expect(page.locator("#brief-field-content")).toHaveValue(
    EDITED_CONTENT_NOTE
  );
  await expect(page.locator("#brief-field-budget")).toHaveValue(/55,000/);

  // 5. Outage toggle (inside Demo / Tools popover) -> deterministic fallback
  await page.getByRole("button", { name: /Demo \/ Tools/i }).click();
  const outageSwitch = page.getByRole("switch", {
    name: /Simulate API Outage/i,
  });
  await outageSwitch.click();
  await expect(outageSwitch).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
  await expect(
    page.getByText("Offline Rules Mode (0 bytes sent)")
  ).toBeVisible();
  await page.getByRole("button", { name: /^Re-Audit Scope$/i }).click();
  const outageBadge = page.getByText("Offline Rules — simulated outage");
  await expect(outageBadge).toBeVisible();
  await expect(outageBadge).toHaveAttribute(
    "data-fallback-reason",
    "simulated_outage"
  );

  await expectNoSeriousA11yViolations(page);
});
