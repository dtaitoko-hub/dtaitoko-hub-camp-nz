# Data sources: checks done 28 November 2026

Each source below was checked live from the build environment. "Use" says how the app will use it.

## DOC campsites and huts

| Source | Owner | Records | Verdict |
|---|---|---|---|
| `DOC_Campsites_Open_Data` ("DOC Campsites"), services1.arcgis.com/3JjYDyG3oajxU6HO | DOC_admin (DOC's own ArcGIS account) | 328 | Official and current (refreshed weekly). Has open/closed status (`USER_STATUS`: OPEN 317, CLSD 9). **But** facility, access and activity fields hold only one value each, cut to 30 characters, e.g. "Campfires permitted (except in". Not good enough for facility filters. No region, no DOC page link, no bookable/free flag. |
| `DOC_Huts_Open_Data` ("DOC Huts") | DOC_admin | 963 | Same structure and same limits. Has hut type (Standard, Great Walk, Bivvy…), bunks, open/closed. |
| `DOC_Campsites` / `DOC_Huts` | DOC_admin | 312 / 1,429 | Full facility lists, region, DOC page link, bookable, dogs, vehicle access. **Marked "Deprecated Dataset"** and last loaded 21 April 2026. `free` is empty for every record. |
| `Camping_WFL1` (services6.arcgis.com/NIWVPpy3nWPIOE2J) | A council account (art trails, cycleways, community boards) | 315 | **Not DOC's.** A copy of the deprecated DOC layer. Do not use. |
| DOC API v2 (api.doc.govt.nz) | DOC | n/a | Live; returns 403 without a key. Needed for full facilities, fees and **alerts/closures**. Free: register at https://api.doc.govt.nz, then subscribe the key to the campsites and huts APIs. Endpoint docs are only visible after signing in. DOC says a "substantive update" of the APIs is due in the first quarter of 2027. Terms allow reuse in apps that promote DOC campsites, huts and tracks; credit "Crown Copyright: Department of Conservation Te Papa Atawhai [year]". |

Licence: Creative Commons Attribution 4.0 International. Attribution must be in words ("Department of Conservation"), not the DOC emblem or NZ Government logo. Must state when the data was acquired and that it may be out of date.

Use: DOC API v2 as the main source once the key is in place. Until then, combine the official open data (location, type, open/closed status) with the deprecated layer (facilities, region, link, bookable), matched on asset ID / name, and show the data date on the Credits page.

## Public access land: Herenga ā Nuku Public Access Areas

services2.arcgis.com/b5ADKIcWivL5vNaV/ArcGIS/rest/services/Public_Access_Areas/FeatureServer, owner NZWAC_GIS (Herenga ā Nuku's own account). Updated monthly.

| Layer | Records | Types |
|---|---|---|
| 1 Road Parcels | 309,399 | Road parcel 244,220; unformed legal road 65,179 |
| 2 Easements | 4,951 | Esplanade strip, DOC easement in gross, public access easement, walkway easement, access strip, public right of way |
| 3 Reserve Land | 56,214 | Recreation, esplanade, local purpose, scenic, historic reserves etc. |
| 4 Public Access Conservation Land | 30,175 | Stewardship area, **marginal strips (fixed and movable)**, conservation park, national park etc. |
| 5 Other Parks & Reserves | 12,871 | Council land with council permission |
| 6 Other Public Access Areas | 232 | Other legal public access |

Attribution string from the service: "Herenga ā Nuku | Outdoor Access Commission, Department of Conservation, from Toitū Te Whenua | Land Information NZ (LINZ)". Their website states CC BY 4.0 (their copyright page currently returns "not found", so confirm the exact wording with them).

Layer 4 already includes DOC public conservation land and marginal strips, so the separate DOC Public Conservation Land service is **not needed**. That means one source and one set of rules.

No vector tiles are published for this data. A 10 km square of road parcels near Levin is 260 KB as GeoJSON and 70 KB as compressed PBF. Use: our server fetches by map tile (zoom 12 and closer), simplifies it and caches it at the edge for a week. Tapping the map sends one point query to our server, which checks all six layers. Tested: Tongariro gives "National Park, DOC"; Lake Horowhenua shore gives "Recreation Reserve, Horowhenua District Council".

## Weather: MET Norway Locationforecast 2.0

Works for NZ; the response includes an `Expires` header for caching. Has temperature, wind speed and direction, rain, cloud and symbol. The Sunrise 3.0 API also works.

**No wind gusts for NZ.** `wind_speed_of_gust` is missing from both the compact and complete forecasts (it's only provided for the Nordic area). Terms: identifying User-Agent with contact details, respect `Expires`, no more than 4 decimal places in coordinates, credit "MET Norway" (CC BY 4.0, data from the Norwegian Meteorological Institute).

## Wind: Open-Meteo forecast API

Used for the wind map and the wind table on site pages, because MET Norway has no gusts for NZ. One request can ask for many places at once (we send up to 100 per request), but **each place counts as one call** against the limits: free tier 10,000 calls a day, 5,000 an hour, 600 a minute, non-commercial use only; paid plans use `customer-api.open-meteo.com` with an `apikey`. We ask for 72 hours of `wind_speed_10m`, `wind_gusts_10m` and `wind_direction_10m` in km/h on land cells (corrected to the point's height). Licence CC BY 4.0, credit "Open-Meteo". See README.md for the grid areas and the request budget.

## Base map: LINZ Basemaps

**A key is required.** Tiles without one return 400 "API Key Invalid: missing". Standard keys are issued automatically by the Basemaps website but expire after 90 days and are capped at 1,000 requests a minute. For a public app, email basemaps@linz.govt.nz for Developer access: free, keys don't expire, and they can be locked to our domain. Licence CC BY 4.0, credit "Toitū Te Whenua LINZ".

The map's style switcher (Layers, Map) offers three LINZ tile sets: `topo-raster` (Topo), `aerial` (Aerial) and `hillshade` (Hillshade), plus `elevation` for 3D terrain. All are listed in `src/lib/basemaps.ts`. Tile URLs look like `https://basemaps.linz.govt.nz/v1/tiles/{set}/WebMercatorQuad/{z}/{x}/{y}.webp?api=KEY`. Without `VITE_LINZ_API_KEY` the map shows OpenTopoMap only (development).
