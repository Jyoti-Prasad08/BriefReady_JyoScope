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

function parseDatasetSection(reportText, label, { optional = false } = {}) {
  const lines = reportText.split(/\r?\n/);
  const headingRe = new RegExp(`^## Dataset: \\\`${label}\\\` \\((\\d+) cases\\)`);
  const headingMatch = lines.find((l) => headingRe.test(l.trim()))?.trim().match(headingRe);
  if (!headingMatch && optional) return null;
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
  const isMixed = runMode.toUpperCase().startsWith("MIXED");
  if (!allowMock && runMode.toUpperCase().includes("MOCK") && !isMixed) {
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

function buildHonestLimitationsBullets(metrics) {
  const dev = metrics.dev;
  const blind = metrics.blind;
  const blind2 = metrics.blind2;
  const datasets = [
    `**${dev.cases} dev synthetic cases** (\`eval/dataset.json\`)`,
    `**${blind.cases} SHA-256-locked blind held-out cases** (\`eval/blind.json\`)`,
  ];
  if (blind2) {
    datasets.push(
      `**${blind2.cases} SHA-256-locked blind2 held-out cases** (\`eval/blind2.json\`)`
    );
  }
  const datasetList =
    datasets.length > 2
      ? `${datasets.slice(0, -1).join(", ")}, and ${datasets[datasets.length - 1]}`
      : `${datasets[0]} and ${datasets[1]}`;
  const bullets = [
    `- The executed eval covers ${datasetList}. The dev and blind numbers come from the LIVE Gemini run; ${blind2 ? "**blind2 was executed once in `--mock` mode and its recorded misses were not tuned away**" : "all reported numbers come from the executed run"}. A clean synthetic run is evidence, not a guarantee on unseen real-world text. In addition, \`held04\` and \`held09\` were identified from the held-out/blind results, so the general rules that fix them were written after seeing those misses; blind numbers are therefore not fully "unseen" for those rules.`,
    `- Full Hybrid Verified FCR: **${dev.fullHybrid.fcr} dev**, **${blind.fullHybrid.fcr} blind**${blind2 ? `, **${blind2.fullHybrid.fcr} blind2 (mock)**` : ""}; Raw Gemini Baseline: **${dev.rawGemini.fcr} dev**, **${blind.rawGemini.fcr} blind**${blind2 ? `, **${blind2.rawGemini.fcr} blind2 (mock)**` : ""}.`,
  ];
  return bullets.join("\n");
}

function updateReadmeHonestLimitations(metrics) {
  const readmePath = join(ROOT, "README.md");
  let readme;
  try {
    readme = readFileSync(readmePath, "utf8");
  } catch {
    return false;
  }
  const start = "<!-- eval-metrics:start -->";
  const end = "<!-- eval-metrics:end -->";
  const startIdx = readme.indexOf(start);
  const endIdx = readme.indexOf(end);
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) return false;
  const block = `${start}\n${buildHonestLimitationsBullets(metrics)}\n${end}`;
  const updated =
    readme.slice(0, startIdx) + block + readme.slice(endIdx + end.length);
  if (updated !== readme) {
    writeFileSync(readmePath, updated, "utf8");
  }
  return true;
}

function main() {
  const reportText = readFileSync(REPORT_PATH, "utf8");
  const header = parseReportHeader(reportText);
  const dev = parseDatasetSection(reportText, "dev");
  const blind = parseDatasetSection(reportText, "blind");
  const blind2 = parseDatasetSection(reportText, "blind2", { optional: true });
  const coreModules = walkTsFiles(CORE_DIR).length;
  const vitest = resolveVitestCounts();

  const metrics = {
    sourceReportGeneratedAt: header.generatedAt,
    runMode: header.runMode,
    model: header.model,
    totalCases: dev.cases + blind.cases + (blind2?.cases ?? 0),
    labelledMisses:
      dev.labelledMisses + blind.labelledMisses + (blind2?.labelledMisses ?? 0),
    liveApiFailures:
      dev.fullHybrid.liveApiFailures +
      blind.fullHybrid.liveApiFailures +
      (blind2?.fullHybrid.liveApiFailures ?? 0),
    coreModules,
    vitest,
    dev,
    blind,
    ...(blind2 ? { blind2 } : {}),
  };

  mkdirSync(join(ROOT, "src", "lib", "generated"), { recursive: true });
  writeFileSync(OUT_PATH, `${JSON.stringify(metrics, null, 2)}\n`, "utf8");
  const readmeUpdated = updateReadmeHonestLimitations(metrics);
  console.log(
    `Generated ${OUT_PATH} (${metrics.totalCases} eval cases, ${metrics.vitest.passedTests}/${metrics.vitest.totalTests} tests across ${metrics.vitest.totalSuites} suites, ${metrics.coreModules} core modules).`
  );
  console.log(
    readmeUpdated
      ? "Updated README Honest limitations from eval/REPORT.md."
      : "README Honest limitations markers not found; README not updated."
  );
}

main();
