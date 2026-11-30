// Freezes the routing set (lesson 011, Part A): extracts each source once, today, and saves the text
// under samples/routing/ (git-ignored: third-party text). Labels are the author's (2026-11-30).
// Extraction mirrors ingest(): Readability for HTML. The HTTP status is recorded but not enforced,
// so a 403 page keeps its block-notice text.
// Run: yarn tsx probes/routing-fixtures.ts
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";

export type Label = "content" | "junk";
export type Fixture = { id: string; source: string; label: Label };

export const FIXTURES: Fixture[] = [
  { id: "elmundo-front-page", source: "https://www.elmundo.es/", label: "junk" },
  {
    id: "alphasignal-article",
    source: "https://alphasignal.ai/news/ccore-s-qwen3-5-4b-3d-coder-turns-text-prompts-into-3d-browser-scenes",
    label: "content",
  },
  { id: "tweet-without-thread", source: "https://x.com/lam_jesus19/status/2110013991938666845", label: "junk" },
  { id: "zeit-block-notice", source: "https://www.zeit.de/index", label: "junk" },
  { id: "cincodias-irpf-calculator", source: "https://cincodias.elpais.com/herramientas/calculadora-irpf/", label: "junk" },
  { id: "sample-article", source: "samples/article.txt", label: "content" },
  { id: "sample-article2", source: "samples/article2.txt", label: "content" },
  { id: "agent-desktop-readme", source: "https://github.com/vercel-labs/agent-desktop", label: "content" },
];

export const FIXTURE_DIR = "samples/routing";

// Same decoding as ingest(): charset from the content-type, else <meta charset>, else UTF-8.
function decodeHtml(bytes: Uint8Array, contentType?: string): string {
  const head = new TextDecoder("latin1").decode(bytes.slice(0, 2048));
  const charset =
    contentType?.match(/charset=([\w-]+)/i)?.[1] ??
    head.match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] ??
    "utf-8";
  try {
    return new TextDecoder(charset).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

async function extract(source: string): Promise<{ text: string; status?: number }> {
  if (!/^https?:\/\//i.test(source)) return { text: readFileSync(source, "utf8") };
  const res = await fetch(source);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const { document } = parseHTML(decodeHtml(bytes, res.headers.get("content-type") ?? undefined));
  return { text: new Readability(document).parse()?.textContent ?? "", status: res.status };
}

if (process.argv[1]?.endsWith("routing-fixtures.ts")) {
  mkdirSync(FIXTURE_DIR, { recursive: true });
  const manifest = [];
  for (const f of FIXTURES) {
    const { text, status } = await extract(f.source);
    writeFileSync(`${FIXTURE_DIR}/${f.id}.txt`, text);
    manifest.push({ ...f, status, chars: text.length, frozenAt: new Date().toISOString() });
    console.log(`${f.id.padEnd(28)} ${String(status ?? "file").padEnd(5)} ${String(text.length).padStart(6)} chars  ${f.label}`);
  }
  writeFileSync(`${FIXTURE_DIR}/manifest.json`, JSON.stringify(manifest, null, 2));
}
