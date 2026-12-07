import { useEffect, useMemo, useState } from 'react'
import { useParams } from 'react-router-dom'
import { nanoid } from 'nanoid'
import { ApiError, API_URL, fetchShared, getToken, subscribePush, type SharedPayload } from '../api'
import { db } from '../db'
import type { PlaybookEntry, PlayRecord } from '../model/types'
import CourtSVG from '../components/CourtSVG'
import FrameScene from '../components/FrameScene'
import { PlayViewer } from '../library/PlaybookPage'
import { BACKDROPS, DEFAULT_THEME } from '../library/ThemePanel'
import { syncNow } from '../sync'

function timeAgo(ts: number): string {
  const s = Math.floor((Date.now() - ts) / 1000)
  if (s < 60) return 'just now'
  const m = Math.floor(s / 60)
  if (m < 60) return `${m} minutes ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} hours ago`
  return `${Math.floor(h / 24)} days ago`
}

function urlB64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4)
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)))
}

export default function SharedViewer() {
  const { slug } = useParams<{ slug: string }>()
  const [payload, setPayload] = useState<SharedPayload | null>(null)
  const [needsPassword, setNeedsPassword] = useState(false)
  const [password, setPassword] = useState('')
  const [wrongPassword, setWrongPassword] = useState(false)
  const [notFound, setNotFound] = useState(false)
  const [viewer, setViewer] = useState<PlayRecord | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const [askNotify, setAskNotify] = useState(false)

  const pwKey = `playcoach.share.${slug}.pw`
  const seenKey = `playcoach.share.${slug}.seen`

  const load = async (pw?: string) => {
    try {
      const data = await fetchShared(slug!, pw)
      setPayload(data)
      setNeedsPassword(false)
      if (pw) localStorage.setItem(pwKey, pw)
      localStorage.setItem(`playcoach.share.${slug}.cache`, JSON.stringify(data))
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        if (pw) setWrongPassword(true)
        setNeedsPassword(true)
      } else {
        // offline fallback: last cached payload
        const cached = localStorage.getItem(`playcoach.share.${slug}.cache`)
        if (cached) setPayload(JSON.parse(cached) as SharedPayload)
        else setNotFound(true)
      }
    }
  }

  useEffect(() => {
    const saved = localStorage.getItem(pwKey) ?? undefined
    void load(saved)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug])

  // team-app manifest + notification opt-in
  useEffect(() => {
    if (!payload?.appEnabled) return
    let link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]')
    if (!link) {
      link = document.createElement('link')
      link.rel = 'manifest'
      document.head.appendChild(link)
    }
    link.href = `${API_URL}/api/s/${slug}/manifest.json`
    if (payload.notifyOnUpdate && payload.vapidPublicKey && 'Notification' in window) {
      const asked = localStorage.getItem(`playcoach.share.${slug}.notify-asked`)
      if (!asked && Notification.permission === 'default') setAskNotify(true)
      if (Notification.permission === 'granted') void enablePush()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payload, slug])

  const enablePush = async () => {
    try {
      if (!payload?.vapidPublicKey) return
      const reg = await navigator.serviceWorker.ready
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlB64ToUint8Array(payload.vapidPublicKey).buffer as ArrayBuffer,
        }))
      await subscribePush(slug!, sub.toJSON())
    } catch (e) {
      console.warn('push subscribe failed', e)
    }
  }

  // update dots: track last-seen updatedAt per play on this device
  const seen: Record<string, number> = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem(seenKey) ?? 'null') ?? {}
    } catch {
      return {}
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payload])

  useEffect(() => {
    if (!payload) return
    const plays = payload.type === 'play' ? [payload.play!] : (payload.plays ?? [])
    if (!localStorage.getItem(seenKey)) {
      // first visit: everything counts as seen
      const all: Record<string, number> = {}
      for (const p of plays) all[p.id] = p.updatedAt
      localStorage.setItem(seenKey, JSON.stringify(all))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payload])

  const markSeen = (play: PlayRecord) => {
    const cur = JSON.parse(localStorage.getItem(seenKey) ?? '{}') as Record<string, number>
    cur[play.id] = play.updatedAt
    localStorage.setItem(seenKey, JSON.stringify(cur))
  }

  const saveCopy = async () => {
    if (!payload) return
    if (!getToken()) {
      setCopied('Saving a copy needs a free account. Open PlayCoach and sign up first.')
      return
    }
    const now = Date.now()
    if (payload.type === 'play') {
      const p = payload.play!
      await db.plays.add({ ...structuredClone(p), id: nanoid(12), labels: [], createdAt: now, updatedAt: now })
    } else {
      const idMap = new Map<string, string>()
      for (const p of payload.plays ?? []) {
        const nid = nanoid(12)
        idMap.set(p.id, nid)
        await db.plays.add({ ...structuredClone(p), id: nid, labels: [], createdAt: now, updatedAt: now })
      }
      const book = payload.playbook!
      const entries: PlaybookEntry[] = book.entries
        .map((e) =>
          e.kind === 'play'
            ? idMap.has(e.playId)
              ? { id: nanoid(8), kind: 'play' as const, playId: idMap.get(e.playId)! }
              : null
            : { id: nanoid(8), kind: 'section' as const, title: e.title },
        )
        .filter((e): e is PlaybookEntry => e !== null)
      await db.playbooks.add({
        ...structuredClone(book),
        id: nanoid(12),
        entries,
        theme: null, // the copy wears your branding, not the other coach's
        createdAt: now,
        updatedAt: now,
      })
    }
    void syncNow()
    setCopied('Saved to your library! Open PlayCoach to see it.')
  }

  if (notFound)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
        <p className="text-lg font-medium text-zinc-300">This link can't be found</p>
        <p className="text-sm text-zinc-500">The coach may have stopped sharing it.</p>
      </div>
    )

  if (needsPassword)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 px-4 text-center">
        <svg viewBox="0 0 24 24" className="h-10 w-10 text-zinc-500" fill="none" stroke="currentColor" strokeWidth="1.6">
          <rect x="5" y="11" width="14" height="9" rx="2" />
          <path d="M8 11V8a4 4 0 0 1 8 0v3" />
        </svg>
        <div>
          <h1 className="text-lg font-semibold">Password protected</h1>
          <p className="mt-1 text-sm text-zinc-500">The coach set a password for this page.</p>
        </div>
        <div className="flex w-full max-w-xs gap-2">
          <input
            autoFocus
            type="password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value)
              setWrongPassword(false)
            }}
            onKeyDown={(e) => e.key === 'Enter' && void load(password)}
            placeholder="Password"
            className="min-w-0 flex-1 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm outline-none focus:border-orange-500"
          />
          <button onClick={() => void load(password)} className="rounded-xl bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-500">
            Unlock
          </button>
        </div>
        {wrongPassword && <p className="text-xs text-red-400">That password doesn't match.</p>}
      </div>
    )

  if (!payload) return <div className="flex h-full items-center justify-center text-zinc-500">Loading…</div>

  const theme = (payload.type === 'playbook' ? payload.playbook?.theme : null) ?? DEFAULT_THEME
  const backdropCss = BACKDROPS[theme.backdrop]?.css || undefined
  const plays = payload.type === 'play' ? [payload.play!] : (payload.plays ?? [])
  const playMap = new Map(plays.map((p) => [p.id, p]))
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches

  return (
    <div
      className="h-full overflow-y-auto"
      style={
        {
          background: backdropCss,
          '--color-court': theme.courtSurface,
          '--color-court-paint': theme.courtPaint,
        } as React.CSSProperties
      }
    >
      {/* install banner */}
      {payload.appEnabled && !isStandalone && <InstallBanner title={payload.playbook?.title || 'this playbook'} />}

      {askNotify && (
        <div className="mx-auto mt-3 flex max-w-2xl items-center gap-3 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-3 text-sm">
          <p className="flex-1 text-zinc-300">Get a notification when the coach updates the playbook?</p>
          <button
            onClick={() => {
              localStorage.setItem(`playcoach.share.${slug}.notify-asked`, '1')
              setAskNotify(false)
            }}
            className="rounded-lg px-2 py-1 text-xs text-zinc-500 hover:bg-zinc-800"
          >
            Not now
          </button>
          <button
            onClick={() => {
              localStorage.setItem(`playcoach.share.${slug}.notify-asked`, '1')
              setAskNotify(false)
              void Notification.requestPermission().then((p) => p === 'granted' && void enablePush())
            }}
            className="rounded-lg bg-orange-600 px-3 py-1 text-xs font-semibold text-white hover:bg-orange-500"
          >
            Enable
          </button>
        </div>
      )}

      <div className="mx-auto max-w-2xl px-4 py-8">
        {theme.logo && <img src={theme.logo} alt="Team logo" className="mx-auto mb-3 max-h-20 object-contain" />}

        <div className="mb-1 flex items-start gap-3">
          <h1 className="min-w-0 flex-1 text-3xl font-bold tracking-tight">
            {payload.type === 'play' ? payload.play!.name || 'Untitled play' : payload.playbook!.title || 'Playbook'}
          </h1>
          {!isStandalone && (
            <button
              onClick={() => void saveCopy()}
              className="shrink-0 rounded-xl border border-zinc-600 bg-zinc-900/70 px-3 py-1.5 text-xs font-medium text-zinc-200 backdrop-blur hover:bg-zinc-800"
            >
              Save copy
            </button>
          )}
        </div>
        {payload.type === 'playbook' && payload.playbook!.description && (
          <p className="mb-6 whitespace-pre-wrap text-sm text-zinc-300/90">{payload.playbook!.description}</p>
        )}
        {copied && <p className="mb-4 rounded-xl border border-orange-500/40 bg-orange-500/10 p-3 text-xs text-orange-300">{copied}</p>}

        {payload.type === 'play' ? (
          <SharedPlayBody play={payload.play!} />
        ) : (
          <div className="mt-4 space-y-2">
            {payload.playbook!.entries.map((entry) => {
              if (entry.kind === 'section')
                return (
                  <h2 key={entry.id} className="mt-6 border-b border-zinc-700/60 pb-1.5 text-lg font-semibold">
                    {entry.title}
                  </h2>
                )
              const play = playMap.get(entry.playId)
              if (!play) return null
              const isNew = seen[play.id] !== undefined && play.updatedAt > seen[play.id]
              return (
                <button
                  key={entry.id}
                  onClick={() => {
                    markSeen(play)
                    setViewer(play)
                  }}
                  className="flex w-full items-center gap-3 rounded-xl border border-zinc-700/60 bg-zinc-900/70 p-2 text-left backdrop-blur transition-colors hover:border-zinc-500"
                >
                  <div className="w-20 shrink-0 overflow-hidden rounded-lg">
                    <CourtSVG league={play.doc.league} courtType={play.doc.courtType} className="pointer-events-none w-full">
                      <FrameScene doc={play.doc} frame={play.doc.frames[0]} />
                    </CourtSVG>
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate font-semibold">{play.name || 'Untitled play'}</h3>
                    <p className="flex items-center gap-1.5 text-xs text-zinc-500">
                      {isNew && <span className="h-2 w-2 rounded-full bg-orange-500" />}
                      Updated {timeAgo(play.updatedAt)}
                    </p>
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </div>

      {viewer && <PlayViewer play={viewer} onClose={() => setViewer(null)} />}
    </div>
  )
}

function SharedPlayBody({ play }: { play: PlayRecord }) {
  return (
    <div className="mt-4 space-y-5">
      {play.description && <p className="whitespace-pre-wrap text-sm text-zinc-300/90">{play.description}</p>}
      {play.doc.frames.map((f, i) => (
        <div key={f.id}>
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-zinc-500">Frame {i + 1}</p>
          <div className="overflow-hidden rounded-xl border border-zinc-700/60">
            <CourtSVG league={play.doc.league} courtType={play.doc.courtType} className="pointer-events-none w-full">
              <FrameScene doc={play.doc} frame={f} />
            </CourtSVG>
          </div>
          {f.instructions && <p className="mt-1.5 whitespace-pre-wrap text-sm text-zinc-300">{f.instructions}</p>}
        </div>
      ))}
    </div>
  )
}

function InstallBanner({ title }: { title: string }) {
  const [open, setOpen] = useState(false)
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent)
  return (
    <>
      <div className="flex items-center gap-3 border-b border-zinc-800 bg-zinc-900/90 px-4 py-2.5 backdrop-blur">
        <p className="min-w-0 flex-1 truncate text-sm text-zinc-300">
          Install <span className="font-semibold">{title}</span> on your phone
        </p>
        <button onClick={() => setOpen(true)} className="shrink-0 rounded-xl bg-orange-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-500">
          Get the App
        </button>
      </div>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onClick={() => setOpen(false)}>
          <div className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-zinc-900 p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h2 className="mb-3 text-lg font-semibold">Install the app</h2>
            {isIos ? (
              <ol className="list-decimal space-y-2 pl-5 text-sm text-zinc-300">
                <li>Tap <strong>Share</strong> in Safari's toolbar.</li>
                <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                <li>Confirm — the playbook appears on your home screen.</li>
              </ol>
            ) : (
              <ol className="list-decimal space-y-2 pl-5 text-sm text-zinc-300">
                <li>Open the browser menu (⋮) in Chrome.</li>
                <li>Tap <strong>Add to Home screen</strong> / <strong>Install app</strong>.</li>
                <li>Confirm — the playbook appears on your home screen.</li>
              </ol>
            )}
            <p className="mt-3 text-xs text-zinc-500">
              It opens with one tap, works offline, and always shows the latest plays.
            </p>
            <button onClick={() => setOpen(false)} className="mt-4 w-full rounded-xl bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-500">
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  )
}
