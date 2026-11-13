export type Role = 'Executive' | 'Admin' | 'Manager';
export const ROLES: Role[] = ['Executive', 'Admin', 'Manager'];

export type DocumentType = 'marketing-online' | 'financial-invoices' | 'website-analytics' | 'customer-data';

export const DOC_TYPES: { id: DocumentType; label: string; folder: string; hint: string }[] = [
  { id: 'marketing-online', label: 'Marketing campaigns', folder: 'marketing-online', hint: 'Campaign, Platform, Impressions, Clicks, Spend, Conversions, Date' },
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
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system', landing: 'dashboard', range: 90, monthlyTarget: 400000, avgOrderValue: 150,
  roiBenchmark: 150, anomalyThreshold: 25, compact: false, currency: 'USD',
};
