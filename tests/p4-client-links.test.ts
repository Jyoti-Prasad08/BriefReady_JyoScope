import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildBrief } from "../src/lib/core/briefBuilder";
import {
  decodeClientLinkFragment,
  encodeClientLinkPayload,
  formatClientReplyCode,
  MAX_CLIENT_LINK_FRAGMENT_CHARS,
} from "../src/lib/core/clientLink";
import { applyOptionPick, parseOptionReply } from "../src/lib/core/optionReply";
import { t } from "../src/lib/core/i18n";
import { analyzeDeterministic } from "../src/lib/core/trackA";
import type { DraftQuestion } from "../src/lib/schemas";

const ROOT = path.resolve(__dirname, "..");

describe("P4 — Client answer links & option reply round-trip", () => {
  it("1. encodes open P0/P1 questions compactly in base64url (< 2KB) and excludes answered and P2 questions", () => {
    const raw =
      "Need a modern website quickly. Budget around ₹25k. Want testimonials and FAQ.";
    const { ledger } = analyzeDeterministic(raw, { projectType: "design" });
    const { draft } = buildBrief(ledger);

    // Ensure mix of answered, P0/P1, and P2
    const questions: DraftQuestion[] = [
      ...draft.questions.map((q, idx) =>
        idx === 0 ? { ...q, answered: true, answered_in_turn: 1 } : q
      ),
      {
        id: "q_features_p2",
        decision: "features", // P2 for design projectType
        question: "Which specific features must be working in this first version?",
        vague_quote: null,
        answered: false,
        answered_in_turn: null,
      },
    ];

    const encoded = encodeClientLinkPayload(questions, "design");
    expect(encoded.fragment.length).toBeGreaterThan(0);
    expect(encoded.fragment.length).toBeLessThanOrEqual(
      MAX_CLIENT_LINK_FRAGMENT_CHARS
    );
    expect(encoded.fragment).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(encoded.truncated).toBe(false);

    const decoded = decodeClientLinkFragment(`#${encoded.fragment}`);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;

    // Answered question #1 and P2 features question must NOT be encoded
    expect(decoded.payload.q.some((item) => item.n === 1)).toBe(false);
    expect(
      decoded.payload.q.some((item) => item.t.includes("specific features"))
    ).toBe(false);
    expect(decoded.payload.q.every((item) => item.p === "P0" || item.p === "P1")).toBe(
      true
    );

    // Ensure no rawSource or secret fields leaked
    const rawJson = JSON.stringify(decoded.payload);
    expect(rawJson).not.toContain("testimonials");
    expect(rawJson).not.toContain("API_KEY");
  });

  it("2. round-trips encode -> answer -> reply code -> parseOptionReply -> applyOptionPick", () => {
    const raw = "Need a modern website quickly. Budget around ₹25k.";
    const { ledger } = analyzeDeterministic(raw, { projectType: "website" });
    const { draft } = buildBrief(ledger);

    const encoded = encodeClientLinkPayload(draft.questions, "website");
    expect(encoded.includedCount).toBeGreaterThanOrEqual(3);

    const decoded = decodeClientLinkFragment(encoded.fragment);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;

    const optionQuestions = decoded.payload.q.filter(
      (item) => item.o && item.o.length > 0
    );
    expect(optionQuestions.length).toBeGreaterThanOrEqual(2);

    const answers: Record<number, { letter?: "A" | "B" | "C" | "D"; text?: string }> = {
      [optionQuestions[0].n]: { letter: "B" },
      [optionQuestions[1].n]: { letter: "A" },
    };

    const replyCode = formatClientReplyCode(decoded.payload.q, answers);
    expect(replyCode).toBe(
      `${optionQuestions[0].n}B, ${optionQuestions[1].n}A`
    );

    const picks = parseOptionReply(replyCode, draft.questions);
    expect(picks).toHaveLength(2);
    expect(picks[0]).toMatchObject({
      questionNumber: optionQuestions[0].n,
      questionId: draft.questions[optionQuestions[0].n - 1].id,
      letter: "B",
      other: false,
    });
    expect(picks[1]).toMatchObject({
      questionNumber: optionQuestions[1].n,
      questionId: draft.questions[optionQuestions[1].n - 1].id,
      letter: "A",
      other: false,
    });

    const updatedFields = applyOptionPick(
      draft.fields,
      picks[0],
      draft.questions
    );
    expect(updatedFields[picks[0].decision]?.status).toBe("Confirmed");
    expect(updatedFields[picks[0].decision]?.edited).toBe(true);
    expect(updatedFields[picks[0].decision]?.value).toContain(
      `client picked option ${picks[0].letter}`
    );
  });

  it("3. preserves 1-based indices when earlier questions are answered and handles D + free-text answers safely", () => {
    const raw = "Need a modern website quickly. Budget around ₹25k.";
    const { ledger } = analyzeDeterministic(raw, { projectType: "website" });
    const { draft } = buildBrief(ledger);

    // Mark first question answered so encoded items start at n=2
    const questions = draft.questions.map((q, idx) =>
      idx === 0 ? { ...q, answered: true } : q
    );
    const encoded = encodeClientLinkPayload(questions, "website");
    const decoded = decodeClientLinkFragment(encoded.fragment);
    expect(decoded.ok).toBe(true);
    if (!decoded.ok) return;

    const firstEncodedOpt = decoded.payload.q.find((q) => q.o && q.o.length > 0)!;
    expect(firstEncodedOpt.n).toBeGreaterThanOrEqual(2);

    const freeTextQ = decoded.payload.q.find((q) => !q.o || q.o.length === 0);
    const answers: Record<number, { letter?: "A" | "B" | "C" | "D"; text?: string }> = {
      [firstEncodedOpt.n]: { letter: "D", text: "Need 10 days after copy" },
      ...(freeTextQ
        ? { [freeTextQ.n]: { text: "A 5-page marketing website" } }
        : {}),
    };

    const replyCode = formatClientReplyCode(decoded.payload.q, answers);
    const picks = parseOptionReply(replyCode, questions);

    // Must match the exact non-answered question at index n-1, and not misparse free text starting with "A "
    expect(picks).toHaveLength(1);
    expect(picks[0]).toMatchObject({
      questionNumber: firstEncodedOpt.n,
      questionId: questions[firstEncodedOpt.n - 1].id,
      letter: "D",
      other: true,
    });
  });

  it("4. truncates and warns when encoded payload would exceed ~2KB", () => {
    const longQuestions: DraftQuestion[] = Array.from({ length: 8 }, (_, idx) => ({
      id: `q_${idx}`,
      decision: idx % 2 === 0 ? "deliverable" : "budget",
      question: `Question ${idx + 1}: ${"Please confirm exact scope details ".repeat(14)}`,
      vague_quote: null,
      answered: false,
      answered_in_turn: null,
    }));

    const encoded = encodeClientLinkPayload(longQuestions, "website");
    expect(encoded.fragment.length).toBeLessThanOrEqual(
      MAX_CLIENT_LINK_FRAGMENT_CHARS
    );
    expect(encoded.truncated).toBe(true);
    expect(encoded.warning).toBeTruthy();
    expect(encoded.includedCount).toBeLessThan(encoded.totalEligibleCount);

    const decoded = decodeClientLinkFragment(encoded.fragment);
    expect(decoded.ok).toBe(true);
  });

  it("5. rejects corrupt or empty URL fragments cleanly", () => {
    expect(decodeClientLinkFragment("").ok).toBe(false);
    expect(decodeClientLinkFragment("#not-valid-base64!!!").ok).toBe(false);
    expect(decodeClientLinkFragment("#e30").ok).toBe(false); // "{}" missing v:1 and q
  });

  it("6. includes /r client answer page and workspace Generate client link action", () => {
    const rPage = readFileSync(path.join(ROOT, "src/app/r/page.tsx"), "utf8");
    expect(rPage).toContain('t(locale, "rCopyReplyCode")');
    expect(t("en", "rCopyReplyCode")).toBe("Copy reply code");
    expect(rPage).toContain("decodeClientLinkFragment");
    expect(rPage).toContain("formatClientReplyCode");

    const questionsPanel = readFileSync(
      path.join(ROOT, "src/components/QuestionsPanel.tsx"),
      "utf8"
    );
    expect(questionsPanel).toContain("Generate client link");
  });
});
