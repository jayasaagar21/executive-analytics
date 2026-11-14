/**
 * Sample workspace: the Northwind Outdoor Co. dataset (see northwind.ts) as four CSV files.
 * Eight files: paid media, organic social, GA4, Search Console, invoices, CRM, plus hourly GA4 and paid detail for the last 14 days.
 * They go through the same parser and storage as an upload, are marked "sample", and are
 * built so the sources join: campaign tags link ads to site traffic, invoice customers
 * appear in the CRM, and all four share one calendar.
 */
import { northwind, toCsv } from './northwind';
import type { DocumentType } from './types';

const TYPES: [DocumentType, string][] = [['marketing-online', 'marketing-online'], ['organic-social', 'marketing-organic'], ['website-analytics', 'website'], ['search-console', 'website-search'], ['financial-invoices', 'financial-invoices'], ['customer-data', 'customers'], ['website-analytics', 'website'], ['marketing-online', 'marketing-online']];

export function sampleFiles(now = new Date()): { file: File; type: DocumentType; folder: string }[] {
  return northwind(now).map((t, i) => ({ file: new File([toCsv(t)], `sample-${t.file.replace(/^\d+_/, '').replace(/_/g, '-')}.csv`, { type: 'text/csv' }), type: TYPES[i][0], folder: TYPES[i][1] }));
}

/** Small header-only templates people can download to see the expected columns. */
export const TEMPLATES: Record<DocumentType, string> = {
  'marketing-online': 'Date,Campaign,Platform,Impressions,Clicks,Spend,Conversions,Revenue\n2026-10-01,Spring Launch,Google,12000,480,620.50,24,3600\n',
  'organic-social': 'Date,Platform,Post type,Post,Impressions,Reach,Engagements,Link clicks,Followers gained\n2026-10-01,LinkedIn,Article,Stocking for the holiday rush,6400,5100,140,96,21\n',
  'search-console': 'Date,Query,Page,Clicks,Impressions,CTR,Position\n2026-10-01,hiking backpack,/shop,420,5200,8.1%,4.4\n',
  'financial-invoices': 'Invoice #,Client,Amount,Issue Date,Due Date,Paid Date,Status\nINV-1001,Acme Corp,42000,2026-09-01,2026-10-01,2026-09-28,Paid\n',
  'website-analytics': 'Date,Source,Campaign,Landing Page,Sessions,Users,Pageviews,Bounce Rate,Avg Session Duration,Conversions\n2026-10-01,google / cpc,Spring Launch,/home,2600,2050,5900,41,180,46\n',
  'customer-data': 'Customer ID,Name,Segment,Total Spent,Orders,First Purchase,Last Purchase,Status\nC-0001,Acme Corp,Enterprise,52000,14,2025-11-02,2026-10-28,Active\n',
};
