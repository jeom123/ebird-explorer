import { useEffect, useState } from 'preact/hooks';
import { MapView } from './map/MapView';
import { SearchBox } from './ui/SearchBox';
import { DateFilter } from './ui/DateFilter';
import { Panel } from './ui/Panels';
import { Upload } from './ui/Upload';
import { dataset, select } from './ui/state';
import { loadDataset } from './data/store';
import { loadRegionNames } from './map/boundaries';

export function App() {
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    loadRegionNames();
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
