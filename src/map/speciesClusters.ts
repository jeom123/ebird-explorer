import Supercluster, { type ClusterProperties } from 'supercluster';
import type * as GeoJSON from 'geojson';
import type { Dataset, Location } from '../data/types';

/** Per-location species as bitsets (one bit per species), so clusters can take the union cheaply. */
export function locationSpeciesBits(ds: Dataset): Map<string, number[]> {
  const index = new Map(Object.keys(ds.species).map((k, i) => [k, i]));
  const words = Math.ceil(index.size / 32) || 1;
  const out = new Map<string, number[]>();
  for (const o of ds.observations) {
    const i = index.get(o.speciesKey);
    if (i === undefined) continue;
    let bits = out.get(o.locationId);
    if (!bits) out.set(o.locationId, (bits = new Array(words).fill(0)));
    bits[i >>> 5] |= 1 << (i & 31);
  }
  return out;
}

function popcount(bits: number[]): number {
  let n = 0;
  for (let v of bits) {
    v = (v | 0) - ((v >>> 1) & 0x55555555);
    v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
    n += Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
  }
  return n;
}

type PointProps = { id: string; name: string; bits: number[] };
type ClusterProps = { bits: number[] };

/**
 * Clusters locations like MapLibre's built-in clustering, but each cluster carries the number of
 * distinct species across its locations (a set union, which built-in cluster properties can't do).
 */
export class SpeciesClusterer {
  private index = new Supercluster<PointProps, ClusterProps>({
    radius: 44,
    maxZoom: 13,
    map: (p) => ({ bits: p.bits.slice() }),
    // Supercluster only shallow-copies cluster properties between zoom levels, so the bit array
    // must be replaced, never mutated, or unions leak into sibling and child clusters.
    reduce: (acc, p) => {
      acc.bits = acc.bits.map((v, i) => v | p.bits[i]);
    },
  });

  load(locs: Location[], bits: Map<string, number[]>, words: number) {
    const empty = new Array(words).fill(0);
    this.index.load(
      locs.map((l) => ({
        type: 'Feature' as const,
        geometry: { type: 'Point' as const, coordinates: [l.lng, l.lat] },
        properties: { id: l.id, name: l.name, bits: bits.get(l.id) ?? empty },
      })),
    );
  }

  /** Clusters and single locations visible in bbox [w, s, e, n] at zoom, with species count `n`. */
  features(bbox: [number, number, number, number], zoom: number): GeoJSON.FeatureCollection {
    const raw = this.index.getClusters(bbox, Math.floor(zoom));
    return {
      type: 'FeatureCollection',
      features: raw.map((f) => {
        const p = f.properties as Partial<ClusterProperties> & { bits: number[]; id?: string; name?: string };
        const n = popcount(p.bits);
        return {
          type: 'Feature',
          geometry: f.geometry,
          properties: p.cluster
            ? { cluster: true, cluster_id: p.cluster_id, places: p.point_count, n }
            : { cluster: false, id: p.id, name: p.name, n },
        };
      }),
    };
  }

  /** Location ids of every place inside a cluster. */
  leafIds(clusterId: number): string[] {
    return this.index.getLeaves(clusterId, Infinity).map((f) => f.properties.id);
  }
}
