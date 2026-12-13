# Camp NZ (working title)

A free, ad-free web app for finding DOC campsites, huts and public access land in New Zealand. Supplied free by Canvasland.
The name lives in `src/config.ts` (`APP_NAME`) and `vite.config.ts` (manifest) so it's easy to change.

## Run it

```sh
npm install
npm run dev        # app + API on http://localhost:5173
npm run check      # typecheck, tests and production build (run before every push)
npm run preview    # production build with offline support, on http://localhost:4173
```

## How it fits together

- `src/`: React + Vite + TypeScript app. Map on top (Leaflet), list below, site pages, info pages.
- `api/`: Vercel functions, run in Sydney (`syd1` in `vercel.json`) to be close to NZ users and the Redis store. Each fetches from the official source, tidies the data and sets edge caching, so the phone makes few, small requests.
  - `/api/sites`: all DOC campsites and huts (about 1,280), cached for a day. About 66 KB with brotli.
  - `/api/alerts`: DOC alerts and closures, cached for an hour. Needs `DOC_API_KEY`.
  - `/api/weather?lat&lon`: 7-day MET Norway summary with sunrise, sunset and hourly cloud (for the solar estimate), cached for 30 minutes.
  - `/api/wind-grid?area`: 72 hours of hourly wind, gusts, direction, temperature, rain and cloud on a grid for one area, from Open-Meteo, cached at the edge for 6 hours. Drives the wind map and the wind table on site pages.
  - `/api/access?lat&lon`: what kind of public access land a point is on.
  - `/api/access-tile?tier&z&x&y`: public access shapes for one map tile, cached for a week.
  - `/api/live`: live location ("where the truck is now"). Keeps only the latest position of each live share, deleted when sharing stops or runs out (2 hours to 3 days). Needs a Redis store (see Settings); without one the app says live sharing isn't switched on. Local development keeps live shares in memory.
- `shared/`: data normalisation, filters, distance and weather code used by both, with tests.
- Spots and trip notes: marked spots stay on the phone (`localStorage`). Shared spot (`/spot?…`) and "heading to" (`/going?…`) links carry everything in the address; no server involved.
- Offline: a service worker keeps the app, the site list, viewed weather, wind grids, access tiles and map tiles.

### Wind map and sun path

- **Wind** (Layers, Wind): animated wind ported from Tight Lines. A colour wash of speed (km/h) drawn under the pins, white streaks drifting downwind, optional arrows, Wind/Gust, play and a 3-day slider. The wash is worked out only for the area in view at about a quarter of screen resolution and redrawn only when the hour changes or the view moves well away, so zooming far in stays smooth. Code: `src/components/windRender.ts`, `WindLayer.tsx`; areas in `shared/wind-grid.ts`.
- **Wind areas**: a coarse whole-country grid (drawn underneath, and on its own when zoomed out) plus six regional grids that overlap: Northland and Auckland; Waikato, Bay of Plenty, Taupō and Tongariro; Taranaki, Hawke’s Bay and Wellington; Nelson, Marlborough, Kaikōura and Buller; Canterbury, West Coast and Aoraki; Otago, Southland, Fiordland and Rakiura. Points are 0.3° to 0.4° apart (about 30 to 40 km), using Open-Meteo’s land cells corrected to each point’s height.
- **Open-Meteo request budget**: each grid point counts as one Open-Meteo call. One refresh of all seven areas is 807 calls. Each area is cached at the edge for 6 hours (served stale while it refreshes), so it is fetched at most 4 times a day per Vercel cache region: at most about 3,200 calls a day if every area is viewed in every 6-hour window, against the free tier’s 10,000 a day, 5,000 an hour and 600 a minute. Site pages reuse the same grids, so they add nothing. If all seven areas expired and were asked for in the same minute it would exceed 600 for that minute; in practice they refresh one by one. The free tier is for non-commercial use: set `OPEN_METEO_API_KEY` to use a paid plan.
- **Sun path** (Layers, Sun path): a sun-path compass lying flat on the map at the picked site, your location or the map centre, for any day: where the sun rises and sets, the hours, the sun now, and solar panel advice. Site pages have the same in “Sun and solar”. Maths in `shared/sun.ts` (NOAA solar position, a simple clear-sky model, and MET Norway’s hourly cloud for the expected charge).

### Where to go and awning parking

- **Where to go** (`/where`, the Where tab): pick a day in the next three, how far, what you're after (facilities from DOC; beach, lake, river, walks and fishing read from DOC's descriptions) and the weather you want (dry, sunny, light wind, warm). Sites are ranked on 8 am to 8 pm weather from the same Open-Meteo grids as the wind map (no extra calls: the extra fields ride on the same requests). Code: `shared/wheretogo.ts`, `src/pages/WherePage.tsx`.
- **Awning parking** (each result, and drive-in site pages): which way the awning should open. For shade the van goes between you and the 3 pm sun; on a cool day (under 18°) it opens north for sun; stronger afternoon wind on the open side turns it away. No fixed wind-in speed (it depends on the awning): it says when gusts reach 40 km/h and to wind it in if it's flapping loudly and not comfy. Code: `awningAdvice` in `shared/wheretogo.ts`, `src/components/Awning.tsx`.

See `docs/data-sources.md` for what each source provides, its licence and its limits, and `docs/freedom-camping-research.md` for council freedom camping data and other layers.

## Getting the keys

1. **DOC API key** (free): register at https://api.doc.govt.nz (Register, top right), then on the APIs page subscribe your key to the campsites and huts APIs. Copy the key from your dashboard. Questions: apisupport@doc.govt.nz. Check it with `DOC_API_KEY=… npm run check-doc-api`.
2. **LINZ Basemaps key** (free): email basemaps@linz.govt.nz asking for Developer access for a public web app at camping.canvasland.co.nz. Developer keys don't expire and can be locked to that domain. Guide: https://basemaps.linz.govt.nz/docs/user-guide/_get-started/
3. **MET Norway**: no key. Their terms (https://api.met.no/doc/TermsOfService) need a User-Agent naming the app with a contact address: set `WEATHER_USER_AGENT`.
4. **Vercel**: sign up at https://vercel.com, "Add New… Project", import this GitHub repo, set the variables below, then add the domain under Settings, Domains.

## Settings (Vercel environment variables)

| Name | Where | What |
|---|---|---|
| `DOC_API_KEY` | server | DOC API v2 key, for alerts and closures. Without it the app says alerts aren't connected and links to DOC. |
| `WEATHER_USER_AGENT` | server | MET Norway asks for an app name and contact, e.g. `CampNZ/1.0 (+https://camping.canvasland.co.nz; contact@…)`. |
| `KV_REST_API_URL`, `KV_REST_API_TOKEN` | server | Redis store for live location. In Vercel: Storage, Create Database, Upstash Redis (free tier is plenty), connect it to this project and Vercel sets both. `UPSTASH_REDIS_REST_URL` / `_TOKEN` also work. Without them live sharing is switched off. |
| `OPEN_METEO_API_KEY` | server | Optional. Open-Meteo paid plan key for the wind map. Without it the free endpoint is used (non-commercial terms). |
| `WIND_GRID_FIXTURE` | server, local only | Set to `1` to serve a made-up wind grid when Open-Meteo can't be reached (development and screenshots). Never set it on Vercel. |
| `VITE_LINZ_API_KEY` | browser | LINZ Basemaps key (public by design). Without it the map falls back to OpenStreetMap, which is for development only. |

Never commit real keys. `.env` is git-ignored; copy `.env.example` to `.env` for local work.

## Later ideas (not in version 1)

- Council freedom camping sites (no single national feed; we link to Rankers for now).
- DOC tracks.
- User reviews, accounts, push alerts.
- Facility details from the DOC API once the key is in, replacing the older DOC layer.
