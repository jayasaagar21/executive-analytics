export type Role = 'Executive' | 'Admin' | 'Manager';
export const ROLES: Role[] = ['Executive', 'Admin', 'Manager'];

export type DocumentType = 'marketing-online' | 'organic-social' | 'website-analytics' | 'search-console' | 'financial-invoices' | 'customer-data';

export const DOC_TYPES: { id: DocumentType; label: string; folder: string; hint: string }[] = [
  { id: 'marketing-online', label: 'Marketing campaigns', folder: 'marketing-online', hint: 'Campaign, Platform, Impressions, Clicks, Spend, Conversions, Date' },
  { id: 'organic-social', label: 'Organic social posts', folder: 'marketing-organic', hint: 'Date, Platform, Post type, Impressions, Reach, Engagements, Link clicks' },
  { id: 'search-console', label: 'Search Console', folder: 'website-search', hint: 'Date, Query, Page, Clicks, Impressions, CTR, Position' },
  { id: 'financial-invoices', label: 'Invoices', folder: 'financial-invoices', hint: 'Invoice #, Client, Amount, Issue Date, Due Date, Status' },
  { id: 'website-analytics', label: 'Website analytics', folder: 'website', hint: 'Date, Sessions, Users, Pageviews, Bounce Rate, Source, Page' },
  { id: 'customer-data', label: 'Customers', folder: 'customers', hint: 'Customer ID, Name, Total Spent, Orders, First / Last Purchase, Status' },
];

export interface Folder {
  id: string;
  name: string;
  parentId: string | null;
  allowedRoles: Role[];
  color?: string;
}

export type Row = Record<string, string | number | null>;

export interface DocumentMeta {
  rowCount: number;
  columns: string[];
  mapped: string[];
  dateRange?: { start: string; end: string };
  totals?: Record<string, number>;
  /** What the parser did with the file: the basis of the data checks. */
  quality?: { read: number; kept: number; skippedBlank: number; skippedTotals: number; duplicates: number; invalid: Record<string, number>; numberFormat: string; dateFormat: string; fingerprint: string };
}

export interface DocumentRecord {
  id: string;
  ownerId: string;
  fileName: string;
  fileSize: number;
  documentType: DocumentType;
  folderId: string;
  uploadedAt: string;
  uploadedBy: string;
  status: 'processed' | 'error';
  meta: DocumentMeta;
  rows: Row[];
  includeInDashboard: boolean;
  includeInAssistant: boolean;
  sample?: boolean;
}

export interface Profile {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  department?: string;
}

/** Who owns which kind of problem; used to address emails and meetings from insights. */
export type Area = 'paid' | 'seo' | 'social' | 'tracking' | 'finance' | 'accounts' | 'leadership';
export interface TeamContact { id: string; team: string; owner: string; email: string; areas: Area[] }
/** Something a person decided to do about an insight. */
export interface ActionItem { id: string; insightId: string; insightTitle: string; kind: 'email' | 'meeting' | 'task'; title: string; teamId: string; due?: string; status: 'open' | 'in-progress' | 'done'; createdAt: string; note?: string }

export interface Settings {
  theme: 'system' | 'light' | 'dark';
  landing: string;
  range: 7 | 30 | 90 | 365;
  monthlyTarget: number;
  avgOrderValue: number;
  roiBenchmark: number;
  anomalyThreshold: number;
  compact: boolean;
  currency: 'USD' | 'INR' | 'EUR' | 'GBP';
  teams: TeamContact[];
  actions: ActionItem[];
  /** Where "Send" opens the drafted message. */
  sendVia: 'gmail' | 'outlook' | 'mail';
}

export const DEFAULT_TEAMS: TeamContact[] = [
  { id: 'paid', team: 'Paid media', owner: 'Paid media lead', email: 'paid-media@northwind-outdoor.example', areas: ['paid'] },
  { id: 'seo', team: 'SEO & web', owner: 'SEO lead', email: 'web@northwind-outdoor.example', areas: ['seo'] },
  { id: 'social', team: 'Social & content', owner: 'Social lead', email: 'social@northwind-outdoor.example', areas: ['social'] },
  { id: 'analytics', team: 'Analytics & tracking', owner: 'Analytics lead', email: 'analytics@northwind-outdoor.example', areas: ['tracking'] },
  { id: 'finance', team: 'Finance & collections', owner: 'Finance lead', email: 'finance@northwind-outdoor.example', areas: ['finance'] },
  { id: 'accounts', team: 'Sales & accounts', owner: 'Account director', email: 'accounts@northwind-outdoor.example', areas: ['accounts'] },
  { id: 'leadership', team: 'Leadership', owner: 'CMO', email: 'leadership@northwind-outdoor.example', areas: ['leadership'] },
];

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system', landing: 'dashboard', range: 90, monthlyTarget: 400000, avgOrderValue: 150,
  roiBenchmark: 150, anomalyThreshold: 25, compact: false, currency: 'USD', teams: DEFAULT_TEAMS, actions: [], sendVia: 'gmail',
};
