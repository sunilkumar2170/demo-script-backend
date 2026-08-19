import { z } from "zod";

/**
 * A single step inside a demo script. `action` is a pseudo-command string
 * that the demo agent (or a future browser-automation layer) can parse,
 * e.g. fill_input(selector, value) / click(selector) / navigate(url).
 */
export const StepSchema = z.object({
  title: z.string().min(1),
  talking_point: z.string().min(1),
  action: z.string().min(1),
  expected_ui_state: z.string().nullable(),
});
export type Step = z.infer<typeof StepSchema>;

/** Shape Claude must return for a single scraped page. */
export const PageStepsSchema = z.object({
  steps: z.array(StepSchema),
});
export type PageSteps = z.infer<typeof PageStepsSchema>;

/** A step after merging, with its final sequential id. */
export const FinalStepSchema = StepSchema.extend({
  step_id: z.number().int().positive(),
});
export type FinalStep = z.infer<typeof FinalStepSchema>;

/** Final demo script shape returned by the API — matches the frontend's expected shape. */
export const DemoScriptSchema = z.object({
  demo_id: z.string().uuid(),
  source_url: z.string(),
  steps: z.array(FinalStepSchema),
});
export type DemoScript = z.infer<typeof DemoScriptSchema>;

export const GenerateRequestSchema = z.object({
  urls: z.array(z.string().url()).min(1).max(20),
});
export type GenerateRequest = z.infer<typeof GenerateRequestSchema>;
