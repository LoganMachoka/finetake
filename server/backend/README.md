# Finetake Backend

NestJS 10 · Prisma 6 · PostgreSQL 16 · Swagger · Docker

## Quick start (Docker)
```bash
cp .env.example .env            # fill secrets: openssl rand -base64 48 / openssl rand -hex 24
npm install                     # needed once to run the migration helper locally
docker compose up -d db
DATABASE_URL="postgresql://finetake:<pw>@localhost:5432/finetake" ./scripts/init-migration.sh   # needs db port: see note
docker compose up -d --build
```
> The DB is deliberately not published to the host. For the one-time migration generation, either temporarily add `ports: ["5432:5432"]` to `db`, or run the helper in a throwaway container:
> `docker compose run --rm --no-deps -e DATABASE_URL=postgresql://USER:PW@db:5432/DB api sh -c "npm i -g prisma@6 && ./scripts/init-migration.sh"` (mount scripts if needed).
> Commit the generated `prisma/migrations/` folder; afterwards the container applies migrations automatically (`prisma migrate deploy`).

Swagger UI: http://localhost:3000/api/docs  ·  Health: `/api/v1/health`

## Local dev
```bash
npm install && npx prisma generate
./scripts/init-migration.sh      # once
npm run start:dev
```

## Security model
- **Auth**: argon2id passwords; 15-min JWT access token; rotating opaque refresh token in an httpOnly, SameSite=Strict cookie (SHA-256 hashed at rest) with reuse detection that revokes the whole token family; lockout after 5 failed logins; timing-equalised login.
- **Authorization**: deny-by-default global JWT guard (`@Public()` opt-out) + `@Roles()`; object-level ownership checks in services. Exactly one SUPER_ADMIN (DB partial unique index + bootstrap from env). Public self-registration cannot create admins.
- **Input**: global `ValidationPipe` (whitelist + forbidNonWhitelisted), UUID pipes, size-limited uploads.
- **Uploads**: images decoded and re-encoded by sharp (type validated by content, EXIF/GPS stripped, pixel-bomb limit); server-generated storage keys (no path traversal); originals live in a private area and are only streamed after an ownership/purchase check; public thumbnails are low-res, blurred and watermarked.
- **Payments**: price is server-side only; commission computed server-side; idempotency keys; callback URL secret (+optional IP allowlist); callback result is **confirmed via STK Query** before unlock; amount verified; atomic one-time state transition; reconciliation cron (30s) resolves missed callbacks and expires stale requests; append-only ledger (DB trigger).
- **Platform**: helmet, strict CORS allow-list, rate limiting (stricter on auth/payments/uploads), generic 500s, audit log, non-root read-only container with dropped capabilities, env validated at boot (app refuses to start with weak secrets).

## Scope delivered / not yet
Delivered: auth, profiles + follow, feed (sections, cursor pagination), posts (multi-image), likes/saves/comments, galleries with protected thumbnails, M-Pesa STK purchase → unlock → My Photos/download, ledger, audit.
Not yet (next milestone): editing orders, print orders, bookings, B2C payouts, messaging, stories, moderation/reporting, refunds, email verification & password reset, Cloudinary/S3 storage driver, automated tests.

## Production checklist
Set `COOKIE_SECURE=true`, `SWAGGER_ENABLED=false`, `TRUST_PROXY=1` behind a reverse proxy with TLS, restrict `CORS_ORIGINS`, set `MPESA_ENV=production` with real credentials, set `MPESA_CALLBACK_IPS` to Safaricom's published source IPs, remove `SUPER_ADMIN_PASSWORD` after first boot, back up the `pgdata` and `media` volumes.
