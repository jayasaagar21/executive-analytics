# Executive Analytics

Many reports in, one answer out. Upload exports from the tools a marketing and finance team already uses (ad platforms, organic social, Google Analytics, Search Console, invoices, CRM). The app profiles each one, finds how they connect, builds one model, and turns it into visuals, then into specific insights: what went well, what went wrong, why, and what to do next.

Live: https://eaad.jayasaagarc.com

## The pipeline

Reverse-engineered from how the leading BI tools get from raw reports to answers:

| Step | What happens here | Borrowed from |
|---|---|---|
| 1 Connect | Excel / CSV uploads, type detected from the headers | Power BI · Get data |
| 2 Profile | Every column typed (text / number / date), grain and date range read, title rows and `Total` footers dropped | Power Query · column profiling |
| 3 Harmonise | One metric vocabulary (`Cost`, `Amount spent` → spend), every traffic source mapped to GA4's default channel groups (Paid Search, Paid Social, Display, Email, Organic Search, Organic Social, Referral, Direct) | Funnel.io / Improvado · common data model |
| 4 Relate | Relationships found in the data: exact value overlap, normalised-name overlap (“Harbor & Hike” ↔ “Harbor and Hike”, “Co.” ↔ “Company”, URL ↔ path), ad network ↔ source / medium, and a shared calendar. Cardinality read from the matched keys; many-to-many links also join on date so totals don't fan out | Power BI model view · Tableau relationships · Looker `relationship` |
| 5 Measure | ROAS, cost per key event, conversion rate, blended ROAS, tagged-click rate: defined once | Looker semantic layer |
| 6 Visualise | Campaign report, overview, reports, analytics | Power BI reports |
| 7 Explain | Period-over-period change, top drivers and detractors, unexpected changes *with the cause when another source explains it*, concentrated contribution, correlated metrics, tracking gaps, pace to goal | Tableau Pulse insight types · Power BI key influencers / “explain the decrease” |
| 8 Answer | Plain-English questions over the same model | Power BI Q&A |

GA4 is the single count for sessions and key events; ad platforms supply spend, impressions and their own conversions and revenue (the gap between the two is reported as over-claiming).

## How it is organised

Complexity falls as you move down the menu. Each step is a reduction of the one before, and the last step is the answer.

| Step | Screens | What you get |
|---|---|---|
| 1 · Reporting | **Reports**, **Campaign report** | Everything, in full: every source, channel, campaign, invoice and customer |
| 2 · Analytics | **Explore**, **Analytics** | What changed and why: hour / day / week / month, slicers, drivers, ROI, forecast |
| 3 · Insights | **Insights**, **Actions** | What to do: at most five decisions, each one finding, one number, one action, one owner, one **Send** button |

- **Insights**: ranked by severity, sudden changes first, then by money at stake. Each card shows the finding, the figure, `Do: …`, the owning team and a date. **Send** opens the drafted message in Gmail, Outlook or your mail app (Settings → Sending). **Actions** adds a 30-minute call and follow-ups. The arrow opens the evidence and *how the number was calculated*.
- **Messages are short on purpose**: the finding with its number, the cause when another source explains it, one ask, one date.
- **Voice** (button on every screen): say or type a command or a question. *“Brief me”*, *“Open insights”*, *“Show the last 30 days”*, *“Message finance about overdue invoices”*, *“Book a meeting about the organic drop”*, *“What happened last week?”*, *“Stop”*. Replies are read in a female English voice (a neural British or American voice when the device has one; choose and preview in Settings → Voice). Browser speech only: no account, no key. Listening needs Chrome, Edge or Safari; typing commands works everywhere.
- **Assistant**: plain-English questions over the same model.
- **Data model**: sources, relationships, Customer 360, SQL export, and the **data checks**.
- **Settings**: targets, AI model, voice, sending, teams and owners.

## No AI needed; AI optional

Every number, chart, insight, action and built-in answer is computed in the browser by ordinary code. Nothing calls a model.

Settings → **AI model** lets each user connect one if they want answers and message drafts phrased by AI:

| Provider | Notes |
|---|---|
| Anthropic · Claude | key from console.anthropic.com |
| OpenAI · GPT | key from platform.openai.com |
| Google · Gemini | key from aistudio.google.com |
| Own / local model | any OpenAI-compatible `/v1` address: Ollama, LM Studio, vLLM, Azure, Groq, Mistral, OpenRouter |

**Load models** asks the provider which models the key can use, so the list is never out of date. The key is stored in that browser only and requests go straight from the browser to the provider. The model receives a summary of computed figures, never the files. **Every figure in an AI answer is checked against that summary; any figure that is not there is flagged to the reader** (`Check before use: …`). If the model fails, the built-in answer is given and says so.

## Accuracy

`npm run verify` (305 checks; `npm run verify:tz` repeats them in four time zones):

- **Independent recomputation**: spend, revenue, clicks, impressions, conversions, ROI and CPA per network, sessions, key events, session-weighted bounce rate, sessions per channel, blended ROAS, Explore totals, outstanding and overdue invoices, days late, aging, monthly revenue, forecast slope, impression-weighted search position and CTR are recomputed from the raw tables with plain loops that share no code with the parser or the model, for 7 / 30 / 90 / 365 days, and must match to the cent.
- **Awkward files**: European numbers (`1.234,56`), day-first dates, `Nov 12, 2026`, `20261112`, Excel serial dates, title rows, total rows, currency text, `(2)` negatives, `1.2K`, quoted commas and line breaks, tabs and semicolons, BOM, look-alike headers (`Cost` vs `Cost / conv.`, `Paid Date` vs an ID).
- **Scale**: a 1,000,000-row, 56 MB export parses in about 7 s and totals exactly; 300,000 distinct rows go through parse, model and Explore in under 4 s.
- **In the app**: the **data checks** panel recomputes on every load: rows read vs kept, unreadable cells, duplicate rows, the same rows in two files, totals reconciled between the files and the charts, missing days, and whether a full previous period exists.

Rules the model follows so a number is never quietly wrong:

- A period-over-period change is shown only when the history covers the whole previous period; otherwise it says so.
- Invoice status and days late are worked out against today on every load, not frozen at upload.
- Number and date formats are decided once per file from all values, never per cell, and dates never pass through the machine's time zone.
- A file whose contents are already uploaded is refused; rows shared between two files fail a data check.
- Unreadable cells are counted and reported, not turned into zeros.
- Traffic anomalies need both the threshold in Settings and three standard errors against the previous four weeks.
- “Next month” in the forecast is the next calendar month, fitted on complete months only, with a 90% band.

What it cannot promise: it can only be as right as the exports. A wrong UTM tag, a platform that over-claims conversions or a mislabelled column produces a correct sum of wrong inputs; the tracking-gap, over-claim and data-check findings exist to surface exactly those.

## Large files

- Files are read in a background worker (up to 300 MB each), so the page stays responsive.
- CSV is read by a single-pass reader; Excel by SheetJS.
- Exports above 50,000 rows are rolled up to the grain the reports use (date × campaign × network, date × source × page × device, date × query × page). Sums add, rates are re-weighted, every total is unchanged.
- The model, relationships, campaign report and Explore are single-pass over the rows.
- Limit: everything runs in the browser's memory. Tens of millions of distinct rows need a warehouse; **Export schema (SQL)** on the Data model page gives the tables, keys and views to move there.

## Compared with other tools

See [COMPETITORS.md](COMPETITORS.md) for what was taken from Power BI, Tableau Pulse, ThoughtSpot, Looker, Sigma, Hex, Funnel, Supermetrics, Whatagraph and AgencyAnalytics, and what is deliberately different.

## Sources it understands

| Type | Needs at least | Uses if present |
|---|---|---|
| Paid media (Meta, Google Ads, LinkedIn, …) | Spend | Date, Campaign, Network, Impressions, Clicks, Results, Revenue |
| Organic social posts | Engagements | Publish time, Platform, Post type, Post, Impressions, Reach, Link clicks, Followers |
| Website analytics (GA4) | Sessions | Date, Source / medium, **Session campaign**, Landing page, Device, Users, Views, Bounce rate, Duration, Key events |
| Search Console | Position | Date, Query, Page, Clicks, Impressions, CTR |
| Invoices | Amount | Invoice #, Customer, Invoice / Due / Payment date, Status |
| Customers (CRM) | Lifetime value | Customer ID, Company, Tier, Orders, Signup date, Last order, Status |

Paid media and GA4 exports may include an **Hour** column (or a date-time). Hourly rows power the Hour view; at day level the daily file is used and hourly rows only fill days it doesn't cover, so nothing is counted twice.

Column names are matched by alias (`Impr.`, `Amount spent (USD)`, `Results`, `Purchase value`, `Key events`, `Avg. position`…). Title rows above the header, currency strings, `(negatives)`, percentages, Excel dates and `dd/mm/yyyy` are handled.

## Test data

`sample-data/` holds the **Northwind Outdoor Co.** dataset: six exports (plus hourly GA4 and paid detail for the last 14 days) for the same fictional business over 12 months, built so they join (UTM campaign tags, company names with spelling variants, page URLs, one calendar). Planted signals: an organic-search drop caused by non-brand ranking loss, a partner referral drop, a broken UTM tag on Display, platforms over-claiming conversions vs GA4, fading Facebook reach, organic LinkedIn converting 2× paid social, an Enterprise client that owes money and stopped ordering, a churned client with an unpaid invoice. See `sample-data/README.txt`.

Regenerate it for any end date: `npx tsx scripts/make-dataset.ts sample-data 2026-11-12`. **Load sample** in the app uses the same generator.

## Roles

| | Marketing (paid + organic) | Website (+ Search Console) | Finance | Customers | Upload | Delete |
|---|---|---|---|---|---|---|
| Admin | ✓ | ✓ | ✓ | ✓ | ✓ | any file |
| Executive | read | read | read | read | – | – |
| Manager | ✓ | ✓ | – | – | ✓ | own files |

Demo mode: any email + password signs in and every role can be chosen. With Supabase, the role in `profiles` is the ceiling: Admins can view as any role, everyone else as their own.

## Run it

```bash
npm install
npm run dev            # http://localhost:5173
npm test               # smoke run + the 305-check verification suite
npm run verify:tz      # the same suite in four time zones
```

With no `.env` it runs as a demo workspace in the browser (IndexedDB).

## Connect Supabase (real accounts and shared data)

1. `cp .env.example .env`, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
2. Apply `supabase/migrations` in order (`supabase db push`). `20261112120000_real_auth_and_rls.sql` adds profiles, roles, folders, RLS and the private `documents` bucket; `20261114120000_organic_and_search_folders.sql` adds the Organic social and Search Console folders.
3. Authentication → Email on; Multi-factor → TOTP on. The first account to sign up becomes Admin.

## Server-side AI (optional, legacy)

Most teams should use Settings → AI model instead. A workspace-wide key kept on the server is still supported:

```bash
supabase functions deploy ask
supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
```

The browser sends a summary of what the signed-in role can see (KPIs, channel scorecard, relationships, findings; never raw files). Without the function the assistant uses built-in answers from the same model.

## Deploy

Vercel (or any static host): build `npm run build`, output `dist`. Pushing to `main` redeploys.

## Code map

```
src/lib/csv.ts         single-pass CSV reader (quotes, delimiters, encodings)
src/lib/parser.ts      file → clean rows (header matching, per-file formats, quality report, roll-up); parse.worker.ts runs it off the main thread
src/lib/checks.ts      data checks and reconciliation
src/lib/llm.ts         optional AI model (Claude, GPT, Gemini, own) and the figure guard
src/lib/converse.ts    commands and questions, typed or spoken
src/lib/relations.ts   sources → profiles, relationships, joined views, SQL schema
src/lib/campaign.ts    channel harmonisation, blended measures, went well / wrong / do next
src/lib/explore.ts     fact table, grain/range/slicer aggregation, period parser, narrative
src/lib/actions.ts     insight → owner, root cause, email, meeting, follow-ups; mail/calendar links
src/lib/time.ts        hour/day/week/month buckets; hourly vs daily de-duplication
src/lib/voice.ts       speech in/out, voice choice (Web Speech API)
src/lib/analytics.ts   the model: KPIs, series, forecast, insights (single- and cross-source), AI digest
src/lib/assistant.ts   question → answer (Edge Function, Claude, or built-in)
src/lib/northwind.ts   the linked six-source test dataset
src/lib/store.ts       persistence (Supabase / IndexedDB) and folder access rules
src/state/             auth (sign-in, role picker), data, toasts
src/views/             screens: Overview, Campaign report, Data model, Reports, Analytics, Insights, Documents, Assistant, Settings, Auth
supabase/              migrations and the `ask` Edge Function
scripts/               smoke test, verification suite, dataset generator
```
