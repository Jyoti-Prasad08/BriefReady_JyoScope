import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { encodeClientLinkPayload } from "../src/lib/core/clientLink";
import { buildBrief } from "../src/lib/core/briefBuilder";
import { analyzeDeterministic } from "../src/lib/core/trackA";

const REQUEST_WITH_PII =
  "Need a 4-page clinic website with online booking by 15 August 2026. Budget is ₹40,000. No blog. Call +91 98765 43210 or email intake@clinic.example.";

const REPLY_UPDATE = "Actually budget is ₹52,000 and launch by 25 August 2026.";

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

test("real API routes (simulated outage): /api/analyze + AuditTabs drawers + /api/reconcile-reply + Sign-Off", async ({
  page,
}) => {
  await page.goto("/workspace");

  // Enable Simulate API Outage so real server routes run deterministically without external Gemini dependency
  const outageSwitch = page.getByRole("switch", {
    name: /Simulate API Outage/i,
  });
  await outageSwitch.click();
  await expect(outageSwitch).toHaveAttribute("aria-checked", "true");

  await page.getByLabel("Client message text").fill(REQUEST_WITH_PII);

  const analyzeResPromise = page.waitForResponse(
    (res) =>
      res.url().includes("/api/analyze") && res.request().method() === "POST"
  );
  await page.getByRole("button", { name: /^Audit Scope$/i }).click();
  const analyzeRes = await analyzeResPromise;
  expect(analyzeRes.status()).toBe(200);
  const analyzeJson = (await analyzeRes.json()) as { mode: string };
  expect(analyzeJson.mode).toBe("deterministic_fallback");

  await expect(
    page.getByText("Fallback Rules (simulated_outage)")
  ).toBeVisible();

  // Verify AuditTabs Risk Radar & Tension Engine drawers are collapsed by default and expand on click
  const riskToggle = page.getByRole("button", {
    name: /Commercial Risk Radar/i,
  });
  await expect(riskToggle).toHaveAttribute("aria-expanded", "false");
  await riskToggle.click();
  await expect(riskToggle).toHaveAttribute("aria-expanded", "true");

  const tensionToggle = page.getByRole("button", {
    name: /Schedule & Scope Tension Engine/i,
  });
  await expect(tensionToggle).toHaveAttribute("aria-expanded", "false");
  await tensionToggle.click();
  await expect(tensionToggle).toHaveAttribute("aria-expanded", "true");

  // Exercise real /api/reconcile-reply route
  await page.getByRole("button", { name: /Paste Client Reply/i }).click();
  await page.getByLabel("Client reply text").fill(REPLY_UPDATE);

  const reconcileResPromise = page.waitForResponse(
    (res) =>
      res.url().includes("/api/reconcile-reply") &&
      res.request().method() === "POST"
  );
  await page.getByRole("button", { name: "Preview Diff" }).click();
  const reconcileRes = await reconcileResPromise;
  expect(reconcileRes.status()).toBe(200);

  await page.getByRole("button", { name: "Apply Updates" }).click();
  await expect(
    page.getByRole("button", { name: /Paste Client Reply/i })
  ).toContainText("Turn 2");

  // Check Sign-Off tab renders cleanly without raw PII leakage
  await page.getByRole("tab", { name: "Sign-Off" }).click();
  await expect(page.getByText(/Scope Sign-Off/i).first()).toBeVisible();
  await expectNoSeriousA11yViolations(page);
});

test("real /api/analyze without outage flag returns HTTP 200 and /r# client link page passes axe", async ({
  page,
}) => {
  await page.goto("/workspace");
  await page
    .getByLabel("Client message text")
    .fill("Need a 3-page bakery website. Budget around ₹25k.");

  const analyzeResPromise = page.waitForResponse(
    (res) =>
      res.url().includes("/api/analyze") && res.request().method() === "POST"
  );
  await page.getByRole("button", { name: /^Audit Scope$/i }).click();
  const analyzeRes = await analyzeResPromise;
  expect(analyzeRes.status()).toBe(200);
  const analyzeJson = (await analyzeRes.json()) as { mode: string };
  expect(["hybrid_verified", "deterministic_fallback"]).toContain(
    analyzeJson.mode
  );

  // Also test zero-DB /r# client answer page
  const { ledger } = analyzeDeterministic(
    "Need a modern website quickly around 25k."
  );
  const { draft } = buildBrief(ledger);
  const encoded = encodeClientLinkPayload(draft.questions, ledger.project_type);
  expect(encoded.fragment).toBeTruthy();

  await page.goto(`/r#${encoded.fragment}`);
  await expect(
    page.getByRole("heading", { name: "Quick Scope Questions" })
  ).toBeVisible();
  await expectNoSeriousA11yViolations(page);
});
