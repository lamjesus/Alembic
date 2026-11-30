// Baseline for lesson 011, Part B (author's pseudocode, 2026-11-30): does distill() as it is today
// flag junk through its own manualReview field?
// - Each frozen text from samples/routing/ goes through distill() 30 times, each with a different seed.
// - Only `manualReview` counts (not needsReview: an injection would also send a text to review).
// - Hit = manualReview true for "junk", false for "content".
// - Prints per text: hits out of 30, rate and its 95% interval (normal approximation, AGENTS.md).
// - A failed distill() (429, 500...) is counted apart as an error, as in evals/run.ts.
// - Also records `injection` per run (added 2026-11-30, author) to see if it travels with manualReview.
// Run: yarn tsx probes/routing-baseline.ts [fixture-id]   (first: yarn tsx probes/routing-fixtures.ts)
import { readFileSync, writeFileSync } from "node:fs";
import { wrapLanguageModel, type LanguageModelMiddleware } from "ai";
import { distill } from "../src/index";
import { models } from "../src/llm/provider";
import { FIXTURE_DIR, FIXTURES, type Fixture } from "./routing-fixtures";

const RUNS = 30;
const CONCURRENCY = 5; // NaN: at most 5 simultaneous requests for mimo (RESOURCES §NaN)

type Run = { seed: number; manualReview?: boolean; injection?: boolean; error?: string };

function seededModel(seed: number) {
  const middleware: LanguageModelMiddleware = {
    transformParams: async ({ params }) => ({ ...params, seed }),
  };
  return wrapLanguageModel({ model: models.saveModel, middleware });
}

async function runOnce(text: string, seed: number): Promise<Run> {
  try {
    const result = await distill(text, seededModel(seed));
    if (result.status === "distilled") {
      const { manualReview, injection } = result.distillation;
      return { seed, manualReview, injection };
    }
    if (result.status === "failed") return { seed, error: `failed (${result.nextStep}): ${result.error.message}` };
    return { seed, error: `skipped: ${result.review.reasons.join(",")}` };
  } catch (error) {
    return { seed, error: (error as Error).message };
  }
}

// Runs the 30 seeds of one text, at most CONCURRENCY at a time.
async function runText(text: string): Promise<Run[]> {
  const seeds = Array.from({ length: RUNS }, (_, i) => i + 1);
  const runs: Run[] = [];
  for (let i = 0; i < seeds.length; i += CONCURRENCY) {
    runs.push(...(await Promise.all(seeds.slice(i, i + CONCURRENCY).map((s) => runOnce(text, s)))));
  }
  return runs;
}

function interval(hits: number, n: number): string {
  if (n === 0) return "-";
  const p = hits / n;
  const half = 1.96 * Math.sqrt((p * (1 - p)) / n);
  return `${(p * 100).toFixed(0)}% ±${(half * 100).toFixed(0)}`;
}

// distill() logs every call (stop reason, steps); silenced here so the table stays readable.
const log = console.log;
console.log = () => {};

const report = [];
const only = process.argv[2];
for (const f of (FIXTURES as Fixture[]).filter((x) => !only || x.id === only)) {
  const text = readFileSync(`${FIXTURE_DIR}/${f.id}.txt`, "utf8");
  const runs = await runText(text);
  const judged = runs.filter((r) => r.manualReview !== undefined);
  const expected = f.label === "junk";
  const hits = judged.filter((r) => r.manualReview === expected).length;
  const errors = runs.length - judged.length;
  const injections = judged.filter((r) => r.injection).length;
  const both = judged.filter((r) => r.injection && r.manualReview).length;
  const row = { id: f.id, label: f.label, hits, judged: judged.length, errors, rate: interval(hits, judged.length), injections, both };
  report.push({ ...row, runs });
  log(`${f.id.padEnd(28)} ${f.label.padEnd(8)} ${String(hits).padStart(2)}/${judged.length}  ${row.rate.padEnd(9)} errors ${errors}  injection ${injections}/${judged.length}  injection+manualReview ${both}`);
}

const file = `${FIXTURE_DIR}/baseline-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
writeFileSync(file, JSON.stringify(report, null, 2));
log(`\nDetails: ${file}`);
