import { get, set, del } from 'idb-keyval';
import type { Dataset } from './types';

const DATASET_KEY = 'ebird-explorer:dataset';
const SETTINGS_KEY = 'ebird-explorer:settings';

export interface Settings {
  languages: string[];
}

export const DEFAULT_SETTINGS: Settings = { languages: ['en'] };

export async function saveDataset(ds: Dataset): Promise<void> {
  await set(DATASET_KEY, ds);
}

export async function loadDataset(): Promise<Dataset | null> {
  return (await get<Dataset>(DATASET_KEY)) ?? null;
}

export async function clearDataset(): Promise<void> {
  await del(DATASET_KEY);
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable */
  }
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (Array.isArray(p?.languages) && p.languages.every((l: unknown) => typeof l === 'string')) {
        return { languages: p.languages };
      }
    }
  } catch {
    /* ignore */
  }
  return { languages: [...DEFAULT_SETTINGS.languages] };
}
