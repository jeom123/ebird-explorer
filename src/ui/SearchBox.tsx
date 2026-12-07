import { useMemo, useRef, useState } from 'preact/hooks';
import { dataset, regions, select, settings } from './state';
import { infoCache } from './useSpeciesInfo';
import { countryName, plural } from './format';

type Hit =
  | { kind: 'species'; key: string; title: string; sub: string; score: number }
  | { kind: 'location'; id: string; title: string; sub: string; score: number }
  | { kind: 'region'; code: string; title: string; sub: string; score: number };

/** Lowercase and strip diacritics so "gratrut" finds "Gråtrut". */
function norm(s: string): string {
  return s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

function score(hay: string, q: string): number {
  const h = norm(hay);
  if (h === q) return 100;
  if (h.startsWith(q)) return 80;
  if (h.split(/[\s\-–,()]+/).some((w) => w.startsWith(q))) return 60;
  if (h.includes(q)) return 30;
  return 0;
}

export function SearchBox() {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const ds = dataset.value;
  const cache = infoCache.value;
  const langs = settings.value.languages;

  const hits = useMemo<Hit[]>(() => {
    const nq = norm(q.trim());
    if (!ds || nq.length < 2) return [];
    const out: Hit[] = [];
    for (const sp of Object.values(ds.species)) {
      const names = [sp.commonName, sp.key, ...langs.map((l) => cache[sp.key]?.names[l]).filter(Boolean)] as string[];
      const s = Math.max(...names.map((n) => score(n, nq)));
      if (s) out.push({ kind: 'species', key: sp.key, title: sp.commonName, sub: sp.key, score: s + 5 });
    }
    for (const r of regions.value) {
      const s = Math.max(score(r.name, nq), score(r.code, nq));
      if (s)
        out.push({
          kind: 'region',
          code: r.code,
          title: r.kind === 'country' ? r.name : `${r.code}`,
          sub: `${r.kind === 'country' ? 'Country' : 'Region in ' + countryName(r.countryCode)} · ${plural(r.speciesCount, 'species', 'species')}`,
          score: s + 3,
        });
    }
    for (const l of Object.values(ds.locations)) {
      const s = score(l.name, nq);
      if (s) out.push({ kind: 'location', id: l.id, title: l.name, sub: `${l.county ? l.county + ', ' : ''}${l.regionCode}`, score: s });
    }
    return out.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title)).slice(0, 30);
  }, [q, ds, cache, langs.join(',')]);

  function choose(h: Hit) {
    if (h.kind === 'species') select({ kind: 'species', key: h.key });
    else if (h.kind === 'location') select({ kind: 'location', id: h.id });
    else select({ kind: 'region', code: h.code });
    setQ('');
    setOpen(false);
    input.current?.blur();
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') { setActive((a) => Math.min(a + 1, hits.length - 1)); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { setActive((a) => Math.max(a - 1, 0)); e.preventDefault(); }
    else if (e.key === 'Enter' && hits[active]) choose(hits[active]);
    else if (e.key === 'Escape') { setQ(''); input.current?.blur(); }
  }

  const icon = { species: '🐦', location: '📍', region: '🗺️' };

  return (
    <div class="search">
      <input
        ref={input}
        type="search"
        placeholder={window.innerWidth < 500 ? 'Search birds & places' : ds ? `Search ${plural(Object.keys(ds.species).length, 'species', 'species')}, places, countries…` : 'Search birds and places…'}
        value={q}
        disabled={!ds}
        onInput={(e) => { setQ((e.target as HTMLInputElement).value); setOpen(true); setActive(0); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={onKey}
        aria-label="Search"
      />
      {open && hits.length > 0 && (
        <ul class="search-results" role="listbox">
          {hits.map((h, i) => (
            <li
              key={h.kind + h.title + i}
              class={i === active ? 'active' : ''}
              onMouseDown={(e) => { e.preventDefault(); choose(h); }}
              role="option"
            >
              <span class="ico">{icon[h.kind]}</span>
              <span class="txt">
                <span class="t">{h.title}</span>
                <span class={h.kind === 'species' ? 's sci' : 's'}>{h.sub}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
