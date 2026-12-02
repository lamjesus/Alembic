// The 3 examples of lesson 009, Part C. distill() is replaced by a stub that counts calls,
// so the run costs no NaN requests and can check that case 2 does NOT call it.
// Since lesson 011 classify() runs before distill(); it is stubbed as "content" here.
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ingest } from "../src/ingest";
import { decideReview } from "../src/utils/review";

const storePath = join(tmpdir(), "alembic-ingest-examples.json");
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
const classifyFn = async () => ({
  status: "classified" as const,
  classification: { label: "content" as const, reason: "stub" },
});

const github = "https://github.com/vercel-labs/agent-desktop";
const reddit =
  "https://www.reddit.com/r/QuestPiracy/comments/1x04vz3/project_to_connect_meta_quest_3_to_ps5/";

const first = await ingest(github, { storePath, distillFn, classifyFn });
console.log("1.", first.status, "| distill calls:", distillCalls);
console.log("   PASS:", first.status === "distilled" && distillCalls === 1);

const second = await ingest(github, { storePath, distillFn, classifyFn });
console.log("2.", second.status, "| distill calls:", distillCalls);
console.log("   PASS:", second.status === "unchanged" && distillCalls === 1);

const third = await ingest(reddit, { storePath, distillFn, classifyFn });
console.log("3.", JSON.stringify(third));
console.log(
  "   PASS:",
  third.status === "failed" && "reason" in third && third.reason === "too-short" && distillCalls === 1,
);
