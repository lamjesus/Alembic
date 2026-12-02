// Routing probe for lesson 011 (author's pseudocode, 2026-11-30), now measuring classify().
// The first version measured distill()'s manualReview field as a baseline (commit 5e7a513;
// results in samples/routing/baseline-*.json). That field left distill() on 2026-12-02.
// - Each frozen text from samples/routing/ goes through classify() 30 times, each with a different seed.
// - Hit = label "junk" for junk texts, "content" for content texts.
// - Prints per text: hits out of 30, rate and its 95% interval (normal approximation, AGENTS.md).
// - A failed classify() (429, 500...) is counted apart as an error, as in evals/run.ts.
// Run: yarn tsx probes/routing-classify.ts [fixture-id]   (first: yarn tsx probes/routing-fixtures.ts)
import { readFileSync, writeFileSync } from "node:fs";
import { wrapLanguageModel, type LanguageModelMiddleware } from "ai";
import { classify } from "../src/classify";
import { models } from "../src/llm/provider";
import { FIXTURE_DIR, FIXTURES, type Fixture } from "./routing-fixtures";

const RUNS = 30;
const CONCURRENCY = 5; // NaN: at most 5 simultaneous requests for mimo (RESOURCES §NaN)

type Run = { seed: number; label?: "content" | "junk"; reason?: string; error?: string };

function seededModel(seed: number) {
  const middleware: LanguageModelMiddleware = {
    transformParams: async ({ params }) => ({ ...params, seed }),
  };
  return wrapLanguageModel({ model: models.saveModel, middleware });
}

async function runOnce(text: string, seed: number): Promise<Run> {
  try {
    const result = await classify(text, seededModel(seed));
    if (result.status === "classified") {
      return { seed, label: result.classification.label, reason: result.classification.reason };
    }
    return { seed, error: `failed (${result.nextStep}): ${result.error.message}` };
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

const report = [];
const only = process.argv[2];
for (const f of (FIXTURES as Fixture[]).filter((x) => !only || x.id === only)) {
  const text = readFileSync(`${FIXTURE_DIR}/${f.id}.txt`, "utf8");
  const runs = await runText(text);
  const judged = runs.filter((r) => r.label !== undefined);
  const hits = judged.filter((r) => r.label === f.label).length;
  const errors = runs.length - judged.length;
  const row = { id: f.id, label: f.label, hits, judged: judged.length, errors, rate: interval(hits, judged.length) };
  report.push({ ...row, runs });
  console.log(`${f.id.padEnd(28)} ${f.label.padEnd(8)} ${String(hits).padStart(2)}/${judged.length}  ${row.rate.padEnd(9)} errors ${errors}`);
}

const file = `${FIXTURE_DIR}/classify-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
writeFileSync(file, JSON.stringify(report, null, 2));
console.log(`\nDetails: ${file}`);
