// Run: yarn tsx probes/chunk-and-embed-check.ts [--offline]
import "dotenv/config";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chunkText, DEFAULT_MAX_CHARS, DEFAULT_OVERLAP_CHARS } from "../src/chunk";
import { hashText } from "../src/ingest";

const offlineOnly = process.argv.includes("--offline");

console.log("1. Offline checks on chunkText()");

assert.deepEqual(chunkText("   \n\t  ", "test://empty", { documentHash: "h0" }), []);
console.log("  [ok] empty/whitespace text -> 0 chunks");

assert.throws(
  () => chunkText("hello", "test://bad", { documentHash: "h0", maxChars: 100, overlapChars: 100 }),
  RangeError,
);
console.log("  [ok] overlapChars >= maxChars -> throws RangeError");

const shortText = "Single paragraph shorter than the 1200-char limit.";
const shortChunks = chunkText(shortText, "test://short", { documentHash: "h1" });
assert.equal(shortChunks.length, 1);
assert.equal(shortChunks[0].text, shortText);
assert.equal(shortChunks[0].chunkIndex, 0);
assert.equal(shortChunks[0].documentHash, "h1");
console.log(`  [ok] short text (${shortText.length} chars) -> 1 intact chunk`);

const article = readFileSync("samples/article2.txt", "utf8");
const articleHash = hashText(article);
const articleChunks = chunkText(article, "samples/article2.txt", { documentHash: articleHash });
assert.ok(articleChunks.length > 1, "expected multiple chunks for article2.txt");

for (let i = 0; i < articleChunks.length; i++) {
  const c = articleChunks[i];
  assert.ok(c.text.length <= DEFAULT_MAX_CHARS, `chunk ${i} exceeded ${DEFAULT_MAX_CHARS}: ${c.text.length}`);
  assert.equal(c.chunkIndex, i);
  assert.equal(c.text, article.slice(c.startChar, c.endChar));
  if (i > 0) {
    const prev = articleChunks[i - 1];
    assert.ok(c.startChar > prev.startChar, `chunk ${i} did not advance cursor`);
    assert.ok(c.startChar < prev.endChar, `chunk ${i} has no overlap with chunk ${i - 1}`);
  }
}
console.log(
  `  [ok] samples/article2.txt (${article.length} chars, defaults ${DEFAULT_MAX_CHARS}/${DEFAULT_OVERLAP_CHARS}) -> ${articleChunks.length} chunks`,
);
console.log(
  `       chunk 0: [${articleChunks[0].startChar}..${articleChunks[0].endChar}] (${articleChunks[0].text.length} chars) tail="${articleChunks[0].text.slice(-55).replace(/\s+/g, " ")}"`,
);
console.log(
  `       chunk 1: [${articleChunks[1].startChar}..${articleChunks[1].endChar}] (${articleChunks[1].text.length} chars) head="${articleChunks[1].text.slice(0, 55).replace(/\s+/g, " ")}"`,
);

const noSpaces = "x".repeat(3000);
const hardChunks = chunkText(noSpaces, "test://nospaces", { documentHash: "h2" });
assert.ok(hardChunks.every((c) => c.text.length <= DEFAULT_MAX_CHARS));
console.log(`  [ok] 3000 chars without whitespace -> ${hardChunks.length} chunks (no infinite loop)\n`);

if (offlineOnly) {
  console.log("Offline checks passed (--offline).");
  process.exit(0);
}

console.log("2. Live SDK checks against NaN (embedChunks + embedQuery)");
const { embedChunks, embedQuery } = await import("../src/embed");

const emptyRes = await embedChunks([]);
assert.equal(emptyRes.status, "embedded");
assert.equal(emptyRes.httpCalls, 0);
console.log("  [ok] embedChunks([]) -> 0 HTTP calls");

const smallRes = await embedChunks(articleChunks);
if (smallRes.status === "failed") {
  throw new Error(`embedChunks(article2) failed (${smallRes.nextStep}): ${smallRes.error.message}`);
}
assert.equal(smallRes.chunks.length, articleChunks.length);
assert.equal(smallRes.chunks[0].embedding.length, 4096);
assert.equal(smallRes.chunks[0].embeddingModel, "qwen3-embedding");
console.log(
  `  [ok] article2 (${articleChunks.length} chunks) -> httpCalls=${smallRes.httpCalls}, dims=${smallRes.chunks[0].embedding.length}, tokens=${smallRes.tokens}, model=${smallRes.chunks[0].embeddingModel}`,
);

const longDoc = Array.from({ length: 8 }, (_, idx) => `[Section ${idx + 1}]\n${article}`).join("\n\n");
const longChunks = chunkText(longDoc, "synthetic://long-doc", { documentHash: hashText(longDoc) });
assert.ok(longChunks.length > 32, `expected > 32 chunks, got ${longChunks.length}`);

const longRes = await embedChunks(longChunks);
if (longRes.status === "failed") {
  throw new Error(`embedChunks(longDoc) failed (${longRes.nextStep}): ${longRes.error.message}`);
}
const expectedBatches = Math.ceil(longChunks.length / 32);
assert.equal(longRes.chunks.length, longChunks.length);
assert.equal(longRes.httpCalls, expectedBatches);
assert.ok(longRes.chunks.every((c) => c.embedding.length === 4096));
console.log(
  `  [ok] >32 batch test (${longChunks.length} chunks) -> httpCalls=${longRes.httpCalls} (expected ceil(${longChunks.length}/32)=${expectedBatches}), tokens=${longRes.tokens}`,
);

const queryRes = await embedQuery("How do I structure an image generation prompt with consistent style?");
if (queryRes.status === "failed") {
  throw new Error(`embedQuery failed (${queryRes.nextStep}): ${queryRes.error.message}`);
}
assert.equal(queryRes.embedding.length, 4096);
console.log(
  `  [ok] embedQuery() -> dims=${queryRes.embedding.length}, tokens=${queryRes.tokens}, model=${queryRes.embeddingModel}`,
);
