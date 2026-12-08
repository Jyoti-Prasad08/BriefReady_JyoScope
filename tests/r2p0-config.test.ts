import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const FORBIDDEN_PARAMS_RE = /\btemperature\b|top_p|topP|top_k|topK/i;

describe("P0 config cleanup", () => {
  it("src/lib/llm/gemini.ts contains no temperature/topP/topK params", () => {
    const filePath = path.resolve(process.cwd(), "src/lib/llm/gemini.ts");
    const content = fs.readFileSync(filePath, "utf8");
    expect(content).not.toMatch(FORBIDDEN_PARAMS_RE);
  });

  it("scripts/ping-gemini.mjs contains no temperature/topP/topK params", () => {
    const filePath = path.resolve(process.cwd(), "scripts/ping-gemini.mjs");
    const content = fs.readFileSync(filePath, "utf8");
    expect(content).not.toMatch(FORBIDDEN_PARAMS_RE);
  });
});
