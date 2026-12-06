<<<<<<< HEAD
import { GoogleGenAI } from "@google/genai";
import { readFileSync } from "node:fs";

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()])
);

const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
const model = env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const res = await ai.models.generateContent({
  model,
  contents: 'Return JSON: {"ok": true}',
  config: { responseMimeType: "application/json", temperature: 0 },
});
=======
import { GoogleGenAI } from "@google/genai";
import { readFileSync } from "node:fs";

const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()])
);

const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
const model = env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const res = await ai.models.generateContent({
  model,
  contents: 'Return JSON: {"ok": true}',
  config: { responseMimeType: "application/json", temperature: 0 },
});
>>>>>>> origin/main
console.log("Model:", model, "Response:", res.text);