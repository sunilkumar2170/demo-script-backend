import { GoogleGenerativeAI } from "@google/generative-ai";
import { PageSteps, PageStepsSchema } from "./schema";
import { ScrapedPage } from "./scraper";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY ?? "");

const SYSTEM_PROMPT = `You convert a documentation page into a structured demo script for a sales agent to perform live.

Return ONLY valid JSON matching exactly this shape, with no markdown fences and no commentary:
{
  "steps": [
    {
      "title": string,               // short label for this step
      "talking_point": string,       // what the agent should say to the prospect
      "action": string,              // a pseudo-command: fill_input(selector, value) | click(selector) | navigate(url) | wait(ms)
      "expected_ui_state": string | null  // what the UI should look like after the action, or null if not applicable
    }
  ]
}

Rules:
- Break the page into 3-8 logical demo steps. Do not pad with trivial steps.
- talking_point should sound like something a human presenter would say, not a copy of the doc text.
- action must be a single pseudo-command string; invent plausible selectors from context if the docs don't give real ones (prefer data-testid style selectors).
- Never include real credentials, API keys, or personal data — use obvious placeholders like 'demo@example.com'.
- If the page has no demoable content, return { "steps": [] }.`;

interface StructureOptions {
  model?: string;
  maxRetries?: number;
}

/**
 * Sends one scraped page to Gemini and returns validated steps.
 * On a schema-invalid response, retries once with the validation error
 * appended so the model can self-correct.
 */
export async function structurePage(
  page: ScrapedPage,
  options: StructureOptions = {}
): Promise<PageSteps> {
  // gemini-1.5-flash is on the free tier (generous daily rate limit) — good fit
  // for a build exercise; swap to gemini-1.5-pro if quality needs a bump.
 const modelName = options.model ?? "gemini-3.5-flash-lite";
  const maxRetries = options.maxRetries ?? 1;

  const model = genAI.getGenerativeModel({
    model: modelName,
    systemInstruction: SYSTEM_PROMPT,
    generationConfig: {
      responseMimeType: "application/json",
    },
  });

  let lastRawText = "";
  let lastError = "";

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const userPrompt =
      attempt === 0
        ? `Page title: ${page.title}\nSource URL: ${page.url}\n\nPage content:\n${page.cleanText}`
        : `Your previous response was invalid JSON for the required schema.\n\nValidation error:\n${lastError}\n\nYour previous response:\n${lastRawText}\n\nPlease return ONLY corrected JSON matching the schema exactly.`;

    const result = await model.generateContent(userPrompt);
    const rawText = result.response.text();
    lastRawText = rawText;

    try {
      const cleaned = rawText.replace(/^```json\s*|\s*```$/g, "").trim();
      const parsed = JSON.parse(cleaned);
      const validated = PageStepsSchema.parse(parsed);
      return validated;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      if (attempt === maxRetries) {
        throw new Error(
          `Failed to get valid structured steps for ${page.url} after ${maxRetries + 1} attempt(s): ${lastError}`
        );
      }
      // otherwise loop and retry with the correction prompt
    }
  }

  throw new Error(`Unexpected: no result for ${page.url}`);
}
