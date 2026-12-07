import type { Checklist, Dataset, Location, Observation, Species } from './types';

export interface SpeciesAtLocation {
  species: Species;
  count: number; // number of observations
  firstDate: string;
  lastDate: string;
}

export function speciesAtLocations(ds: Dataset, locationIds: string[]): SpeciesAtLocation[] {
  const ids = new Set(locationIds);
  const acc = new Map<string, SpeciesAtLocation>();
  for (const o of ds.observations) {
    if (!ids.has(o.locationId)) continue;
    const sp = ds.species[o.speciesKey];
    if (!sp) continue;
    const cur = acc.get(o.speciesKey);
    if (!cur) acc.set(o.speciesKey, { species: sp, count: 1, firstDate: o.date, lastDate: o.date });
    else {
      cur.count++;
      if (o.date < cur.firstDate) cur.firstDate = o.date;
      if (o.date > cur.lastDate) cur.lastDate = o.date;
    }
  }
  return [...acc.values()].sort((a, b) => a.species.taxonOrder - b.species.taxonOrder);
}

/** code is a country code ("SE") or a region code ("SE-M"). */
export function locationsInRegion(ds: Dataset, code: string): Location[] {
  const c = code.toUpperCase();
  const isRegion = c.includes('-');
  return Object.values(ds.locations).filter((l) =>
    isRegion ? l.regionCode === c : l.countryCode === c,
  );
}

export function countyLocations(ds: Dataset, regionCode: string, county: string): Location[] {
  return locationsInRegion(ds, regionCode).filter((l) => (l.county ?? '') === county);
}

export interface Sighting {
  observation: Observation;
  location: Location;
  checklist: Checklist | undefined;
}

export function sightingsOfSpecies(ds: Dataset, speciesKey: string): Sighting[] {
  const out: Sighting[] = [];
  for (const o of ds.observations) {
    if (o.speciesKey !== speciesKey) continue;
    const location = ds.locations[o.locationId];
    if (!location) continue;
    out.push({ observation: o, location, checklist: ds.checklists[o.checklistId] });
  }
  // observations are sorted ascending by date+time; newest first
  return out.reverse();
}

export interface RegionInfo {
  code: string;
  kind: 'country' | 'region';
  countryCode: string;
  name: string; // localised country name, or the region code for regions
  locationCount: number;
  speciesCount: number;
}

function countryName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Countries first (sorted by name), each followed by its regions (sorted by code). */
export function listRegions(ds: Dataset, locale = 'en'): RegionInfo[] {
  const locs = new Map<string, Set<string>>();
  const spec = new Map<string, Set<string>>();
  const add = (m: Map<string, Set<string>>, k: string, v: string) => {
    if (!k) return;
    let s = m.get(k);
    if (!s) m.set(k, (s = new Set()));
    s.add(v);
  };
  for (const l of Object.values(ds.locations)) {
    add(locs, l.countryCode, l.id);
    if (l.regionCode.includes('-')) add(locs, l.regionCode, l.id);
  }
  for (const o of ds.observations) {
    const l = ds.locations[o.locationId];
    if (!l) continue;
    add(spec, l.countryCode, o.speciesKey);
    if (l.regionCode.includes('-')) add(spec, l.regionCode, o.speciesKey);
  }
  const countries = [...new Set(Object.values(ds.locations).map((l) => l.countryCode).filter(Boolean))]
    .map((code) => ({ code, name: countryName(code, locale) }))
    .sort((a, b) => a.name.localeCompare(b.name, locale));
  const out: RegionInfo[] = [];
  for (const c of countries) {
    out.push({
      code: c.code,
      kind: 'country',
      countryCode: c.code,
      name: c.name,
      locationCount: locs.get(c.code)?.size ?? 0,
      speciesCount: spec.get(c.code)?.size ?? 0,
    });
    const regions = [...locs.keys()].filter((k) => k.includes('-') && k.startsWith(c.code + '-')).sort();
    for (const r of regions) {
      out.push({
        code: r,
        kind: 'region',
        countryCode: c.code,
        name: r,
        locationCount: locs.get(r)?.size ?? 0,
        speciesCount: spec.get(r)?.size ?? 0,
      });
    }
  }
  return out;
}

/** A date range filter; dates are ISO yyyy-mm-dd, both ends inclusive, empty = open. */
export interface DateRange {
  from: string;
  to: string;
}

/**
 * Returns a dataset restricted to observations inside the range, with species aggregates,
 * locations and checklists recomputed. Returns the input unchanged for an open range.
 */
export function filterByDate(ds: Dataset, range: DateRange): Dataset {
  if (!range.from && !range.to) return ds;
  const from = range.from || '0000';
  const to = range.to || '9999';
  const observations = ds.observations.filter((o) => o.date >= from && o.date <= to);
  const species: Record<string, Species> = {};
  const locIds = new Set<string>();
  const clIds = new Set<string>();
  const spLocs = new Map<string, Set<string>>();
  for (const o of observations) {
    locIds.add(o.locationId);
    clIds.add(o.checklistId);
    const base = ds.species[o.speciesKey];
    if (!base) continue;
    let sp = species[o.speciesKey];
    if (!sp) {
      sp = species[o.speciesKey] = { ...base, observationCount: 0, firstDate: o.date, lastDate: o.date, locationIds: [] };
      spLocs.set(o.speciesKey, new Set());
    }
    sp.observationCount++;
    if (o.date < sp.firstDate) sp.firstDate = o.date;
    if (o.date > sp.lastDate) sp.lastDate = o.date;
    spLocs.get(o.speciesKey)!.add(o.locationId);
  }
  for (const [k, s] of spLocs) species[k].locationIds = [...s];
  const locations: Record<string, Location> = {};
  for (const id of locIds) if (ds.locations[id]) locations[id] = ds.locations[id];
  const checklists: Record<string, Checklist> = {};
  for (const id of clIds) if (ds.checklists[id]) checklists[id] = ds.checklists[id];
  return { ...ds, observations, species, locations, checklists };
}
