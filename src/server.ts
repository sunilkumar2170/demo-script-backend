import express, { Request, Response } from "express";
import cors from "cors";
import { v4 as uuidv4 } from "uuid";
import { GenerateRequestSchema, DemoScript, FinalStep } from "./schema";
import { scrapeUrls } from "./scraper";
import { structurePage } from "./structure";

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

app.post("/api/generate-script", async (req: Request, res: Response) => {
  const parsedBody = GenerateRequestSchema.safeParse(req.body);
  if (!parsedBody.success) {
    return res.status(400).json({ error: "Invalid request body", details: parsedBody.error.flatten() });
  }
  const { urls } = parsedBody.data;

  try {
    // 1. Scrape — failures here are per-URL, not fatal to the whole batch.
    const { pages, failures } = await scrapeUrls(urls);

    if (pages.length === 0) {
      return res.status(422).json({
        error: "No pages could be scraped successfully",
        failures,
      });
    }

    // 2. Structure each page independently so one bad page doesn't block the rest.
    const structuringResults = await Promise.allSettled(pages.map((p) => structurePage(p)));

    const structuringFailures: { url: string; error: string }[] = [];
    const allSteps: Omit<FinalStep, "step_id">[] = [];

    structuringResults.forEach((result, i) => {
      const page = pages[i];
      if (result.status === "fulfilled") {
        allSteps.push(...result.value.steps);
      } else {
        structuringFailures.push({
          url: page.url,
          error: result.reason instanceof Error ? result.reason.message : String(result.reason),
        });
      }
    });

    if (allSteps.length === 0) {
      return res.status(422).json({
        error: "Scraping succeeded but no steps could be structured",
        scrapeFailures: failures,
        structuringFailures,
      });
    }

    // 3. Merge into the final sequential script.
    const finalSteps: FinalStep[] = allSteps.map((step, index) => ({
      ...step,
      step_id: index + 1,
    }));

    const demoScript: DemoScript = {
      demo_id: uuidv4(),
      source_url: urls[0],
      steps: finalSteps,
    };

    return res.status(200).json({
      script: demoScript,
      warnings: {
        scrapeFailures: failures,
        structuringFailures,
      },
    });
  } catch (err) {
    console.error("generate-script failed:", err);
    return res.status(500).json({ error: "Internal error generating script" });
  }
});

app.get("/health", (_req, res) => res.json({ ok: true }));

const PORT = process.env.PORT ?? 3001;
app.listen(PORT, () => console.log(`Demo script backend running on port ${PORT}`));
