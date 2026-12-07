import { parseEbirdFile } from './parse';
import { saveDataset } from './store';
import type { Dataset } from './types';

/** Parses an eBird export and saves it locally. Throws on parse errors; save errors only warn. */
export async function importFile(file: File): Promise<Dataset> {
  const ds = await parseEbirdFile(file, file.name);
  // Ask the browser not to evict our data under storage pressure (matters for installed apps).
  navigator.storage?.persist?.().catch(() => {});
  saveDataset(ds).catch(() => alert('Your data could not be saved on this device and must be imported again next time.'));
  return ds;
}
