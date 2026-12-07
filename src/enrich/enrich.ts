import { createStore, get, set } from 'idb-keyval'
import type { SpeciesInfo, SpeciesPhoto } from './types'

const TTL_MS = 30 * 24 * 60 * 60 * 1000
const MAX_IN_FLIGHT = 4
const ALLOWED_INAT = new Set(['cc0', 'cc-by', 'cc-by-sa'])

const INAT_LICENSE_URLS: Record<string, string> = {
  cc0: 'https://creativecommons.org/publicdomain/zero/1.0/',
  'cc-by': 'https://creativecommons.org/licenses/by/4.0/',
  'cc-by-sa': 'https://creativecommons.org/licenses/by-sa/4.0/',
}

/** What is persisted: the info plus bookkeeping about what was already tried. */
interface CacheEntry {
  info: SpeciesInfo
  triedLangs: string[]
  photoDone: boolean
}

let store: ReturnType<typeof createStore> | undefined
function getStore() {
  return (store ??= createStore('ebird-explorer-enrich', 'species'))
}

// ---- politeness: semaphore around every network request -------------------

let active = 0
const waiters: Array<() => void> = []

async function acquire() {
  if (active < MAX_IN_FLIGHT) {
    active++
    return
  }
  await new Promise<void>((resolve) => waiters.push(resolve))
}

function release() {
  const next = waiters.shift()
  if (next) next() // slot is handed over directly
  else active--
}

// iNaturalist asks API clients to stay at or below ~60 requests/minute (hard limit 100).
const MIN_INTERVAL_MS: Record<string, number> = { 'api.inaturalist.org': 1000 }
const nextSlot = new Map<string, number>()

async function throttle(url: string) {
  const host = new URL(url).host
  const interval = MIN_INTERVAL_MS[host]
  if (!interval) return
  const now = Date.now()
  const at = Math.max(now, nextSlot.get(host) ?? 0)
  nextSlot.set(host, at + interval)
  if (at > now) await new Promise((r) => setTimeout(r, at - now))
}

/** Fetch JSON; returns undefined on any failure (never throws). */
async function fetchJson(url: string): Promise<any | undefined> {
  await throttle(url)
  await acquire()
  try {
    const res = await fetch(url, { headers: { Accept: 'application/json' } })
    if (!res.ok) return undefined
    return await res.json()
  } catch {
    return undefined
  } finally {
    release()
  }
}

// ---- Wikidata -------------------------------------------------------------

interface WikidataResult {
  ok: boolean
  labels: Record<string, string>
  imageFile?: string
}

async function wikidata(sci: string, langs: string[]): Promise<WikidataResult> {
  // The value must be quoted: unquoted, the space ends the keyword and "major" becomes a text term.
  const search = await fetchJson(
    'https://www.wikidata.org/w/api.php?action=query&list=search&format=json&origin=*&srlimit=3&srsearch=' +
      encodeURIComponent(`haswbstatement:"P225=${sci}"`),
  )
  if (!search) return { ok: false, labels: {} }
  const ids: string[] = (search.query?.search ?? []).map((s: any) => s.title)
  if (!ids.length) return { ok: true, labels: {} }
  const ent = await fetchJson(
    'https://www.wikidata.org/w/api.php?action=wbgetentities&format=json&origin=*&props=labels|claims' +
      `&ids=${ids.join('|')}&languages=${encodeURIComponent(langs.join('|'))}`,
  )
  if (!ent?.entities) return { ok: false, labels: {} }
  for (const id of ids) {
    const e = ent.entities[id]
    if (!e) continue
    // make sure it really is the taxon with this exact name
    const p225 = e.claims?.P225?.some((c: any) => c.mainsnak?.datavalue?.value === sci)
    if (e.claims?.P225 && !p225) continue
    const labels: Record<string, string> = {}
    for (const l of langs) {
      const v = e.labels?.[l]?.value
      if (v && v.toLowerCase() !== sci.toLowerCase()) labels[l] = v
    }
    const img = e.claims?.P18?.[0]?.mainsnak?.datavalue?.value
    return { ok: true, labels, imageFile: typeof img === 'string' ? img : undefined }
  }
  return { ok: true, labels: {} }
}

// ---- Commons --------------------------------------------------------------

function stripHtml(s: string): string {
  return s
    .replace(/<[^>]*>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Accept CC0, CC BY, CC BY-SA and public domain; reject NC/ND and anything else. */
export function isAllowedCommonsLicense(short: string): boolean {
  const s = short.trim().toLowerCase()
  if (!s || /\b(nc|nd)\b|non-?commercial|no-?deriv/.test(s)) return false
  return /^(cc0|cc[- ]by(?:[- ]sa)?\b|public domain|pd\b)/.test(s)
}

async function commonsPhoto(file: string): Promise<SpeciesPhoto | undefined> {
  const title = 'File:' + file.replace(/^File:/i, '')
  const data = await fetchJson(
    'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&prop=imageinfo' +
      '&iiprop=url|extmetadata&iiurlwidth=640&titles=' +
      encodeURIComponent(title),
  )
  const pages = data?.query?.pages
  const page = pages && (Object.values(pages)[0] as any)
  const ii = page?.imageinfo?.[0]
  if (!ii) return undefined
  const meta = ii.extmetadata ?? {}
  const license: string = meta.LicenseShortName?.value ?? meta.License?.value ?? ''
  if (!isAllowedCommonsLicense(license)) return undefined
  const artist = stripHtml(meta.Artist?.value ?? '') || 'Unknown author'
  const url: string = ii.thumburl ?? ii.url
  return {
    url,
    thumbUrl: url,
    attribution: `${artist} / Wikimedia Commons`,
    license,
    licenseUrl: meta.LicenseUrl?.value,
    sourceUrl: ii.descriptionurl ?? `https://commons.wikimedia.org/wiki/${encodeURIComponent(title)}`,
    source: 'wikimedia',
  }
}

// ---- iNaturalist ----------------------------------------------------------

interface INatResult {
  ok: boolean
  name?: string
  photo?: SpeciesPhoto
}

function inatPhoto(p: any, taxonId: number): SpeciesPhoto | undefined {
  const lic: string | null | undefined = p?.license_code
  if (!lic || !ALLOWED_INAT.has(lic.toLowerCase())) return undefined
  const url: string | undefined = p.medium_url ?? p.url
  if (!url) return undefined
  const license = lic.toLowerCase()
  return {
    url,
    thumbUrl: p.square_url ?? url,
    attribution: p.attribution ?? 'iNaturalist user',
    license,
    licenseUrl: INAT_LICENSE_URLS[license],
    sourceUrl: `https://www.inaturalist.org/taxa/${taxonId}`,
    source: 'inaturalist',
  }
}

async function inat(sci: string, locale: string, english: string): Promise<INatResult> {
  const data = await fetchJson(
    'https://api.inaturalist.org/v1/taxa?rank=species&per_page=5' +
      `&locale=${encodeURIComponent(locale)}&q=${encodeURIComponent(sci)}`,
  )
  if (!data) return { ok: false }
  const t = (data.results ?? []).find((r: any) => r.name === sci)
  if (!t) return { ok: true }
  let photo = inatPhoto(t.default_photo, t.id)
  if (!photo) {
    for (const tp of t.taxon_photos ?? []) {
      photo = inatPhoto(tp.photo, t.id)
      if (photo) break
    }
  }
  // iNat falls back to English when a locale has no name: ignore that case.
  let name: string | undefined = t.preferred_common_name
  if (name && locale !== 'en' && name.toLowerCase() === english.toLowerCase()) name = undefined
  return { ok: true, name, photo }
}

// ---- orchestration --------------------------------------------------------

const inflight = new Map<string, Promise<SpeciesInfo>>()

export function getSpeciesInfo(key: string, englishName: string, languages: string[]): Promise<SpeciesInfo> {
  const langs = [...new Set(languages)].sort()
  const dedupeKey = `${key}|${englishName}|${langs.join(',')}`
  let p = inflight.get(dedupeKey)
  if (!p) {
    p = load(key, englishName, langs).finally(() => inflight.delete(dedupeKey))
    inflight.set(dedupeKey, p)
  }
  return p
}

async function load(key: string, englishName: string, languages: string[]): Promise<SpeciesInfo> {
  let entry: CacheEntry | undefined
  try {
    entry = await get<CacheEntry>(key, getStore())
  } catch {
    entry = undefined
  }
  if (entry && Date.now() - Date.parse(entry.info.fetchedAt) > TTL_MS) entry = undefined
  if (!entry) {
    entry = { info: { key, names: {}, fetchedAt: new Date().toISOString() }, triedLangs: [], photoDone: false }
  }
  entry.info.names.en = englishName

  const wanted = languages.filter((l) => l !== 'en')
  const missing = wanted.filter((l) => !entry!.triedLangs.includes(l))
  const needPhoto = !entry.photoDone
  if (!missing.length && !needPhoto) return entry.info

  let changed = false
  try {
    let wd: WikidataResult = { ok: true, labels: {} }
    if (missing.length || needPhoto) wd = await wikidata(key, missing.length ? missing : ['en'])
    if (wd.ok && missing.length) {
      for (const [l, v] of Object.entries(wd.labels)) entry.info.names[l] = v
    }

    // iNat: photo, plus names for languages Wikidata could not provide.
    let stillMissing = missing.filter((l) => !entry!.info.names[l])
    const inatOk: string[] = []
    let photoLookupOk = false
    const locales = needPhoto && !stillMissing.length ? ['en'] : stillMissing
    const results = await Promise.all(locales.map((l) => inat(key, l, englishName)))
    results.forEach((r, i) => {
      if (!r.ok) return
      inatOk.push(locales[i])
      photoLookupOk = true
      if (r.name && stillMissing.includes(locales[i])) entry!.info.names[locales[i]] = r.name
      if (r.photo && !entry!.info.photo) entry!.info.photo = r.photo
    })

    if (!entry.info.photo && needPhoto && wd.imageFile) {
      const cp = await commonsPhoto(wd.imageFile)
      if (cp) entry.info.photo = cp
      photoLookupOk = photoLookupOk || !!cp
    }

    // Only record a language as tried if at least one source answered for it.
    for (const l of missing) {
      if (entry.info.names[l] || (wd.ok && inatOk.includes(l))) entry.triedLangs.push(l)
    }
    if (needPhoto && (entry.info.photo || (wd.ok && photoLookupOk))) entry.photoDone = true
    changed = true
  } catch {
    // never throw
  }

  if (changed) {
    try {
      await set(key, entry, getStore())
    } catch {
      // cache write failures are not fatal
    }
  }
  return entry.info
}

/** Wikidata labels are often lower case ("talgoxe"); names are shown on their own, so capitalise. */
export function displayName(info: SpeciesInfo | undefined, lang: string, fallback: string): string {
  const n = info?.names[lang]
  if (!n) return fallback
  return n.charAt(0).toLocaleUpperCase(lang) + n.slice(1)
}
