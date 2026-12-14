import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { buildBrief } from "../src/lib/core/briefBuilder";
import { assertSafetyInvariants } from "../src/lib/core/invariants";
import { reconcileTurn } from "../src/lib/core/ledger";
import { analyzeDeterministic } from "../src/lib/core/trackA";
import type {
  ProjectType,
  ScopeLedger,
  UserDraft,
  WorkflowMode,
} from "../src/lib/schemas";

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
      workflowMode?: WorkflowMode;
      simulateOutage?: boolean;
    };
    const text = body.maskedText ?? "";
    const workflowMode = body.workflowMode ?? "new_project";
    const trackA = analyzeDeterministic(text, {
      projectType: body.projectType,
      workflowMode,
      maskedSource: text,
    });
    assertSafetyInvariants(trackA.ledger);
    const { draft, checklist, topBlockers } = buildBrief(trackA.ledger, {
      workflowMode,
    });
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

  // 1. Paste & Analyze (confirms once-per-session AI masked preview)
  await page.getByLabel("Client message text").fill(INITIAL_BRIEF);
  await page.getByRole("button", { name: /^Audit Scope$/i }).click();
  await expect(
    page.getByRole("dialog", { name: "What will be sent to the AI" })
  ).toBeVisible();
  await page.getByRole("button", { name: "Send Masked Text to AI" }).click();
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

test("phase 2 clarity: landing Open Demo Workspace -> 3 briefs -> outcome-first Audit + Client-Safe Preview + Audit details drawer", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: /Client sent something vague\?/i })
  ).toBeVisible();

  await page.getByRole("link", { name: "Open Demo Workspace" }).first().click();
  await page.waitForURL(/\/workspace$/);

  // 3 demo briefs loaded, active is Brief 1 (non-web copywriting)
  await expect(page.getByRole("button", { name: /^Briefs \(3\)$/ })).toBeVisible();
  const unclearRegion = page.getByRole("region", { name: "What's unclear" });
  await expect(unclearRegion).toBeVisible();
  await expect(unclearRegion).not.toContainText(/hosting account|web address/i);

  const messageRegion = page.getByRole("region", {
    name: "Message you can send",
  });
  await expect(messageRegion).toBeVisible();

  // Audit details drawer starts collapsed, expands on click
  const detailsBtn = page.getByRole("button", { name: /Audit details/i });
  await expect(detailsBtn).toHaveAttribute("aria-expanded", "false");
  await detailsBtn.click();
  await expect(detailsBtn).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByTestId("banner-coverage")).toBeVisible();

  // Switch to Brief 3 (post-sign-off scope-creep)
  await page
    .getByRole("button", { name: /3\. Aroma Bakery \(Post-Sign-Off Creep\)/i })
    .click();
  await page.getByRole("tab", { name: "Brief" }).click();
  await page.getByRole("button", { name: "Client-Safe Preview" }).click();
  await expect(
    page.getByText(/Clean client-facing summary with internal status tags/i)
  ).toBeVisible();

  await page.getByRole("tab", { name: "Sign-Off" }).click();
  await page.getByRole("button", { name: "Client-Safe Preview" }).click();
  await expect(page.getByText(/Agreed Scope:/i)).toBeVisible();

  await expectNoSeriousA11yViolations(page);
});

test("phase 3 privacy: Don't save on device + Names to hide + once-per-session AI masked preview", async ({
  page,
}) => {
  await mockGeminiRoutes(page);
  await page.goto("/workspace");

  await page.getByLabel("Names to hide").fill("Rohan Mehta");
  await page
    .getByLabel("Don't save my messages on this device (session only)")
    .check();

  await page
    .getByLabel("Client message text")
    .fill(
      "Hi, I am Rohan Mehta. Need a 4-page clinic website, email rohan@clinic.in, budget ₹30,000."
    );
  await page.getByRole("button", { name: /^Audit Scope$/i }).click();

  const previewDialog = page.getByRole("dialog", {
    name: "What will be sent to the AI",
  });
  await expect(previewDialog).toBeVisible();
  await expect(previewDialog).toContainText("[NAME_1]");
  await expect(previewDialog).toContainText("[EMAIL_1]");
  await expect(previewDialog).not.toContainText("Rohan Mehta");
  await previewDialog.getByRole("button", { name: "Send Masked Text to AI" }).click();

  await expect(page.getByText("Hybrid Verified")).toBeVisible();

  // Verify raw text was never written to localStorage when session-only toggle is ON
  const storedIndex = await page.evaluate(() =>
    window.localStorage.getItem("briefready:v3:index")
  );
  expect(storedIndex).toBeNull();

  // Reload in same session -> session-only mode persists and composer is empty
  await page.reload();
  await expect(page.getByLabel("Client message text")).toHaveValue("");

  await expectNoSeriousA11yViolations(page);
});
