# Alembic

A personal knowledge agent built on one loop: **capture → distill → organize → return**.

I save articles, web pages, PDFs, videos and notes "for later", and they never come back. Alembic reads what I save, distills it into the ideas that matter, organizes it against my own projects and areas (PARA), and gives it back when I need it, citing where each answer comes from.

> **Work in progress, built in public.** Every piece is specified, measured, and verified before it ships — I post what works and what breaks along the way.

![The Alembic loop: capture and distill work, organize is in progress, and return is planned.](docs/images/loop.svg)

## Status

| Step | State |
|---|---|
| **Capture** | Works for URLs and local PDFs (`src/ingest.ts`): charset-aware HTML extraction, PDF text extraction, SHA-256 deduplication, and a pre-distillation junk router (`src/classify.ts`). Stores the raw text alongside the hash so RAG can cite verbatim and re-embed. Later: video and audio via Whisper |
| **Distill** | Works (`src/index.ts`): returns a fixed Zod-validated structure (key ideas, anchor phrase, core idea, injection flag), with seeded evals in `evals/` (`yarn eval`) |
| **Organize** | In progress: classifies into PARA (project, area, resource) using my declared projects and areas. Next: embeddings (`qwen3-embedding` audited in `probes/embeddings-pairs.ts`) and `pgvector` storage |
| **Return** | Planned: answers with cited sources over `pgvector`, a bounded query agent (≤4 steps), loop evals in CI, and an MCP server for editor/CLI clients |

## How it works

A source enters through `ingest()` (`src/ingest.ts`). Code handles extraction, minimum-length checks, and SHA-256 deduplication (`unchanged` skips every model call). New text passes through `classify()` (`src/classify.ts`) to route non-articles (front pages, standalone tweets, block notices) to manual review before paying for distillation, then through `distill()` (`src/index.ts`) and deterministic output checks (`src/utils/review.ts`). Known failures return a typed next step instead of crashing the caller.

![The path of one saved source through ingest(), classify(), and distill(), with deterministic checks and typed failure exits.](docs/images/distill-flow.svg)

## Decisions so far

- **The provider is isolated.** Every model call in `src/` goes through `src/llm/provider.ts`, because the platform I first built on retired the agent I was using. All calls currently run against NaN's OpenAI-compatible API; swapping models or providers still requires rerunning `probes/` because tool calling and structured output vary by model.
- **Ingestion is a pipeline with a router, not an agent.** Every ingestion step has a known path, so an autonomous loop only adds cost and failure modes. Separating `classify()` ahead of `distill()` raised front-page junk detection from 12/29 to 29/30 and standalone-tweet detection from 20/30 to 28/30 (`mimo-v2.6-flash`, 30 seeded runs per text). Rejected items go to `manual-review` rather than being dropped. The bounded agent is reserved for answering open-ended questions over RAG.
- **What the code can check, the model is never asked.** Hash deduplication, minimum character count, empty input, and output review triggers (`truncated-response`, `injection`, `repeated-tags` in `src/utils/review.ts`) live in deterministic code.
- **A fixed output structure guarantees shape, not truth.** Zod stops format drift (and unparseable trailing text falls back to `manual-review`), while evals check factual constraints such as invented numbers and verbatim anchor phrases.
- **My projects go in the instructions, not behind a tool.** With structured output enabled and tool use left optional, two open models tested over 30 runs each almost never called the lookup tool: `mimo-v2.6-flash` 0/30, `glm5.3-flash` 2/30 (`qwen3.8-flash`: 30/30). Forcing `tool_choice: "required"` fixed `glm` (30/30) but not `mimo` (0/30). Because every distillation needs the list anyway, `declared.json` is injected into trusted instructions.
- **Chat Completions, not Responses.** The provider recommends `/chat/completions` and may retire `/responses`. Through `/responses`, multi-step tool calls failed without server-side state and `seed` was dropped, preventing repeatable multi-sample evals.
- **Raw text is the source of truth; embeddings were audited before fixing the Postgres schema.** Measuring `qwen3-embedding` (4096 dims, unit-normalized `norm = 1.000000`) across 7 domain pairs showed strong cross-lingual EN↔ES alignment (`cosine = 0.9592`), but negation (`0.9070`) and different error codes/ports (`0.8610`) ranked above a valid paraphrase (`0.8521`). Because `pgvector` caps `CREATE INDEX` at 2000 dims for `vector` (4000 for `halfvec`), v1 starts with full `vector(4096)` exact `cosine` search over the personal corpus and records the embedding model ID in metadata so re-embedding from raw text stays a one-script migration.

## Stack

TypeScript · [Vercel AI SDK](https://ai-sdk.dev) · Zod · Readability + linkedom · unpdf · open models through an OpenAI-compatible API ([NaN](https://nan.builders)) · pgvector (next)

## Run it

```bash
yarn install
cp .env.example .env                                    # add NAN_BASE_URL and NAN_API_KEY
cp src/data/declared.example.json src/data/declared.json   # your own projects and areas
mkdir -p samples && echo "Any article text" > samples/article.txt
yarn start                                              # distill samples/article.txt
yarn eval                                               # seeded k=5 eval suite
```

Run commands from the repo root: paths are resolved from the current directory.

## Layout

```
src/
  ingest.ts           ingest(): URL/PDF extract → SHA-256 dedup → classify() → distill()
  classify.ts         classify(): pre-distillation content vs junk router
  index.ts            distill(): load declared projects → model call → output review
  llm/provider.ts     the only place that knows the provider and models
  llm/prompts.ts      system instructions per role (classify, distill)
  llm/schemas.ts      Zod schemas: classification, distillation, declared data
  llm/tools.ts        read-only tool (kept for the query agent; not used in ingestion)
  data/declared.ts    loads, validates and filters declared projects and areas
  utils/review.ts     deterministic checks that decide manual review
evals/
  run.ts, cases.ts, checks.ts   seeded k=5 eval runner for classify() and distill()
probes/
  *.ts                isolated measurements (embeddings pairs, routing n=30, failure modes)
```

## License

MIT
