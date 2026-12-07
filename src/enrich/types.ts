export interface SpeciesPhoto {
  url: string
  thumbUrl: string
  attribution: string
  license: string
  licenseUrl?: string
  sourceUrl: string
  source: 'inaturalist' | 'wikimedia'
}

export interface SpeciesInfo {
  /** Scientific name, e.g. "Parus major". */
  key: string
  /** language code -> common name */
  names: Record<string, string>
  photo?: SpeciesPhoto
  fetchedAt: string
}
