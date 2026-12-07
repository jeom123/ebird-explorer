export function fmtDate(iso: string): string {
  const d = new Date(iso + 'T00:00:00');
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function plural(n: number, one: string, many = one + 's'): string {
  return `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
}

let regionNames: Intl.DisplayNames | undefined;
const countryNames = new Map<string, string>();

/** Cached: called per search hit and per row; constructing Intl.DisplayNames each time is slow. */
export function countryName(code: string): string {
  let n = countryNames.get(code);
  if (n === undefined) {
    try {
      regionNames ??= new Intl.DisplayNames(['en'], { type: 'region' });
      n = regionNames.of(code) ?? code;
    } catch {
      n = code;
    }
    countryNames.set(code, n);
  }
  return n;
}
