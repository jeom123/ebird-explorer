# eBird Explorer

Explore your own eBird data on a map. Upload the zip from eBird's *Download my data*,
then search and click your way through species, locations, regions and countries.

Everything runs in the browser. Your data is stored locally (IndexedDB) and never uploaded.

## Features (first version)
- Slim map + search box. Search finds species (any chosen language or scientific name), locations, regions and countries.
- Click a location, region or country to see every species you have seen there.
- Click a species to see every place and every occasion you saw it, with links to the checklists.
- Species cards with names in 1–2 chosen languages, scientific name, sighting stats and a freely licensed photo (iNaturalist / Wikimedia Commons, CC0 / CC BY / CC BY-SA, credited).
- Click a country on the map (or a region when zoomed in) to list its species. Boundaries: Natural Earth, rebuilt with `scripts/build-boundaries.sh`.
- Date filter (all time, last 12 months, any year or a custom range) applied to the map, search and every list.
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
- Map: © OpenStreetMap contributors, tiles by OpenFreeMap. Boundaries: Natural Earth (public domain).
- Names: eBird export (English), Wikidata and iNaturalist (other languages).
- Photos: iNaturalist and Wikimedia Commons, freely licensed only.

## Install as an app
EBird Explorer is an installable web app (PWA): open it in Chrome/Edge/Safari and choose *Install* /
*Add to Home Screen*. It then runs in its own window, works offline with your imported data, and
caches map tiles and photos you have viewed. No app store or signing needed.

## Deploy
Pushes to `main` build and deploy to GitHub Pages via `.github/workflows/deploy.yml`
(enable it under Settings → Pages → Source: GitHub Actions). Pages on a private repo needs GitHub Pro.

Any static web host works too (needs HTTPS): upload the contents of `dist/`. `public/.htaccess`
sets the right MIME types on Apache hosts.

## License
Code: [MIT](LICENSE). Third-party data keeps its own terms: boundaries from Natural Earth (public domain),
map tiles © OpenStreetMap contributors (ODbL) via OpenFreeMap, and bird photos under the CC licence shown with each photo.
