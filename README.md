# Demo Script Backend

Turns a list of documentation URLs into a structured, editable demo script.

## Flow
`urls[] → scrape (Playwright) → structure per-page (Claude, Zod-validated) → merge → JSON`

## Setup
```bash
npm install
npx playwright install chromium
export GEMINI_API_KEY=your_key_here   # free key: aistudio.google.com/apikey
npm run dev
```

## API
`POST /api/generate-script`
```json
{ "urls": ["https://docs.example.com/getting-started"] }
```

Returns:
```json
{
  "script": {
    "demo_id": "uuid",
    "source_url": "https://docs.example.com/getting-started",
    "steps": [
      {
        "step_id": 1,
        "title": "...",
        "talking_point": "...",
        "action": "fill_input('[data-testid=\"email\"]', 'demo@example.com')",
        "expected_ui_state": "..."
      }
    ]
  },
  "warnings": {
    "scrapeFailures": [],
    "structuringFailures": []
  }
}
```

This shape matches what the ScriptReviewer frontend expects — feed `script` directly into the frontend's step store.

## Design decisions
- **Per-page structuring, not one giant prompt.** Each scraped page is sent to Claude separately so one long/noisy page can't blow the context budget or drag down the whole batch's output quality.
- **Zod validation with one self-correction retry.** LLM output is parsed and validated; on failure, the invalid JSON + the Zod error is sent back to the model once before giving up on that page. This catches most formatting slips without infinite-looping on genuinely bad pages.
- **Failures are isolated per URL**, both at the scrape stage and the structuring stage, using `Promise.allSettled`. A batch of 10 URLs where 1 fails still returns a usable script from the other 9, with failures reported separately instead of silently dropped.
- **No real credentials ever.** The system prompt explicitly forbids real secrets and forces placeholder values in generated `action` commands.
- **Gemini 1.5 Flash over a paid LLM API.** Free tier, generous rate limits, and native `responseMimeType: "application/json"` support (the SDK enforces JSON mode itself, reducing how often the self-correction retry is even needed). Swapping to a different provider later only touches `structure.ts` — the rest of the pipeline (scraper, schema, merge, endpoint) is provider-agnostic.
