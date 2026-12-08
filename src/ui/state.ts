import { signal, computed } from '@preact/signals';
import type { Dataset } from '../data/types';
import { loadSettings, type Settings } from '../data/store';
import { filterByDate, listRegions, type DateRange, type RegionInfo } from '../data/query';
import { regionNames } from '../map/boundaries';

export type Selection =
  | { kind: 'species'; key: string }
  | { kind: 'location'; id: string }
  | { kind: 'cluster'; ids: string[] }
  | { kind: 'region'; code: string }
  | { kind: 'lifelist' }
  | { kind: 'settings' };

export const dataset = signal<Dataset | null>(null);
/** Date filter applied to the map, search and all panels. */
export const dateRange = signal<DateRange>({ from: '', to: '' });
/** The dataset as seen through the date filter. Use this for everything shown; `dataset` is the raw import. */
export const view = computed<Dataset | null>(() => (dataset.value ? filterByDate(dataset.value, dateRange.value) : null));
export const settings = signal<Settings>(loadSettings());
export const selection = signal<Selection | null>(null);
/** Navigation history so the panel can go back. */
export const history = signal<Selection[]>([]);

export const regions = computed<RegionInfo[]>(() => {
  if (!view.value) return [];
  const names = regionNames.value;
  return listRegions(view.value, 'en').map((r) => (r.kind === 'region' && names[r.code] ? { ...r, name: names[r.code] } : r));
});

export function select(next: Selection | null) {
  const cur = selection.value;
  if (cur && next && JSON.stringify(cur) === JSON.stringify(next)) return; // re-selecting: no history entry
  if (cur && next) history.value = [...history.value.slice(-30), cur];
  if (!next) history.value = [];
  selection.value = next;
}

export function back() {
  const h = history.value;
  if (!h.length) {
    selection.value = null;
    return;
  }
  selection.value = h[h.length - 1];
  history.value = h.slice(0, -1);
}
