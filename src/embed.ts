import { embed, embedMany, type EmbeddingModel } from "ai";
import type { Chunk } from "./chunk";
import { classifyFailure, type NextStep } from "./index";
import { models } from "./llm/provider";

export const DEFAULT_MAX_PARALLEL_CALLS = 5;

export type EmbeddedChunk = Chunk & {
  embedding: number[];
  embeddingModel: string;
};

export type EmbedChunksResult =
  | {
      status: "embedded";
      chunks: EmbeddedChunk[];
      tokens: number;
      httpCalls: number;
    }
  | { status: "failed"; nextStep: NextStep; error: Error };

export type EmbedQueryResult =
  | {
      status: "embedded";
      embedding: number[];
      embeddingModel: string;
      tokens: number;
    }
  | { status: "failed"; nextStep: NextStep; error: Error };

function modelIdOf(model: EmbeddingModel): string {
  return typeof model === "string" ? model : model.modelId;
}

export async function embedChunks(
  chunks: Chunk[],
  model: EmbeddingModel = models.embeddingModel,
  maxParallelCalls: number = DEFAULT_MAX_PARALLEL_CALLS,
): Promise<EmbedChunksResult> {
  if (chunks.length === 0) {
    return { status: "embedded", chunks: [], tokens: 0, httpCalls: 0 };
  }

  try {
    const result = await embedMany({
      model,
      values: chunks.map((chunk) => chunk.text),
      maxParallelCalls,
    });
    const embeddedChunks = chunks.map((chunk, index) => ({
      ...chunk,
      embedding: result.embeddings[index],
      embeddingModel: modelIdOf(model),
    }));
    return {
      status: "embedded",
      chunks: embeddedChunks,
      tokens: result.usage.tokens,
      httpCalls: result.responses?.length ?? 1,
    };
  } catch (error) {
    const nextStep = classifyFailure(error);
    if (nextStep) {
      return { status: "failed", nextStep, error: error as Error };
    }
    throw new Error("Failed to embed chunks", { cause: error });
  }
}

export async function embedQuery(
  query: string,
  model: EmbeddingModel = models.embeddingModel,
): Promise<EmbedQueryResult> {
  if (query.trim() === "") {
    return {
      status: "failed",
      nextStep: "manual-review",
      error: new Error("Query cannot be empty"),
    };
  }

  try {
    const result = await embed({ model, value: query });
    return {
      status: "embedded",
      embedding: result.embedding,
      embeddingModel: modelIdOf(model),
      tokens: result.usage.tokens,
    };
  } catch (error) {
    const nextStep = classifyFailure(error);
    if (nextStep) {
      return { status: "failed", nextStep, error: error as Error };
    }
    throw new Error("Failed to embed query", { cause: error });
  }
}
