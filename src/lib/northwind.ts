/**
 * Northwind Outdoor Co.: a fictional company whose four exports describe the SAME business,
 * so they can be joined. Used for the sample workspace and for the downloadable test dataset.
 *
 *   paid media export ── campaign + day ──▶ GA4 traffic   (UTM campaign tags)
 *   paid media export ── network ≈ source/medium ──▶ GA4 traffic
 *   invoices.Customer ── company name (with "&"/"and", "Co."/"Company", "Inc." variants) ──▶ CRM.Company
 *   all four share one calendar
 *
 * Planted signals:
 *  - google / organic and partner-blog / referral drop ~43% in the last 5 days
 *  - Display Prospecting's UTM tag is broken: only ~12% of its ad clicks arrive tagged, the rest land as "(not set)"
 *  - Glacier Gear Group (Enterprise, biggest overdue balance) hasn't ordered in ~4 months
 *  - Mesa Adventure Co. is "Churned" in the CRM but still owes an overdue invoice
 *  - Email and LinkedIn beat the ROI benchmark; Display is far below; weekend conversions are cheaper
 *  - days-to-pay rising, Enterprise churn above average
 */
export type Cell = string | number | Date | null;
export interface Table { file: string; title?: string[]; headers: string[]; rows: Cell[][] }

function rng(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const iso = (d: Date) => d.toISOString().slice(0, 10);

// name, network, base impressions/day, cpc, ctr, conversion rate, order value, utm source / medium, landing page, share of clicks that arrive tagged
const CAMPAIGNS: [string, string, number, number, number, number, number, string, string, number][] = [
  ['Fall Gear Launch', 'Meta', 3600, 1.1, 0.024, 0.027, 128, 'facebook / paid', '/shop/fall', 0.9],
  ['Holiday Pre-Sale', 'Google Ads', 2600, 1.2, 0.041, 0.031, 112, 'google / cpc', '/shop/holiday', 0.93],
  ['Dealer Partnerships', 'LinkedIn', 2300, 5.6, 0.038, 0.036, 590, 'linkedin / paid', '/dealers', 0.88],
  ['Brand Story Video', 'Meta', 6200, 1.1, 0.014, 0.012, 118, 'facebook / paid', '/story', 0.86],
  ['Cart Retargeting', 'Google Ads', 1800, 1.2, 0.042, 0.038, 116, 'google / cpc', '/cart', 0.94],
  ['Trade Buyer Webinar', 'LinkedIn', 1000, 5.6, 0.041, 0.033, 720, 'linkedin / paid', '/webinar', 0.9],
  ['Member Newsletter', 'Email', 950, 0.55, 0.058, 0.031, 70, 'newsletter / email', '/journal', 0.92],
  ['Search - Brand', 'Google Ads', 2200, 1.2, 0.066, 0.035, 104, 'google / cpc', '/', 0.95],
  ['Trail Reels', 'Instagram', 3500, 1.1, 0.019, 0.021, 112, 'instagram / paid', '/shop', 0.85],
  ['Display Prospecting', 'Display', 5400, 0.9, 0.007, 0.019, 62, 'google / display', '/shop', 0.12],
];
const ORGANIC: [string, string, number, number][] = [['google / organic', '(organic)', 2500, 42], ['partner-blog / referral', '(referral)', 650, 37], ['(direct) / (none)', '(direct)', 1250, 34]];
// query, landing page, impressions/day, usual position, brand?
const QUERIES: [string, string, number, number, boolean][] = [
  ['northwind outdoor', '/', 1500, 1.2, true], ['northwind gear', '/shop', 520, 1.5, true], ['hiking backpack', '/shop', 5200, 4.4, false], ['trail running shoes', '/shop/fall', 4100, 5.2, false],
  ['waterproof jacket men', '/shop', 3600, 6.1, false], ['camping gear wholesale', '/dealers', 1300, 3.3, false], ['outdoor gear dealer', '/dealers', 950, 2.7, false], ['best hiking boots 2026', '/journal', 6100, 7.4, false],
];
// platform, posts/day, [post type, base reach, engagement rate, link-click rate]
const POSTING: [string, number, [string, number, number, number][]][] = [
  ['Instagram', 0.5, [['Reel', 21000, 0.062, 0.0016], ['Carousel', 8800, 0.045, 0.0022], ['Image', 6200, 0.026, 0.0012]]],
  ['LinkedIn', 0.38, [['Article', 5200, 0.022, 0.016], ['Text', 6800, 0.031, 0.006], ['Video', 7400, 0.035, 0.005]]],
  ['Facebook', 0.28, [['Image', 7600, 0.013, 0.004], ['Video', 9200, 0.016, 0.003], ['Link', 5400, 0.009, 0.009]]],
];
const SOCIAL_WEB: [string, string, string, number][] = [['Instagram', 'instagram / social', '/shop', 0.011], ['LinkedIn', 'linkedin / social', '/webinar', 0.047], ['Facebook', 'facebook / social', '/journal', 0.009]];
const CAPTIONS = ['Fall trail picks are in', 'Behind the seams: how we test jackets', 'Dealer spotlight: Cascade Outfitters', '5 boots our team actually hikes in', 'Webinar: stocking for the holiday rush', 'Packing list for a 3-day trek', 'New colours, same waterproofing', 'Why dealers re-order our backpacks', 'Trail Reels: 60 seconds on the ridge', 'Sustainability report 2026'];
const PAGES = ['/', '/shop', '/book-a-demo', '/dealers', '/journal'];
const DEVICES = ['desktop', 'mobile', 'mobile', 'tablet'];
// invoice name, CRM name (deliberately not identical for some), segment, base invoice, days to pay, stop invoicing N days before end, CRM status
const CLIENTS: [string, string, string, number, number, number, string][] = [
  ['Summit Supply Co.', 'Summit Supply Company', 'Enterprise', 41000, 17, 0, 'Active'],
  ['Ridgeline Retail', 'Ridgeline Retail', 'Mid-market', 15500, 25, 0, 'Active'],
  ['Cascade Outfitters', 'Cascade Outfitters', 'Enterprise', 56000, 20, 0, 'Active'],
  ['Pinecrest Sports', 'Pinecrest Sports', 'Mid-market', 23000, 33, 0, 'Active'],
  ['Harbor & Hike', 'Harbor and Hike', 'Mid-market', 30500, 28, 0, 'Active'],
  ['Trailhead Market', 'Trailhead Market', 'SMB', 11800, 14, 0, 'Active'],
  ['Glacier Gear Group', 'Glacier Gear Group Inc.', 'Enterprise', 46000, 37, 122, 'Active'],
  ['Mesa Adventure Co.', 'Mesa Adventure Co', 'Mid-market', 21500, 23, 168, 'Churned'],
];

export function northwind(endDate = new Date()) {
  const r = rng(7741);
  const end = new Date(Date.UTC(endDate.getUTCFullYear(), endDate.getUTCMonth(), endDate.getUTCDate()));
  const days = 365;
  const day = (i: number) => new Date(end.getTime() - (days - 1 - i) * 864e5);
  const noon = (d: Date) => new Date(d.getTime() + 12 * 3600e3);
  const asOf = end.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

  // 1 · paid media (daily × campaign) — and the clicks each campaign sends to the site that day
  const paid: Cell[][] = [];
  const sent: number[][] = [];   // [day][campaign] clicks
  const conv: number[][] = [];   // [day][campaign] conversions
  for (let i = 0; i < days; i++) {
    const d = day(i), dow = d.getUTCDay(), wk = dow === 0 || dow === 6;
    const season = 1 + 0.2 * Math.sin((i / 365) * Math.PI * 2 - 1.1) + (i / days) * 0.3;
    sent.push([]); conv.push([]);
    for (const [name, net, base, cpc, ctr, cvr, aov] of CAMPAIGNS) {
      const impr = Math.round(base * 10 * season * (wk ? 0.5 : 1) * (0.85 + r() * 0.3));
      const clicks = Math.round(impr * ctr * (0.85 + r() * 0.3));
      const spend = +(clicks * cpc * (wk ? 0.78 : 1) * (0.9 + r() * 0.2)).toFixed(2);
      const c = Math.round(clicks * cvr * (wk ? 1.05 : 1) * (0.8 + r() * 0.4));
      const rev = Math.round(c * aov * (0.85 + r() * 0.3));
      paid.push([noon(d), name, net, impr, clicks, spend, c, rev]);
      sent[i].push(clicks); conv[i].push(c);
    }
  }

  // 2 · Search Console: daily clicks by query. Non-brand rankings slip in the last 5 days.
  const r2 = rng(5150), sc: Cell[][] = [], scClicks: number[] = [];
  const ctrAt = (pos: number) => Math.max(0.012, 0.31 * Math.exp(-0.32 * (pos - 1)));
  for (let i = 0; i < days; i++) {
    const d = day(i), wk = [0, 6].includes(d.getUTCDay()), growth = 1 + (i / days) * 0.38, slip = i >= days - 5;
    let tot = 0;
    for (const [q, page, imp, pos, brand] of QUERIES) {
      const p = +(pos + (slip && !brand ? 3.9 : 0) + (r2() - 0.5) * 0.8).toFixed(1);
      const im = Math.round(imp * growth * (wk ? 0.7 : 1) * (0.9 + r2() * 0.2));
      const cl = Math.round(im * ctrAt(p) * (0.9 + r2() * 0.2));
      sc.push([noon(d), q, 'https://northwind.co' + page, cl, im, (cl / im * 100).toFixed(2) + '%', p]); tot += cl;
    }
    scClicks.push(tot);
  }

  // 3 · organic social posts (no spend). Facebook reach is fading; LinkedIn articles send the best traffic.
  const r3 = rng(8821), social: Cell[][] = [];
  const socialClicks: Record<string, number[]> = { Instagram: Array(days).fill(0), LinkedIn: Array(days).fill(0), Facebook: Array(days).fill(0) };
  for (let i = 0; i < days; i++) for (const [plat, perDay, types] of POSTING) {
    if (r3() > perDay) continue;
    const [type, reachBase, eng, click] = types[Math.floor(r3() * types.length)];
    const fade = plat === 'Facebook' ? 1 - (i / days) * 0.45 : 1 + (i / days) * 0.25;
    const reach = Math.round(reachBase * fade * (0.7 + r3() * 0.6)), impr = Math.round(reach * (1.25 + r3() * 0.2));
    const clicks = Math.round(impr * click * (0.8 + r3() * 0.4));
    social.push([noon(day(i)), plat, type, CAPTIONS[Math.floor(r3() * CAPTIONS.length)], impr, reach, Math.round(impr * eng * (0.8 + r3() * 0.4)), clicks, Math.round(reach * 0.004 * (0.5 + r3()))]);
    for (let k = 0; k < 3 && i + k < days; k++) socialClicks[plat][i + k] += clicks * [0.7, 0.2, 0.1][k];
  }

  // 4 · GA4 traffic: organic search (= Search Console clicks), referral, direct, organic social, one row per UTM-tagged campaign, untagged display clicks
  const web: Cell[][] = [];
  for (let i = 0; i < days; i++) {
    const d = iso(day(i)), wk = [0, 6].includes(day(i).getUTCDay()), growth = 1 + (i / days) * 0.38, drop = i >= days - 5;
    for (const [src, camp, base, bounce] of ORGANIC) {
      const hit = drop && src.includes('referral') ? 0.56 : 1;
      const ses = src.includes('organic') ? Math.round(scClicks[i] / 0.92 * (0.97 + r() * 0.06)) : Math.round(base * growth * (wk ? 0.6 : 1) * hit * (0.9 + r() * 0.2));
      const pg = PAGES[Math.floor(r() * PAGES.length)], demo = pg === '/book-a-demo';
      web.push([d, src, camp, pg, DEVICES[Math.floor(r() * 4)], ses, Math.round(ses * (0.77 + r() * 0.06)), Math.round(ses * (2 + r() * 0.7)),
        (bounce + (r() - 0.5) * 6 - (demo ? 15 : 0)).toFixed(1) + '%', Math.round(135 + r() * 120 + (demo ? 160 : 0)), Math.round(ses * (demo ? 0.062 : 0.017) * (0.8 + r() * 0.4))]);
    }
    for (const [plat, src, page, cvr] of SOCIAL_WEB) {
      const ses = Math.round(socialClicks[plat][i] * 0.88 + 25 * growth * (0.8 + r() * 0.4));
      web.push([d, src, '(organic)', page, DEVICES[Math.floor(r() * 4)], ses, Math.round(ses * 0.85), Math.round(ses * (1.8 + r() * 0.6)), (44 + (r() - 0.5) * 8).toFixed(1) + '%', Math.round(110 + r() * 80), Math.round(ses * cvr * (0.8 + r() * 0.4))]);
    }
    CAMPAIGNS.forEach(([name, , , , , , , src, page, tagged], j) => {
      const ses = Math.round(sent[i][j] * tagged * (0.94 + r() * 0.1));
      web.push([d, src, name, page, DEVICES[Math.floor(r() * 4)], ses, Math.round(ses * 0.82), Math.round(ses * (1.6 + r() * 0.6)), (38 + (r() - 0.5) * 8).toFixed(1) + '%', Math.round(95 + r() * 90), Math.round(conv[i][j] * tagged * (0.86 + r() * 0.1))]);
      if (tagged < 0.5) { const lost = Math.round(sent[i][j] * (1 - tagged) * (0.94 + r() * 0.1)); web.push([d, src, '(not set)', page, DEVICES[Math.floor(r() * 4)], lost, Math.round(lost * 0.85), Math.round(lost * 1.3), (71 + (r() - 0.5) * 8).toFixed(1) + '%', Math.round(25 + r() * 30), Math.round(conv[i][j] * (1 - tagged) * 0.85)]); }
    });
  }

  // 3 · invoices (B2B wholesale accounts)
  const inv: Cell[][] = []; let n = 2401;
  const lastInvoice = new Map<string, Date>(), firstInvoice = new Map<string, Date>(), invoicedBy = new Map<string, number>();
  for (let i = 0; i < days; i++) {
    if (r() > 0.36) continue;
    const pick = CLIENTS[Math.floor(r() * CLIENTS.length)];
    const [client, , , base, pd, stop] = pick;
    if (stop && i > days - stop) continue;
    const issue = day(i), due = new Date(issue.getTime() + 30 * 864e5);
    const after = Math.round(pd + (i / days) ** 2 * 27 + (r() - 0.4) * 16);
    const paidD = new Date(issue.getTime() + after * 864e5);
    const paidOk = paidD <= end && r() > 0.06 && !(stop && i > days - stop - 40);
    const amt = Math.round(base * (0.75 + r() * 0.5) * (1 + (i / days) * 0.3));
    inv.push([`NW-${n++}`, client, noon(issue), noon(due), '$' + amt.toLocaleString('en-US') + '.00', paidOk ? noon(paidD) : null, paidOk ? 'Paid' : due < end ? 'Overdue' : 'Open']);
    lastInvoice.set(client, issue); if (!firstInvoice.has(client)) firstInvoice.set(client, issue); invoicedBy.set(client, (invoicedBy.get(client) ?? 0) + amt);
  }

  // 4 · CRM: the wholesale accounts above (under their CRM spelling) + retail accounts
  const cus: Cell[][] = []; let id = 1;
  for (const [client, crm, seg, , , , status] of CLIENTS) {
    const f = firstInvoice.get(client) ?? day(0), l = lastInvoice.get(client) ?? day(0);
    cus.push([`NW-C${String(id++).padStart(4, '0')}`, crm, seg, Math.round((invoicedBy.get(client) ?? 0) * 1.4), Math.max(1, inv.filter(x => x[1] === client).length), iso(f), iso(l), status]);
  }
  const segs: [string, number, number, number][] = [['Enterprise', 52, 47000, 0.2], ['Mid-market', 145, 8800, 0.12], ['SMB', 360, 1750, 0.18]];
  const NAMES = ['Alpine', 'Basecamp', 'Canyon', 'Driftwood', 'Evergreen', 'Fjord', 'Granite', 'Highland', 'Ironwood', 'Juniper', 'Kodiak', 'Larch', 'Moraine', 'Nordic', 'Outpost', 'Prairie', 'Quarry', 'Redwood', 'Sierra', 'Timber', 'Upland', 'Valley', 'Willow', 'Yukon'];
  const KINDS = ['Outfitters', 'Sports', 'Supply', 'Trading', 'Gear', 'Retail', 'Co-op', 'Adventures'];
  for (const [seg, count, ltv, churn] of segs) for (let k = 0; k < count; k++) {
    const first = day(Math.floor(r() * 362)), late = seg === 'Enterprise' && r() < 0.2, ch = r() < churn || late;
    const last = ch ? new Date(first.getTime() + Math.min(end.getTime() - first.getTime(), r() * 200 * 864e5) * (late ? 1 : 0.7)) : new Date(end.getTime() - Math.floor(r() * 25) * 864e5);
    const orders = Math.max(1, Math.round((last.getTime() - first.getTime()) / 864e5 / 30 * (0.6 + r())));
    cus.push([`NW-C${String(id++).padStart(4, '0')}`, `${NAMES[Math.floor(r() * NAMES.length)]} ${KINDS[Math.floor(r() * KINDS.length)]}`, seg, Math.round(ltv * (0.4 + r() * 1.2) * Math.min(1.5, orders / 6)), orders, iso(first), iso(last), ch ? 'Churned' : 'Active']);
  }

  // 7 · hourly detail for the last 14 days (GA4 + ad platforms). Splits the daily rows above by a
  //     typical day-shape, so hourly totals add back up to the daily files exactly.
  const shape = Array.from({ length: 24 }, (_, h) => 0.18 + Math.exp(-((h - 11) ** 2) / 10) + 0.85 * Math.exp(-((h - 20) ** 2) / 5));
  const split = (total: number, wts: number[]) => { const sw = wts.reduce((a, b) => a + b, 0); const raw = wts.map(w => total * w / sw); const base = raw.map(Math.floor); let rest = Math.round(total) - base.reduce((a, b) => a + b, 0); const order = raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0]); for (let k = 0; k < rest; k++) base[order[k % 24][1]]++; return base; };
  const r4 = rng(4242);
  const jitter = () => shape.map(w => w * (0.8 + r4() * 0.4));
  const cut = iso(day(days - 14));
  const webHourly: Cell[][] = [];
  for (const row of web) { const d = String(row[0]); if (d < cut) continue; const w = jitter(); const ses = split(Number(row[5]), w), ke = split(Number(row[10]), w); for (let h = 0; h < 24; h++) if (ses[h] || ke[h]) webHourly.push([d, h, row[1], row[2], row[3], ses[h], ke[h]]); }
  const paidHourly: Cell[][] = [];
  for (const row of paid) { const d = row[0] as Date; if (iso(d) < cut) continue; const w = jitter(); const im = split(Number(row[3]), w), cl = split(Number(row[4]), w), cv = split(Number(row[6]), w), rv = split(Number(row[7]), w); const sw = w.reduce((a, b) => a + b, 0); let left = Number(row[5]);
    for (let h = 0; h < 24; h++) { const sp = h === 23 ? +left.toFixed(2) : +(Number(row[5]) * w[h] / sw).toFixed(2); left -= sp; if (im[h] || cl[h]) paidHourly.push([iso(d), h, row[1], row[2], im[h], cl[h], sp, cv[h], rv[h]]); } }

  const tables: Table[] = [
    { file: '01_paid_media_export', title: ['Northwind Outdoor Co. — Paid media export (Meta, Google Ads, LinkedIn, Email, Instagram, Display)', `Exported ${asOf} · daily · USD`], headers: ['Day', 'Campaign name', 'Network', 'Impr.', 'Link clicks', 'Amount spent (USD)', 'Results', 'Purchase value (USD)'], rows: paid },
    { file: '02_organic_social_posts', headers: ['Publish time', 'Platform', 'Post type', 'Post', 'Impressions', 'Reach', 'Engagements', 'Link clicks', 'Followers gained'], rows: social },
    { file: '03_website_traffic_ga4', headers: ['Date', 'Session source / medium', 'Session campaign', 'Landing page', 'Device category', 'Sessions', 'Active users', 'Views', 'Bounce rate', 'Average session duration', 'Key events'], rows: web },
    { file: '04_search_console_queries', headers: ['Date', 'Query', 'Page', 'Clicks', 'Impressions', 'CTR', 'Position'], rows: sc },
    { file: '05_invoices_fy26', headers: ['Invoice No.', 'Customer', 'Invoice Date', 'Due Date', 'Amount', 'Payment Date', 'Status'], rows: inv },
    { file: '06_customers_crm', headers: ['Customer ID', 'Company', 'Tier', 'Lifetime value', 'Orders', 'Signup date', 'Last order', 'Status'], rows: cus },
    { file: '07_ga4_hourly_last_14_days', headers: ['Date', 'Hour', 'Session source / medium', 'Session campaign', 'Landing page', 'Sessions', 'Key events'], rows: webHourly },
    { file: '08_paid_media_hourly_last_14_days', headers: ['Day', 'Hour', 'Campaign name', 'Network', 'Impr.', 'Link clicks', 'Amount spent (USD)', 'Results', 'Purchase value (USD)'], rows: paidHourly },
  ];
  return tables;
}

/** CSV text for a table (dates as ISO). */
export function toCsv(t: Table) {
  const q = (v: Cell) => v === null ? '' : v instanceof Date ? iso(v) : /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
  return [t.headers.map(h => q(h)).join(','), ...t.rows.map(row => row.map(q).join(','))].join('\n') + '\n';
}
