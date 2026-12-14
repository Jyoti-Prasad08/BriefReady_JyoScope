import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockGenerateContent } = vi.hoisted(() => ({
  mockGenerateContent: vi.fn(),
}));

vi.mock("@google/genai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@google/genai")>();
  return {
    ...actual,
    GoogleGenAI: class {
      models = {
        generateContent: mockGenerateContent,
      };
    },
  };
});

import { POST as intakeAudioPost } from "@/app/api/intake-audio/route";
import { POST as intakeImagePost } from "@/app/api/intake-image/route";
import {
  maskWithOffsetMap,
  parseNamesToHide,
  projectMaskedSpanToRaw,
} from "@/lib/core/privacy";
import { matchAudioAnchor, matchImageAnchor } from "@/lib/mediaAnchors";
import {
  extractClientIp,
  resetDefaultRateLimiter,
} from "@/lib/security/guard";
import {
  BRIEF_INDEX_STORAGE_KEY,
  createEmptyWorkspaceDraft,
  loadBriefIndex,
  PRIVACY_PREFS_STORAGE_KEY,
  saveBriefIndex,
  savePrivacyPrefs,
  type StorageLike,
} from "@/lib/storage/drafts";

const ROOT = path.resolve(__dirname, "..");

function createMemoryStorage(): StorageLike {
  const store = new Map<string, string>();
  return {
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
    removeItem(key: string) {
      store.delete(key);
    },
  };
}

describe("Phase 3 — Privacy & Security", () => {
  const originalGeminiKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    resetDefaultRateLimiter();
    mockGenerateContent.mockReset();
  });

  afterEach(() => {
    if (originalGeminiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalGeminiKey;
    }
  });

  it("Item 10: auto-clears expired localStorage briefs after N days and keeps Clear Saved Data + Don't save toggle in Workspace", () => {
    const storage = createMemoryStorage();
    const eightDaysAgo = new Date(Date.now() - 8 * 86_400_000).toISOString();
    savePrivacyPrefs({ autoClearDays: 7 }, storage);
    saveBriefIndex(
      {
        version: 3,
        activeId: "old_1",
        briefs: [
          {
            id: "old_1",
            title: "Old Secret Client",
            updatedAt: eightDaysAgo,
            snapshot: {
              ...createEmptyWorkspaceDraft(),
              savedAt: eightDaysAgo,
              rawText: "Confidential client brief text",
            },
          },
        ],
      },
      storage
    );

    expect(storage.getItem(BRIEF_INDEX_STORAGE_KEY)).not.toBeNull();
    expect(storage.getItem(PRIVACY_PREFS_STORAGE_KEY)).not.toBeNull();

    const loaded = loadBriefIndex(storage);
    expect(loaded.expiredPurged).toBe(true);
    expect(loaded.index.briefs).toHaveLength(1);
    expect(loaded.index.briefs[0].snapshot.rawText).toBe("");

    const workspaceSrc = readFileSync(
      path.join(ROOT, "src/components/Workspace.tsx"),
      "utf8"
    );
    const composerSrc = readFileSync(
      path.join(ROOT, "src/components/InputComposer.tsx"),
      "utf8"
    );
    expect(composerSrc).toContain("Don&apos;t save my messages on this device");
    expect(workspaceSrc).toContain("handleToggleDontSaveOnDevice");
    expect(workspaceSrc).toContain("clearSavedData");
  });

  it("Item 11: maskWithOffsetMap masks namesToHide without breaking emails and projects spans accurately; AI preview modal & disclosure wired", () => {
    const names = parseNamesToHide("Rohan, Meera Gupta");
    expect(names).toEqual(["Rohan", "Meera Gupta"]);

    const raw =
      "Hi, I am Rohan. Email rohan@clinic.in or ask Meera Gupta for a 5-page clinic site by 20 May.";
    const mask = maskWithOffsetMap(raw, { namesToHide: names });

    expect(mask.maskedText).toContain("[NAME_1]");
    expect(mask.maskedText).toContain("[EMAIL_1]");
    expect(mask.maskedText).toContain("[NAME_2]");
    expect(mask.maskedText).not.toContain("Meera Gupta");
    expect(mask.maskedText).not.toContain("rohan@clinic.in");
    expect(mask.counts.NAME).toBe(2);
    expect(mask.counts.EMAIL).toBe(1);

    const quote = "5-page clinic site by 20 May";
    const mStart = mask.maskedText.indexOf(quote);
    expect(mStart).toBeGreaterThan(-1);
    const proj = projectMaskedSpanToRaw(
      mask.segments,
      mStart,
      mStart + quote.length
    );
    expect(raw.slice(proj.startChar, proj.endChar)).toBe(quote);

    const workspaceSrc = readFileSync(
      path.join(ROOT, "src/components/Workspace.tsx"),
      "utf8"
    );
    const composerSrc = readFileSync(
      path.join(ROOT, "src/components/InputComposer.tsx"),
      "utf8"
    );
    expect(workspaceSrc).toContain("What will be sent to the AI");
    expect(composerSrc).toMatch(/names to hide/i);
    expect(composerSrc).toMatch(/names and.*addresses are NOT/i);
  });

  it("Item 12: /api/intake-audio returns segment timestamps and /api/intake-image returns bounding boxes when supported, degrading cleanly without fake positions", async () => {
    process.env.GEMINI_API_KEY = "test-key";

    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        text: "Need a 5-page clinic site. Budget is ₹30,000.",
        segments: [
          { text: "Need a 5-page clinic site.", startSec: 0.4, endSec: 2.8 },
          { text: "Budget is ₹30,000.", startSec: 3.1, endSec: 5.2 },
        ],
      }),
    });

    const audioForm = new FormData();
    audioForm.append(
      "file",
      new File([new Uint8Array([79, 103, 103, 83])], "note.ogg", {
        type: "audio/ogg",
      })
    );
    const audioRes = await intakeAudioPost(
      new Request("http://localhost/api/intake-audio", {
        method: "POST",
        headers: { "x-real-ip": "203.0.113.50" },
        body: audioForm,
      })
    );
    const audioJson = (await audioRes.json()) as {
      ok: boolean;
      text: string;
      segments: Array<{ text: string; startSec: number; endSec: number }>;
    };
    expect(audioJson.ok).toBe(true);
    expect(audioJson.segments).toHaveLength(2);
    expect(matchAudioAnchor("₹30,000", audioJson.segments)?.startSec).toBe(3.1);
    expect(matchAudioAnchor("unrelated phrase", audioJson.segments)).toBeNull();

    // Degrades cleanly with no fake timestamps on plain text response
    mockGenerateContent.mockResolvedValueOnce({
      text: "Plain audio transcript without JSON.",
    });
    const plainForm = new FormData();
    plainForm.append(
      "file",
      new File([new Uint8Array([79, 103, 103, 83])], "plain.ogg", {
        type: "audio/ogg",
      })
    );
    const plainAudioRes = await intakeAudioPost(
      new Request("http://localhost/api/intake-audio", {
        method: "POST",
        headers: { "x-real-ip": "203.0.113.51" },
        body: plainForm,
      })
    );
    const plainAudioJson = (await plainAudioRes.json()) as {
      ok: boolean;
      text: string;
      segments: unknown[];
    };
    expect(plainAudioJson.ok).toBe(true);
    expect(plainAudioJson.text).toBe("Plain audio transcript without JSON.");
    expect(plainAudioJson.segments).toEqual([]);

    // Image OCR with bounding boxes
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        text: "Budget ₹40,000 fixed",
        regions: [
          {
            text: "Budget ₹40,000 fixed",
            box: { ymin: 120, xmin: 80, ymax: 210, xmax: 620 },
          },
        ],
      }),
    });
    const imgRes = await intakeImagePost(
      new Request("http://localhost/api/intake-image", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-real-ip": "203.0.113.52",
        },
        body: JSON.stringify({
          imageBase64: "AQIDBA==",
          mimeType: "image/png",
        }),
      })
    );
    const imgJson = (await imgRes.json()) as {
      ok: boolean;
      text: string;
      regions: Array<{
        text: string;
        box: { ymin: number; xmin: number; ymax: number; xmax: number };
      }>;
    };
    expect(imgJson.ok).toBe(true);
    expect(imgJson.regions).toHaveLength(1);
    expect(matchImageAnchor("₹40,000", imgJson.regions)?.box.ymin).toBe(120);
    expect(matchImageAnchor("missing", imgJson.regions)).toBeNull();
  });

  it("Item 13: extractClientIp prefers platform IP headers over spoofable x-forwarded-for leftmost value, and CSP is tightened without breaking external theme-init.js", () => {
    const vercelReq = new Request("http://localhost/api/analyze", {
      headers: {
        "x-forwarded-for": "1.2.3.4, 5.6.7.8",
        "x-vercel-forwarded-for": "198.51.100.77",
      },
    });
    expect(extractClientIp(vercelReq)).toBe("198.51.100.77");

    const xRealReq = new Request("http://localhost/api/analyze", {
      headers: {
        "x-forwarded-for": "1.2.3.4, 203.0.113.88",
        "x-real-ip": "203.0.113.88",
      },
    });
    expect(extractClientIp(xRealReq)).toBe("203.0.113.88");

    const multiXffReq = new Request("http://localhost/api/analyze", {
      headers: {
        "x-forwarded-for": "1.2.3.4, 203.0.113.99",
      },
    });
    expect(extractClientIp(multiXffReq)).toBe("203.0.113.99");

    const guardSrc = readFileSync(
      path.join(ROOT, "src/lib/security/guard.ts"),
      "utf8"
    );
    expect(guardSrc).toMatch(/per-instance/i);

    const nextConfigSrc = readFileSync(
      path.join(ROOT, "next.config.ts"),
      "utf8"
    );
    expect(nextConfigSrc).toContain("script-src-attr 'none'");
    expect(nextConfigSrc).toContain("frame-src 'none'");
    expect(nextConfigSrc).toContain("font-src 'self'");
    expect(nextConfigSrc).toContain("Permissions-Policy");

    const layoutSrc = readFileSync(
      path.join(ROOT, "src/app/layout.tsx"),
      "utf8"
    );
    expect(layoutSrc).toContain('src="/theme-init.js"');
  });
});
