/**
 * Sample workspace: four realistic CSV files generated with a fixed seed, so every
 * screen has something to show before real files are uploaded. They go through the
 * same parser and storage as an upload, and are marked "sample" so they can be
 * removed in one click.
 *
 * Planted signals the engine should find: LinkedIn B2B beats the ROI benchmark,
 * weekend CPA is lower than weekday, a referral/organic traffic drop in the last 5
 * days, rising days-to-pay with several overdue invoices, and Enterprise churn.
 */
import { rowsToCsv } from './parser';
import type { DocumentType, Row } from './types';

function rng(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const iso = (d: Date) => d.toISOString().slice(0, 10);

export function sampleFiles(now = new Date()): { file: File; type: DocumentType; folder: string }[] {
  const r = rng(20261112);
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const days = 365;
  const day = (i: number) => new Date(end.getTime() - (days - 1 - i) * 864e5);

  // ── marketing: daily rows per campaign ──
  // name, platform, base impressions, cpc, ctr, conversion rate, order value
  const camps = [
    ['Product Launch Video', 'Facebook', 3400, 1.15, 0.024, 0.026, 120],
    ['Summer Sale', 'Google', 2400, 1.15, 0.040, 0.030, 104],
    ['B2B Lead Gen', 'LinkedIn', 2500, 5.8, 0.040, 0.035, 560],
    ['Brand Awareness', 'Facebook', 6000, 1.15, 0.015, 0.013, 120],
    ['Retargeting', 'Google', 1700, 1.15, 0.040, 0.036, 110],
    ['Executive Webinar', 'LinkedIn', 1100, 5.8, 0.040, 0.034, 700],
    ['Newsletter Promos', 'Email', 900, 0.6, 0.055, 0.030, 66],
    ['Search Brand Terms', 'Google', 2100, 1.15, 0.065, 0.034, 100],
    ['Instagram Reels', 'Instagram', 3600, 1.15, 0.018, 0.020, 110],
    ['Display Prospecting', 'Display', 5200, 0.9, 0.007, 0.020, 64],
  ] as const;
  const mk: Row[] = [];
  for (let i = 0; i < days; i++) {
    const d = day(i); const dow = d.getUTCDay(); const weekend = dow === 0 || dow === 6;
    const season = 1 + 0.18 * Math.sin((i / 365) * Math.PI * 2 - 1.2) + i / days * 0.35;
    for (const [name, platform, baseImpr, cpc, ctr, cvr, aov] of camps) {
      const spendMul = weekend ? 0.5 : 1;
      const impressions = Math.round(baseImpr * 10 * season * spendMul * (0.85 + r() * 0.3));
      const clicks = Math.round(impressions * ctr * (0.85 + r() * 0.3));
      const spend = +(clicks * cpc * (weekend ? 0.78 : 1) * (0.9 + r() * 0.2)).toFixed(2);
      const conversions = Math.round(clicks * cvr * (weekend ? 1.05 : 1) * (0.8 + r() * 0.4));
      const revenue = Math.round(conversions * aov * (0.85 + r() * 0.3));
      mk.push({ Date: iso(d), Campaign: name, Platform: platform, Impressions: impressions, Clicks: clicks, Spend: spend, Conversions: conversions, Revenue: revenue });
    }
  }

  // ── website: daily rows per source ──
  const sources: [string, number, number][] = [['Organic', 2600, 41], ['Paid', 1900, 48], ['Referral', 700, 36], ['Direct', 1300, 33], ['Social', 900, 56]];
  const pages = ['/home', '/pricing', '/demo', '/features', '/blog'];
  const web: Row[] = [];
  for (let i = 0; i < days; i++) {
    const d = day(i); const dow = d.getUTCDay(); const weekend = dow === 0 || dow === 6;
    const growth = 1 + i / days * 0.4;
    const drop = i >= days - 5;
    for (const [src, base, bounce] of sources) {
      const hit = drop && (src === 'Organic' || src === 'Referral') ? 0.58 : 1;
      const sessions = Math.round(base * growth * (weekend ? 0.62 : 1) * hit * (0.9 + r() * 0.2));
      const users = Math.round(sessions * (0.78 + r() * 0.06));
      const pv = Math.round(sessions * (2.1 + r() * 0.6));
      const page = pages[Math.floor(r() * pages.length)];
      web.push({ Date: iso(d), Source: src, 'Landing Page': page, Sessions: sessions, Users: users, Pageviews: pv,
        'Bounce Rate': +(bounce + (r() - 0.5) * 6 + (page === '/demo' ? -14 : 0)).toFixed(1), 'Avg Session Duration': Math.round(140 + r() * 120 + (page === '/demo' ? 150 : 0)),
        Conversions: Math.round(sessions * (page === '/demo' ? 0.06 : 0.018) * (0.8 + r() * 0.4)) });
    }
  }

  // ── invoices: ~15 per month, slower payers lately ──
  const clients: [string, number, number][] = [['Acme Corp', 42000, 18], ['TechStart Inc', 16000, 26], ['Global Solutions', 58000, 21], ['Innovation Labs', 24000, 34], ['Digital Dynamics', 31000, 29], ['Northwind Traders', 12000, 15], ['Kestrel Health', 47000, 38], ['Orbit Logistics', 22000, 24]];
  const inv: Row[] = [];
  let n = 1001;
  for (let i = 0; i < days; i++) {
    if (r() > 0.36) continue;
    const [client, base, payDays] = clients[Math.floor(r() * clients.length)];
    const issue = day(i); const due = new Date(issue.getTime() + 30 * 864e5);
    const drift = (i / days) ** 2 * 26; // payers get slower over the year
    const paidAfter = Math.round(payDays + drift + (r() - 0.4) * 16);
    const paidDate = new Date(issue.getTime() + paidAfter * 864e5);
    const paid = paidDate <= end && r() > 0.06;
    inv.push({ 'Invoice #': `INV-${n++}`, Client: client, Amount: Math.round(base * (0.75 + r() * 0.5) * (1 + i / days * 0.3)), 'Issue Date': iso(issue), 'Due Date': iso(due), 'Paid Date': paid ? iso(paidDate) : '', Status: paid ? 'Paid' : '' });
  }

  // ── customers ──
  const segs: [string, number, number, number][] = [['Enterprise', 60, 48000, 0.22], ['Mid-market', 160, 9000, 0.12], ['SMB', 380, 1800, 0.18]];
  const cus: Row[] = [];
  let c = 1;
  for (const [seg, count, ltv, churn] of segs) for (let k = 0; k < count; k++) {
    const first = day(Math.floor(r() * 362));
    const lateChurn = seg === 'Enterprise' && r() < 0.18;
    const churned = r() < churn || lateChurn;
    const last = churned ? new Date(first.getTime() + Math.min(end.getTime() - first.getTime(), r() * 200 * 864e5) * (lateChurn ? 1 : 0.7)) : new Date(end.getTime() - Math.floor(r() * 25) * 864e5);
    const orders = Math.max(1, Math.round((last.getTime() - first.getTime()) / 864e5 / 30 * (0.6 + r())));
    cus.push({ 'Customer ID': `C-${String(c++).padStart(4, '0')}`, Name: `${seg} account ${k + 1}`, Segment: seg, 'Total Spent': Math.round(ltv * (0.4 + r() * 1.2) * Math.min(1.5, orders / 6)), Orders: orders, 'First Purchase': iso(first), 'Last Purchase': iso(last), Status: churned ? 'Churned' : 'Active' });
  }

  const f = (name: string, rows: Row[]) => new File([rowsToCsv(rows)], name, { type: 'text/csv' });
  return [
    { file: f('sample-marketing-campaigns.csv', mk), type: 'marketing-online', folder: 'marketing-online' },
    { file: f('sample-website-traffic.csv', web), type: 'website-analytics', folder: 'website' },
    { file: f('sample-invoices.csv', inv), type: 'financial-invoices', folder: 'financial-invoices' },
    { file: f('sample-customers.csv', cus), type: 'customer-data', folder: 'customers' },
  ];
}

/** Small header-only templates people can download to see the expected columns. */
export const TEMPLATES: Record<DocumentType, string> = {
  'marketing-online': 'Date,Campaign,Platform,Impressions,Clicks,Spend,Conversions,Revenue\n2026-10-01,Spring Launch,Google,12000,480,620.50,24,3600\n',
  'financial-invoices': 'Invoice #,Client,Amount,Issue Date,Due Date,Paid Date,Status\nINV-1001,Acme Corp,42000,2026-09-01,2026-10-01,2026-09-28,Paid\n',
  'website-analytics': 'Date,Source,Landing Page,Sessions,Users,Pageviews,Bounce Rate,Avg Session Duration,Conversions\n2026-10-01,Organic,/home,2600,2050,5900,41,180,46\n',
  'customer-data': 'Customer ID,Name,Segment,Total Spent,Orders,First Purchase,Last Purchase,Status\nC-0001,Acme Corp,Enterprise,52000,14,2025-11-02,2026-10-28,Active\n',
};
