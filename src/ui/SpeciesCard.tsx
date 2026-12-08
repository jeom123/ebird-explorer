import type { Species } from '../data/types';
import { displayName } from '../enrich/enrich';
import { settings, select } from './state';
import { useInView, useSpeciesInfo } from './useSpeciesInfo';
import { fmtDate, plural } from './format';

function useNames(sp: Species, enabled = true) {
  const info = useSpeciesInfo(sp.key, sp.commonName, enabled);
  const langs = settings.value.languages.length ? settings.value.languages : ['en'];
  const names = langs.map((l) => displayName(info, l, l === 'en' ? sp.commonName : ''));
  const primary = names[0] || sp.commonName;
  const secondary = names[1] && names[1] !== primary ? names[1] : '';
  return { info, primary, secondary };
}

/** Large card at the top of a species panel. */
export function SpeciesHero({ sp }: { sp: Species }) {
  const { info, primary, secondary } = useNames(sp);
  const photo = info?.photo;
  return (
    <div class="hero">
      <div class="hero-img">
        {photo ? <img src={photo.url} alt={primary} loading="lazy" /> : <div class="img-ph">🐦</div>}
      </div>
      {photo && (
        <div class="credit">
          <a href={photo.sourceUrl} target="_blank" rel="noopener">{photo.attribution}</a>
          {' · '}
          {photo.licenseUrl ? <a href={photo.licenseUrl} target="_blank" rel="noopener">{photo.license}</a> : photo.license}
        </div>
      )}
      <h2>{primary}</h2>
      {secondary && <div class="name2">{secondary}</div>}
      <div class="sci">{sp.key}</div>
    </div>
  );
}

/** Compact row used in species lists. */
export function SpeciesRow({ sp, meta }: { sp: Species; meta?: string }) {
  const [ref, seen] = useInView<HTMLButtonElement>();
  const { info, primary, secondary } = useNames(sp, seen);
  return (
    <button ref={ref} class="row" onClick={() => select({ kind: 'species', key: sp.key })}>
      <span class="thumb">{info?.photo ? <img src={info.photo.thumbUrl} alt="" loading="lazy" /> : '🐦'}</span>
      <span class="txt">
        <span class="t">{primary}{secondary && <span class="t2"> · {secondary}</span>}</span>
        <span class="s sci">{sp.key}</span>
      </span>
      {meta && <span class="meta">{meta}</span>}
    </button>
  );
}

export function speciesMeta(count: number, first: string, last: string): string {
  const n = plural(count, 'obs', 'obs');
  if (first === last) return `${n} · ${fmtDate(first)}`;
  const [y1, y2] = [first.slice(0, 4), last.slice(0, 4)];
  return `${n} · ${y1 === y2 ? y1 : `${y1}–${y2}`}`;
}
