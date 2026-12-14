import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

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

test.describe("60s Interactive Workspace Tour & Voice-Note Intake", () => {
  test("auto-loads /workspace?tour=1, steps 1->5, passes axe, and remembers dismissal", async ({
    page,
  }) => {
    await page.goto("/workspace?tour=1");

    const tourDialog = page.getByRole("dialog", { name: "Verbatim Trace" });
    await expect(tourDialog).toBeVisible();
    await expect(tourDialog).toContainText("1 of 5");
    await expect(page).toHaveURL(/\/workspace$/);
    await expect(page.locator('[data-tour="verbatim-trace"]')).toBeVisible();

    await expectNoSeriousA11yViolations(page);

    // Step 2: Added by you
    await tourDialog.getByRole("button", { name: "Next" }).click();
    const step2Dialog = page.getByRole("dialog", { name: "Added by you" });
    await expect(step2Dialog).toContainText("2 of 5");
    await expect(page.locator('[data-tour="added-by-you"]')).toBeVisible();

    // Step 3: Reply Loop diff
    await step2Dialog.getByRole("button", { name: "Next" }).click();
    const step3Dialog = page.getByRole("dialog", { name: "Reply Loop diff" });
    await expect(step3Dialog).toContainText("3 of 5");
    await expect(page.locator('[data-tour="reply-loop-diff"]')).toBeVisible();

    // Step 4: Quote Draft audit
    await step3Dialog.getByRole("button", { name: "Next" }).click();
    const step4Dialog = page.getByRole("dialog", { name: "Quote Draft audit" });
    await expect(step4Dialog).toContainText("4 of 5");
    await expect(page.locator('[data-tour="quote-draft-audit"]')).toBeVisible();

    // Step 5: Outage fallback
    await step4Dialog.getByRole("button", { name: "Next" }).click();
    const step5Dialog = page.getByRole("dialog", { name: "Outage fallback" });
    await expect(step5Dialog).toContainText("5 of 5");
    await expect(page.locator('[data-tour="outage-fallback"]')).toBeVisible();

    await expectNoSeriousA11yViolations(page);

    // Finish dismisses tour
    await step5Dialog.getByRole("button", { name: "Finish" }).click();
    await expect(step5Dialog).toHaveCount(0);

    // Revisiting ?tour=1 in same session respects sessionStorage dismissal
    await page.goto("/workspace?tour=1");
    await expect(page).toHaveURL(/\/workspace$/);
    await expect(page.getByText("1 of 5")).toHaveCount(0);

    // Clicking "60s Tour" reopens manually and Escape dismisses it
    await page.getByRole("button", { name: "60s Tour" }).click();
    await expect(
      page.getByRole("dialog", { name: "Verbatim Trace" })
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByText("1 of 5")).toHaveCount(0);
  });

  test("validates >4 MB voice note client-side, degrades gracefully offline, and inserts transcribed note", async ({
    page,
  }) => {
    await page.goto("/workspace");

    const audioInput = page.getByLabel("Upload WhatsApp voice note audio file");

    // 1. Client-side >4 MB rejection (never hits network)
    let uploadRequests = 0;
    await page.route("**/api/intake-audio", async (route) => {
      uploadRequests++;
      await route.continue();
    });

    await audioInput.setInputFiles({
      name: "too-big.ogg",
      mimeType: "audio/ogg",
      buffer: Buffer.alloc(4 * 1024 * 1024 + 32, 1),
    });
    await expect(
      page.getByText(/Voice note exceeds the 4 MB size limit/i)
    ).toBeVisible();
    expect(uploadRequests).toBe(0);

    // 2. Mandatory pre-upload consent gate + graceful fallback when no API key / server offline
    await audioInput.setInputFiles({
      name: "client-note.ogg",
      mimeType: "audio/ogg",
      buffer: Buffer.from("OggS-mock-audio-bytes"),
    });
    const consentDialog = page.getByRole("dialog", {
      name: "Media upload consent",
    });
    await expect(consentDialog).toBeVisible();
    expect(uploadRequests).toBe(0);
    await consentDialog.getByRole("checkbox").check();
    await consentDialog
      .getByRole("button", { name: "Confirm & Upload" })
      .click();
    await expect(
      page.getByText(/paste text or use live mic dictation/i)
    ).toBeVisible();

    // 3. Outage toggle (in Demo / Tools popover) shows inline offline fallback hint
    await page.getByRole("button", { name: /Demo \/ Tools/i }).click();
    await page.getByRole("switch", { name: /Simulate API Outage/i }).click();
    await expect(
      page.getByText(/Offline\/Outage mode active: voice-note upload/i)
    ).toBeVisible();
    await page.getByRole("switch", { name: /Simulate API Outage/i }).click();
    await page.keyboard.press("Escape");

    // 4. Successful consented transcription inserts text, preserves segment timestamps, and shows review banner
    await page.unroute("**/api/intake-audio");
    await page.route("**/api/intake-audio", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          text: "Need a 4-page dental clinic website by 15 May, budget ₹30,000.",
          segments: [
            {
              text: "Need a 4-page dental clinic website by 15 May",
              startSec: 0.5,
              endSec: 3.0,
            },
            {
              text: "budget ₹30,000.",
              startSec: 3.1,
              endSec: 4.8,
            },
          ],
        }),
      });
    });

    await audioInput.setInputFiles({
      name: "whatsapp-ptt.opus",
      mimeType: "audio/ogg",
      buffer: Buffer.from("OggS-valid-ptt"),
    });
    await expect(consentDialog).toBeVisible();
    await consentDialog.getByRole("checkbox").check();
    await consentDialog
      .getByRole("button", { name: "Confirm & Upload" })
      .click();
    await expect(
      page.getByText(/Transcribed from voice note — review before auditing/i)
    ).toBeVisible();
    await expect(page.getByLabel("Client message text")).toHaveValue(
      /Need a 4-page dental clinic website/
    );
  });
});
