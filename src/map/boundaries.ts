import { signal } from '@preact/signals';
import type * as GeoJSON from 'geojson';

/** Boundaries are Natural Earth (public domain), prebuilt by scripts/build-boundaries.sh. */
const BASE = `${import.meta.env.BASE_URL}boundaries/`;

/** ISO 3166-2 region code -> name, e.g. "SE-M" -> "Skåne". Empty until loaded. */
export const regionNames = signal<Record<string, string>>({});

let namesLoading: Promise<void> | null = null;
export function loadRegionNames(): Promise<void> {
  namesLoading ??= fetch(BASE + 'region-names.json')
    .then((r) => (r.ok ? r.json() : {}))
    .then((n) => { regionNames.value = n; })
    .catch(() => { namesLoading = null; });
  return namesLoading;
}

export function regionName(code: string): string {
  return regionNames.value[code] ?? code;
}

const empty: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

let countries: Promise<GeoJSON.FeatureCollection> | null = null;
export function loadCountries(): Promise<GeoJSON.FeatureCollection> {
  countries ??= fetch(BASE + 'countries.json')
    .then((r) => (r.ok ? r.json() : empty))
    .catch(() => { countries = null; return empty; });
  return countries;
}

const admin1 = new Map<string, Promise<GeoJSON.FeatureCollection>>();
export function loadAdmin1(countryCode: string): Promise<GeoJSON.FeatureCollection> {
  let p = admin1.get(countryCode);
  if (!p) {
    p = fetch(`${BASE}admin1/${countryCode}.json`)
      .then((r) => (r.ok ? r.json() : empty))
      .catch(() => { admin1.delete(countryCode); return empty; });
    admin1.set(countryCode, p);
  }
  return p;
}

/** Admin-1 polygons for all the given countries, merged into one collection. */
export async function loadAdmin1For(countryCodes: string[]): Promise<GeoJSON.FeatureCollection> {
  const all = await Promise.all(countryCodes.map(loadAdmin1));
  return { type: 'FeatureCollection', features: all.flatMap((c) => c.features) };
}
