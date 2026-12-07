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
  const [info, setInfo] = useState<SpeciesInfo | undefined>(infoCache.value[key]);
  useEffect(() => {
    let alive = true;
    setInfo(infoCache.value[key]);
    if (!enabled) return;
    getSpeciesInfo(key, englishName, langs).then((i) => {
      infoCache.value = { ...infoCache.value, [key]: i };
      if (alive) setInfo(i);
    });
    return () => {
      alive = false;
    };
  }, [key, englishName, langs.join(','), enabled]);
  return info;
}

/** True once the element has scrolled into view (stays true). */
export function useInView<T extends Element>(): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (seen || !ref.current) return;
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) {
        setSeen(true);
        io.disconnect();
      }
    }, { rootMargin: '200px' });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [seen]);
  return [ref, seen];
}
