import { useState } from 'preact/hooks';
import { parseEbirdFile } from '../data/parse';
import { saveDataset } from '../data/store';
import { dataset, select } from './state';

export function Upload() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);

  async function handle(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setErr(null);
    try {
      const ds = await parseEbirdFile(file, file.name);
      select(null);
      dataset.value = ds;
      // Saving can fail (quota, private browsing); the data is still usable this session.
      saveDataset(ds).catch(() => alert('Your data could not be saved in this browser and must be imported again next time.'));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div class="upload-wrap">
      <label
        class={`upload ${drag ? 'drag' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); handle(e.dataTransfer?.files[0]); }}
      >
        <h1>eBird Explorer</h1>
        <p>Explore every bird you have logged, on a map.</p>
        <span class="btn primary">{busy ? 'Reading…' : 'Choose your eBird file'}</span>
        <input type="file" accept=".zip,.csv,application/zip,text/csv" hidden onChange={(e) => handle((e.target as HTMLInputElement).files?.[0])} />
        <p class="muted small">
          Drop the zip from <a href="https://ebird.org/downloadMyData" target="_blank" rel="noopener" onClick={(e) => e.stopPropagation()}>eBird → Download my data</a>, or MyEBirdData.csv.
          Everything stays in your browser.
        </p>
        {err && <p class="error">{err}</p>}
      </label>
    </div>
  );
}
