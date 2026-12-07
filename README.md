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

### Frontend

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/
```

The frontend is fully usable standalone today: plays are stored locally in the
browser (IndexedDB) — the anonymous-mode experience from the spec.

### Backend (skeleton)

```bash
cd backend
pip install -e .           # or: uv sync
uvicorn app.main:app --reload   # http://localhost:8000/health
```

Supporting services: `docker compose up -d`

## Status

Phase 1 (editor core) implemented:

- 3-step play creation wizard (league, half/full court, offense 1-2-2, man-to-man defense, numbers/positions)
- Courts for FIBA, NBA, WNBA, NCAA and high school
- Drawing tools with keyboard shortcuts: Select, Move, Dribble, Pass, Screen, Shoot, Handoff, Offense, Defense, Cone, Ball
- Actions snap to players, curved cuts, endpoint editing, mark-as-option
- Frames: advance / clone / empty, per-frame instructions, thumbnails
- Undo/redo, autosave to IndexedDB, label filtering and search on the dashboard

See the roadmap in [docs/PROJECT_PLAN.md](docs/PROJECT_PLAN.md) for what comes next
(animation & rules engine, playbooks, sync, sharing, exports, team app + push).
