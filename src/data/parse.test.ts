import { describe, it, expect } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { parseEbirdCsv, parseEbirdFile } from './parse';
import { SAMPLE_CSV } from './fixtures';
import { listRegions, locationsInRegion, sightingsOfSpecies, speciesAtLocations, countyLocations } from './query';

describe('parseEbirdCsv', () => {
  const ds = parseEbirdCsv(SAMPLE_CSV, 'x.csv');

  it('parses quoted fields and skips non-species', () => {
    expect(ds.skippedNonSpecies).toBe(4);
    expect(ds.locations['L1'].name).toBe('Ribersborg, Malmö');
    expect(ds.checklists['S100'].comments).toBe('Cold morning, sunny');
    expect(ds.observations.length).toBe(8);
  });

  it('handles X counts', () => {
    const o = ds.observations.find((o) => o.speciesKey === 'Cyanistes caeruleus')!;
    expect(o.count).toBeNull();
  });

  it('converts times', () => {
    expect(ds.checklists['S100'].time).toBe('07:30');
    expect(ds.checklists['S101'].time).toBe('18:15');
    expect(ds.checklists['S103'].time).toBe('12:00');
    expect(ds.checklists['S104'].time).toBe('00:05');
    expect(ds.checklists['S102'].time).toBeNull();
  });

  it('collapses subspecies', () => {
    expect(ds.species['Parus major'].commonName).toBe('Great Tit');
    expect(ds.species['Motacilla flava']).toBeDefined();
    expect(ds.species['Motacilla flava'].commonName).toBe('Western Yellow Wagtail');
    expect(Object.keys(ds.species).some((k) => k.split(' ').length !== 2)).toBe(false);
    expect(ds.observations.find((o) => o.scientificName === 'Parus major major')!.mlCatalog).toEqual(['ML123', 'ML456']);
  });

  it('parses regions', () => {
    expect(ds.locations['L1']).toMatchObject({ regionCode: 'SE-M', countryCode: 'SE', county: 'Malmö' });
    expect(ds.locations['L4']).toMatchObject({ regionCode: 'US-NY', countryCode: 'US' });
  });

  it('aggregates species', () => {
    const gt = ds.species['Parus major'];
    expect(gt.observationCount).toBe(4);
    expect(gt.firstDate).toBe('2021-10-12');
    expect(gt.lastDate).toBe('2023-05-01');
    expect(gt.locationIds.sort()).toEqual(['L1', 'L3', 'L4']);
    expect(gt.taxonOrder).toBe(6000);
  });

  it('sorts observations by date and time', () => {
    const keys = ds.observations.map((o) => o.date);
    expect(keys).toEqual([...keys].sort());
  });

  it('parses MM-DD-YYYY dates and checklist fields', () => {
    const d = parseEbirdCsv(
      'Submission ID,Common Name,Scientific Name,Taxonomic Order,Location ID,Latitude,Longitude,Date\nS1,Great Tit,Parus major,1,L1,1,2,05-01-2023',
      'a.csv',
    );
    expect(d.observations[0].date).toBe('2023-05-01');
    expect(d.observations[0].count).toBeNull();
  });

  it('keeps intergrades and subspecies-group slashes, skips species slashes and hybrids', () => {
    const h = 'Submission ID,Common Name,Scientific Name,Taxonomic Order,Location ID,Latitude,Longitude,Date';
    const d = parseEbirdCsv(
      [
        h,
        'S1,Northern Flicker (Yellow-shafted x Red-shafted),Colaptes auratus auratus x cafer,1,L1,1,2,2023-05-01',
        'S1,White Wagtail (alba/dukhunensis),Motacilla alba alba/dukhunensis,2,L1,1,2,2023-05-01',
        'S1,Herring x Lesser Black-backed Gull (hybrid),Larus argentatus x fuscus,3,L1,1,2,2023-05-01',
        'S1,Herring/Great Black-backed Gull,Larus argentatus/marinus,4,L1,1,2,2023-05-01',
      ].join('\n'),
      'a.csv',
    );
    expect(Object.keys(d.species).sort()).toEqual(['Colaptes auratus', 'Motacilla alba']);
    expect(d.species['Colaptes auratus'].commonName).toBe('Northern Flicker');
    expect(d.skippedNonSpecies).toBe(2);
  });

  it('throws on missing columns', () => {
    expect(() => parseEbirdCsv('a,b\n1,2', 'x.csv')).toThrow(/Missing columns/);
  });
});

describe('parseEbirdFile', () => {
  it('reads a CSV blob with BOM', async () => {
    const d = await parseEbirdFile(new Blob(['﻿' + SAMPLE_CSV]), 'MyEBirdData.csv');
    expect(Object.keys(d.species).length).toBe(5);
  });

  it('reads a zip with the CSV in a subfolder', async () => {
    const zip = zipSync({ 'export/MyEBirdData.csv': strToU8(SAMPLE_CSV), 'export/readme.txt': strToU8('hi') });
    const d = await parseEbirdFile(new Blob([zip as BlobPart]), 'ebird.zip');
    expect(d.sourceFileName).toBe('ebird.zip');
    expect(d.observations.length).toBe(8);
  });

  it('rejects a zip without csv', async () => {
    const zip = zipSync({ 'a.txt': strToU8('hi') });
    await expect(parseEbirdFile(new Blob([zip as BlobPart]), 'z.zip')).rejects.toThrow(/MyEBirdData/);
  });
});

describe('query', () => {
  const ds = parseEbirdCsv(SAMPLE_CSV, 'x.csv');
  it('works', () => {
    expect(locationsInRegion(ds, 'SE').length).toBe(3);
    expect(locationsInRegion(ds, 'SE-M').length).toBe(2);
    expect(countyLocations(ds, 'SE-M', 'Malmö').length).toBe(2);
    const sp = speciesAtLocations(ds, ['L1', 'L2']);
    expect(sp.map((s) => s.species.key)).toEqual(['Anas platyrhynchos', 'Cyanistes caeruleus', 'Parus major', 'Motacilla flava']);
    expect(sightingsOfSpecies(ds, 'Parus major')[0].observation.date).toBe('2023-05-01');
    const regions = listRegions(ds, 'en');
    expect(regions.find((r) => r.code === 'SE')).toMatchObject({ name: 'Sweden', locationCount: 3 });
    expect(regions.find((r) => r.code === 'SE-M')!.kind).toBe('region');
  });
});

import { filterByDate } from './query';
describe('filterByDate', () => {
  it('restricts observations and recomputes aggregates', () => {
    const ds = parseEbirdCsv(SAMPLE_CSV, 'x.csv');
    const years = [...new Set(ds.observations.map((o) => o.date.slice(0, 4)))].sort();
    const y = years[years.length - 1];
    const f = filterByDate(ds, { from: `${y}-01-01`, to: `${y}-12-31` });
    expect(f.observations.length).toBeGreaterThan(0);
    expect(f.observations.every((o) => o.date.startsWith(y))).toBe(true);
    for (const sp of Object.values(f.species)) {
      expect(sp.firstDate.startsWith(y)).toBe(true);
      expect(sp.locationIds.every((id) => f.locations[id])).toBe(true);
    }
    expect(filterByDate(ds, { from: '', to: '' })).toBe(ds);
  });
});

describe('region codes', () => {
  it('treats a trailing dash (country without subdivisions) as the country', () => {
    const csv = SAMPLE_CSV.replace(/,SE-M,/, ',SG-,');
    const ds = parseEbirdCsv(csv, 'x.csv');
    const sg = Object.values(ds.locations).find((l) => l.countryCode === 'SG');
    expect(sg?.regionCode).toBe('SG');
  });
});
