import { createServer, defineConfig, loadEnv, type Plugin, type ViteDevServer } from 'vite';
import type { IncomingMessage, ServerResponse } from 'node:http';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

/** In development and preview, serve /api/* from the same files Vercel deploys as functions. */
function devApi(): Plugin {
  let dev: ViteDevServer | null = null;
  const load = async (file: string) => {
    if (!dev) dev = await createServer({ server: { middlewareMode: true }, appType: 'custom', configFile: false });
    return dev.ssrLoadModule(file);
  };
  const handler = (ssrLoad: (file: string) => Promise<Record<string, any>>) =>
      async (req: IncomingMessage, res: ServerResponse, next: (err?: unknown) => void) => {
        if (!req.url?.startsWith('/api/')) return next();
        const name = req.url.split('?')[0].slice('/api/'.length).replace(/[^a-z-]/g, '');
        try {
          const mod = await ssrLoad(`/api/${name}.ts`);
          const method = (req.method ?? 'GET').toUpperCase();
          if (typeof mod[method] !== 'function') { res.statusCode = 405; res.end(); return; }
          const chunks: Buffer[] = [];
          if (method !== 'GET' && method !== 'HEAD') for await (const c of req) chunks.push(c as Buffer);
          const body = chunks.length ? Buffer.concat(chunks) : undefined;
          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
          const response: Response = await mod[method](new Request(`http://localhost${req.url}`, { method, headers, body }));
          res.statusCode = response.status;
          response.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (err) {
          next(err);
        }
      };
  return {
    name: 'dev-api',
    configureServer(server) {
      server.middlewares.use(handler((f) => server.ssrLoadModule(f)));
    },
    configurePreviewServer(server) {
      server.middlewares.use(handler(load));
    },
  };
}

const month = 30 * 24 * 3600;

export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), ''));
  return {
    plugins: [
      react(),
      devApi(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
        manifest: {
          name: 'Camp NZ',
          short_name: 'Camp NZ',
          description: 'DOC campsites, huts and public access land in New Zealand. Free from Canvasland.',
          theme_color: '#1B5C42',
          background_color: '#F4F1EA',
          display: 'standalone',
          start_url: '/',
          icons: [
            { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          // .mjs covers the map engine's worker; the map engine itself is about 1.4 MB unzipped.
          globPatterns: ['**/*.{js,mjs,css,html,png,svg,webmanifest}'],
          maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [
            { urlPattern: /\/api\/sites$/, handler: 'StaleWhileRevalidate', options: { cacheName: 'sites', expiration: { maxEntries: 2 } } },
            { urlPattern: /\/api\/alerts$/, handler: 'NetworkFirst', options: { cacheName: 'alerts', networkTimeoutSeconds: 4, expiration: { maxEntries: 2 } } },
            { urlPattern: /\/api\/weather\?/, handler: 'NetworkFirst', options: { cacheName: 'weather', networkTimeoutSeconds: 6, expiration: { maxEntries: 60, maxAgeSeconds: 3 * 24 * 3600 } } },
            { urlPattern: /\/api\/wind-grid\?/, handler: 'NetworkFirst', options: { cacheName: 'wind', networkTimeoutSeconds: 6, expiration: { maxEntries: 10, maxAgeSeconds: 3 * 24 * 3600 } } },
            { urlPattern: /\/api\/access-tile\?/, handler: 'StaleWhileRevalidate', options: { cacheName: 'access-tiles', expiration: { maxEntries: 400, maxAgeSeconds: month } } },
            { urlPattern: /\/api\/access\?/, handler: 'NetworkFirst', options: { cacheName: 'access', networkTimeoutSeconds: 6, expiration: { maxEntries: 200, maxAgeSeconds: month } } },
            // The map engine fetches tiles with CORS, so only readable (200) tiles are kept; opaque ones would fail.
            { urlPattern: /^https:\/\/(basemaps\.linz\.govt\.nz|tile\.openstreetmap\.org|[abc]\.tile\.opentopomap\.org)\//, handler: 'CacheFirst', options: { cacheName: 'map-tiles-v2', expiration: { maxEntries: 2000, maxAgeSeconds: month }, cacheableResponse: { statuses: [200] } } },
            { urlPattern: /^https:\/\/www\.doc\.govt\.nz\/thumbs\//, handler: 'CacheFirst', options: { cacheName: 'photos', expiration: { maxEntries: 150, maxAgeSeconds: month }, cacheableResponse: { statuses: [0, 200] } } },
            { urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\//, handler: 'CacheFirst', options: { cacheName: 'fonts', expiration: { maxEntries: 20, maxAgeSeconds: 12 * month }, cacheableResponse: { statuses: [0, 200] } } },
          ],
        },
      }),
    ],
    test: { include: ['shared/**/*.test.ts', 'src/**/*.test.ts'] },
  };
});
