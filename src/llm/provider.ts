import { createOpenAI } from "@ai-sdk/openai";
import type { EmbeddingModel } from "ai";

(() => {
  if (!process.env.NAN_BASE_URL) {
    throw new Error("Missing NAN_BASE_URL  config");
  }

  if (!process.env.NAN_API_KEY) {
    throw new Error("Missing NAN_API_KEY  config");
  }
})();

type NaNModelId = "mimo-v2.6-flash" | "glm5.3-flash";

export const EMBEDDING_MODEL_ID = "qwen3-embedding" as const;
export const NAN_MAX_EMBEDDINGS_PER_CALL = 32;

const NaNProvider = createOpenAI({
  baseURL: process.env.NAN_BASE_URL,
  apiKey: process.env.NAN_API_KEY,
});

// /chat/completions, not /responses: NaN recommends it and may retire /responses,
// and only this endpoint forwards `seed` (needed to repeat eval runs).
const nanModel = (modelId: NaNModelId) => NaNProvider.chat(modelId);

// Override @ai-sdk/openai's 2048 batch default with NaN's 32-item limit for qwen3-embedding.
function nanEmbeddingModel(modelId: typeof EMBEDDING_MODEL_ID): EmbeddingModel {
  const base = NaNProvider.embedding(modelId);
  return {
    specificationVersion: "v4",
    provider: base.provider,
    modelId,
    supportsParallelCalls: true,
    maxEmbeddingsPerCall: NAN_MAX_EMBEDDINGS_PER_CALL,
    doEmbed: (opts) => base.doEmbed(opts),
  };
}

export const models = {
  saveModel: nanModel("mimo-v2.6-flash"),
  queryModel: nanModel("glm5.3-flash"),
  embeddingModel: nanEmbeddingModel(EMBEDDING_MODEL_ID),
};
