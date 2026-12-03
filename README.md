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
- `api/`: Vercel functions. Each fetches from the official source, tidies the data and sets edge caching, so the phone makes few, small requests.
  - `/api/sites`: all DOC campsites and huts (about 1,280), cached for a day. About 66 KB with brotli.
  - `/api/alerts`: DOC alerts and closures, cached for an hour. Needs `DOC_API_KEY`.
  - `/api/weather?lat&lon`: 3-day MET Norway summary with sunrise and sunset, cached for 30 minutes.
  - `/api/access?lat&lon`: what kind of public access land a point is on.
  - `/api/access-tile?tier&z&x&y`: public access shapes for one map tile, cached for a week.
  - `/api/live`: live location ("where the truck is now"). Keeps only the latest position of each live share, deleted when sharing stops or runs out (2 hours to 3 days). Needs a Redis store (see Settings); without one the app says live sharing isn't switched on. Local development keeps live shares in memory.
- `shared/`: data normalisation, filters, distance and weather code used by both, with tests.
- Spots and trip notes: marked spots stay on the phone (`localStorage`). Shared spot (`/spot?…`) and "heading to" (`/going?…`) links carry everything in the address; no server involved.
- Offline: a service worker keeps the app, the site list, viewed weather, access tiles and map tiles.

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
| `VITE_LINZ_API_KEY` | browser | LINZ Basemaps key (public by design). Without it the map falls back to OpenStreetMap, which is for development only. |

Never commit real keys. `.env` is git-ignored; copy `.env.example` to `.env` for local work.

## Later ideas (not in version 1)

- Council freedom camping sites (no single national feed; we link to Rankers for now).
- DOC tracks.
- User reviews, accounts, push alerts.
- Facility details from the DOC API once the key is in, replacing the older DOC layer.
