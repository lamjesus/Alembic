// classify(): decides whether extracted text is content to distill or junk, before distill() runs.
// Spec by the author (lesson 011, Part C, 2026-12-02):
// - Receives the extracted text; returns a label ("content" | "junk") and the model's reason.
// - Empty text is junk without calling the model (rule moved here from distill()).
// - Model: mimo-v2.6-flash for now, the same one distill() uses.
// - Instructions: CLASSIFY_INSTRUCTIONS (the author's wording).
import { generateText, Output, type LanguageModel } from "ai";
import { classifyFailure, type NextStep } from "./index";
import { models } from "./llm/provider";
import { CLASSIFY_INSTRUCTIONS } from "./llm/prompts";
import { ClassificationSchema } from "./llm/schemas";

export type Classification = { label: "content" | "junk"; reason: string };

export type ClassifyResult =
  | { status: "classified"; classification: Classification }
  | { status: "failed"; nextStep: NextStep; error: Error };

export async function classify(
  text: string,
  model: LanguageModel = models.saveModel,
): Promise<ClassifyResult> {
  if (text.trim() === "") {
    return { status: "classified", classification: { label: "junk", reason: "empty text" } };
  }
  try {
    const result = await generateText({
      model,
      prompt: text,
      instructions: CLASSIFY_INSTRUCTIONS,
      output: Output.object({ schema: ClassificationSchema }),
    });
    return { status: "classified", classification: result.output };
  } catch (error) {
    // Same error mapping as distill(): unmapped statuses are rethrown.
    const nextStep = classifyFailure(error);
    if (nextStep) {
      return { status: "failed", nextStep, error: error as Error };
    }
    throw new Error("Failed to classify content", { cause: error });
  }
}
