import * as cheerio from "cheerio";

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

const FETCH_TIMEOUT_MS = 15_000;

async function fetchWithTimeout(url: string): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} ${res.statusText}`);
    }
    return await res.text();
  } finally {
    clearTimeout(timeout);
  }
}

export async function scrapeUrls(urls: string[]): Promise<ScrapeResult> {
  const pages: ScrapedPage[] = [];
  const failures: ScrapeFailure[] = [];

  for (const url of urls) {
    try {
      const html = await fetchWithTimeout(url);
      const $ = cheerio.load(html);

      NOISE_SELECTORS.forEach((sel) => $(sel).remove());

      const title = $("title").first().text().trim() || url;
      const mainEl = $("main").length ? $("main") : $("article").length ? $("article") : $("body");

      const cleanText = mainEl
        .text()
        .replace(/[ \t]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();

      if (!cleanText) {
        failures.push({ url, error: "No extractable text content found" });
      } else {
        pages.push({ url, title, cleanText });
      }
    } catch (err) {
      failures.push({ url, error: err instanceof Error ? err.message : String(err) });
    }
  }

  return { pages, failures };
}