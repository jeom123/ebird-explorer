import { useMemo, useState } from 'preact/hooks';
import type { Dataset, Location } from '../data/types';
import { locationsInRegion, sightingsOfSpecies, speciesAtLocations } from '../data/query';
import { back, dataset, dateRange, view, history, regions, select, selection } from './state';
import { SpeciesHero, SpeciesRow, speciesMeta } from './SpeciesCard';
import { countryName, fmtDate, plural } from './format';
import { SettingsPanel } from './Settings';
import { regionName } from '../map/boundaries';

export function Panel() {
  const sel = selection.value;
  const ds = view.value;
  const [expanded, setExpanded] = useState(false);
  if (!sel || !ds) return null;
  return (
    <aside class={`panel ${expanded ? 'expanded' : ''}`}>
      <div class="grab" onClick={() => setExpanded(!expanded)} aria-label="Expand panel" />
      <div class="panel-bar">
        <button class="icon-btn" onClick={back} aria-label="Back">{history.value.length ? '←' : '×'}</button>
        <span class="crumb">{crumb(sel.kind)}</span>
        {history.value.length > 0 && <button class="icon-btn" onClick={() => select(null)} aria-label="Close">×</button>}
      </div>
      <div class="panel-body">
        {sel.kind === 'species' && <SpeciesPanel key={sel.key} ds={ds} speciesKey={sel.key} />}
        {sel.kind === 'location' && <LocationPanel ds={ds} id={sel.id} />}
        {sel.kind === 'cluster' && <ClusterPanel ds={ds} ids={sel.ids} />}
        {sel.kind === 'region' && <RegionPanel ds={ds} code={sel.code} />}
        {sel.kind === 'lifelist' && <LifeList ds={ds} />}
        {sel.kind === 'settings' && <SettingsPanel />}
      </div>
    </aside>
  );
}

function crumb(kind: string) {
  return { species: 'Species', location: 'Location', cluster: 'Places', region: 'Region', lifelist: 'Life list', settings: 'Settings' }[kind];
}

function Stats({ items }: { items: [string, string | number][] }) {
  return (
    <dl class="stats">
      {items.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{typeof v === 'number' ? v.toLocaleString('en') : v}</dd>
        </div>
      ))}
    </dl>
  );
}

const SIGHTINGS_PAGE = 200;

function SpeciesPanel({ ds, speciesKey }: { ds: Dataset; speciesKey: string }) {
  const sp = ds.species[speciesKey];
  const sightings = useMemo(() => sightingsOfSpecies(ds, speciesKey), [ds, speciesKey]);
  const [mode, setMode] = useState<'places' | 'dates'>('places');
  const [limit, setLimit] = useState(SIGHTINGS_PAGE);
  const byLoc = useMemo(() => {
    const m = new Map<string, { loc: Location; n: number; last: string; total: number }>();
    for (const s of sightings) {
      const cur = m.get(s.location.id);
      const c = s.observation.count ?? 0;
      if (!cur) m.set(s.location.id, { loc: s.location, n: 1, last: s.observation.date, total: c });
      else { cur.n++; cur.total += c; }
    }
    return [...m.values()].sort((a, b) => b.n - a.n || b.last.localeCompare(a.last));
  }, [sightings]);
  if (!sp) return <p class="muted">{dateRange.value.from || dateRange.value.to ? 'Not seen in the selected period.' : 'Species not found.'}</p>;
  const countries = new Set(byLoc.map((l) => l.loc.countryCode));
  // A loop, not Math.max(...arr): spreading thousands of sightings can overflow the call stack.
  let maxCount = 0;
  for (const s of sightings) if ((s.observation.count ?? 0) > maxCount) maxCount = s.observation.count!;
  return (
    <>
      <SpeciesHero sp={sp} />
      <Stats
        items={[
          ['Observations', sp.observationCount],
          ['Locations', byLoc.length],
          ['Countries', countries.size],
          ['First seen', fmtDate(sp.firstDate)],
          ['Last seen', fmtDate(sp.lastDate)],
          ['Highest count', maxCount || '–'],
        ]}
      />
      <div class="tabs">
        <button class={mode === 'places' ? 'on' : ''} onClick={() => setMode('places')}>By place</button>
        <button class={mode === 'dates' ? 'on' : ''} onClick={() => setMode('dates')}>All sightings</button>
      </div>
      {mode === 'places' ? (
        <div class="list">
          {byLoc.map(({ loc, n, last }) => (
            <button key={loc.id} class="row" onClick={() => select({ kind: 'location', id: loc.id })}>
              <span class="thumb">📍</span>
              <span class="txt">
                <span class="t">{loc.name}</span>
                <span class="s">{[loc.county, regionName(loc.regionCode)].filter(Boolean).join(', ')}</span>
              </span>
              <span class="meta">{plural(n, 'time')}<br />{fmtDate(last)}</span>
            </button>
          ))}
        </div>
      ) : (
        <div class="list">
          {sightings.slice(0, limit).map((s, i) => (
            // A div, not a button: the eBird link inside must not be nested in a <button>.
            <div
              key={s.observation.checklistId + i}
              class="row"
              role="button"
              tabIndex={0}
              onClick={() => select({ kind: 'location', id: s.location.id })}
              onKeyDown={(e) => { if (e.key === 'Enter') select({ kind: 'location', id: s.location.id }); }}
            >
              <span class="date">
                <b>{fmtDate(s.observation.date)}</b>
                {s.observation.time && <small>{s.observation.time}</small>}
              </span>
              <span class="txt">
                <span class="t">{s.location.name}</span>
                <span class="s">
                  {s.observation.count == null ? 'Present (X)' : `${s.observation.count} ind.`}
                  {s.observation.breedingCode ? ` · ${s.observation.breedingCode}` : ''}
                  {s.observation.details ? ` · ${s.observation.details}` : ''}
                </span>
              </span>
              <a class="meta ext" href={`https://ebird.org/checklist/${s.observation.checklistId}`} target="_blank" rel="noopener" onClick={(e) => e.stopPropagation()}>eBird ↗</a>
            </div>
          ))}
          {sightings.length > limit && (
            <button class="btn more" onClick={() => setLimit(limit + SIGHTINGS_PAGE)}>
              Show more ({(sightings.length - limit).toLocaleString('en')} left)
            </button>
          )}
        </div>
      )}
    </>
  );
}

function SpeciesList({ ds, locationIds }: { ds: Dataset; locationIds: string[] }) {
  const list = useMemo(() => speciesAtLocations(ds, locationIds), [ds, locationIds]);
  const [sort, setSort] = useState<'tax' | 'count' | 'recent'>('tax');
  const sorted = useMemo(() => {
    const l = [...list];
    if (sort === 'count') l.sort((a, b) => b.count - a.count);
    if (sort === 'recent') l.sort((a, b) => b.lastDate.localeCompare(a.lastDate));
    return l;
  }, [list, sort]);
  return (
    <>
      <div class="list-head">
        <h3>{plural(list.length, 'species', 'species')}</h3>
        <select value={sort} onChange={(e) => setSort((e.target as HTMLSelectElement).value as typeof sort)} aria-label="Sort">
          <option value="tax">Taxonomic</option>
          <option value="count">Most observed</option>
          <option value="recent">Most recent</option>
        </select>
      </div>
      <div class="list">
        {sorted.map((r) => (
          <SpeciesRow key={r.species.key} sp={r.species} meta={speciesMeta(r.count, r.firstDate, r.lastDate)} />
        ))}
      </div>
    </>
  );
}

function LocationPanel({ ds, id }: { ds: Dataset; id: string }) {
  const loc = ds.locations[id];
  const ids = useMemo(() => [id], [id]);
  const checklists = useMemo(() => Object.values(ds.checklists).filter((c) => c.locationId === id), [ds, id]);
  if (!loc) return <p class="muted">{dateRange.value.from || dateRange.value.to ? 'No checklists here in the selected period.' : 'Location not found.'}</p>;
  const dates = checklists.map((c) => c.date).sort();
  return (
    <>
      <div class="place-head">
        <h2>{loc.name}</h2>
        <div class="crumbs">
          {loc.county && <span>{loc.county}</span>}
          {loc.regionCode.includes('-') && <a onClick={() => select({ kind: 'region', code: loc.regionCode })}>{regionName(loc.regionCode)}</a>}
          <a onClick={() => select({ kind: 'region', code: loc.countryCode })}>{countryName(loc.countryCode)}</a>
        </div>
        <div class="links">
          <a href={`https://ebird.org/hotspot/${loc.id}`} target="_blank" rel="noopener">eBird ↗</a>
          <a href={`https://www.openstreetmap.org/?mlat=${loc.lat}&mlon=${loc.lng}#map=14/${loc.lat}/${loc.lng}`} target="_blank" rel="noopener">Map ↗</a>
        </div>
      </div>
      <Stats
        items={[
          ['Checklists', checklists.length],
          ['First visit', dates[0] ? fmtDate(dates[0]) : '–'],
          ['Last visit', dates.length ? fmtDate(dates[dates.length - 1]) : '–'],
        ]}
      />
      <SpeciesList ds={ds} locationIds={ids} />
    </>
  );
}

function ClusterPanel({ ds, ids }: { ds: Dataset; ids: string[] }) {
  const locs = useMemo(() => ids.map((id) => ds.locations[id]).filter(Boolean), [ds, ids]);
  const [showPlaces, setShowPlaces] = useState(false);
  const areas = [...new Set(locs.map((l) => (l.regionCode.includes('-') ? regionName(l.regionCode) : countryName(l.countryCode))))];
  const checklists = useMemo(() => {
    const set = new Set(ids);
    return Object.values(ds.checklists).filter((c) => set.has(c.locationId)).length;
  }, [ds, ids]);
  return (
    <>
      <div class="place-head">
        <h2>{plural(locs.length, 'place')}</h2>
        <div class="crumbs">{areas.slice(0, 4).join(', ')}{areas.length > 4 ? ` and ${areas.length - 4} more` : ''}</div>
      </div>
      <Stats items={[['Places', locs.length], ['Checklists', checklists]]} />
      <button class="chip" onClick={() => setShowPlaces(!showPlaces)}>{showPlaces ? 'Hide places' : 'Show places'}</button>
      {showPlaces && (
        <div class="list">
          {locs.map((l) => (
            <button key={l.id} class="row" onClick={() => select({ kind: 'location', id: l.id })}>
              <span class="thumb">📍</span>
              <span class="txt">
                <span class="t">{l.name}</span>
                <span class="s">{[l.county, regionName(l.regionCode)].filter(Boolean).join(', ')}</span>
              </span>
            </button>
          ))}
        </div>
      )}
      <SpeciesList ds={ds} locationIds={ids} />
    </>
  );
}

function RegionPanel({ ds, code }: { ds: Dataset; code: string }) {
  const info = regions.value.find((r) => r.code === code);
  const locs = useMemo(() => locationsInRegion(ds, code), [ds, code]);
  const ids = useMemo(() => locs.map((l) => l.id), [locs]);
  const subRegions = regions.value.filter((r) => r.kind === 'region' && r.countryCode === code);
  const isCountry = !code.includes('-');
  return (
    <>
      <div class="place-head">
        <h2>{isCountry ? countryName(code) : regionName(code)}</h2>
        <div class="crumbs">
          {!isCountry && <a onClick={() => select({ kind: 'region', code: code.split('-')[0] })}>{countryName(code.split('-')[0])}</a>}
          {isCountry ? 'Country' : 'Region'}
        </div>
      </div>
      <Stats items={[['Species', info?.speciesCount ?? 0], ['Locations', locs.length]]} />
      {isCountry && subRegions.length > 1 && (
        <div class="chips">
          {subRegions.map((r) => (
            <button key={r.code} class="chip" onClick={() => select({ kind: 'region', code: r.code })}>
              {r.name} <small>{r.speciesCount}</small>
            </button>
          ))}
        </div>
      )}
      <SpeciesList ds={ds} locationIds={ids} />
    </>
  );
}

function LifeList({ ds }: { ds: Dataset }) {
  const [year, setYear] = useState<string>('all');
  const years = useMemo(() => [...new Set(ds.observations.map((o) => o.date.slice(0, 4)))].sort().reverse(), [ds]);
  const rows = useMemo(() => {
    const m = new Map<string, { first: string; last: string; n: number }>();
    for (const o of ds.observations) {
      if (year !== 'all' && !o.date.startsWith(year)) continue;
      const c = m.get(o.speciesKey);
      if (!c) m.set(o.speciesKey, { first: o.date, last: o.date, n: 1 });
      else { c.n++; if (o.date < c.first) c.first = o.date; if (o.date > c.last) c.last = o.date; }
    }
    return [...m].map(([k, v]) => ({ sp: ds.species[k], ...v })).filter((r) => r.sp).sort((a, b) => a.sp.taxonOrder - b.sp.taxonOrder);
  }, [ds, year]);
  const newThisPeriod = year === 'all' ? null : rows.filter((r) => (dataset.value?.species[r.sp.key]?.firstDate ?? '').startsWith(year)).length;
  return (
    <>
      <div class="list-head">
        <h3>{plural(rows.length, 'species', 'species')}{newThisPeriod != null && <small> · {newThisPeriod} lifers</small>}</h3>
        <select value={year} onChange={(e) => setYear((e.target as HTMLSelectElement).value)} aria-label="Year">
          <option value="all">All time</option>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
      </div>
      <div class="list">
        {rows.map((r) => (
          <SpeciesRow key={r.sp.key} sp={r.sp} meta={year === 'all' ? `First ${fmtDate(r.sp.firstDate)}` : speciesMeta(r.n, r.first, r.last)} />
        ))}
      </div>
    </>
  );
}
