#!/usr/bin/env bash
# Rebuilds public/boundaries from Natural Earth (public domain).
# Requires: curl, python3, mapshaper (npm i -g mapshaper).
set -euo pipefail
OUT="$(cd "$(dirname "$0")/.." && pwd)/public/boundaries"
TMP="$(mktemp -d)"
NE=https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson
curl -sL -o "$TMP/admin0.geojson" "$NE/ne_50m_admin_0_countries.geojson"
curl -sL -o "$TMP/admin1.geojson" "$NE/ne_10m_admin_1_states_provinces.geojson"
rm -rf "$OUT" && mkdir -p "$OUT/admin1"

mapshaper "$TMP/admin0.geojson" \
  -each 'code = ISO_A2_EH, name = NAME_EN || NAME' -filter 'code && code !== "-99"' \
  -filter-fields code,name -simplify 25% keep-shapes \
  -o "$OUT/countries.json" format=geojson precision=0.001

mapshaper "$TMP/admin1.geojson" \
  -each 'code = iso_3166_2, cc = iso_a2, name = name || name_en' -filter 'code && cc && cc !== "-99"' \
  -filter-fields code,cc,name -simplify 8% keep-shapes \
  -split cc -o "$OUT/admin1/" format=geojson precision=0.001 extension=.json

# Region code -> name table (used for search and panel titles).
python3 -I - "$OUT" <<'PY'
import json, os, sys
out = sys.argv[1]; names = {}
for f in os.listdir(os.path.join(out, 'admin1')):
    for ft in json.load(open(os.path.join(out, 'admin1', f)))['features']:
        p = ft['properties']; names[p['code']] = p['name']
json.dump(names, open(os.path.join(out, 'region-names.json'), 'w'), ensure_ascii=False, separators=(',', ':'), sort_keys=True)
print(len(names), 'regions')
PY
rm -rf "$TMP"
