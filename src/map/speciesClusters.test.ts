import { describe, it, expect } from 'vitest';
import { parseEbirdCsv } from '../data/parse';
import { SAMPLE_CSV } from '../data/fixtures';
import { SpeciesClusterer, locationSpeciesBits } from './speciesClusters';
import { speciesAtLocations } from '../data/query';

describe('SpeciesClusterer', () => {
  const ds = parseEbirdCsv(SAMPLE_CSV, 'x.csv');
  const locs = Object.values(ds.locations);
  const c = new SpeciesClusterer();
  c.load(locs, locationSpeciesBits(ds), Math.ceil(Object.keys(ds.species).length / 32));

  it('labels clusters with distinct species, not places', () => {
    // Check every zoom: cluster properties are shared between zoom levels, so a mutation bug shows up as overcounts.
    for (let z = 0; z <= 14; z++) {
      for (const f of c.features([-180, -85, 180, 85], z).features) {
        const p = f.properties!;
        const ids = p.cluster ? c.leafIds(p.cluster_id) : [p.id];
        expect(p.n).toBe(speciesAtLocations(ds, ids).length);
      }
    }
    const fc = c.features([-180, -85, 180, 85], 0);
    // At world zoom everything nearby merges; total distinct species over all clusters' leaves matches.
    const all = fc.features.flatMap((f) => (f.properties!.cluster ? c.leafIds(f.properties!.cluster_id) : [f.properties!.id]));
    expect(new Set(all).size).toBe(locs.length);
  });

  it('splits into single places when zoomed in', () => {
    const fc = c.features([-180, -85, 180, 85], 16);
    expect(fc.features.every((f) => f.properties!.cluster === false)).toBe(true);
    expect(fc.features.length).toBe(locs.length);
  });
});
