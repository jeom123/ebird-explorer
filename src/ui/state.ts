import { signal, computed } from '@preact/signals';
import type { Dataset } from '../data/types';
import { loadSettings, type Settings } from '../data/store';
import { listRegions, type RegionInfo } from '../data/query';

export type Selection =
  | { kind: 'species'; key: string }
  | { kind: 'location'; id: string }
  | { kind: 'region'; code: string }
  | { kind: 'lifelist' }
  | { kind: 'settings' };

export const dataset = signal<Dataset | null>(null);
export const settings = signal<Settings>(loadSettings());
export const selection = signal<Selection | null>(null);
/** Navigation history so the panel can go back. */
export const history = signal<Selection[]>([]);

export const regions = computed<RegionInfo[]>(() =>
  dataset.value ? listRegions(dataset.value, 'en') : [],
);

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
