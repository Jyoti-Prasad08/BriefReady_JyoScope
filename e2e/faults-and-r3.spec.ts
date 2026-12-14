import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { encodeClientLinkPayload } from "../src/lib/core/clientLink";
import { assertSafetyInvariants } from "../src/lib/core/invariants";
import type { DraftQuestion, ScopeLedger, UserDraft } from "../src/lib/schemas";

const SAMPLE_BRIEF =
  "Need a 5-page pottery studio website with inquiry form. Budget is ₹45,000. Exclude online blog.";

interface AnalyzeResponseBody {
  mode: "hybrid_verified" | "deterministic_fallback";
  fallbackReason?: string;
  ledger: ScopeLedger;
  draft: UserDraft;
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

function assertValidLedgerZeroUnverified(body: AnalyzeResponseBody) {
  expect(body.ledger).toBeTruthy();
  expect(Array.isArray(body.ledger.requirements)).toBe(true);
  assertSafetyInvariants(body.ledger, body.draft);

  const source = body.ledger.turns[0]?.masked_source ?? "";
  for (const req of body.ledger.requirements) {
    if (req.final_status === "Confirmed" || req.final_status === "Excluded") {
      expect(req.span).not.toBeNull();
      if (req.span) {
        expect(source.slice(req.span.startChar, req.span.endChar)).toBe(
          req.evidence_quote
        );
      }
    }
  }
}

test.describe("Server fault injection & Round-3 E2E (unmocked)", () => {
  test("(a) /api/analyze degrades cleanly on 429, 503, timeout, malformed_twice", async ({
    request,
  }, testInfo) => {
    test.setTimeout(60_000);
    const faults: Array<{
      header: "429" | "503" | "timeout" | "malformed_twice";
      expectedReason: string;
    }> = [
      { header: "429", expectedReason: "rate_limited_429" },
      { header: "503", expectedReason: "unavailable_503" },
      { header: "timeout", expectedReason: "timeout" },
      { header: "malformed_twice", expectedReason: "invalid_json_or_zod" },
    ];

    for (let i = 0; i < faults.length; i++) {
      const { header, expectedReason } = faults[i];
      const ipOctet = testInfo.workerIndex * 10 + i + 1;
      const res = await request.post("/api/analyze", {
        headers: {
          "x-e2e-gemini-fault": header,
          "x-forwarded-for": `10.10.${ipOctet}.1`,
        },
        data: { text: SAMPLE_BRIEF },
      });
      expect(res.status()).toBe(200);
      const json = (await res.json()) as AnalyzeResponseBody;
      expect(json.mode).toBe("deterministic_fallback");
      expect(json.fallbackReason).toBe(expectedReason);
      assertValidLedgerZeroUnverified(json);
    }
  });

  test("(b) /api/analyze recovers after 1 Zod/JSON retry on malformed_then_ok", async ({
    request,
  }, testInfo) => {
    const res = await request.post("/api/analyze", {
      headers: {
        "x-e2e-gemini-fault": "malformed_then_ok",
        "x-forwarded-for": `10.20.${testInfo.workerIndex + 1}.1`,
      },
      data: { text: SAMPLE_BRIEF },
    });
    expect(res.status()).toBe(200);
    const json = (await res.json()) as AnalyzeResponseBody;
    expect(json.mode).toBe("hybrid_verified");
    assertValidLedgerZeroUnverified(json);
  });

  test("(c) optional live Gemini /api/analyze smoke check", async ({
    request,
  }, testInfo) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
    test.skip(!apiKey, "GEMINI_API_KEY is not set; skipping live Gemini smoke check");

    const res = await request.post("/api/analyze", {
      headers: {
        "x-forwarded-for": `10.30.${testInfo.workerIndex + 1}.1`,
      },
      data: { text: SAMPLE_BRIEF },
    });
    expect(res.status()).toBe(200);
    const json = (await res.json()) as AnalyzeResponseBody;
    assertValidLedgerZeroUnverified(json);
  });

  test("(d) ErrorBoundary catches ?__e2e_crash=1, passes axe, and wipes & reloads cleanly", async ({
    page,
  }) => {
    await page.goto("/workspace?__e2e_crash=1");
    await expect(
      page.getByRole("heading", { name: "Workspace encountered an error" })
    ).toBeVisible();
    await expect(
      page.getByText("Simulated E2E workspace render crash")
    ).toBeVisible();

    await expectNoSeriousA11yViolations(page);

    await page
      .getByRole("button", { name: "Clear Saved Data & Reload" })
      .click();
    await expect(page.getByLabel("Client message text")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Workspace encountered an error" })
    ).toHaveCount(0);
  });

  test("(e) Multi-Brief drawer, EN->HI AuditTabs, Milestone split, and /r# -> #reply= auto-open", async ({
    page,
  }) => {
    await page.goto("/workspace");

    // Analyze a real brief via the real Next.js API route
    await page.getByLabel("Client message text").fill(SAMPLE_BRIEF);
    await page.getByRole("button", { name: /^Audit Scope$/i }).click();
    await page.getByRole("button", { name: "Send Masked Text to AI" }).click();
    await expect(page.getByRole("tab", { name: "Priority Qs" })).toBeVisible();
    await expect(page.getByText(/Offline Rules|Hybrid Verified/)).toBeVisible();

    // 1. EN -> HI locale switch in AuditTabs
    await page.getByRole("button", { name: "हिंदी/Hinglish" }).click();
    await expect(page.getByRole("tab", { name: "Zaroori Sawal" })).toBeVisible();
    await expect(page.getByText(/Scope Taiyari:/)).toBeVisible();
    await page.getByRole("button", { name: "EN", exact: true }).click();
    await expect(page.getByRole("tab", { name: "Priority Qs" })).toBeVisible();

    // 2. Milestone split preview in Sign-Off tab
    await page.getByRole("tab", { name: "Sign-Off" }).click();
    const signOffPanel = page.getByRole("tabpanel", { name: "Scope Sign-Off" });
    await expect(signOffPanel).toContainText(/milestone/i);

    // 3. Multi-Brief drawer create & switch
    await page.getByRole("button", { name: /^Briefs \(1\)$/ }).click();
    const briefsDialog = page.getByRole("dialog", { name: "Saved briefs" });
    await expect(briefsDialog).toBeVisible();
    await briefsDialog.getByRole("button", { name: "New Brief" }).click();
    await expect(page.getByRole("button", { name: /^Briefs \(2\)$/ })).toBeVisible();
    await expect(page.getByLabel("Client message text")).toHaveValue("");

    await briefsDialog.getByRole("button", { name: "Switch" }).first().click();
    await expect(page.getByLabel("Client message text")).toHaveValue(
      SAMPLE_BRIEF
    );
    await briefsDialog.getByRole("button", { name: "Close" }).click();

    // 4. /r# -> Return Answers to Workspace (#reply=) auto-opening ReplyLoopModal
    const questions: DraftQuestion[] = [
      {
        id: "q_deadline",
        decision: "deadline",
        question: "What is your target launch date?",
        vague_quote: null,
        options: [
          { letter: "A", text: "Launch within 3 weeks" },
          { letter: "B", text: "Launch next month" },
          { letter: "D", text: "Other" },
        ],
        answered: false,
        answered_in_turn: null,
      },
    ];
    const encoded = encodeClientLinkPayload(questions, "website", 1800, "en");
    await page.goto(`/r#${encoded.fragment}`);
    await expect(
      page.getByRole("heading", { name: "Quick Scope Questions" })
    ).toBeVisible();
    await page.getByText("Launch within 3 weeks").click();
    await page
      .getByRole("link", { name: "Return Answers to Workspace" })
      .click();

    await page.waitForURL(/\/workspace/);
    await expect(
      page.getByRole("button", { name: "Preview Diff" })
    ).toBeVisible();
    await expect(page.getByLabel("Client reply text")).not.toHaveValue("");
  });

  test("(f) two-context encrypted /api/relay round-trip: encrypt in B -> POST -> GET in A -> decrypt -> ReplyLoopModal diff apply", async ({
    browser,
    page,
  }) => {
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
    await page
      .getByLabel("Client message text")
      .fill("Need a modern website for our studio. Budget around ₹25,000.");
    await page.getByRole("button", { name: /^Audit Scope$/i }).click();
    await page.getByRole("button", { name: "Send Masked Text to AI" }).click();
    await expect(page.getByRole("tab", { name: "Priority Qs" })).toBeVisible();

    await page.getByRole("tab", { name: "Priority Qs" }).click();
    await expect(
      page.getByText("Encrypted Cross-Device Relay Active")
    ).toBeVisible();
    await page.getByRole("button", { name: "Generate client link" }).click();

    const generatedUrl = await page.evaluate(
      () => (window as unknown as { __copiedText?: string }).__copiedText ?? ""
    );
    expect(generatedUrl).toContain("/r#");

    // Context B: Client opens link, answers, and sends encrypted ciphertext via POST /api/relay
    const clientContext = await browser.newContext({
      viewport: page.viewportSize() ?? { width: 1280, height: 800 },
    });
    const clientPage = await clientContext.newPage();
    await clientPage.goto(generatedUrl);
    await expect(
      clientPage.getByRole("heading", { name: "Quick Scope Questions" })
    ).toBeVisible();

    const firstOption = clientPage.getByRole("button", { name: /^1A\b/ });
    if ((await firstOption.count()) > 0) {
      await firstOption.click();
    } else {
      await clientPage
        .locator("textarea")
        .first()
        .fill("Target launch is 25 October 2026.");
    }

    const postPromise = clientPage.waitForResponse(
      (res) =>
        res.url().includes("/api/relay") && res.request().method() === "POST"
    );
    await clientPage
      .getByRole("button", { name: "Send Encrypted Answers" })
      .click();
    const postRes = await postPromise;
    expect(postRes.status()).toBe(200);
    await expect(
      clientPage.getByText(
        "Answers encrypted & sent to your freelancer's workspace"
      )
    ).toBeVisible();
    await clientContext.close();

    // Context A: Freelancer opens ReplyLoopModal -> GET /api/relay -> decrypts -> Preview Diff -> Apply Updates
    const getPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/relay?id=") && res.request().method() === "GET"
    );
    await page.getByRole("button", { name: /Paste Client Reply/i }).click();
    const getRes = await getPromise;
    expect(getRes.status()).toBe(200);

    await expect(
      page.getByText(/Encrypted client reply decrypted/i)
    ).toBeVisible();
    await expect(page.getByLabel("Client reply text")).not.toHaveValue("");

    await page.getByRole("button", { name: "Preview Diff" }).click();
    await expect(page.getByRole("button", { name: "Apply Updates" })).toBeVisible();
    const acceptButtons = page.getByRole("button", { name: /^Accept$/ });
    while ((await acceptButtons.count()) > 0) {
      await acceptButtons.first().click();
    }
    await page.getByRole("button", { name: "Apply Updates" }).click();
    await expect(
      page.getByRole("button", { name: /Paste Client Reply/i })
    ).toContainText("Turn 2");
  });

  test("(g) workflowMode end-to-end: 'make it pop, you know what I mean' in revision_feedback produces A/B/C/D options and omits budget/hosting", async ({
    page,
  }) => {
    await page.goto("/workspace");

    const input = page.getByLabel("Client message text");
    await input.fill("make it pop, you know what I mean");

    const switchBtn = page.getByRole("button", {
      name: /Switch to Revision Feedback/i,
    });
    await expect(switchBtn).toBeVisible();
    await switchBtn.click();

    await expect(
      page.getByRole("button", { name: "Revision Feedback", exact: true })
    ).toHaveAttribute("aria-pressed", "true");

    const reqPromise = page.waitForRequest(
      (req) =>
        req.url().includes("/api/analyze") && req.method() === "POST"
    );
    await page.getByRole("button", { name: /^Audit Scope$/i }).click();
    await page.getByRole("button", { name: "Send Masked Text to AI" }).click();
    const analyzeReq = await reqPromise;
    const sentBody = analyzeReq.postDataJSON() as { workflowMode?: string };
    expect(sentBody.workflowMode).toBe("revision_feedback");

    await expect(page.getByRole("tab", { name: "Priority Qs" })).toBeVisible();
    await page.getByRole("tab", { name: "Priority Qs" }).click();

    const questionsPanel = page.getByRole("tabpanel", {
      name: "Priority Questions",
    });
    await expect(questionsPanel).toContainText(
      /Stronger contrast & bolder typography/i
    );
    await expect(questionsPanel).toContainText(/2A\.\s+Stronger contrast/i);
    await expect(questionsPanel).toContainText(/2B\.\s+Clearer headline/i);
    await expect(questionsPanel).toContainText(/2C\.\s+Subtle hover/i);
    await expect(questionsPanel).toContainText(/2D\.\s+Share 1-2 reference/i);
    await expect(questionsPanel).not.toContainText(/\bBudget\b/);
    await expect(questionsPanel).not.toContainText(/\bHosting\b/i);
  });

  test("(h) fallback plain-language messages & actions: 429 countdown, >8000 trim, and offline keep Track A visible", async ({
    page,
  }) => {
    await page.goto("/workspace");

    // 1. Over-8000 char guard shows live counter + trim action
    const overText =
      "Need a 4-page bakery website. Budget is ₹35,000. " + "x".repeat(8010);
    const input = page.getByLabel("Client message text");
    await input.fill(overText);
    await expect(page.getByText(/over limit/i)).toBeVisible();
    const trimBtn = page.getByRole("button", {
      name: "Trim to first 8,000 chars",
    });
    await expect(trimBtn).toBeVisible();
    await trimBtn.click();
    await expect(page.getByRole("button", { name: /^Audit Scope$/i })).toBeEnabled();

    // 2. HTTP 429 with Retry-After shows countdown & keeps instant Track A visible
    let analyzeCalls = 0;
    await page.route("**/api/analyze", async (route) => {
      analyzeCalls += 1;
      if (analyzeCalls === 1) {
        await route.fulfill({
          status: 429,
          headers: { "Retry-After": "2" },
          contentType: "application/json",
          body: JSON.stringify({ error: "Too many requests." }),
        });
        return;
      }
      await route.continue();
    });

    await input.fill("Need a 4-page bakery website. Budget is ₹35,000.");
    await page.getByRole("button", { name: /^Audit Scope$/i }).click();
    await page.getByRole("button", { name: "Send Masked Text to AI" }).click();

    await expect(
      page.getByText(/AI rate limit reached — instant local rule check is active/i)
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Retry AI check \(\d+s\)/i })
    ).toBeVisible();
    // Instant Track A result remains visible
    await expect(page.getByRole("tab", { name: "Audit" })).toBeVisible();

    const retryBtn = page.getByRole("button", {
      name: "Retry AI check",
      exact: true,
    });
    await expect(retryBtn).toBeEnabled({ timeout: 5000 });
    await retryBtn.click();
    await expect(page.getByText(/Offline Rules|Hybrid Verified/)).toBeVisible();
    await page.unroute("**/api/analyze");
  });
});
