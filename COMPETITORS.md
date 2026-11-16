# Competitor analysis

Reviewed November 2026. What each tool does best, what it costs the user, and what Executive Analytics took from it.

## BI platforms

| Tool | Best at | Weak at | Taken here |
|---|---|---|---|
| **Power BI** (Copilot) | Model view, relationships with cardinality, slicers and cross-filtering, Smart Narrative summaries | Needs a clean Fabric model and paid capacity; narratives are templated and do not show their logic; Copilot can fill gaps with plausible numbers; no pushed digests | Model view and cardinality; slicers, range slider, click-to-filter; narration of the selected period. Different: every figure is computed first and an AI answer's figures are checked against the data |
| **Tableau Pulse** | A statistical service finds trends, outliers and drivers on metrics defined once, then words them; digests | Cloud only; cannot answer about fields outside the metric layer | Insight types (unexpected change, top driver, detractor, concentration, correlated metric); statistical test before an anomaly is raised; ranking; the spoken **Brief me** digest |
| **ThoughtSpot** (Spotter) | Search-style questions; visible tokens so the user can see how a question was read | Depends on a modelled warehouse | Period questions show what was understood; commands and questions share one box |
| **Looker** | One semantic layer: a metric is defined once and every chart and answer uses it; exposes reasoning steps | Needs LookML and a warehouse | One metric vocabulary (ROAS, cost per key event, conversion rate) used by reports, Explore, insights and the assistant; **how it was calculated** on each insight |
| **Sigma** | Each step of an AI answer can be inspected and edited | AI metrics are temporary | Evidence and calculation behind every insight |
| **Hex** | Every AI answer is backed by an auditable notebook | Analyst tool, not an executive one | The verification suite and in-app data checks play that role |

## Marketing reporting

| Tool | Best at | Weak at | Taken here |
|---|---|---|---|
| **Funnel** | Harmonising sources into one model with naming rules, targets and budgets | Pricing is hard to forecast | Channel harmonisation onto GA4 default channel groups; one calendar; targets and benchmarks in Settings |
| **Supermetrics** | 170+ connectors into sheets, BI tools and warehouses | Connectors, not answers | Deliberately not copied: this works from exports, with no API connection to set up or pay for |
| **Whatagraph** | Polished client reports with drafted commentary | High entry price | Campaign report with a written summary: went well, went wrong, do next |
| **AgencyAnalytics** | Cheap per-client dashboards and portals | No warehouse export | Roles (Admin / Executive / Manager) and per-folder access; SQL schema export |

## Where this differs on purpose

1. **No connection to set up.** Files in, answers out. No connector, warehouse, capacity or per-seat AI licence is required.
2. **AI is optional and checked.** The app works with no model. A user can connect Claude, GPT, Gemini or their own, and any figure the model states that is not in the computed data is flagged.
3. **It ends in an action, not a chart.** Reporting → analytics → insights → one drafted message with one ask and one date, and a tracked follow-up.
4. **Cross-source causes.** A traffic drop is joined to Search Console rankings, ad clicks to tagged sessions, invoices to CRM status, so an insight carries its cause when another source explains it.
5. **Voice.** Commands and questions by voice on every screen, with spoken replies, using the browser only.

## Not matched

- Live connectors and scheduled refresh (Supermetrics, Funnel, Power BI).
- Pushed digests by email or Slack on a schedule (Tableau Pulse).
- Warehouse-scale data: the browser handles millions of exported rows, not billions.
- Multi-touch attribution and media-mix modelling.

Sources: [Power BI Copilot vs Tableau Pulse](https://querio.ai/articles/power-bi-copilot-vs-tableau-pulse-enterprise-ai-bi-compared) · [AI BI tools compared](https://www.holistics.io/bi-tools/ai-analytics/) · [Marketing reporting tools 2026](https://blog.coupler.io/?p=33824)
