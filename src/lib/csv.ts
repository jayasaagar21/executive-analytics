/**
 * CSV reader built for large exports: one pass over the text, no regex per cell, RFC 4180 quoting,
 * CRLF / LF / CR line ends, and the delimiter sniffed from the first lines (comma, semicolon, tab, pipe).
 * Everything comes back as text; types are decided per column by the parser, never guessed per cell.
 */
export function decodeText(buf: ArrayBuffer): string {
  const b = new Uint8Array(buf);
  if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b.subarray(2));
  if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b.subarray(2));
  const start = b.length >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf ? 3 : 0;
  const t = new TextDecoder('utf-8').decode(start ? b.subarray(start) : b);
  // not UTF-8 (old Excel "CSV (Windows)"): decode as Windows-1252 instead of showing replacement characters
  if (t.includes('�')) { try { return new TextDecoder('windows-1252').decode(start ? b.subarray(start) : b); } catch { /* keep utf-8 */ } }
  return t;
}

export function sniffDelimiter(text: string): string {
  const head = text.slice(0, 20000).split(/\r\n|\n|\r/).filter(l => l.trim()).slice(0, 12);
  let best = ',', score = -1;
  for (const d of [',', ';', '\t', '|']) {
    const counts = head.map(l => { let n = 0, q = false; for (let i = 0; i < l.length; i++) { const c = l[i]; if (c === '"') q = !q; else if (c === d && !q) n++; } return n; });
    const filled = counts.filter(n => n > 0);
    if (!filled.length) continue;
    const mode = [...filled].sort((a, b) => filled.filter(x => x === b).length - filled.filter(x => x === a).length)[0];
    const s = filled.filter(n => n === mode).length * 10 + Math.min(mode, 9); // consistent column count wins, then more columns
    if (s > score) { score = s; best = d; }
  }
  return best;
}

export function parseCsv(text: string, delimiter = sniffDelimiter(text)): string[][] {
  const rows: string[][] = []; let row: string[] = []; let i = 0; const n = text.length; const D = delimiter.charCodeAt(0);
  while (i < n) {
    let c = text.charCodeAt(i);
    if (c === 34) { // quoted field
      let out = ''; i++; let from = i;
      for (;;) {
        const q = text.indexOf('"', i);
        if (q < 0) { out += text.slice(from); i = n; break; }
        if (text.charCodeAt(q + 1) === 34) { out += text.slice(from, q + 1); i = q + 2; from = i; continue; }
        out += text.slice(from, q); i = q + 1; break;
      }
      // anything between the closing quote and the next delimiter is kept (lenient)
      const s = i; while (i < n && (c = text.charCodeAt(i)) !== D && c !== 10 && c !== 13) i++;
      row.push(i > s ? out + text.slice(s, i) : out);
    } else {
      const s = i; while (i < n && (c = text.charCodeAt(i)) !== D && c !== 10 && c !== 13) i++;
      row.push(text.slice(s, i));
    }
    if (i >= n) break;
    c = text.charCodeAt(i);
    if (c === D) { i++; if (i >= n) row.push(''); continue; }
    if (c === 13 && text.charCodeAt(i + 1) === 10) i++;
    i++; rows.push(row); row = [];
  }
  if (row.length) rows.push(row);
  return rows;
}
