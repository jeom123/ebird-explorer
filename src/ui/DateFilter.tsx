import { useMemo, useState } from 'preact/hooks';
import { dataset, dateRange } from './state';

type Preset = { label: string; from: string; to: string };

function isoDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

/** Pill next to the search box that sets the global date range. */
export function DateFilter() {
  const ds = dataset.value;
  const [open, setOpen] = useState(false);
  const r = dateRange.value;
  const years = useMemo(
    () => (ds ? [...new Set(ds.observations.map((o) => o.date.slice(0, 4)))].sort().reverse() : []),
    [ds],
  );
  const presets: Preset[] = [
    { label: 'All time', from: '', to: '' },
    { label: 'Last 12 months', from: isoDaysAgo(365), to: '' },
    ...years.map((y) => ({ label: y, from: `${y}-01-01`, to: `${y}-12-31` })),
  ];
  const active = presets.find((p) => p.from === r.from && p.to === r.to);
  const label = active ? (active.label === 'All time' ? 'All time' : active.label) : `${r.from || '…'} – ${r.to || '…'}`;
  const set = (from: string, to: string) => (dateRange.value = { from, to });

  return (
    <div class="datefilter">
      <button class={`pill-btn ${r.from || r.to ? 'on' : ''}`} onClick={() => setOpen(!open)} aria-expanded={open} title="Filter by date">
        <span aria-hidden="true">📅</span> <span class="lbl">{label}</span>
      </button>
      {open && (
        <div class="popover" onClick={(e) => e.stopPropagation()}>
          <div class="presets">
            {presets.map((p) => (
              <button key={p.label} class={`chip ${p === active ? 'on' : ''}`} onClick={() => { set(p.from, p.to); setOpen(false); }}>
                {p.label}
              </button>
            ))}
          </div>
          <div class="custom">
            <label>From <input type="date" value={r.from} onChange={(e) => set((e.target as HTMLInputElement).value, r.to)} /></label>
            <label>To <input type="date" value={r.to} onChange={(e) => set(r.from, (e.target as HTMLInputElement).value)} /></label>
          </div>
          <button class="btn small-btn" onClick={() => setOpen(false)}>Done</button>
        </div>
      )}
    </div>
  );
}
