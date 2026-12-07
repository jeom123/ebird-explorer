# eBird Explorer

Explore your own eBird data on a map. Upload the zip from eBird's *Download my data*,
then search and click your way through species, locations, regions and countries.

Everything runs in the browser. Your data is stored locally (IndexedDB) and never uploaded.

## Features (first version)
- Slim map + search box. Search finds species (any chosen language or scientific name), locations, regions and countries.
- Click a location, region or country to see every species you have seen there.
- Click a species to see every place and every occasion you saw it, with links to the checklists.
- Species cards with names in 1–2 chosen languages, scientific name, sighting stats and a freely licensed photo (iNaturalist / Wikimedia Commons, CC0 / CC BY / CC BY-SA, credited).
- Life list with year filter and lifers per year.
- Works on desktop and mobile.

## Development
```
npm install
npm run dev      # local dev server
npm test         # unit tests
npm run build    # production build in dist/
```

Stack: Vite, Preact, TypeScript, MapLibre GL (OpenFreeMap tiles), fflate, Papa Parse.

## Data sources
- Map: © OpenStreetMap contributors, tiles by OpenFreeMap.
- Names: eBird export (English), Wikidata and iNaturalist (other languages).
- Photos: iNaturalist and Wikimedia Commons, freely licensed only.
