// The 4 examples of lesson 011, Part C (author's spec, 2026-12-02).
// 1-3 go through ingest() with the real classify() (NaN calls) and a stubbed distill(), so only
// the routing decision costs requests. 4 calls classify("") directly: the empty-text rule lives there.
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { wrapLanguageModel, type LanguageModelMiddleware } from "ai";
import { classify } from "../src/classify";
import { ingest } from "../src/ingest";
import { models } from "../src/llm/provider";
import { decideReview } from "../src/utils/review";

const storePath = join(tmpdir(), "alembic-classify-examples.json");
rmSync(storePath, { force: true });

let distillCalls = 0;
const distillFn = async () => {
  distillCalls++;
  const distillation = {
    distilledIdeas: [],
    anchorPhrase: "",
    injection: false,
    paraCategory: "RESOURCE" as const,
    paraTags: [],
    coreIdea: "stub",
  };
  return { status: "distilled" as const, distillation, review: decideReview([]) };
};

const isJunk = (r: Awaited<ReturnType<typeof ingest>>) =>
  r.status === "failed" && "reason" in r && r.reason === "unreachable" && r.nextStep === "manual-review";

const elmundo = await ingest("https://www.elmundo.es/", { storePath, distillFn });
console.log("1. El Mundo front page:", JSON.stringify(elmundo));
console.log("   PASS:", isJunk(elmundo) && distillCalls === 0);

const alphasignal = await ingest(
  "https://alphasignal.ai/news/ccore-s-qwen3-5-4b-3d-coder-turns-text-prompts-into-3d-browser-scenes",
  { storePath, distillFn },
);
console.log("2. alphasignal article:", alphasignal.status);
console.log("   PASS:", alphasignal.status === "distilled" && distillCalls === 1);

const tweet = await ingest("https://x.com/lam_jesus19/status/2110013991938666845", { storePath, distillFn });
console.log("3. tweet without its thread:", JSON.stringify(tweet));
console.log("   PASS:", isJunk(tweet) && distillCalls === 1);

// Counts model calls: the empty text must not reach the model.
let modelCalls = 0;
const middleware: LanguageModelMiddleware = {
  wrapGenerate: async ({ doGenerate }) => {
    modelCalls++;
    return doGenerate();
  },
};
const empty = await classify("", wrapLanguageModel({ model: models.saveModel, middleware }));
console.log("4. empty text:", JSON.stringify(empty));
console.log(
  "   PASS:",
  empty.status === "classified" && empty.classification.label === "junk" && modelCalls === 0,
);
