/**
 * Minimal .xlsx reader: enough to turn an eBird spreadsheet export into header-keyed rows.
 * An .xlsx file is a zip of XML parts; we only need the shared strings and the worksheets.
 * Uses regexes rather than DOMParser so it runs in workers and tests too.
 */

export interface SheetTable {
  fields: string[];
  rows: Record<string, string>[];
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
function decodeXml(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENTITIES[e.toLowerCase()] ?? _;
  });
}

/** All <t> text inside a fragment, concatenated (handles rich-text runs). */
function textOf(fragment: string): string {
  let out = '';
  for (const m of fragment.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) out += m[1];
  return decodeXml(out);
}

function parseSharedStrings(xml: string | undefined): string[] {
  if (!xml) return [];
  const out: string[] = [];
  for (const m of xml.matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)) out.push(m[1] ? textOf(m[1]) : '');
  return out;
}

/** "A" -> 0, "Z" -> 25, "AA" -> 26 */
function colIndex(ref: string): number {
  let n = 0;
  for (const ch of ref) {
    const c = ch.charCodeAt(0);
    if (c < 65 || c > 90) break;
    n = n * 26 + (c - 64);
  }
  return n - 1;
}

function parseSheet(xml: string, shared: string[]): string[][] {
  const rows: string[][] = [];
  for (const rm of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const row: string[] = [];
    let next = 0;
    for (const cm of rm[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1];
      const body = cm[2] ?? '';
      const ref = /\br="([A-Z]+)\d*"/.exec(attrs)?.[1];
      const idx = ref ? colIndex(ref) : next;
      next = idx + 1;
      const type = /\bt="([^"]+)"/.exec(attrs)?.[1];
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      let val = '';
      if (type === 's') val = shared[Number(v)] ?? '';
      else if (type === 'inlineStr') val = textOf(body);
      else if (v !== undefined) val = decodeXml(v);
      row[idx] = val;
    }
    rows.push(Array.from(row, (x) => x ?? ''));
  }
  return rows;
}

/** Excel day serial (1900 date system) -> ISO date. */
function serialToDate(n: number): string {
  const ms = Math.round((n - 25569) * 86400000);
  return new Date(ms).toISOString().slice(0, 10);
}
/** Fraction of a day -> "HH:MM". */
function fractionToTime(n: number): string {
  const mins = Math.round((n % 1) * 1440) % 1440;
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
}

/**
 * Reads the first worksheet whose header row has `markerColumn`. Numeric Date/Time cells
 * (Excel serials) are converted to "YYYY-MM-DD" / "HH:MM" strings.
 */
export function readXlsx(entries: Record<string, Uint8Array>, markerColumn: string): SheetTable | null {
  const dec = new TextDecoder('utf-8');
  const shared = parseSharedStrings(entries['xl/sharedStrings.xml'] && dec.decode(entries['xl/sharedStrings.xml']));
  const sheets = Object.keys(entries)
    .filter((n) => /^xl\/worksheets\/[^/]+\.xml$/.test(n))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const marker = markerColumn.toLowerCase();
  for (const name of sheets) {
    const grid = parseSheet(dec.decode(entries[name]), shared);
    const h = grid.findIndex((r) => r.slice(0, 50).some((c) => c.trim().toLowerCase() === marker));
    if (h < 0) continue;
    const fields = grid[h].map((c) => c.trim());
    const dateCol = fields.findIndex((f) => f.toLowerCase() === 'date');
    const timeCol = fields.findIndex((f) => f.toLowerCase() === 'time');
    const rows: Record<string, string>[] = [];
    for (const r of grid.slice(h + 1)) {
      if (!r.some((c) => c.trim())) continue;
      const o: Record<string, string> = {};
      fields.forEach((f, i) => {
        if (!f) return;
        let v = r[i] ?? '';
        if (i === dateCol && /^\d+(\.\d+)?$/.test(v)) v = serialToDate(Number(v));
        else if (i === timeCol && /^\d*\.?\d+(e-?\d+)?$/i.test(v) && Number(v) < 1) v = fractionToTime(Number(v));
        o[f] = v;
      });
      rows.push(o);
    }
    return { fields: fields.filter(Boolean), rows };
  }
  return null;
}

/**
 * Some tools save a CSV into a spreadsheet without splitting it, leaving each whole CSV line in
 * column A. Returns that text if the sheet looks like it (first non-empty cell starts with the
 * marker followed by a comma), else null.
 */
export function readXlsxAsCsvLines(entries: Record<string, Uint8Array>, markerColumn: string): string | null {
  const dec = new TextDecoder('utf-8');
  const shared = parseSharedStrings(entries['xl/sharedStrings.xml'] && dec.decode(entries['xl/sharedStrings.xml']));
  const sheets = Object.keys(entries).filter((n) => /^xl\/worksheets\/[^/]+\.xml$/.test(n)).sort();
  const marker = markerColumn.toLowerCase() + ',';
  for (const name of sheets) {
    const grid = parseSheet(dec.decode(entries[name]), shared);
    const first = grid.find((r) => (r[0] ?? '').trim());
    if (!first || !first[0].trim().toLowerCase().startsWith(marker)) continue;
    return grid.map((r) => r.filter((c) => c !== '').join(',')).join('\n');
  }
  return null;
}
