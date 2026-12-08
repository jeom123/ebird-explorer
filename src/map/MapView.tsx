import { useEffect, useRef } from 'preact/hooks';
import { effect } from '@preact/signals';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, LngLatBoundsLike, MapLayerMouseEvent } from 'maplibre-gl';
import type * as GeoJSON from 'geojson';
import 'maplibre-gl/dist/maplibre-gl.css';
// MapLibre resolves its worker next to its own module, which breaks once bundled; point it at the emitted file.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
maplibregl.setWorkerUrl(workerUrl);
import { view, selection, select, type Selection } from '../ui/state';
import { locationsInRegion } from '../data/query';
import { loadAdmin1For, loadCountries } from './boundaries';
import { SpeciesClusterer, locationSpeciesBits } from './speciesClusters';
import type { Dataset, Location } from '../data/types';

const STYLE = 'https://tiles.openfreemap.org/styles/positron';
const ACCENT = '#c2410c';
const FALLBACK_STYLE: maplibregl.StyleSpecification = {
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {},
  layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#e8edf2' } }],
};
/** Zoom level at which clicks pick regions (admin-1) instead of countries. */
const ADMIN1_ZOOM = 4.5;

function speciesCountByLocation(ds: Dataset): Map<string, number> {
  const sets = new Map<string, Set<string>>();
  for (const o of ds.observations) {
    let s = sets.get(o.locationId);
    if (!s) sets.set(o.locationId, (s = new Set()));
    s.add(o.speciesKey);
  }
  return new Map([...sets].map(([k, v]) => [k, v.size]));
}

function toGeoJSON(locs: Location[], counts: Map<string, number>): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: locs.map((l) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [l.lng, l.lat] },
      properties: { id: l.id, name: l.name, n: counts.get(l.id) ?? 0 },
    })),
  };
}

function bounds(locs: Location[]): LngLatBoundsLike | null {
  if (!locs.length) return null;
  let w = 180, s = 90, e = -180, n = -90;
  for (const l of locs) {
    w = Math.min(w, l.lng); e = Math.max(e, l.lng);
    s = Math.min(s, l.lat); n = Math.max(n, l.lat);
  }
  return [[w, s], [e, n]];
}

/** Which subset of locations a selection narrows the map to; 'all' when it does not filter. */
function filterKey(sel: Selection | null): string {
  if (sel?.kind === 'species') return `species:${sel.key}`;
  if (sel?.kind === 'region') return `region:${sel.code}`;
  return 'all';
}

/** Locations that the current selection narrows the map to. */
function visibleLocations(ds: Dataset, sel: Selection | null): Location[] {
  const all = Object.values(ds.locations);
  if (sel?.kind === 'species') {
    const sp = ds.species[sel.key];
    return sp ? sp.locationIds.map((id) => ds.locations[id]).filter(Boolean) : all;
  }
  if (sel?.kind === 'region') return locationsInRegion(ds, sel.code);
  return all;
}

function panelPadding(panelOpen: boolean): maplibregl.PaddingOptions {
  const mobile = window.matchMedia('(max-width: 720px)').matches;
  if (!panelOpen) return { top: 80, bottom: 40, left: 40, right: 40 };
  return mobile
    ? { top: 80, bottom: Math.round(window.innerHeight * 0.5), left: 40, right: 40 }
    : { top: 80, bottom: 40, left: 440, right: 60 };
}

export function MapView() {
  const el = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const map = new maplibregl.Map({
      container: el.current!,
      style: STYLE,
      center: [15, 50],
      zoom: 2.5,
      attributionControl: { compact: true },
    });
    // If the basemap cannot load (offline, blocked, provider down), fall back to a plain
    // background so points and boundaries still work.
    let fellBack = false;
    map.on('error', (e) => {
      if (fellBack || map.isStyleLoaded()) return;
      console.warn('Basemap failed, using fallback style', e.error);
      fellBack = true;
      map.setStyle(FALLBACK_STYLE);
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    map.addControl(new maplibregl.GeolocateControl({}), 'bottom-right');

    let counts = new Map<string, number>();
    const clusterer = new SpeciesClusterer();
    let speciesBits = new Map<string, number[]>();
    let words = 1;
    let hasClusters = false;
    let frame = 0;
    const refreshClusters = () => {
      frame = 0;
      if (!hasClusters) return;
      const b = map.getBounds();
      const w = b.getWest(), e = b.getEast();
      const bbox: [number, number, number, number] =
        e - w >= 360 ? [-180, -85, 180, 85] : [w, Math.max(b.getSouth(), -85), e, Math.min(b.getNorth(), 85)];
      (map.getSource('locs') as GeoJSONSource | undefined)?.setData(clusterer.features(bbox, map.getZoom()));
    };
    const scheduleRefresh = () => { if (!frame) frame = requestAnimationFrame(refreshClusters); };
    map.on('move', scheduleRefresh);
    map.on('moveend', refreshClusters);
    let lastDs: Dataset | null = null;
    let shownKey = '';

    map.on('load', () => {
      // Clustering is done by SpeciesClusterer (labels = distinct species), so this source is plain.
      map.addSource('locs', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addSource('sel', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addSource('countries', { type: 'geojson', generateId: true, data: { type: 'FeatureCollection', features: [] } });
      map.addSource('admin1', { type: 'geojson', generateId: true, data: { type: 'FeatureCollection', features: [] } });
      loadCountries().then((fc) => (map.getSource('countries') as GeoJSONSource | undefined)?.setData(fc));

      // Boundaries: only places with data are tinted and clickable (filters set in the effect below).
      const none = ['in', ['get', 'code'], ['literal', []]] as maplibregl.FilterSpecification;
      map.addLayer({
        id: 'countries-fill', type: 'fill', source: 'countries', maxzoom: ADMIN1_ZOOM, filter: none,
        paint: { 'fill-color': '#1e3a5f', 'fill-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 0.14, 0.05] },
      });
      map.addLayer({
        id: 'admin1-fill', type: 'fill', source: 'admin1', minzoom: ADMIN1_ZOOM, filter: none,
        paint: { 'fill-color': '#1e3a5f', 'fill-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 0.12, 0.04] },
      });
      map.addLayer({
        id: 'admin1-line', type: 'line', source: 'admin1', minzoom: ADMIN1_ZOOM, filter: none,
        paint: { 'line-color': '#1e3a5f', 'line-opacity': 0.35, 'line-width': 1 },
      });
      map.addLayer({
        id: 'region-sel', type: 'line', source: 'admin1', filter: none,
        paint: { 'line-color': '#111', 'line-width': 2.5 },
      });
      map.addLayer({
        id: 'country-sel', type: 'line', source: 'countries', filter: none,
        paint: { 'line-color': '#111', 'line-width': 2.5 },
      });

      const isCluster = ['==', ['get', 'cluster'], true] as maplibregl.FilterSpecification;
      const radius = ['interpolate', ['linear'], ['get', 'n'], 1, 9, 10, 12, 50, 16, 200, 21, 500, 26] as maplibregl.ExpressionSpecification;
      map.addLayer({
        id: 'clusters',
        type: 'circle',
        source: 'locs',
        filter: isCluster,
        paint: { 'circle-color': '#1e3a5f', 'circle-opacity': 0.9, 'circle-radius': radius, 'circle-stroke-width': 2, 'circle-stroke-color': '#fff' },
      });
      map.addLayer({
        id: 'points',
        type: 'circle',
        source: 'locs',
        filter: ['==', ['get', 'cluster'], false],
        paint: { 'circle-color': ACCENT, 'circle-radius': radius, 'circle-stroke-width': 2, 'circle-stroke-color': '#fff' },
      });
      map.addLayer({
        id: 'species-count',
        type: 'symbol',
        source: 'locs',
        layout: {
          'text-field': ['to-string', ['get', 'n']],
          'text-size': ['interpolate', ['linear'], ['get', 'n'], 1, 10, 100, 12, 500, 13],
          'text-font': ['Noto Sans Bold'],
          'text-allow-overlap': true,
          'text-ignore-placement': true,
        },
        paint: { 'text-color': '#fff' },
      });
      map.addLayer({
        id: 'sel-ring',
        type: 'circle',
        source: 'sel',
        paint: { 'circle-radius': ['+', radius, 4], 'circle-color': 'transparent', 'circle-stroke-width': 3, 'circle-stroke-color': '#111' },
      });

      // Tapping a cluster lists its species; only zooming splits clusters into places.
      map.on('click', 'clusters', (e: MapLayerMouseEvent) => {
        const id = e.features?.[0]?.properties?.cluster_id;
        if (id !== undefined) select({ kind: 'cluster', ids: clusterer.leafIds(id) });
      });
      map.on('click', 'points', (e: MapLayerMouseEvent) => {
        const id = e.features?.[0]?.properties?.id;
        if (id) select({ kind: 'location', id });
      });
      // Click on the map outside the points: pick the country (zoomed out) or region (zoomed in).
      map.on('click', (e) => {
        if (map.queryRenderedFeatures(e.point, { layers: ['clusters', 'points'] }).length) return;
        const layer = map.getZoom() >= ADMIN1_ZOOM ? 'admin1-fill' : 'countries-fill';
        const code = map.queryRenderedFeatures(e.point, { layers: [layer] })[0]?.properties?.code;
        if (code) select({ kind: 'region', code });
      });
      const hover: Record<string, string | number | undefined> = {};
      for (const [layer, src] of [['countries-fill', 'countries'], ['admin1-fill', 'admin1']] as const) {
        map.on('mousemove', layer, (e: MapLayerMouseEvent) => {
          const id = e.features?.[0]?.id;
          if (hover[src] !== undefined) map.setFeatureState({ source: src, id: hover[src]! }, { hover: false });
          hover[src] = id;
          if (id !== undefined) map.setFeatureState({ source: src, id }, { hover: true });
        });
        map.on('mouseleave', layer, () => {
          if (hover[src] !== undefined) map.setFeatureState({ source: src, id: hover[src]! }, { hover: false });
          hover[src] = undefined;
        });
      }
      for (const l of ['clusters', 'points']) {
        map.on('mouseenter', l, () => (map.getCanvas().style.cursor = 'pointer'));
        map.on('mouseleave', l, () => (map.getCanvas().style.cursor = ''));
      }

      // React to data + selection changes.
      const dispose = effect(() => {
        const ds = view.value;
        const sel = selection.value;
        if (!ds) {
          hasClusters = false;
          (map.getSource('locs') as GeoJSONSource).setData({ type: 'FeatureCollection', features: [] });
          (map.getSource('sel') as GeoJSONSource).setData({ type: 'FeatureCollection', features: [] });
          lastDs = null;
          shownKey = '';
          return;
        }
        const dsChanged = ds !== lastDs;
        if (dsChanged) {
          counts = speciesCountByLocation(ds);
          speciesBits = locationSpeciesBits(ds);
          words = Math.ceil(Object.keys(ds.species).length / 32) || 1;
          lastDs = ds;
          const ccs = [...new Set(Object.values(ds.locations).map((l) => l.countryCode).filter(Boolean))];
          const rcs = [...new Set(Object.values(ds.locations).map((l) => l.regionCode).filter((c) => c.includes('-')))];
          const inList = (codes: string[]) => ['in', ['get', 'code'], ['literal', codes]] as maplibregl.FilterSpecification;
          map.setFilter('countries-fill', inList(ccs));
          map.setFilter('admin1-fill', inList(rcs));
          map.setFilter('admin1-line', inList(rcs));
          loadAdmin1For(ccs).then((fc) => (map.getSource('admin1') as GeoJSONSource | undefined)?.setData(fc));
        }
        const selCode = sel?.kind === 'region' ? sel.code : '';
        map.setFilter('region-sel', ['==', ['get', 'code'], selCode.includes('-') ? selCode : '__none']);
        map.setFilter('country-sel', ['==', ['get', 'code'], selCode && !selCode.includes('-') ? selCode : '__none']);
        // Only rebuild the clustered source (and refit) when the filtered set changes, so
        // opening a location, the life list or settings does not reset the map.
        const key = filterKey(sel);
        const filterChanged = dsChanged || key !== shownKey;
        shownKey = key;
        const locs = filterChanged ? visibleLocations(ds, sel) : null;
        if (locs) {
          clusterer.load(locs, speciesBits, words);
          hasClusters = true;
          refreshClusters();
        }

        const selLoc = sel?.kind === 'location' ? ds.locations[sel.id] : undefined;
        (map.getSource('sel') as GeoJSONSource).setData(toGeoJSON(selLoc ? [selLoc] : [], counts));

        // easeTo({padding}) makes the padding persistent, so fitBounds must replace it
        // (absolutePadding) rather than add to it, or the padding doubles after a location click.
        const padding = panelPadding(sel !== null);
        if (selLoc) {
          map.easeTo({ center: [selLoc.lng, selLoc.lat], zoom: Math.max(map.getZoom(), 11), padding });
        } else if (locs) {
          const b = bounds(locs);
          if (b) map.fitBounds(b, { padding, absolutePadding: true, maxZoom: 11, duration: dsChanged ? 0 : 800 });
        }
      });
      map.once('remove', dispose);
    });

    return () => map.remove();
  }, []);

  return <div ref={el} class="map" />;
}
