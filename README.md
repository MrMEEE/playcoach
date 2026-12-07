# PlayCoach

A free basketball playbook app: draw plays like on a whiteboard, organize them
into playbooks, share them with your team and give players an installable app.

- Feature specification: [docs/FEATURES.md](docs/FEATURES.md)
- Architecture and roadmap: [docs/PROJECT_PLAN.md](docs/PROJECT_PLAN.md)

**PlayCoach is completely free** — no plans, no play limits, no billing.

## Repository layout

| Path | What |
| ---- | ---- |
| `frontend/` | React + TypeScript + Vite SPA (offline-first, IndexedDB) |
| `backend/`  | FastAPI service (accounts, sync, sharing, push — Phase 4+) |
| `docs/`     | Feature spec and project plan |
| `docker-compose.yml` | Postgres, Redis, MinIO for backend development |

## Development

### Quick start

```bash
./playcoach.sh start        # builds the frontend and starts API + app (prod)
./playcoach.sh start dev    # hot-reloading Vite dev server instead
./playcoach.sh status       # check both services
./playcoach.sh restart      # stop + start
./playcoach.sh stop
./playcoach.sh logs api     # follow backend logs (or: logs web)
```

Defaults: app on `http://127.0.0.1:5199`, API on `http://127.0.0.1:8800`.
Override with `API_PORT`, `WEB_PORT` and `HOST` (use `HOST=0.0.0.0` to expose
on your network). The script creates the backend virtualenv and installs
frontend dependencies on first run; PIDs and logs live in `.run/`.

### Frontend

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/
npm test           # rules-engine unit tests (vitest)
```

The frontend is fully usable standalone: plays are stored locally in the browser
(IndexedDB) — the anonymous-mode experience from the spec. An account adds
cross-device sync and sharing.

Set `VITE_API_URL` at build/dev time if the API isn't on `http://localhost:8000`:

```bash
VITE_API_URL=http://localhost:8800 npm run dev
```

### Backend

```bash
cd backend
python3 -m venv .venv && .venv/bin/pip install -e .
.venv/bin/uvicorn app.main:app --port 8800   # http://localhost:8800/health
```

Environment variables: `DATABASE_URL` (default SQLite `./playcoach.db`),
`FRONTEND_URL` (used in share links and the team-app manifest),
`PLAYCOACH_SECRET` (JWT signing), `NOTIFY_DEBOUNCE_SECONDS` (push debounce).
VAPID keys for web push are generated on first use (`vapid_private.pem`).

Optional services for production setups: `docker compose up -d` (Postgres, Redis, MinIO).

## Status

All planned phases are implemented and verified end-to-end:

- **Editor** — 3-step wizard; FIBA/NBA/WNBA/NCAA/HS courts (half/full); 11 drawing
  tools with shortcuts, snapping, curved cuts, endpoint editing; frames
  (advance/clone/empty) with per-frame instructions; undo/redo; autosave
- **Animation & rules** — timeline with "At the same time" groups and drag
  ordering; basketball rules engine (skipped actions with reasons, options);
  frame-continuity detection with Update/Keep-as-is; fullscreen playback with
  scrubber, speeds and frame-by-frame mode
- **Library & playbooks** — labels with AND filtering, search, multi-select
  (clone/export/delete/add-to-playbook); playbooks with sections, drag ordering,
  add-plays dialog, play viewer; edit-play dialog (name, court/league switch with
  backcourt-removal warning, bulk player rename, labels)
- **Theming** — backdrops, court colors, logo upload with live preview; shown on
  the shared page too
- **Exports** — PDF (plays + playbook with cover/foreword/TOC), single-image PNG,
  per-frame diagram ZIPs, MP4/WebM video of the animation
- **Accounts & sync** — email+password (JWT), offline-first full-state sync with
  last-write-wins and tombstones, sync status UI
- **Sharing** — private slugs, optional passwords (remembered per device),
  stop/re-share with the same link, live updates, per-device update dots,
  save-copy into your own library
- **Team app** — per-playbook web-app manifest (installable on Android/iOS),
  offline caching via service worker, Get-the-App flow, web-push update
  notifications with server-side debounce

PlayCoach is completely free: no plans, limits or billing anywhere.
