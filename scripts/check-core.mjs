<<<<<<< HEAD
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const coreDir = join(process.cwd(), "src", "lib", "core");
const FORBIDDEN = [
  { name: "fetch()", re: /\bfetch\s*\(/ },
  { name: "React import", re: /from\s+["']react/ },
  { name: "Next.js import", re: /from\s+["']next/ },
  { name: "DOM/window/document", re: /\b(?:window|document|localStorage)\b/ },
  { name: "Node built-in", re: /from\s+["']node:/ },
  { name: "@google/genai in core", re: /@google\/genai/ },
];

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (name.endsWith(".ts")) out.push(full);
  }
  return out;
}

const files = walk(coreDir);
const bad = [];
for (const file of files) {
  const code = readFileSync(file, "utf8");
  for (const rule of FORBIDDEN) {
    if (rule.re.test(code)) bad.push(`${relative(process.cwd(), file)}: forbidden ${rule.name}`);
  }
}

if (bad.length) {
  console.error("Core zero-IO check FAILED:\n" + bad.join("\n"));
  process.exit(1);
}
=======
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const coreDir = join(process.cwd(), "src", "lib", "core");
const FORBIDDEN = [
  { name: "fetch()", re: /\bfetch\s*\(/ },
  { name: "React import", re: /from\s+["']react/ },
  { name: "Next.js import", re: /from\s+["']next/ },
  { name: "DOM/window/document", re: /\b(?:window|document|localStorage)\b/ },
  { name: "Node built-in", re: /from\s+["']node:/ },
  { name: "@google/genai in core", re: /@google\/genai/ },
];

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (name.endsWith(".ts")) out.push(full);
  }
  return out;
}

const files = walk(coreDir);
const bad = [];
for (const file of files) {
  const code = readFileSync(file, "utf8");
  for (const rule of FORBIDDEN) {
    if (rule.re.test(code)) bad.push(`${relative(process.cwd(), file)}: forbidden ${rule.name}`);
  }
}

if (bad.length) {
  console.error("Core zero-IO check FAILED:\n" + bad.join("\n"));
  process.exit(1);
}
>>>>>>> origin/main
console.log(`check:core passed (${files.length} pure TS files, 0 violations).`);