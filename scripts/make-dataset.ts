/** Writes the Northwind test dataset: `npx tsx scripts/make-dataset.ts <outDir> [YYYY-MM-DD]` */
import fs from 'fs';
import * as XLSX from 'xlsx';
import { northwind, toCsv, type Table } from '../src/lib/northwind';

const out = process.argv[2] ?? 'northwind-test-dataset';
const end = process.argv[3] ? new Date(process.argv[3] + 'T00:00:00Z') : new Date();
fs.mkdirSync(out, { recursive: true });

function xlsx(t: Table, sheet: string, money: number[]) {
  const aoa = [...(t.title ?? []).map(x => [x]), ...(t.title ? [[]] : []), t.headers, ...t.rows];
  const ws = XLSX.utils.aoa_to_sheet(aoa, { cellDates: true });
  for (const k of Object.keys(ws)) {
    if (k[0] === '!') continue;
    const c = ws[k] as XLSX.CellObject, col = XLSX.utils.decode_cell(k).c;
    if (c.t === 'd') c.z = 'dd-mmm-yyyy';
    if (c.t === 'n' && money.includes(col)) c.z = '$#,##0.00';
  }
  ws['!cols'] = t.headers.map(h => ({ wch: Math.max(11, h.length + 2) }));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, sheet);
  XLSX.writeFile(wb, `${out}/${t.file}.xlsx`);
}

const [paid, social, web, sc, inv, cus, webH, paidH] = northwind(end);
xlsx(paid, 'Ads', [5, 7]);
fs.writeFileSync(`${out}/${social.file}.csv`, toCsv(social));
fs.writeFileSync(`${out}/${web.file}.csv`, toCsv(web));
fs.writeFileSync(`${out}/${sc.file}.csv`, toCsv(sc));
xlsx(inv, 'Invoices FY26', []);
fs.writeFileSync(`${out}/${cus.file}.csv`, toCsv(cus));
fs.writeFileSync(`${out}/${webH.file}.csv`, toCsv(webH));
fs.writeFileSync(`${out}/${paidH.file}.csv`, toCsv(paidH));
console.log(`wrote ${out}: ` + [paid, social, web, sc, inv, cus, webH, paidH].map(t => `${t.file} ${t.rows.length}`).join(' · '));
