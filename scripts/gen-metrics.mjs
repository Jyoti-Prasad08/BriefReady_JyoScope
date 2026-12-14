import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = process.cwd();
const REPORT_PATH = join(ROOT, "eval", "REPORT.md");
const CORE_DIR = join(ROOT, "src", "lib", "core");
const OUT_PATH = join(ROOT, "src", "lib", "generated", "metrics.json");

function walkTsFiles(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      walkTsFiles(full, out);
    } else if (name.endsWith(".ts")) {
      out.push(full);
    }
  }
  return out;
}

function parseTableRow(lines, sectionHeading, modePrefix) {
  const secIdx = lines.findIndex((l) => l.trim() === sectionHeading);
  if (secIdx === -1) {
    throw new Error(`Missing section "${sectionHeading}" in eval/REPORT.md`);
  }
  for (let i = secIdx + 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.startsWith("## ") || line.startsWith("### ")) break;
    if (line.startsWith(`| ${modePrefix}`)) {
      const cells = line
        .split("|")
        .slice(1, -1)
        .map((c) => c.trim());
      if (cells.length < 13) {
        throw new Error(`Unexpected column count in row: ${line}`);
      }
      return {
        mode: cells[0],
        fcr: cells[1],
        falseConfirmed: cells[2],
        spanPrecision: cells[3],
        blockerRecall: cells[4],
        faultResilience: cells[5],
        mustConfirmRecall: cells[6],
        statusMatch: cells[7],
        turnDiffMatch: cells[8],
        medianLatency: cells[9],
        p95Latency: cells[10],
        liveApiFailures: Number.parseInt(cells[11], 10),
        invariantErrors: Number.parseInt(cells[12], 10),
      };
    }
  }
  throw new Error(`Missing row "${modePrefix}" under "${sectionHeading}" in eval/REPORT.md`);
}

function parseDatasetSection(reportText, label) {
  const lines = reportText.split(/\r?\n/);
  const headingRe = new RegExp(`^## Dataset: \\\`${label}\\\` \\((\\d+) cases\\)`);
  const headingMatch = lines.find((l) => headingRe.test(l.trim()))?.trim().match(headingRe);
  if (!headingMatch) {
    throw new Error(`Missing dataset heading for "${label}" in eval/REPORT.md`);
  }
  const cases = Number.parseInt(headingMatch[1], 10);

  const sectionHeading = `### Aggregate results (${label})`;
  const rawGemini = parseTableRow(lines, sectionHeading, "Raw Gemini Baseline");
  const trackA = parseTableRow(lines, sectionHeading, "Track A Deterministic Only");
  const fullHybrid = parseTableRow(lines, sectionHeading, "Full Hybrid Verified");

  const failsHeading = `### What Still Fails (${label})`;
  const failsIdx = lines.findIndex((l) => l.trim() === failsHeading);
  let labelledMisses = 0;
  if (failsIdx !== -1) {
    let inFullHybrid = false;
    for (let i = failsIdx + 1; i < lines.length; i++) {
      const t = lines[i].trim();
      if (t.startsWith("## ") || t.startsWith("### ")) break;
      if (t.startsWith("#### ")) {
        inFullHybrid = t === "#### Full Hybrid Verified";
        continue;
      }
      if (inFullHybrid && t.startsWith("- ") && !t.startsWith("- No labelled misses")) {
        labelledMisses += 1;
      }
    }
  }

  return {
    cases,
    labelledMisses,
    rawGemini,
    trackA,
    fullHybrid,
  };
}

function parseReportHeader(reportText) {
  const generatedMatch = reportText.match(/^Generated:\s*(.+)$/m);
  const runModeMatch = reportText.match(/^Run mode:\s*\*\*(.+?)\*\*$/m);
  const modelMatch = reportText.match(/^Model:\s*`(.+?)`$/m);

  const runMode = runModeMatch ? runModeMatch[1].trim() : "unknown";
  const allowMock = process.argv.includes("--allow-mock");
  if (!allowMock && runMode.toUpperCase().includes("MOCK")) {
    throw new Error(
      `eval/REPORT.md is a MOCK run ("${runMode}"). Refusing to overwrite landing metrics without --allow-mock.`
    );
  }

  return {
    generatedAt: generatedMatch ? generatedMatch[1].trim() : "",
    runMode,
    model: modelMatch ? modelMatch[1].trim() : "",
  };
}

function readTestsJson(jsonPath) {
  const raw = readFileSync(jsonPath, "utf8");
  const parsed = JSON.parse(raw);
  const results = Array.isArray(parsed.testResults) ? parsed.testResults : [];
  const totalSuites = results.length;
  const passedSuites = results.filter((r) => r.status === "passed").length;
  const totalTests = typeof parsed.numTotalTests === "number" ? parsed.numTotalTests : 0;
  const passedTests = typeof parsed.numPassedTests === "number" ? parsed.numPassedTests : 0;
  if (totalSuites === 0 || totalTests === 0) {
    throw new Error("Vitest JSON output did not contain test counts.");
  }
  return {
    passedSuites,
    totalSuites,
    passedTests,
    totalTests,
  };
}

function resolveVitestCounts() {
  const testsJsonIdx = process.argv.indexOf("--tests-json");
  if (testsJsonIdx !== -1 && process.argv[testsJsonIdx + 1]) {
    return readTestsJson(process.argv[testsJsonIdx + 1]);
  }

  if (process.argv.includes("--skip-tests")) {
    try {
      const existing = JSON.parse(readFileSync(OUT_PATH, "utf8"));
      if (existing?.vitest?.totalTests > 0) {
        return existing.vitest;
      }
    } catch {
      // Fall through to running Vitest
    }
  }

  const tmpJson = join(tmpdir(), `briefready-vitest-${Date.now()}.json`);
  try {
    const vitestBin = join(ROOT, "node_modules", "vitest", "vitest.mjs");
    const run = spawnSync(
      process.execPath,
      [vitestBin, "run", "--reporter=json", "--outputFile", tmpJson],
      { cwd: ROOT, stdio: "inherit" }
    );
    if (run.status !== 0) {
      throw new Error(`Vitest run failed with exit code ${run.status ?? "unknown"}`);
    }
    return readTestsJson(tmpJson);
  } finally {
    try {
      rmSync(tmpJson, { force: true });
    } catch {
      // Ignore temp cleanup failure
    }
  }
}

function main() {
  const reportText = readFileSync(REPORT_PATH, "utf8");
  const header = parseReportHeader(reportText);
  const dev = parseDatasetSection(reportText, "dev");
  const blind = parseDatasetSection(reportText, "blind");
  const coreModules = walkTsFiles(CORE_DIR).length;
  const vitest = resolveVitestCounts();

  const metrics = {
    sourceReportGeneratedAt: header.generatedAt,
    runMode: header.runMode,
    model: header.model,
    totalCases: dev.cases + blind.cases,
    labelledMisses: dev.labelledMisses + blind.labelledMisses,
    liveApiFailures:
      dev.fullHybrid.liveApiFailures + blind.fullHybrid.liveApiFailures,
    coreModules,
    vitest,
    dev,
    blind,
  };

  mkdirSync(join(ROOT, "src", "lib", "generated"), { recursive: true });
  writeFileSync(OUT_PATH, `${JSON.stringify(metrics, null, 2)}\n`, "utf8");
  console.log(
    `Generated ${OUT_PATH} (${metrics.totalCases} eval cases, ${metrics.vitest.passedTests}/${metrics.vitest.totalTests} tests across ${metrics.vitest.totalSuites} suites, ${metrics.coreModules} core modules).`
  );
}

main();
