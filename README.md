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

## Screens

- **Sign in → choose a role**: plain email + password (demo account `jsagar@gnanalytica.com`), then pick Admin, Executive or Manager. Switch role any time from the sidebar.
- **Explore** (Power BI-style): Hour / Day / Week / Month grain, a range slider over the whole history, channel and campaign slicers, click-to-filter bars, KPI cards against the previous period, a weekday × hour heat map, and a box where you type or say *“What happened during the week of Nov 2?”*: the view re-sets itself and a narrative explains the period. Every change re-computes every visual.
- **Insights → Take action**: each insight shows where it went wrong (with evidence from the joined sources), who owns it, and three ready actions: an email draft (open in Gmail, Outlook or your mail app), a meeting with agenda (Google Calendar or .ics invite), and follow-up tasks with due dates. Claude can rewrite the email when AI is connected.
- **Actions**: every email, meeting and follow-up started from an insight, with owner, due date and status; export as CSV.
- **Overview**: one-sentence story, KPIs, revenue against target with forecast, what needs attention, funnel, ROI by channel, weekly rhythm, top campaigns.
- **Campaign report**: summary, what went well, what went wrong (with the explanation), what to do next, channel scorecard (paid and organic side by side), paid vs organic traffic with spend, Search Console vs GA4, campaign journey (ad click → tagged session → key event → revenue), organic social by platform and format, search queries that moved.
- **Data model**: the eight-step pipeline, a model-view diagram of the sources and their relationships, the relationship table, Customer 360 (invoices × CRM), spend vs traffic correlation, and **Export schema (SQL)** (Postgres tables, join indexes, a `normalise_name()` function and `campaign_journey` / `customer_360` views).
- **Assistant**: plain-English questions, including about periods (*“What happened in the last 7 days?”*); answers carry suggested actions. Optional voice: speak the question (mic button) and hear the answer (Voice replies), using the browser's built-in speech (Chrome, Edge, Safari; no keys or server).
- **Settings → Teams and owners**: which team and email each kind of problem routes to.
- **Reports**, **Analytics**, **Documents**, and **⌘K** search.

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
npm test               # sample through parser, model, relationships and campaign report
```

With no `.env` it runs as a demo workspace in the browser (IndexedDB).

## Connect Supabase (real accounts and shared data)

1. `cp .env.example .env`, set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
2. Apply `supabase/migrations` in order (`supabase db push`). `20261112120000_real_auth_and_rls.sql` adds profiles, roles, folders, RLS and the private `documents` bucket; `20261114120000_organic_and_search_folders.sql` adds the Organic social and Search Console folders.
3. Authentication → Email on; Multi-factor → TOTP on. The first account to sign up becomes Admin.

## AI answers

```bash
supabase functions deploy ask
supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
```

The browser sends a summary of what the signed-in role can see (KPIs, channel scorecard, relationships, findings; never raw files). Without the function the assistant uses built-in answers from the same model.

## Deploy

Vercel (or any static host): build `npm run build`, output `dist`. Pushing to `main` redeploys.

## Code map

```
src/lib/parser.ts      file → clean rows (header detection, aliases, coercion, footers)
src/lib/relations.ts   sources → profiles, relationships, joined views, SQL schema
src/lib/campaign.ts    channel harmonisation, blended measures, went well / wrong / do next
src/lib/explore.ts     fact table, grain/range/slicer aggregation, period parser, narrative
src/lib/actions.ts     insight → owner, root cause, email, meeting, follow-ups; mail/calendar links
src/lib/time.ts        hour/day/week/month buckets; hourly vs daily de-duplication
src/lib/voice.ts       optional speech in/out (Web Speech API)
src/lib/analytics.ts   the model: KPIs, series, forecast, insights (single- and cross-source), AI digest
src/lib/assistant.ts   question → answer (Edge Function, Claude, or built-in)
src/lib/northwind.ts   the linked six-source test dataset
src/lib/store.ts       persistence (Supabase / IndexedDB) and folder access rules
src/state/             auth (sign-in, role picker), data, toasts
src/views/             screens: Overview, Campaign report, Data model, Reports, Analytics, Insights, Documents, Assistant, Settings, Auth
supabase/              migrations and the `ask` Edge Function
scripts/               smoke test, dataset generator
```
