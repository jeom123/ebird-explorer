import { LANGUAGES } from '../enrich/languages';
import { clearDataset, saveDataset, saveSettings } from '../data/store';
import { parseEbirdFile } from '../data/parse';
import { dataset, select, settings } from './state';
import { fmtDate, plural } from './format';

export function SettingsPanel() {
  const langs = settings.value.languages;
  const ds = dataset.value;

  function setLang(slot: 0 | 1, code: string) {
    const next = [...langs];
    if (slot === 0) next[0] = code;
    else if (code) next[1] = code;
    else next.splice(1);
    const clean = next.filter((c, i) => c && next.indexOf(c) === i).slice(0, 2);
    settings.value = { ...settings.value, languages: clean.length ? clean : ['en'] };
    saveSettings(settings.value);
  }

  async function clear() {
    if (!confirm('Remove your eBird data from this browser?')) return;
    await clearDataset();
    select(null);
    dataset.value = null;
  }

  async function replace(file: File | undefined) {
    if (!file) return;
    try {
      const next = await parseEbirdFile(file, file.name);
      select(null);
      dataset.value = next;
      saveDataset(next).catch(() => alert('Your data could not be saved in this browser and must be imported again next time.'));
    } catch (e) {
      alert(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <div class="settings">
      <h2>Settings</h2>
      <section>
        <h3>Bird names</h3>
        <p class="muted">Scientific names are always shown.</p>
        <label>
          Primary language
          <select value={langs[0] ?? 'en'} onChange={(e) => setLang(0, (e.target as HTMLSelectElement).value)}>
            {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
          </select>
        </label>
        <label>
          Second language
          <select value={langs[1] ?? ''} onChange={(e) => setLang(1, (e.target as HTMLSelectElement).value)}>
            <option value="">None</option>
            {LANGUAGES.filter((l) => l.code !== langs[0]).map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
          </select>
        </label>
      </section>
      {ds && (
        <section>
          <h3>Your data</h3>
          <p>
            {ds.sourceFileName}, imported {fmtDate(ds.importedAt.slice(0, 10))}.<br />
            {plural(ds.observations.length, 'observation')}, {plural(Object.keys(ds.species).length, 'species', 'species')},{' '}
            {plural(Object.keys(ds.locations).length, 'location')}.
            {ds.skippedNonSpecies > 0 && <> {plural(ds.skippedNonSpecies, 'row')} not identified to species were left out.</>}
          </p>
          <p class="muted">Your data is stored only in this browser and is never uploaded anywhere.</p>
          <div class="btn-row">
            <label class="btn">
              Import a newer export
              <input type="file" accept=".zip,.csv" hidden onChange={(e) => replace((e.target as HTMLInputElement).files?.[0])} />
            </label>
            <button class="btn danger" onClick={clear}>Remove data</button>
          </div>
        </section>
      )}
      <section>
        <h3>Photos</h3>
        <p class="muted">Photos come from iNaturalist and Wikimedia Commons under CC0, CC BY or CC BY-SA licences. The photographer and licence are shown under each photo.</p>
      </section>
    </div>
  );
}
