import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { zipSync, strToU8 } from 'fflate';
import { parseEbirdCsv, parseEbirdFile } from './parse';
import { SAMPLE_CSV } from './fixtures';

// sample.xlsx is SAMPLE_CSV saved with openpyxl, with real date/time/number cells like Excel would.
const xlsx = new Uint8Array(readFileSync(new URL('./__fixtures__/sample.xlsx', import.meta.url)));

function summary(ds: ReturnType<typeof parseEbirdCsv>) {
  return {
    obs: ds.observations.map((o) => [o.checklistId, o.speciesKey, o.count, o.date, o.time, o.locationId]),
    species: Object.keys(ds.species).sort(),
    locations: Object.values(ds.locations).map((l) => [l.id, l.lat, l.lng, l.regionCode]).sort(),
    skipped: ds.skippedNonSpecies,
  };
}

describe('xlsx import', () => {
  const expected = summary(parseEbirdCsv(SAMPLE_CSV, 'x.csv'));

  it('reads a bare .xlsx export like the CSV', async () => {
    const ds = await parseEbirdFile(new Blob([xlsx]), 'MyEBirdData.xlsx');
    expect(summary(ds)).toEqual(expected);
  });

  it('reads an .xlsx where each whole CSV line sits in column A', async () => {
    const lines = new Uint8Array(readFileSync(new URL('./__fixtures__/sample-lines.xlsx', import.meta.url)));
    const ds = await parseEbirdFile(new Blob([lines]), 'MyEBirdData.xlsx');
    expect(summary(ds)).toEqual(expected);
  });

  it('reads an .xlsx inside a zip, whatever it is called', async () => {
    const zip = zipSync({ 'export/ebird_1234.xlsx': xlsx, 'readme.txt': strToU8('hello') });
    const ds = await parseEbirdFile(new Blob([zip]), 'ebird.zip');
    expect(summary(ds)).toEqual(expected);
  });

  it('finds a CSV in a zip under any name', async () => {
    const zip = zipSync({ 'data/export_2026.csv': strToU8(SAMPLE_CSV) });
    const ds = await parseEbirdFile(new Blob([zip]), 'ebird.zip');
    expect(summary(ds)).toEqual(expected);
  });

  it('gives a clear error for an unrelated zip', async () => {
    const zip = zipSync({ 'notes.md': strToU8('# hi') });
    await expect(parseEbirdFile(new Blob([zip]), 'x.zip')).rejects.toThrow(/No eBird data/);
  });
});
