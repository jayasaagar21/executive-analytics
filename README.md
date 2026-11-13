# Executive Analytics 2.0

The Bolt "Executive AI Analytics Dashboard", finished: every screen is computed from files you upload, sign-in is real, data is saved, and the assistant answers from your data.

## What changed from the Bolt version

| Before (Bolt v20) | Now |
|---|---|
| Charts and insights were hard-coded sample data; some numbers changed randomly on every reload | Every KPI, chart, insight and answer is computed from uploaded rows (`src/lib/analytics.ts`) |
| Sign-in accepted any password; "2FA" accepted any 6 digits; role chosen from a dropdown | Supabase email + password, real TOTP two-step verification, role stored on the server and changed only by an Admin |
| Uploads lived in memory and vanished on refresh | Saved to Supabase (rows in `document_data`, original file in private Storage) or, without a backend, to the browser's IndexedDB |
| Database policies were `USING (true)`: any signed-in user could read and delete everything | Row-level security by owner and role, per folder (`supabase/migrations/20261112120000_real_auth_and_rls.sql`) |
| Assistant matched keywords against sample data | Claude answers from a digest of *your* data through an Edge Function (key kept server-side); built-in answers when AI isn't set up |
| `alert()` pop-ups | In-page toasts and two-step confirm buttons |

Same stack as Bolt, on current versions: React 19, Vite 8, Tailwind 4, TypeScript 6, Recharts 3, SheetJS, Supabase JS 2.

## Screens

- **Overview**: a one-sentence story generated from the data, six KPIs, revenue against target with a forecast, what needs attention, the conversion journey, ROI by channel against your benchmark, weekly spend rhythm, top campaigns.
- **Reports**: Marketing, Website, Finance and Customers tabs with sortable, exportable tables.
- **Analytics**: three questions in order: are we growing (won vs lost customers, retention curves by segment), is the money working (ROI vs benchmark, spend vs revenue map, channel efficiency matrix), where is this heading (trend forecast with a 90% range).
- **Insights**: generated from the data: traffic anomalies, channels above or below benchmark, cheaper weekends, overdue invoices, slower payers, segment churn, forecast vs target. Dismissed insights are remembered.
- **Documents**: folders with role-based access, upload with type detection and column preview, toggles for dashboards and assistant, preview, download, delete.
- **Assistant**: chat with suggested questions built from your data, sources shown under each answer.
- **Settings**: profile, theme (light/dark/system), period, currency, monthly target, ROI benchmark, order value, anomaly threshold; password and two-step verification; Admins manage roles.
- **⌘K / Ctrl+K** jumps to any screen, campaign, client, page or insight.

## Roles

| | Marketing | Website | Finance | Customers | Upload | Delete |
|---|---|---|---|---|---|---|
| Admin | ✓ | ✓ | ✓ | ✓ | ✓ | any file |
| Executive | read | read | read | read | – | – |
| Manager | ✓ | ✓ | – | – | ✓ | own files |

The first account to sign up becomes Admin; everyone after starts as Manager.

## Uploading data

Excel (`.xlsx`, `.xls`) or CSV. The type is detected from the headers; common names are recognised (`Cost`, `Amount Spent`, `Results`, `Ad Name`, `Network`…). Title rows above the header, currency symbols, `(negatives)`, Excel dates, `dd/mm/yyyy`, and `Total` footer rows are handled. Templates for each type are in the upload dialog.

| Type | Needs at least | Uses if present |
|---|---|---|
| Marketing campaigns | Spend | Date, Campaign, Platform, Impressions, Clicks, Conversions, Revenue |
| Invoices | Amount | Invoice #, Client, Issue Date, Due Date, Paid Date, Status |
| Website analytics | Sessions | Date, Source, Landing Page, Users, Pageviews, Bounce Rate, Avg Session Duration, Conversions |
| Customers | Total Spent | Customer ID, Name, Segment, Orders, First Purchase, Last Purchase, Status |

Without a Revenue column, campaign revenue is estimated at the average order value in Settings, and the app says so wherever it's shown.

## Run it

```bash
npm install
npm run dev            # http://localhost:5173
```

With no `.env`, it runs as a **demo workspace**: no account needed, data saved in the browser. Click "Load sample workspace" to explore with generated data.

## Connect Supabase (real accounts and shared data)

The Bolt project already has a Supabase database ("Bolt Database"), so you can use that one or a new project.

1. `cp .env.example .env` and fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (Project Settings → API).
2. Apply the migrations in order (SQL editor, or `supabase db push`). The first two are the Bolt originals; `20261112120000_real_auth_and_rls.sql` adds profiles, roles, folders, the new policies, settings and the private `documents` bucket. It is safe to run on the existing Bolt database.
3. Authentication → Providers → Email: on. Authentication → Multi-factor: enable TOTP.
4. Sign up. The first account becomes Admin.

## Turn on AI answers

```bash
supabase functions deploy ask
supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
# optional: supabase secrets set ANTHROPIC_MODEL=claude-sonnet-5-5
```

The browser sends a ~7 KB summary of the data the signed-in user can see (never raw files). Token usage is logged to `ai_usage` (Admins can read it). Without the function, the assistant uses built-in answers computed from the same data.

## Deploy

`npm run build` → static files in `dist/`. Works on Netlify, Vercel, Bolt hosting or any static host. Set the two `VITE_` variables in the host's environment.

`npm run build:preview` makes a single self-contained HTML file (demo mode) in `dist-preview/`.

## Code map

```
src/lib/parser.ts      file → clean rows (header detection, aliases, type coercion)
src/lib/analytics.ts   rows → model: KPIs, series, funnel, matrix, cohorts, forecast, insights, AI digest
src/lib/assistant.ts   question → answer (Edge Function, Claude, or built-in)
src/lib/store.ts       persistence: CloudStore (Supabase) / LocalStore (IndexedDB), folder access rules
src/lib/sample.ts      seeded sample workspace (4 CSVs with planted signals)
src/state/             auth, data and toast providers
src/views/             the seven screens and sign-in
supabase/              migrations and the `ask` Edge Function
scripts/smoke.ts       `npm test`: runs the sample through the parser and engine
```
