import { beforeEach, describe, expect, it, vi } from 'vitest'

const db = new Map<string, unknown>()
vi.mock('idb-keyval', () => ({
  createStore: () => ({}),
  get: async (k: string) => db.get(k),
  set: async (k: string, v: unknown) => void db.set(k, v),
}))

import { displayName, getSpeciesInfo, isAllowedCommonsLicense } from './enrich'

const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body)))

function mockFetch(license: string | null) {
  const fn = vi.fn((input: string | URL | Request) => {
    const url = String(input)
    if (url.includes('list=search')) return json({ query: { search: [{ title: 'Q1' }] } })
    if (url.includes('wbgetentities'))
      return json({
        entities: {
          Q1: {
            labels: { sv: { value: 'Talgoxe' }, de: { value: 'Kohlmeise' } },
            claims: { P225: [{ mainsnak: { datavalue: { value: 'Parus major' } } }] },
          },
        },
      })
    if (url.includes('api.inaturalist.org')) {
      const locale = new URL(url).searchParams.get('locale')
      return json({
        results: [
          { id: 1, name: 'Parus minor', preferred_common_name: 'Wrong' },
          {
            id: 2,
            name: 'Parus major',
            preferred_common_name: locale === 'fi' ? 'Talitiainen' : 'Great Tit',
            default_photo: {
              medium_url: 'https://x/m.jpg',
              square_url: 'https://x/s.jpg',
              license_code: license,
              attribution: '(c) Someone',
            },
          },
        ],
      })
    }
    return json({})
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

beforeEach(() => db.clear())

describe('enrich', () => {
  it('merges Wikidata labels with iNat fallback names and keeps eBird English', async () => {
    mockFetch('cc-by')
    const info = await getSpeciesInfo('Parus major', 'Great Tit', ['sv', 'de', 'fi', 'en'])
    expect(info.names).toEqual({ en: 'Great Tit', sv: 'Talgoxe', de: 'Kohlmeise', fi: 'Talitiainen' })
    expect(info.photo?.source).toBe('inaturalist')
    expect(info.photo?.license).toBe('cc-by')
    expect(displayName(info, 'sv', 'x')).toBe('Talgoxe')
    expect(displayName(info, 'es', 'Great Tit')).toBe('Great Tit')
    expect(displayName(undefined, 'sv', 'fb')).toBe('fb')
  })

  it('rejects non-free photo licenses', async () => {
    mockFetch('cc-by-nc')
    const info = await getSpeciesInfo('Parus major', 'Great Tit', ['sv'])
    expect(info.photo).toBeUndefined()
    expect(isAllowedCommonsLicense('CC BY-SA 4.0')).toBe(true)
    expect(isAllowedCommonsLicense('Public domain')).toBe(true)
    expect(isAllowedCommonsLicense('CC BY-NC 2.0')).toBe(false)
    expect(isAllowedCommonsLicense('CC BY-ND 2.0')).toBe(false)
  })

  it('uses the cache and only fetches missing languages; survives network errors', async () => {
    const f = mockFetch('cc0')
    await getSpeciesInfo('Parus major', 'Great Tit', ['sv'])
    const calls = f.mock.calls.length
    await getSpeciesInfo('Parus major', 'Great Tit', ['sv'])
    expect(f.mock.calls.length).toBe(calls)
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new Error('offline'))))
    const info = await getSpeciesInfo('Parus major', 'Great Tit', ['sv', 'de'])
    expect(info.names.sv).toBe('Talgoxe')
    expect(info.names.de).toBeUndefined()
  })
})
