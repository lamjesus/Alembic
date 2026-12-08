// Embeddings sanity probe against raw POST /embeddings (qwen3-embedding).
// - Sends the 14 texts of samples/embeddings/pairs.json in one request.
// - Prints, per text: dimensions and norm. Per pair: cosine, dot product, Euclidean distance.
// - Prints the pair order by each metric and whether the three orders match.
// - Repeats the same request REPEATS times and measures max vector drift across runs.
// - Saves the raw numbers to samples/embeddings/result-<timestamp>.json (git-ignored).
// Run: yarn tsx probes/embeddings-pairs.ts
import "dotenv/config";
import { readFileSync, writeFileSync } from "node:fs";

const MODEL = "qwen3-embedding";
const REPEATS = 3;
const PAIRS_FILE = "samples/embeddings/pairs.json";

type Pair = { id: string; kind: string; a: string; b: string };

function resolveText(spec: string): string {
  if (spec.startsWith("@file:")) return readFileSync(spec.slice("@file:".length), "utf8");
  if (spec.startsWith("@file-minus-last-paragraph:")) {
    const lines = readFileSync(spec.slice("@file-minus-last-paragraph:".length), "utf8").trimEnd().split("\n");
    return lines.slice(0, -1).join("\n");
  }
  return spec;
}

async function embedAll(texts: string[]): Promise<{ vectors: number[][]; usage: unknown }> {
  const res = await fetch(`${process.env.NAN_BASE_URL}/embeddings`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.NAN_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: MODEL, input: texts }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
  const body = (await res.json()) as { data: { index: number; embedding: number[] }[]; usage: unknown };
  if (body.data.length !== texts.length) throw new Error(`sent ${texts.length} texts, got ${body.data.length} vectors`);
  const vectors: number[][] = [];
  for (const d of body.data) vectors[d.index] = d.embedding;
  return { vectors, usage: body.usage };
}

const dot = (x: number[], y: number[]) => x.reduce((s, xi, i) => s + xi * y[i], 0);
const norm = (x: number[]) => Math.sqrt(dot(x, x));
const cosine = (x: number[], y: number[]) => dot(x, y) / (norm(x) * norm(y));
const euclidean = (x: number[], y: number[]) => Math.sqrt(x.reduce((s, xi, i) => s + (xi - y[i]) ** 2, 0));
const maxAbsDiff = (x: number[], y: number[]) => x.reduce((m, xi, i) => Math.max(m, Math.abs(xi - y[i])), 0);

const pairs = JSON.parse(readFileSync(PAIRS_FILE, "utf8")) as Pair[];
const texts = pairs.flatMap((p) => [resolveText(p.a), resolveText(p.b)]);

const runs = [];
for (let r = 0; r < REPEATS; r++) runs.push(await embedAll(texts));
const vectors = runs[0].vectors;

console.log(`model: ${MODEL} · texts sent in one request: ${texts.length} · vectors back: ${vectors.length}`);
console.log(`usage (run 1): ${JSON.stringify(runs[0].usage)}\n`);

console.log("Per text: dimensions and norm");
pairs.forEach((p, i) => {
  for (const [side, k] of [["a", 2 * i], ["b", 2 * i + 1]] as const) {
    const t = texts[k].replace(/\s+/g, " ");
    console.log(`  ${p.id}.${side}  dims=${vectors[k].length}  norm=${norm(vectors[k]).toFixed(6)}  chars=${texts[k].length}  "${t.slice(0, 50)}${t.length > 50 ? "…" : ""}"`);
  }
});

const rows = pairs.map((p, i) => {
  const [x, y] = [vectors[2 * i], vectors[2 * i + 1]];
  return { id: p.id, kind: p.kind, cosine: cosine(x, y), dot: dot(x, y), euclidean: euclidean(x, y) };
});

console.log("\nPer pair (cosine and dot: higher = more similar; euclidean: lower = more similar)");
console.log("  pair  kind              cosine    dot       euclidean");
for (const r of rows)
  console.log(`  ${r.id}     ${r.kind.padEnd(16)}  ${r.cosine.toFixed(4)}    ${r.dot.toFixed(4)}    ${r.euclidean.toFixed(4)}`);

const order = (key: "cosine" | "dot" | "euclidean", asc: boolean) =>
  [...rows].sort((p, q) => (asc ? p[key] - q[key] : q[key] - p[key])).map((r) => r.id).join(" > ");
const orders = { cosine: order("cosine", false), dot: order("dot", false), euclidean: order("euclidean", true) };
console.log("\nOrder, most similar first");
for (const [k, v] of Object.entries(orders)) console.log(`  ${k.padEnd(9)} ${v}`);
console.log(`  same order in all three: ${orders.cosine === orders.dot && orders.dot === orders.euclidean ? "yes" : "no"}`);

console.log(`\nSame text, same vector? (${REPEATS} identical requests, max absolute difference per text vs run 1)`);
let worst = 0;
for (let r = 1; r < REPEATS; r++)
  for (let k = 0; k < texts.length; k++) worst = Math.max(worst, maxAbsDiff(vectors[k], runs[r].vectors[k]));
console.log(`  largest difference across all texts and runs: ${worst}`);
console.log("  cosine per pair in each run (does the difference change the table?)");
pairs.forEach((p, i) => {
  const cs = runs.map((run) => cosine(run.vectors[2 * i], run.vectors[2 * i + 1]));
  console.log(`    ${p.id}  ${cs.map((c) => c.toFixed(4)).join("  ")}  spread=${(Math.max(...cs) - Math.min(...cs)).toFixed(4)}`);
});
const runOrders = runs.map((run) =>
  pairs.map((p, i) => ({ id: p.id, c: cosine(run.vectors[2 * i], run.vectors[2 * i + 1]) }))
    .sort((x, y) => y.c - x.c).map((x) => x.id).join(" > "));
console.log(`  cosine order per run: ${runOrders.join("  |  ")}`);

const out = `samples/embeddings/result-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
writeFileSync(out, JSON.stringify({ model: MODEL, date: new Date().toISOString(), repeats: REPEATS, rows, orders, worstRepeatDiff: worst, norms: vectors.map(norm), dims: vectors.map((v) => v.length) }, null, 2));
console.log(`\nsaved: ${out}`);
