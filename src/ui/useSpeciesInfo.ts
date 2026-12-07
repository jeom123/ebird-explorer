import { useEffect, useRef, useState } from 'preact/hooks';
import { signal } from '@preact/signals';
import type { RefObject } from 'preact';
import { getSpeciesInfo } from '../enrich/enrich';
import type { SpeciesInfo } from '../enrich/types';
import { settings } from './state';

/** Everything enriched so far this session; used by search to match translated names. */
export const infoCache = signal<Record<string, SpeciesInfo>>({});

export function useSpeciesInfo(key: string, englishName: string, enabled = true): SpeciesInfo | undefined {
  const langs = settings.value.languages;
  // peek(): reading .value during render would subscribe every row to every enrichment result.
  const [info, setInfo] = useState<SpeciesInfo | undefined>(() => infoCache.peek()[key]);
  useEffect(() => {
    let alive = true;
    setInfo(infoCache.peek()[key]);
    if (!enabled) return;
    getSpeciesInfo(key, englishName, langs).then((i) => {
      infoCache.value = { ...infoCache.peek(), [key]: i };
      if (alive) setInfo(i);
    });
    return () => {
      alive = false;
    };
  }, [key, englishName, langs.join(','), enabled]);
  return info;
}

// One IntersectionObserver shared by all rows instead of one per row (lists can have 1k rows).
const onVisible = new WeakMap<Element, () => void>();
let sharedIO: IntersectionObserver | undefined;

function observeOnce(el: Element, cb: () => void): () => void {
  sharedIO ??= new IntersectionObserver((es) => {
    for (const e of es) {
      if (!e.isIntersecting) continue;
      const fn = onVisible.get(e.target);
      onVisible.delete(e.target);
      sharedIO!.unobserve(e.target);
      fn?.();
    }
  }, { rootMargin: '200px' });
  onVisible.set(el, cb);
  sharedIO.observe(el);
  return () => {
    onVisible.delete(el);
    sharedIO?.unobserve(el);
  };
}

/** True once the element has scrolled into view (stays true). */
export function useInView<T extends Element>(): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (seen || !ref.current) return;
    return observeOnce(ref.current, () => setSeen(true));
  }, [seen]);
  return [ref, seen];
}
