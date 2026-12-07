import { useEffect, useRef } from 'preact/hooks';
import { effect } from '@preact/signals';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, LngLatBoundsLike, MapLayerMouseEvent } from 'maplibre-gl';
import type * as GeoJSON from 'geojson';
import 'maplibre-gl/dist/maplibre-gl.css';
import { dataset, selection, select, type Selection } from '../ui/state';
import { locationsInRegion } from '../data/query';
import type { Dataset, Location } from '../data/types';

const STYLE = 'https://tiles.openfreemap.org/styles/positron';
const ACCENT = '#c2410c';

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
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    map.addControl(new maplibregl.GeolocateControl({}), 'bottom-right');

    let counts = new Map<string, number>();
    let lastDs: Dataset | null = null;
    let shownKey = '';

    map.on('load', () => {
      map.addSource('locs', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
        cluster: true,
        clusterRadius: 44,
        clusterMaxZoom: 13,
      });
      map.addSource('sel', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });

      map.addLayer({
        id: 'clusters',
        type: 'circle',
        source: 'locs',
        filter: ['has', 'point_count'],
        paint: {
          'circle-color': '#1e3a5f',
          'circle-opacity': 0.85,
          'circle-radius': ['step', ['get', 'point_count'], 14, 10, 18, 50, 23, 200, 28],
          'circle-stroke-width': 2,
          'circle-stroke-color': '#fff',
        },
      });
      map.addLayer({
        id: 'cluster-count',
        type: 'symbol',
        source: 'locs',
        filter: ['has', 'point_count'],
        layout: { 'text-field': ['get', 'point_count_abbreviated'], 'text-size': 12, 'text-font': ['Noto Sans Bold'] },
        paint: { 'text-color': '#fff' },
      });
      map.addLayer({
        id: 'points',
        type: 'circle',
        source: 'locs',
        filter: ['!', ['has', 'point_count']],
        paint: {
          'circle-color': ACCENT,
          'circle-radius': ['interpolate', ['linear'], ['get', 'n'], 1, 6, 50, 10, 200, 14],
          'circle-stroke-width': 2,
          'circle-stroke-color': '#fff',
        },
      });
      map.addLayer({
        id: 'sel-ring',
        type: 'circle',
        source: 'sel',
        paint: { 'circle-radius': 16, 'circle-color': 'transparent', 'circle-stroke-width': 3, 'circle-stroke-color': '#111' },
      });

      map.on('click', 'clusters', async (e: MapLayerMouseEvent) => {
        const f = e.features?.[0];
        if (!f) return;
        const src = map.getSource('locs') as GeoJSONSource;
        const zoom = await src.getClusterExpansionZoom(f.properties.cluster_id);
        map.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom });
      });
      map.on('click', 'points', (e: MapLayerMouseEvent) => {
        const id = e.features?.[0]?.properties?.id;
        if (id) select({ kind: 'location', id });
      });
      for (const l of ['clusters', 'points']) {
        map.on('mouseenter', l, () => (map.getCanvas().style.cursor = 'pointer'));
        map.on('mouseleave', l, () => (map.getCanvas().style.cursor = ''));
      }

      // React to data + selection changes.
      const dispose = effect(() => {
        const ds = dataset.value;
        const sel = selection.value;
        if (!ds) {
          (map.getSource('locs') as GeoJSONSource).setData({ type: 'FeatureCollection', features: [] });
          (map.getSource('sel') as GeoJSONSource).setData({ type: 'FeatureCollection', features: [] });
          lastDs = null;
          shownKey = '';
          return;
        }
        const dsChanged = ds !== lastDs;
        if (dsChanged) {
          counts = speciesCountByLocation(ds);
          lastDs = ds;
        }
        // Only rebuild the clustered source (and refit) when the filtered set changes, so
        // opening a location, the life list or settings does not reset the map.
        const key = filterKey(sel);
        const filterChanged = dsChanged || key !== shownKey;
        shownKey = key;
        const locs = filterChanged ? visibleLocations(ds, sel) : null;
        if (locs) (map.getSource('locs') as GeoJSONSource).setData(toGeoJSON(locs, counts));

        const selLoc = sel?.kind === 'location' ? ds.locations[sel.id] : undefined;
        (map.getSource('sel') as GeoJSONSource).setData(
          selLoc ? toGeoJSON([selLoc], counts) : { type: 'FeatureCollection', features: [] },
        );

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
