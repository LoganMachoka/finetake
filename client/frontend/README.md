# Finetake Frontend

Angular 19 (standalone + signals) · Tailwind CSS 3 · PWA (service worker + manifest) · nginx

## Develop
```bash
npm install
npm start            # http://localhost:4200, proxies /api to http://localhost:3000 (see proxy.conf.json)
```
Run the backend first. In dev the proxy keeps everything same-origin, so the httpOnly refresh cookie works with no CORS setup.

## Build / Docker
```bash
npm run build                      # dist/finetake-frontend/browser (service worker enabled in production builds)
docker compose up -d --build       # http://localhost:8080 ; nginx serves the SPA and proxies /api to the backend container
```
The PWA installs from the browser menu (HTTPS or localhost required). Set `COOKIE_SECURE=true` on the backend once you serve over HTTPS.

## Security notes
- Access token is kept **in memory only**; sessions restore via the backend's httpOnly refresh cookie. Refresh is single-flight, so rotating tokens are never raced.
- Strict CSP (no inline scripts, same-origin connect), `X-Frame-Options: DENY`, nosniff, referrer and permissions policies in `docker/`.
- Angular's template sanitisation is left on; there is no `innerHTML`/`bypassSecurityTrust*` anywhere.
- Full-resolution photos are fetched with the bearer token as blobs; thumbnails shown to the public are the watermarked previews.
- Route guards are UX only; the API enforces all authorization.

## Screens built
Login/Register · Home feed (For you, Following, Photographers, Editors, Studios, Popular, infinite scroll) · Post card (carousel, like, save, comments, gallery/booking CTAs) · Create post · Discover + search · Creator profile (posts, galleries, follow) · Gallery with protected thumbnails · Paywall with M-Pesa STK Push states (pending, success, failed, cancelled, timed out) · Unlocked photo viewer + download · My photos · Saved · Studio (create/upload/publish galleries).

## Not built yet (needs backend work first)
Stories, messages, notifications, editing services, print shop, bookings, before/after posts, share-purchased-photo-to-feed, creator analytics.
