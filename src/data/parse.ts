import Papa from 'papaparse';
import { unzip } from 'fflate';
import { readXlsx, readXlsxAsCsvLines } from './xlsx';
import { fixMojibake } from './mojibake';
import type { Checklist, Dataset, Location, Observation, Species } from './types';

const REQUIRED = [
  'Submission ID',
  'Common Name',
  'Scientific Name',
  'Taxonomic Order',
  'Location ID',
  'Latitude',
  'Longitude',
  'Date',
] as const;

const KNOWN_COLUMNS = [
  ...REQUIRED,
  'Count', 'State/Province', 'County', 'Location', 'Time', 'Protocol', 'Duration (Min)', 'All Obs Reported',
  'Distance Traveled (km)', 'Area Covered (ha)', 'Number of Observers', 'Breeding Code', 'Observation Details',
  'Checklist Comments', 'ML Catalog Numbers',
];

function unzipAsync(data: Uint8Array): Promise<Record<string, Uint8Array>> {
  return new Promise((resolve, reject) => {
    unzip(data, (err, out) => (err ? reject(err) : resolve(out)));
  });
}

function decodeUtf8(bytes: Uint8Array): string {
  return new TextDecoder('utf-8').decode(bytes).replace(/^﻿/, '');
}

export async function parseEbirdFile(file: File | Blob, fileName: string): Promise<Dataset> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isZip = bytes.length > 3 && bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 3 || bytes[2] === 5);
  if (!isZip) return parseEbirdCsv(decodeUtf8(bytes), fileName);

  let entries: Record<string, Uint8Array>;
  try {
    entries = await unzipAsync(bytes);
  } catch (e) {
    throw new Error(`Could not read zip file: ${(e as Error).message}`);
  }
  return parseEntries(entries, fileName);
}

/** Finds the eBird data in an unzipped archive: an .xlsx itself, or a CSV/XLSX file inside a zip. */
async function parseEntries(entries: Record<string, Uint8Array>, fileName: string): Promise<Dataset> {
  // The file itself is a spreadsheet (.xlsx is a zip of XML parts).
  if (entries['[Content_Types].xml'] && Object.keys(entries).some((n) => n.startsWith('xl/'))) {
    const table = readXlsx(entries, 'Submission ID');
    if (!table) {
      const csv = readXlsxAsCsvLines(entries, 'Submission ID');
      if (csv) return parseEbirdCsv(csv.split('\n').map(fixMojibake).join('\n'), fileName);
    }
    if (!table) throw new Error('This spreadsheet does not look like an eBird export (no "Submission ID" column found).');
    return parseEbirdRows(table.fields, table.rows, fileName);
  }
  const names = Object.keys(entries).filter((n) => !n.endsWith('/') && !n.includes('__MACOSX') && !/(^|\/)\./.test(n));
  const base = (n: string) => n.split('/').pop()!.toLowerCase();
  // Prefer files that look like the eBird export by name, then any CSV/XLSX, largest first.
  const bySize = (a: string, b: string) => entries[b].length - entries[a].length;
  const candidates = [
    ...names.filter((n) => /myebirddata.*\.(csv|xlsx)$/.test(base(n))),
    ...names.filter((n) => /\.(csv|xlsx|txt)$/.test(base(n))).sort(bySize),
  ];
  let lastErr: Error | null = null;
  for (const n of [...new Set(candidates)]) {
    try {
      if (base(n).endsWith('.xlsx')) return await parseEntries(await unzipAsync(entries[n]), fileName);
      return parseEbirdCsv(decodeUtf8(entries[n]), fileName);
    } catch (e) {
      lastErr = e as Error;
    }
  }
  if (lastErr) throw lastErr;
  throw new Error(`No eBird data (CSV or XLSX) found in the zip. Files in it: ${names.slice(0, 5).join(', ') || 'none'}`);
}

/** "07:30 AM" -> "07:30"; "7:05 PM" -> "19:05"; empty -> null. */
export function normalizeTime(raw: string | undefined): string | null {
  const s = (raw ?? '').trim();
  if (!s) return null;
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp])?\.?[Mm]?\.?$/.exec(s);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = m[2];
  if (m[3]) {
    const pm = m[3].toLowerCase() === 'p';
    if (h === 12) h = pm ? 12 : 0;
    else if (pm) h += 12;
  }
  if (h > 23) return null;
  return `${String(h).padStart(2, '0')}:${min}`;
}

/** Accepts YYYY-MM-DD (also with /) and MM-DD-YYYY. Returns ISO or null. */
export function normalizeDate(raw: string | undefined): string | null {
  const s = (raw ?? '').trim();
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(s);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(s);
  if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  return null;
}

function parseRegion(raw: string): { regionCode: string; countryCode: string } {
  // eBird writes countries without subdivisions as e.g. "SG-"; treat those as the bare country.
  const s = raw.trim().replace(/-+$/, '');
  if (!s) return { regionCode: '', countryCode: '' };
  const countryCode = s.split('-')[0].toUpperCase();
  return { regionCode: s.toUpperCase(), countryCode };
}

function isNonSpecies(sci: string, common: string): boolean {
  const words = sci.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return true;
  if (/ sp\.?(\s|$)/i.test(sci) || / sp\.?(\s|$)/i.test(common)) return true;
  // Slash between species ("Larus argentatus/marinus"). A slash after the species epithet is a
  // subspecies-group slash ("Motacilla alba alba/dukhunensis") and counts for the species.
  if (words[0].includes('/') || words[1].includes('/')) return true;
  // Hybrid ("Larus argentatus x fuscus"). An x after the subspecies is an intergrade
  // ("Colaptes auratus auratus x cafer") and counts for the species.
  if (words[2] === 'x' || words[2] === '×' || /\(hybrid\)/i.test(common)) return true;
  if (/domestic type/i.test(sci) || /domestic type/i.test(common)) return true;
  return false;
}

function num(v: string | undefined): number | null {
  const s = (v ?? '').trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function str(v: string | undefined): string | null {
  const s = (v ?? '').trim();
  return s ? s : null;
}

export function parseEbirdCsv(text: string, fileName: string): Dataset {
  const parsed = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ''), {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
  });
  return parseEbirdRows(parsed.meta.fields ?? [], parsed.data, fileName);
}

export function parseEbirdRows(rawFields: string[], rawData: Record<string, string>[], fileName: string): Dataset {
  // Match column names case-insensitively, so small header differences between export formats don't break import.
  const canon = new Map(KNOWN_COLUMNS.map((c) => [c.toLowerCase(), c]));
  const rename = new Map(rawFields.map((f) => [f, canon.get(f.trim().toLowerCase()) ?? f.trim()]));
  const fields = [...rename.values()];
  const needsRename = rawFields.some((f) => rename.get(f) !== f);
  const data = needsRename
    ? rawData.map((r) => {
        const o: Record<string, string> = {};
        for (const k in r) o[rename.get(k) ?? k] = r[k];
        return o;
      })
    : rawData;
  const missing = REQUIRED.filter((c) => !fields.includes(c));
  if (missing.length > 0) {
    throw new Error(
      `This does not look like an eBird export (MyEBirdData.csv). Missing columns: ${missing.join(', ')}`,
    );
  }

  const observations: Observation[] = [];
  const locations: Record<string, Location> = {};
  const checklists: Record<string, Checklist> = {};
  const species: Record<string, Species> = {};
  const speciesLocs: Record<string, Set<string>> = {};
  let skippedNonSpecies = 0;

  for (const row of data) {
    const sci = (row['Scientific Name'] ?? '').trim();
    const rawCommon = (row['Common Name'] ?? '').trim();
    const checklistId = (row['Submission ID'] ?? '').trim();
    const locationId = (row['Location ID'] ?? '').trim();
    if (!checklistId && !sci && !rawCommon) continue;

    if (isNonSpecies(sci, rawCommon)) {
      skippedNonSpecies++;
      continue;
    }

    const date = normalizeDate(row['Date']);
    const lat = num(row['Latitude']);
    const lng = num(row['Longitude']);
    if (!date || !checklistId || !locationId || lat === null || lng === null) continue;

    const speciesKey = sci.split(/\s+/).slice(0, 2).join(' ');
    const commonName = rawCommon.replace(/\s*\([^)]*\)\s*$/, '').trim();
    const taxonOrder = num(row['Taxonomic Order']) ?? Number.MAX_SAFE_INTEGER;
    const time = normalizeTime(row['Time']);
    const countRaw = (row['Count'] ?? '').trim();
    const countNum = parseInt(countRaw, 10);
    const count = /^x$/i.test(countRaw) || !Number.isFinite(countNum) ? null : countNum;
    const mlRaw = (row['ML Catalog Numbers'] ?? '').trim();

    observations.push({
      checklistId,
      speciesKey,
      commonName,
      scientificName: sci,
      taxonOrder,
      count,
      locationId,
      date,
      time,
      breedingCode: str(row['Breeding Code']),
      details: str(row['Observation Details']),
      mlCatalog: mlRaw ? mlRaw.split(/[\s,;]+/).filter(Boolean) : [],
    });

    if (!locations[locationId]) {
      const { regionCode, countryCode } = parseRegion(row['State/Province'] ?? '');
      locations[locationId] = {
        id: locationId,
        name: (row['Location'] ?? '').trim(),
        lat,
        lng,
        countryCode,
        regionCode,
        county: str(row['County']),
      };
    }

    if (!checklists[checklistId]) {
      const allObs = (row['All Obs Reported'] ?? '').trim();
      checklists[checklistId] = {
        id: checklistId,
        locationId,
        date,
        time,
        protocol: str(row['Protocol']),
        durationMin: num(row['Duration (Min)']),
        distanceKm: num(row['Distance Traveled (km)']),
        allObsReported: allObs === '1' || /^(true|yes)$/i.test(allObs),
        observers: num(row['Number of Observers']),
        comments: str(row['Checklist Comments']),
      };
    }

    const sp = species[speciesKey];
    if (!sp) {
      species[speciesKey] = {
        key: speciesKey,
        commonName,
        taxonOrder,
        observationCount: 1,
        firstDate: date,
        lastDate: date,
        locationIds: [],
      };
      speciesLocs[speciesKey] = new Set([locationId]);
    } else {
      sp.observationCount++;
      if (date < sp.firstDate) sp.firstDate = date;
      if (date > sp.lastDate) sp.lastDate = date;
      if (taxonOrder < sp.taxonOrder) {
        sp.taxonOrder = taxonOrder;
        sp.commonName = commonName;
      }
      speciesLocs[speciesKey].add(locationId);
    }
  }

  for (const key of Object.keys(species)) species[key].locationIds = [...speciesLocs[key]];

  // No string building in the comparator: this runs ~n log n times on 100k+ rows.
  observations.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    const ta = a.time ?? '00:00';
    const tb = b.time ?? '00:00';
    if (ta !== tb) return ta < tb ? -1 : 1;
    return a.taxonOrder - b.taxonOrder;
  });

  if (observations.length === 0 && skippedNonSpecies === 0) {
    throw new Error('The file contains no observations.');
  }

  return {
    importedAt: new Date().toISOString(),
    sourceFileName: fileName,
    observations,
    locations,
    checklists,
    species,
    skippedNonSpecies,
  };
}
