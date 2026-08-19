import { chromium, Browser } from "playwright";

export interface ScrapedPage {
  url: string;
  title: string;
  cleanText: string;
}

export interface ScrapeFailure {
  url: string;
  error: string;
}

export interface ScrapeResult {
  pages: ScrapedPage[];
  failures: ScrapeFailure[];
}

// Tags that are almost never part of the actual documentation content.
const NOISE_SELECTORS = [
  "nav",
  "footer",
  "header",
  "aside",
  "script",
  "style",
  "noscript",
  "[role='navigation']",
  ".sidebar",
  ".ads",
  ".cookie-banner",
];

/**
 * Scrapes a batch of URLs with a single shared browser instance.
 * Failures are isolated per-URL so one bad page doesn't kill the whole batch.
 */
export async function scrapeUrls(urls: string[]): Promise<ScrapeResult> {
  const browser: Browser = await chromium.launch({ headless: true });
  const pages: ScrapedPage[] = [];
  const failures: ScrapeFailure[] = [];

  try {
    for (const url of urls) {
      const page = await browser.newPage();
      try {
        await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30_000 });

        // Strip noise elements in-page before extracting text so we don't
        // have to fight nav/footer boilerplate in the LLM prompt later.
        await page.evaluate((selectors) => {
          selectors.forEach((sel) => {
            document.querySelectorAll(sel).forEach((el) => el.remove());
          });
        }, NOISE_SELECTORS);

        const title = await page.title();
        const mainHandle =
          (await page.$("main")) ?? (await page.$("article")) ?? (await page.$("body"));

        const cleanText = mainHandle
          ? (await mainHandle.innerText()).replace(/\n{3,}/g, "\n\n").trim()
          : "";

        if (!cleanText) {
          failures.push({ url, error: "No extractable text content found" });
        } else {
          pages.push({ url, title, cleanText });
        }
      } catch (err) {
        failures.push({ url, error: err instanceof Error ? err.message : String(err) });
      } finally {
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }

  return { pages, failures };
}
