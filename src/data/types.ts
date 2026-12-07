/** One row of MyEBirdData.csv, normalised. */
export interface Observation {
  checklistId: string;       // "Submission ID", e.g. S123456789
  speciesKey: string;        // species-level scientific name, e.g. "Parus major"
  commonName: string;        // English common name as exported (species level, subspecies group stripped)
  scientificName: string;    // as exported (may include ssp.)
  taxonOrder: number;
  count: number | null;      // null when "X"
  locationId: string;        // L123456
  date: string;              // ISO yyyy-mm-dd
  time: string | null;       // "HH:MM" 24h or null
  breedingCode: string | null;
  details: string | null;
  mlCatalog: string[];       // Macaulay Library asset ids
}

export interface Location {
  id: string;                // L123456
  name: string;
  lat: number;
  lng: number;
  countryCode: string;       // ISO-3166-1 alpha-2, e.g. "SE"
  regionCode: string;        // e.g. "SE-M" (State/Province column)
  county: string | null;     // county name as exported
}

export interface Checklist {
  id: string;
  locationId: string;
  date: string;
  time: string | null;
  protocol: string | null;
  durationMin: number | null;
  distanceKm: number | null;
  allObsReported: boolean;
  observers: number | null;
  comments: string | null;
}

export interface Species {
  key: string;               // species-level scientific name
  commonName: string;        // English (eBird) name
  taxonOrder: number;
  observationCount: number;
  firstDate: string;
  lastDate: string;
  locationIds: string[];
}

export interface Dataset {
  importedAt: string;        // ISO timestamp
  sourceFileName: string;
  observations: Observation[];
  locations: Record<string, Location>;
  checklists: Record<string, Checklist>;
  species: Record<string, Species>;
  /** Rows skipped because they are not identified to species (sp., slash, hybrid, domestic). */
  skippedNonSpecies: number;
}
