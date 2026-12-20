# Free beta deployment

Use a single long-lived Node process for Socket.IO. Rooms, timers, draft answers, queue and reconnect tokens live in that process; replacing it ends live games. No Supabase credentials are required for guest play.

## Render Free

Create a free web service rooted at the repository root with Node 24. Build with `npm ci --prefix shared && npm ci --prefix backend`. Start with `npm start --prefix backend`. Configure:

- `NODE_ENV=production`, platform-provided `PORT`, and `FRONTEND_ORIGINS=https://<site>.pages.dev` (exact HTTPS origin, no path).
- `TRUST_PROXY` set to the verified proxy hop count. Forward WebSocket upgrades, polling GET/POST and the original Origin header. Do not cache Socket.IO or API traffic.
- Use `/healthz` for liveness. `/readyz` reports the active bank, persistence and outbox. An intentionally guest-only service is ready with the complete bundled bank. A degraded configured outbox returns 503.

Free instances sleep when idle; a cold start can take about a minute. Check current limits before enabling public traffic. Keep paid overages disabled. Do not provision extra replicas without moving shared live state out of process.

## Cloudflare Pages

Build from the repository root with Node 24: `npm ci --prefix shared && npm ci --prefix frontend && npm run build --prefix frontend`. Publish `frontend/dist`. Set `VITE_SOCKET_URL` to the Render HTTPS origin before building. Verify direct `/room/ABC123` navigation serves the app. Preserve `frontend/public/_headers` for cross-origin isolation in the C sandbox.

Verify `/readyz`, two separate guest contexts, copy/join, reconnect, public ready-up, solo retry and a sandbox run. Run `ROOM_TEST_ORIGIN=https://<site>.pages.dev node frontend/scripts/duel-smoke.mjs` with Chromium installed.

## Optional Supabase

Keep `SUPABASE_SECRET_KEY` exclusively in backend secrets with `SUPABASE_URL`. For authentication set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` on Pages and the matching `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` on Render. Configure Auth redirects and verify private history with two accounts.

Review ordered migrations under `supabase/migrations` against the target before applying changes. `npm run seed:questions --prefix backend` upserts only the reviewed items. It does not purge earlier submissions or questions. The server falls back to bundled questions if hosted rows are missing, stale or unavailable. See [persistence](backend/PERSISTENCE.md) for the account and outbox boundaries.
