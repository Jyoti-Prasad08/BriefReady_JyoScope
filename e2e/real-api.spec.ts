import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type TestInfo } from "@playwright/test";

const WHATSAPP_FIXTURE = path.resolve(
  process.cwd(),
  "e2e/fixtures/whatsapp-sample.txt"
);

const RAW_PII_PHONE = "+91 98222 11009";
const RAW_PII_EMAIL = "intake.clinic@example.org";
const RAW_PII_UPI = "pay.clinic@okaxis";

const PROJECT_OCTET: Record<string, number> = {
  "desktop-light": 1,
  "desktop-dark": 2,
  "mobile-light": 3,
  "mobile-dark": 4,
};

function projectOctet(testInfo: TestInfo): number {
  return PROJECT_OCTET[testInfo.project.name] ?? (testInfo.parallelIndex % 200) + 10;
}

function testIp(testInfo: TestInfo, slot: number): string {
  return `10.77.${projectOctet(testInfo)}.${slot}`;
}

async function isolateIp(page: Page, testInfo: TestInfo, slot: number) {
  await page.setExtraHTTPHeaders({
    "x-forwarded-for": testIp(testInfo, slot),
  });
}

async function expectNoSeriousA11yViolations(page: Page, contextLabel: string) {
  const results = await new AxeBuilder({ page }).analyze();
  const severe = results.violations.filter(
    (v) => v.impact === "critical" || v.impact === "serious"
  );
  expect(
    severe,
    `[${contextLabel}] ` +
      severe
        .map(
          (v) =>
            `${v.id} (${v.impact}): ${v.help} -> ${v.nodes
              .map((n) => n.target.join(" "))
              .join(", ")}`
        )
        .join("\n")
  ).toEqual([]);
}

async function analyzeInWorkspace(page: Page, text: string) {
  await page.getByLabel("Client message text").fill(text);
  const resPromise = page.waitForResponse(
    (res) =>
      res.url().includes("/api/analyze") && res.request().method() === "POST"
  );
  await page.getByRole("button", { name: /^(?:Re-)?Audit Scope$/i }).click();
  const sendPreviewBtn = page.getByRole("button", {
    name: "Send Masked Text to AI",
  });
  if (await sendPreviewBtn.isVisible().catch(() => false)) {
    await sendPreviewBtn.click();
  }
  const res = await resPromise;
  expect(res.status()).toBe(200);
  const json = (await res.json()) as {
    mode: string;
    fallbackReason?: string;
  };
  // Proves .env.local live key is overridden and server runs deterministically offline.
  expect(json.mode).toBe("deterministic_fallback");
  expect(json.fallbackReason).toBe("missing_api_key");
  const fallbackBadge = page.getByText("Offline Rules — local mode");
  await expect(fallbackBadge).toBeVisible();
  await expect(fallbackBadge).toHaveAttribute(
    "data-fallback-reason",
    "missing_api_key"
  );
  return json;
}

async function previewAndApplyReply(
  page: Page,
  replyText: string,
  options?: { acceptOptionPicks?: boolean }
) {
  await page.getByRole("button", { name: /Paste Client Reply/i }).click();
  await page.getByLabel("Client reply text").fill(replyText);

  const reconcilePromise = page.waitForResponse(
    (res) =>
      res.url().includes("/api/reconcile-reply") &&
      res.request().method() === "POST"
  );
  await page.getByRole("button", { name: "Preview Diff" }).click();
  const res = await reconcilePromise;
  expect(res.status()).toBe(200);
  await expect(page.getByRole("button", { name: "Apply Updates" })).toBeVisible();

  if (options?.acceptOptionPicks) {
    const acceptButtons = page.getByRole("button", { name: /^Accept$/ });
    while ((await acceptButtons.count()) > 0) {
      await acceptButtons.first().click();
    }
  }

  await page.getByRole("button", { name: "Apply Updates" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
}

test("1. server-side PII re-masking ignores tampered client maskedText and stays offline", async ({
  request,
}, testInfo) => {
  const ip = testIp(testInfo, 1);
  const rawMessage = `Need a 4-page clinic site. Budget ₹40,000. Call ${RAW_PII_PHONE} or email ${RAW_PII_EMAIL}. UPI ${RAW_PII_UPI}.`;

  // Deliberately send raw PII inside maskedText to verify the server does not trust client masking.
  const res = await request.post("/api/analyze", {
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": ip,
    },
    data: {
      text: rawMessage,
      maskedText: rawMessage,
      projectType: "website",
    },
  });

  expect(res.status()).toBe(200);
  const json = (await res.json()) as {
    mode: string;
    fallbackReason?: string;
    ledger: unknown;
  };
  expect(json.mode).toBe("deterministic_fallback");
  expect(json.fallbackReason).toBe("missing_api_key");

  const serialized = JSON.stringify(json);
  expect(serialized).not.toContain(RAW_PII_PHONE);
  expect(serialized).not.toContain("98222 11009");
  expect(serialized).not.toContain(RAW_PII_EMAIL);
  expect(serialized).not.toContain(RAW_PII_UPI);
  expect(serialized).toContain("[PHONE_");
  expect(serialized).toContain("[EMAIL_");
  expect(serialized).toContain("[UPI_");
});

test("2a. real routes return 400/413 on invalid inputs and UI handles oversized input gracefully", async ({
  page,
  request,
}, testInfo) => {
  const ip = testIp(testInfo, 2);

  // Malformed JSON -> 400
  const malformedRes = await request.post("/api/analyze", {
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": ip,
    },
    data: Buffer.from("{not-valid-json"),
  });
  expect(malformedRes.status()).toBe(400);
  const malformedJson = (await malformedRes.json()) as { error?: string };
  expect(malformedJson.error).toMatch(/invalid json/i);

  // Invalid ProjectTypeSchema -> 400
  const badTypeRes = await request.post("/api/analyze", {
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": ip,
    },
    data: {
      maskedText: "Need a 4-page bakery website.",
      projectType: "spacecraft",
    },
  });
  expect(badTypeRes.status()).toBe(400);
  const badTypeJson = (await badTypeRes.json()) as { error?: string };
  expect(badTypeJson.error).toMatch(/projectType/i);

  // Invalid ScopeLedger on /api/reconcile-reply -> 400
  const badLedgerRes = await request.post("/api/reconcile-reply", {
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": ip,
    },
    data: {
      replyText: "Budget is ₹35,000.",
      ledger: { invalid: true },
    },
  });
  expect(badLedgerRes.status()).toBe(400);
  const badLedgerJson = (await badLedgerRes.json()) as { error?: string };
  expect(badLedgerJson.error).toMatch(/ScopeLedger/i);

  // Input > 8,000 chars -> 413
  const overLimitRes = await request.post("/api/analyze", {
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": ip,
    },
    data: {
      maskedText: "a".repeat(8001),
    },
  });
  expect(overLimitRes.status()).toBe(413);
  const overLimitJson = (await overLimitRes.json()) as { error?: string };
  expect(overLimitJson.error).toMatch(/8,?000/);

  // UI gracefully prevents >8,000 char submission and shows inline guidance
  await isolateIp(page, testInfo, 3);
  await page.goto("/workspace");
  await page.getByLabel("Client message text").fill("a".repeat(8001));
  await expect(
    page.getByText(/Message exceeds the 8,000 character limit/i)
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^Audit Scope$/i })
  ).toBeDisabled();
});

test.describe.serial("2b. IP sliding rate-limit 429 handling", () => {
  test("exceeds 15 req/min bucket on isolated IP and UI displays graceful 429 error", async ({
    page,
    request,
  }, testInfo) => {
    // Unique IP isolated to this project so it cannot poison any other test or project.
    const rateIp = `10.249.${projectOctet(testInfo)}.9`;
    await page.setExtraHTTPHeaders({ "x-forwarded-for": rateIp });
    await page.goto("/workspace");

    // 1st request via UI /api/analyze (consumes 1 of 15)
    await analyzeInWorkspace(
      page,
      "Need a 3-page bakery website. Budget is ₹30,000."
    );

    // Exhaust remaining 14 requests in bucket via request fixture on the same IP
    for (let i = 0; i < 14; i++) {
      const r = await request.post("/api/analyze", {
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": rateIp,
        },
        data: { maskedText: "Need a 3-page website." },
      });
      expect(r.status()).toBe(200);
    }

    // 16th request hits real 429
    const blockedRes = await request.post("/api/analyze", {
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": rateIp,
      },
      data: { maskedText: "Need a 3-page website." },
    });
    expect(blockedRes.status()).toBe(429);
    expect(blockedRes.headers()["retry-after"]).toBeTruthy();
    const blockedJson = (await blockedRes.json()) as { error?: string };
    expect(blockedJson.error).toMatch(/too many requests/i);

    // UI on /api/analyze 429 falls back gracefully to Offline Rules (data-fallback-reason="http_429") without crashing
    const reAuditPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/analyze") && res.request().method() === "POST"
    );
    await page.getByRole("button", { name: /^Re-Audit Scope$/i }).click();
    const reAuditRes = await reAuditPromise;
    expect(reAuditRes.status()).toBe(429);
    const rateLimitedBadge = page.getByText(
      "Offline Rules — API busy, switched to instant local check"
    );
    await expect(rateLimitedBadge).toBeVisible();
    await expect(rateLimitedBadge).toHaveAttribute(
      "data-fallback-reason",
      "http_429"
    );

    // UI on /api/reconcile-reply 429 displays inline error inside ReplyLoopModal
    await page.getByRole("button", { name: /Paste Client Reply/i }).click();
    await page.getByLabel("Client reply text").fill("Budget is ₹38,000.");
    const replyPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/reconcile-reply") &&
        res.request().method() === "POST"
    );
    await page.getByRole("button", { name: "Preview Diff" }).click();
    const replyRes = await replyPromise;
    expect(replyRes.status()).toBe(429);
    await expect(
      page.getByText(/Too many requests\. Please wait before trying again\./i)
    ).toBeVisible();
  });
});

test("3. WhatsApp .txt upload shows speaker quarantine and PII pre-masking", async ({
  page,
}, testInfo) => {
  await isolateIp(page, testInfo, 4);
  await page.goto("/workspace");

  await page
    .getByLabel("Upload WhatsApp chat export text file")
    .setInputFiles(WHATSAPP_FIXTURE);

  const cleanerRegion = page.getByRole("region", {
    name: /WhatsApp Export Cleaner and Speaker Filter/i,
  });
  await expect(cleanerRegion).toBeVisible();

  const selfBtn = cleanerRegion.getByRole("button", {
    name: /You \(Filtered out\)/i,
  });
  const clientBtn = cleanerRegion.getByRole("button", {
    name: /Neha \(Client\)/i,
  });
  await expect(selfBtn).toHaveAttribute("aria-pressed", "false");
  await expect(clientBtn).toHaveAttribute("aria-pressed", "true");

  await cleanerRegion
    .getByRole("button", { name: /Clean & Filter/i })
    .click();

  const composerBox = page.getByLabel("Client message text");
  await expect(composerBox).not.toHaveValue(/90,000/);
  await expect(composerBox).toHaveValue(/42,000/);

  // Pre-AI Privacy Shield reports local masking of phone, email, UPI
  await expect(
    page.getByText(/3 PII item\(s\) masked locally \(1 phone, 1 email, 1 UPI\)/i)
  ).toBeVisible();

  await analyzeInWorkspace(page, await composerBox.inputValue());
  await page.getByRole("button", { name: /Audit details/i }).click();
  await expect(page.getByText(/3 PII item\(s\) masked locally/i).first()).toBeVisible();
});

test("4. QuoteAuditModal opens, shows findings, traps focus, closes on Escape, and returns focus to trigger", async ({
  page,
}, testInfo) => {
  await isolateIp(page, testInfo, 5);
  await page.goto("/workspace");

  await analyzeInWorkspace(
    page,
    "Need a 4-page bakery website. Budget is ₹42,000. Exclude blog and online payments."
  );

  const trigger = page.getByRole("button", { name: "Check My Quote Draft" });
  await trigger.focus();
  await trigger.click();

  const dialog = page.getByRole("dialog", { name: "Check My Quote Draft" });
  await expect(dialog).toBeVisible();

  await dialog.getByRole("button", { name: "Load Sample Risky Quote" }).click();
  await dialog.getByRole("button", { name: "Check Quote Draft" }).click();
  await expect(dialog.getByText(/Exclusion Violations/i)).toBeVisible();

  const closeBtn = dialog.getByRole("button", { name: "Close modal" });
  const checkBtn = dialog.getByRole("button", { name: "Check Quote Draft" });

  // Focus trap: Shift+Tab from first focusable wraps to last; Tab from last wraps to first
  await closeBtn.focus();
  await expect(closeBtn).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(checkBtn).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(closeBtn).toBeFocused();

  await expectNoSeriousA11yViolations(page, "QuoteAuditModal");

  // Escape closes and restores focus to trigger
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
});

test("5a. ConflictCard Keep A resolves contradiction and prevents double-apply on rapid double-click", async ({
  page,
}, testInfo) => {
  await isolateIp(page, testInfo, 6);
  await page.goto("/workspace");

  await analyzeInWorkspace(
    page,
    "Need a 4-page bakery website. Budget is ₹40,000. Exclude blog."
  );

  // Reply without an override cue triggers CONFLICT_LOCK
  await previewAndApplyReply(page, "Our budget is ₹22,000.");

  await expect(
    page.getByText(/Conflicts Requiring Resolution \(1\)/i)
  ).toBeVisible();
  await expectNoSeriousA11yViolations(page, "ConflictCard");

  const keepA = page.getByRole("button", { name: "Keep A" });
  await keepA.dblclick();

  await expect(
    page.getByText(/Conflicts Requiring Resolution/i)
  ).not.toBeVisible();
  // 1 undo for Turn 1 apply + 1 undo for Keep A = 2 (not 3 from double-click)
  await expect(page.getByRole("button", { name: "Undo (2)" })).toBeVisible();

  await page.getByRole("tab", { name: "Brief" }).click();
  await expect(page.locator("#brief-field-budget")).toHaveValue(/40,000/);
});

test("5b. ConflictCard Keep B resolves contradiction in favor of Turn 1", async ({
  page,
}, testInfo) => {
  await isolateIp(page, testInfo, 7);
  await page.goto("/workspace");

  await analyzeInWorkspace(
    page,
    "Need a 4-page bakery website. Budget is ₹40,000. Exclude blog."
  );
  await previewAndApplyReply(page, "Our budget is ₹22,000.");

  await expect(
    page.getByText(/Conflicts Requiring Resolution \(1\)/i)
  ).toBeVisible();

  await page.getByRole("button", { name: "Keep B" }).click();
  await expect(
    page.getByText(/Conflicts Requiring Resolution/i)
  ).not.toBeVisible();
  await expect(page.getByRole("button", { name: "Undo (2)" })).toBeVisible();

  await page.getByRole("tab", { name: "Brief" }).click();
  await expect(page.locator("#brief-field-budget")).toHaveValue(/22,000/);
});

test("6. Post-Sign-Off Scope-Creep Mode flags reopened exclusions without mutating locked scope", async ({
  page,
}, testInfo) => {
  await isolateIp(page, testInfo, 8);
  await page.goto("/workspace");

  await analyzeInWorkspace(
    page,
    "Need a 4-page bakery website. Budget is ₹42,000. Exclude blog and online payments."
  );

  await page.getByRole("tab", { name: "Sign-Off" }).click();
  const lockBtn = page.getByRole("button", { name: "Lock Signed-Off Scope" });
  await lockBtn.click();
  await expect(
    page.getByRole("button", { name: /Scope Locked/i })
  ).toHaveAttribute("aria-pressed", "true");

  await page
    .getByRole("button", { name: /Check Follow-Up \(Scope Creep\)/i })
    .click();

  const dialog = page.getByRole("dialog", {
    name: "Post-Sign-Off Scope-Creep Check",
  });
  await expect(dialog).toBeVisible();

  await dialog
    .getByLabel("Client reply text")
    .fill("Also please add a blog and online payments.");
  const reconcilePromise = page.waitForResponse(
    (res) =>
      res.url().includes("/api/reconcile-reply") &&
      res.request().method() === "POST"
  );
  await dialog
    .getByRole("button", { name: "Check Against Locked Scope" })
    .click();
  const res = await reconcilePromise;
  expect(res.status()).toBe(200);

  await expect(dialog.getByText(/Reopened Exclusion\(s\)/i)).toBeVisible();
  await expect(
    dialog.getByText(/Deterministic Change-Order Reply/i)
  ).toBeVisible();
  await expectNoSeriousA11yViolations(page, "ScopeCreepModal");

  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).not.toBeVisible();
  // Baseline remains locked on Turn 0
  await expect(
    page.getByRole("button", { name: /Paste Client Reply/i })
  ).toContainText("Turn 1");
});

test("7. /r client answer link round-trip from Priority Qs to second context and back promotes ledger", async ({
  browser,
  page,
}, testInfo) => {
  await isolateIp(page, testInfo, 9);
  await page.addInitScript(() => {
    const win = window as unknown as { __copiedText?: string };
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          win.__copiedText = text;
        },
      },
    });
  });

  await page.goto("/workspace");
  await analyzeInWorkspace(
    page,
    "Need a modern website for our bakery studio. Budget around ₹25,000."
  );

  await page.getByRole("tab", { name: "Priority Qs" }).click();
  await page.getByRole("button", { name: "Generate client link" }).click();

  const generatedUrl = await page.evaluate(
    () => (window as unknown as { __copiedText?: string }).__copiedText ?? ""
  );
  expect(generatedUrl).toContain("/r#");

  // Open client link in a second isolated browser context (zero shared storage)
  const clientContext = await browser.newContext({
    viewport: page.viewportSize() ?? { width: 1440, height: 900 },
  });
  const clientPage = await clientContext.newPage();
  await clientPage.goto(generatedUrl);
  await expect(
    clientPage.getByRole("heading", { name: "Quick Scope Questions" })
  ).toBeVisible();
  await expectNoSeriousA11yViolations(clientPage, "ClientAnswerPage");

  // Answer first multiple-choice option (1A) if present, else fill first textarea
  const firstOption = clientPage.getByRole("button", { name: /^1A\b/ });
  if ((await firstOption.count()) > 0) {
    await firstOption.click();
  } else {
    await clientPage.locator("textarea").first().fill("3 pages: Home, Menu, Contact.");
  }

  const replyCodePre = clientPage.locator("section pre").first();
  const replyCode = (await replyCodePre.innerText()).trim();
  expect(replyCode.length).toBeGreaterThan(0);
  await clientContext.close();

  // Paste reply code back into freelancer workspace reply loop
  await previewAndApplyReply(page, replyCode, { acceptOptionPicks: true });
  await expect(
    page.getByRole("button", { name: /Paste Client Reply/i })
  ).toContainText("Turn 2");
  await expect(page.getByText(/Answered \(Turn 1\)/i).first()).toBeVisible();
});

test("8. blocked clipboard opens ManualCopyModal with copyable text and passes axe", async ({
  page,
}, testInfo) => {
  await isolateIp(page, testInfo, 10);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: () => Promise.reject(new Error("Clipboard permission denied")),
      },
    });
  });

  await page.goto("/workspace");
  await analyzeInWorkspace(
    page,
    "Need a 4-page bakery website. Budget is ₹42,000. Exclude blog."
  );

  await page.getByRole("tab", { name: "Brief" }).click();
  await page.getByRole("button", { name: "Copy Brief" }).click();

  const manualModal = page.getByRole("dialog", { name: "Manual Copy Required" });
  await expect(manualModal).toBeVisible();
  await expect(manualModal.locator("textarea")).toHaveValue(/42,000/);
  await expectNoSeriousA11yViolations(page, "ManualCopyModal");

  await manualModal
    .getByRole("button", { name: "Close manual copy dialog" })
    .click();
  await expect(manualModal).not.toBeVisible();
});

test("9. reload persistence preserves Turn 2 ledger, manual brief edits, and updated fields with real routes", async ({
  page,
}, testInfo) => {
  await isolateIp(page, testInfo, 11);
  await page.goto("/workspace");

  await analyzeInWorkspace(
    page,
    "Need a 5-page bakery website with online ordering by 20 August 2026. Budget is ₹45,000. Exclude blog."
  );

  await page.getByRole("tab", { name: "Brief" }).click();
  const contentNote = "Client will provide bakery photos and menu PDF.";
  const contentField = page.locator("#brief-field-content");
  await contentField.fill(contentNote);
  await contentField.blur();
  await expect(page.getByText("Added by you").first()).toBeVisible();

  await previewAndApplyReply(
    page,
    "Actually budget is ₹58,000 and launch by 30 August 2026."
  );
  await expect(
    page.getByRole("button", { name: /Paste Client Reply/i })
  ).toContainText("Turn 2");

  await page.reload();
  await expect(
    page.getByRole("button", { name: /Paste Client Reply/i })
  ).toContainText("Turn 2");

  await page.getByRole("tab", { name: "Brief" }).click();
  await expect(page.locator("#brief-field-content")).toHaveValue(contentNote);
  await expect(page.locator("#brief-field-budget")).toHaveValue(/58,000/);
});

test("10. Audit declutter: <=4 expanded panels on clean input, high-risk expands Risk Radar, banners toggle aria-expanded", async ({
  page,
}, testInfo) => {
  await isolateIp(page, testInfo, 12);
  await page.goto("/workspace");

  // Clean input with zero high-severity risks and zero conflicts
  await analyzeInWorkspace(
    page,
    "Need a 5-page bakery website with order inquiry form by 20 August 2026. Budget is ₹45,000. Exclude blog. Include 2 rounds of revisions. Client will send photos by 1 August 2026."
  );

  await page.getByRole("button", { name: /Audit details/i }).click();

  const riskBanner = page.getByTestId("banner-risk-radar");
  const tensionBanner = page.getByTestId("banner-tension");
  const coverageBanner = page.getByTestId("banner-coverage");

  await expect(riskBanner).toHaveAttribute("aria-expanded", "false");
  await expect(tensionBanner).toHaveAttribute("aria-expanded", "false");
  await expect(coverageBanner).toHaveAttribute("aria-expanded", "false");
  await expect(
    page.getByText(/Conflicts Requiring Resolution/i)
  ).not.toBeVisible();

  // Toggle all 3 banners
  await riskBanner.click();
  await expect(riskBanner).toHaveAttribute("aria-expanded", "true");
  await riskBanner.click();
  await expect(riskBanner).toHaveAttribute("aria-expanded", "false");

  await tensionBanner.click();
  await expect(tensionBanner).toHaveAttribute("aria-expanded", "true");
  await tensionBanner.click();
  await expect(tensionBanner).toHaveAttribute("aria-expanded", "false");

  await coverageBanner.click();
  await expect(coverageBanner).toHaveAttribute("aria-expanded", "true");
  await coverageBanner.click();
  await expect(coverageBanner).toHaveAttribute("aria-expanded", "false");

  // High-severity risk input expands Risk Radar by default
  await analyzeInWorkspace(
    page,
    "Need an e-commerce website with unlimited revisions and payment gateway for ₹5,000, ASAP tomorrow."
  );
  await expect(riskBanner).toHaveAttribute("aria-expanded", "true");
});

test("11. axe-core passes on every workspace tab and ReplyLoopModal in light and dark themes", async ({
  page,
}, testInfo) => {
  test.setTimeout(60_000);
  await isolateIp(page, testInfo, 13);
  await page.goto("/workspace");
  await expectNoSeriousA11yViolations(page, "Workspace initial");

  await analyzeInWorkspace(
    page,
    "Need a 4-page clinic website with appointment booking by 20 August 2026. Budget is ₹35,000. Exclude blog."
  );

  // Audit tab
  await expectNoSeriousA11yViolations(page, "Audit tab");

  // Brief tab
  await page.getByRole("tab", { name: "Brief" }).click();
  await expect(page.locator("#brief-field-budget")).toBeVisible();
  await expectNoSeriousA11yViolations(page, "Brief tab");

  // Checklist tab
  await page.getByRole("tab", { name: "Checklist" }).click();
  await expect(page.getByText(/Deliverables \(/i)).toBeVisible();
  await expectNoSeriousA11yViolations(page, "Checklist tab");

  // Priority Qs tab
  await page.getByRole("tab", { name: "Priority Qs" }).click();
  await expect(page.getByText(/Top Priority Questions/i)).toBeVisible();
  await expectNoSeriousA11yViolations(page, "Priority Qs tab");

  // Sign-Off tab
  await page.getByRole("tab", { name: "Sign-Off" }).click();
  await expect(
    page.getByRole("heading", { name: /Deterministic Default-Free Sign-Off/i })
  ).toBeVisible();
  await expectNoSeriousA11yViolations(page, "Sign-Off tab");

  // ReplyLoopModal (input + diff preview)
  await page.getByRole("button", { name: /Paste Client Reply/i }).click();
  const replyDialog = page.getByRole("dialog");
  await expect(replyDialog).toBeVisible();
  await expectNoSeriousA11yViolations(page, "ReplyLoopModal input");

  await page
    .getByLabel("Client reply text")
    .fill("Actually budget is ₹48,000 and launch by 30 August 2026.");
  const reconcilePromise = page.waitForResponse(
    (res) =>
      res.url().includes("/api/reconcile-reply") &&
      res.request().method() === "POST"
  );
  await page.getByRole("button", { name: "Preview Diff" }).click();
  expect((await reconcilePromise).status()).toBe(200);
  await expect(page.getByRole("button", { name: "Apply Updates" })).toBeVisible();
  await expectNoSeriousA11yViolations(page, "ReplyLoopModal preview");
});
