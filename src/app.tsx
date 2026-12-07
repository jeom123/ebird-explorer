import { useEffect, useState } from 'preact/hooks';
import { MapView } from './map/MapView';
import { SearchBox } from './ui/SearchBox';
import { DateFilter } from './ui/DateFilter';
import { Panel } from './ui/Panels';
import { Upload } from './ui/Upload';
import { dataset, select } from './ui/state';
import { loadDataset } from './data/store';
import { loadRegionNames } from './map/boundaries';
import { importFile } from './data/importFile';

export function App() {
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    loadRegionNames();
    // Installed desktop app: opening a .zip/.csv with eBird Explorer (manifest file_handlers).
    const lq = (window as unknown as { launchQueue?: { setConsumer(cb: (p: { files: FileSystemFileHandle[] }) => void): void } }).launchQueue;
    lq?.setConsumer(async ({ files }) => {
      if (!files.length) return;
      try {
        const ds = await importFile(await files[0].getFile());
        select(null);
        dataset.value = ds;
      } catch (e) {
        alert(e instanceof Error ? e.message : String(e));
      }
    });
    loadDataset()
      .then((ds) => { if (ds) dataset.value = ds; })
      .catch(() => { /* IndexedDB unavailable: start empty */ })
      .finally(() => setLoading(false));
  }, []);
  const ds = dataset.value;
  return (
    <div class="app">
      <MapView />
      <header class="topbar">
        <SearchBox />
        {ds && (
          <>
            <DateFilter />
            <button class="icon-btn pill" onClick={() => select({ kind: 'lifelist' })} title="Life list" aria-label="Life list">☰</button>
            <button class="icon-btn pill" onClick={() => select({ kind: 'settings' })} title="Settings" aria-label="Settings">⚙</button>
          </>
        )}
      </header>
      <Panel />
      {!loading && !ds && <Upload />}
    </div>
  );
}
