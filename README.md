# Backend (NestJS)

Steam social login + user games API + Steam catalog sync pipeline (PostgreSQL).

## Core APIs

- `GET /health`
- `GET /auth/steam`
- `GET /auth/steam/callback`
- `POST /auth/logout`
- `GET /auth/me`
- `GET /games`
- `GET /games/:appId`

## Catalog APIs

- `GET /catalog/apps`
- `GET /catalog/apps/:appId`

## Voice Random Chat APIs

- `POST /v1/voice/rooms` (강제 방 생성 + 즉시 입장)
- `POST /v1/voice/rooms/join-or-create`
- `POST /v1/voice/rooms/:roomId/leave`
- `POST /v1/voice/rooms/:roomId/next`
- `GET /v1/voice/rooms/:roomId`
- `POST /v1/voice/rooms/:roomId/mute`
- `PUT /v1/voice/rooms/:roomId/peers/:targetUserId/volume`
- `POST /v1/moderation/reports`
- `POST /v1/users/:userId/blocks`

## Admin Sync APIs

- `POST /admin/catalog/sync/applist`
- `POST /admin/catalog/sync/details`
- `GET /admin/catalog/sync/jobs/:jobId`

If `ADMIN_API_KEY` is set, call admin APIs with header:
- `x-admin-key: <ADMIN_API_KEY>`

## PostgreSQL setup

1. Create DB/user
```bash
psql -U postgres -f migrations/000_create_database.sql
```

2. Connect to created DB and create tables/indexes
```bash
psql -U steam_app -d steam_catalog -f migrations/001_catalog.sql
psql -U steam_app -d steam_catalog -f migrations/004_voice_chat.sql
```

3. Set connection env
```env
DATABASE_URL=postgresql://steam_app:steam_app_password@localhost:5432/steam_catalog
```

## Environment variables

Use `.env.example`.

- Server
  - `PORT`: backend port
- Database
  - `DATABASE_URL`: required for catalog sync/read
- Admin
  - `ADMIN_API_KEY`: optional admin endpoint protection
- Steam auth
  - `STEAM_API_KEY`: required
  - `STEAM_OPENID_RETURN_URL`: required
- JWT/session
  - `JWT_SECRET`, `JWT_EXPIRES_IN`, `COOKIE_SECURE`
- Frontend redirect
  - `FRONTEND_SUCCESS_URL`: callback success redirect target
- Games cache
  - `CACHE_TTL_SECONDS`: /games cache TTL
- Catalog sync
  - `CATALOG_DEFAULT_LANG`
  - `DETAIL_WORKER_CONCURRENCY`
  - `DETAIL_RATE_LIMIT_PER_SECOND`
  - `DETAIL_MAX_RETRY_COUNT`
  - `PROCESSING_STALE_MINUTES`
  - `ENABLE_CATALOG_SCHEDULER` (deprecated for split mode, keep `false`)
  - `WORKER_ENABLED`
  - `WORKER_POLL_INTERVAL_SECONDS`
  - `WORKER_RUN_APPLIST_ON_START`
  - `WORKER_RUN_APPLIST_INTERVAL_HOURS`
  - `WORKER_CLAIM_STALE_RUNNING_JOBS`
  - `WORKER_RUNNING_JOB_STALE_MINUTES`

## Run

```bash
npm install
npm run start:dev
```

### Split run (API + Worker)

Development:
```bash
# Terminal A (API)
npm run start:api:dev

# Terminal B (Worker)
npm run start:worker
```

Production:
```bash
# API
npm run build
npm run start:prod

# Worker
npm run start:worker:prod
```

Recommended: run API and Worker as separate services (systemd/pm2/docker compose) with independent restart policies.

## Test

```bash
npm test -- --runInBand --watchman=false
```
