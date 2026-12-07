# PlayCoach — Project Plan

Preparation for building a basketball playbook app with the feature set documented
in [FEATURES.md](./FEATURES.md).

## Scope decisions

| Area | Decision |
| ---- | -------- |
| Frontend | **React 18 + TypeScript + Vite** — chosen for the strongest ecosystem for canvas-heavy, offline-first PWAs and premium UI tooling |
| UI / look & feel | Tailwind CSS + Radix UI primitives (accessible) + Framer Motion (micro-interactions) — premium, graphical, easy to use |
| Backend | **Python FastAPI** + PostgreSQL + SQLAlchemy 2 / Alembic |
| Mobile | **Android-first via PWA** (installable team app + optional TWA wrapper for Play Store). No native iOS app. iOS users still get the browser + Add-to-Home-Screen PWA |
| Push notifications | **In scope** — Web Push (VAPID), works on Android Chrome and iOS 16.4+ installed PWAs |
| Billing | **None — the app is completely free.** No plans, limits, or payment flows |
| FastDraw / Hoops Geek importers | Deferred — design the play document format so importers are pure converters added later |

## Architecture overview

```
┌────────────────────────── Browser / installed PWA ──────────────────────────┐
│ React SPA (Vite)                                                            │
│ ├─ Court renderer: SVG scene graph (zoom-safe, exportable, themeable)       │
│ ├─ Editor state: Zustand + immer, command-pattern undo/redo stack           │
│ ├─ Animation: requestAnimationFrame interpolation over the timeline model   │
│ ├─ Local store: IndexedDB (Dexie) — full offline copy of library            │
│ ├─ Sync engine: revision-based push/pull over REST, background via SW       │
│ ├─ Exports (client-side): pdf-lib/jsPDF (PDF), SVG→PNG (images),            │
│ │    WebCodecs + mp4-muxer with ffmpeg.wasm fallback (video)                │
│ └─ Service worker (Workbox): app-shell cache, shared-page cache, Web Push   │
└──────────────────────────────────┬──────────────────────────────────────────┘
                                   │ REST + JSON (OpenAPI)
┌──────────────────────────────────┴──────────────────────────────────────────┐
│ FastAPI                                                                     │
│ ├─ Auth: email+password (argon2), JWT access + rotating refresh tokens      │
│ ├─ Sync API: per-document revisions, last-write-wins w/ conflict copies     │
│ ├─ Share service: slug URLs, password (argon2), per-playbook web manifest   │
│ ├─ Push service: pywebpush + VAPID, debounce window per playbook            │
│ ├─ Media: logo/icon uploads → S3-compatible storage (MinIO in dev)          │
│ └─ Background jobs: push fan-out, debounce timers (arq or APScheduler)      │
│ PostgreSQL (JSONB play documents) · S3/MinIO · Redis (jobs/debounce)        │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Key design choices

1. **Play = one JSONB document.** Frames, entities, actions, timeline ordering and
   per-frame instructions live in a single versioned JSON document per play.
   The backend treats it as opaque (validated by JSON Schema / pydantic); all
   editor logic, the rules engine and the renderer live client-side. This makes
   offline-first sync, cloning, copying shared playbooks, and future importers
   (FastDraw/Hoops Geek → converter to this schema) straightforward.

2. **SVG court renderer.** Courts, players, actions are an SVG scene graph:
   crisp at any zoom, directly reusable for PNG/PDF export, easily themeable
   (CSS variables for court colors/texture), and animatable by interpolating
   positions along action paths.

3. **Offline-first sync.** Every device holds the full library in IndexedDB.
   Each document (play, playbook, theme, profile) carries `(revision, updated_at,
   device_id)`. Sync is pull-then-push with last-write-wins per document; on
   conflict the loser is preserved as a "conflicted copy" play. Anonymous users
   are local-only; sign-up uploads the local store into the new account
   (log-in intentionally does not — matches the spec).

4. **Shared pages are server-rendered-ish SPA routes** under `/s/{slug}`, served
   with a **per-playbook dynamic Web App Manifest** (`/s/{slug}/manifest.json`
   with the playbook's name, custom icon, theme color) so each shared playbook
   installs as its own app — this is exactly how the "team app" feature works
   as a PWA, and it is first-class on Android.

5. **Exports run client-side.** The renderer already has everything needed;
   this keeps the server stateless and cheap. Video uses WebCodecs (Chrome/
   Android) with an ffmpeg.wasm fallback; 2-minute cap as per spec.

6. **No monetization.** Every feature (unlimited plays, themes, team app,
   hide-logo) is available to all users; no plan field, limits or gating anywhere.

## Data model (PostgreSQL)

```
users            id, email, password_hash, username, first/last name,
                 avatar_key, avatar_color, created_at
devices          id, user_id, name, push_subscription(jsonb), last_sync_at
plays            id, owner_id, name, description, league, court_type,
                 document(jsonb), revision, labels(text[]), deleted_at,
                 created_at, updated_at
playbooks        id, owner_id, title, intro_richtext, theme(jsonb),
                 revision, deleted_at, timestamps
playbook_items   id, playbook_id, section_id(nullable), play_id, position
sections         id, playbook_id, title, position
themes_presets   id, owner_id, name, theme(jsonb)           -- "Save as Preset"
team_branding    owner_id(unique), theme(jsonb), is_default
shares           id, owner_id, target_type(play|playbook), target_id,
                 slug(unique), password_hash(nullable), active(bool),
                 hide_logo(bool), app_enabled(bool), app_icon(jsonb),
                 notify_on_update(bool), created_at
share_push_subs  id, share_id, subscription(jsonb), created_at
                 -- players' anonymous push subscriptions, per installed app
assets           id, owner_id, kind(logo|app_icon|avatar), s3_key, mime, size
```

Notes:
- `shares.slug` is stable: stop-sharing flips `active=false`; re-sharing flips it
  back, preserving slug + password + settings (per spec).
- Update badges and "password remembered" are **client-side per device**
  (localStorage on the shared page keyed by slug + play ids + content hashes).
- Labels as `text[]` with a GIN index covers AND-filtering and "delete label when
  last play loses it" (it's implicit — labels exist only on plays).

## Play document schema (sketch)

```jsonc
{
  "version": 1,
  "court": { "league": "FIBA", "type": "half" },          // coords normalized 0..1
  "players": [ { "id": "p1", "team": "offense", "label": "1" } ],
  "frames": [
    {
      "id": "f1",
      "positions": { "p1": {"x":0.5,"y":0.3}, "ball": {"holder":"p1"} },
      "cones": [ {"id":"c1","x":0.2,"y":0.4} ],
      "actions": [
        { "id":"a1", "kind":"move|dribble|pass|screen|shoot|handoff",
          "from":"p1", "to":"p2|point", "path":[[x,y],...],
          "curved":true, "isOption":false }
      ],
      "timeline": [ ["a1"], ["a2","a3"] ],                // groups = simultaneous
      "instructions": "<rich-text>"
    }
  ]
}
```

The rules engine (skip/`!` marks, option forks, auto-ordering, continuity checks)
is a pure TypeScript module over this schema — unit-testable without the UI.

## Repository layout (monorepo)

```
playcoach/
├─ frontend/            # Vite + React + TS
│  ├─ src/editor/       # court renderer, tools, Magic Pen, timeline, rules engine
│  ├─ src/library/      # dashboard, labels, multi-select
│  ├─ src/playbooks/    # playbook builder, theming
│  ├─ src/shared/       # /s/{slug} viewer, install flow, update badges
│  ├─ src/export/       # pdf / images / video
│  ├─ src/sync/         # Dexie store + sync engine
│  └─ src/sw/           # service worker, push handling
├─ backend/             # FastAPI
│  ├─ app/api/          # auth, plays, playbooks, shares, sync, push, assets
│  ├─ app/models/       # SQLAlchemy
│  ├─ app/services/     # share slugs, push fan-out, debounce
│  └─ alembic/
├─ docs/                # FEATURES.md, this plan
└─ docker-compose.yml   # postgres, redis, minio, backend, frontend dev
```

## Phased roadmap

All phases 1–8 are **implemented** (see README status). Phase 9 (importers)
remains open for a later iteration.

| Phase | Status | Deliverable | Key features (FEATURES.md refs) |
| ----- | ------ | ----------- | ------------------------------- |
| **1. Editor core** | ✅ | Local-only play editor | Court setup wizard, all drawing tools + shortcuts, frames (advance/clone/empty), undo/redo, select/edit, IndexedDB persistence (§1.1–1.4) |
| **2. Animation & rules** | ✅ | Playable plays | Timeline panel, simultaneity groups, playback w/ speeds + frame-by-frame, skip rules + `!` marks, options, continuity check + fix (§1.5–1.6) |
| **3. Library & playbooks** | ✅ | Organized content | Dashboard, labels + filtering, multi-select, clone, play-details editing, playbooks w/ sections + DnD ordering (§1.7, 2, 3) |
| **4. Accounts & sync** | ✅ | Multi-device | FastAPI auth, anonymous→account migration, LWW sync with tombstones, sync status (§8) |
| **5. Sharing** | ✅ | Team-facing pages | Share slugs, passwords, live updates, update badges, save-copy, stop/re-share (§4) |
| **6. Exports** | ✅ | Handouts | PDF (play, multi, playbook w/ cover + TOC), images (single/diagram), video (§5) |
| **7. Team app + push** | ✅ | Android-first PWA | Per-playbook manifest + icons, offline caching, Get-the-App flow, Web Push w/ debounce (§6) |
| **8. Theming & branding** | ✅ | Premium look | Playbook themes, backdrops, court colors, logo upload (§3.1, 9) |
| **9. Importers** | ⏳ later | Migration | FastDraw .fdb parser, Hoops Geek link fetcher → document converters (§7) |

## Open questions to resolve before Phase 1

1. **Product name / domain** — "playcoach" assumed from the folder name.
2. **Court geometry source** — FIBA/NBA/WNBA/NCAA/HS line measurements need to be
   compiled into the renderer (public specs; one SVG template per league×type).
3. **Rich text** — recommend TipTap (ProseMirror) for descriptions/instructions;
   store as constrained HTML or ProseMirror JSON.
4. **TWA for Play Store?** The share-link PWA already installs on Android; a TWA
   wrapper is only needed if you want Play Store distribution of the *coach* app.
5. **Self-hosted vs. cloud** — the compose stack is self-hostable; decide on
   production hosting before Phase 4 (sync) to pick storage/push endpoints.
