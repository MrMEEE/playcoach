import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate } from 'react-router-dom'
import { nanoid } from 'nanoid'
import { db } from '../db'
import type { PlayRecord } from '../model/types'
import CourtSVG from '../components/CourtSVG'
import FrameScene from '../components/FrameScene'
import CreatePlayWizard from './CreatePlayWizard'

function timeAgo(ts: number): string {
  const s = Math.floor((Date.now() - ts) / 1000)
  if (s < 60) return 'just now'
  const m = Math.floor(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} h ago`
  const d = Math.floor(h / 24)
  return `${d} d ago`
}

export default function Dashboard() {
  const navigate = useNavigate()
  const plays = useLiveQuery(() => db.plays.orderBy('updatedAt').reverse().toArray(), [])
  const [wizardOpen, setWizardOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [activeLabels, setActiveLabels] = useState<string[]>([])
  const [menuFor, setMenuFor] = useState<string | null>(null)

  const allLabels = useMemo(() => {
    const set = new Set<string>()
    for (const p of plays ?? []) for (const l of p.labels) set.add(l)
    return [...set].sort()
  }, [plays])

  const filtered = useMemo(() => {
    let list = plays ?? []
    if (activeLabels.length > 0)
      list = list.filter((p) => activeLabels.every((l) => p.labels.includes(l)))
    if (search.trim()) {
      const q = search.trim().toLowerCase()
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.labels.some((l) => l.toLowerCase().includes(q)),
      )
    }
    return list
  }, [plays, search, activeLabels])

  const toggleLabel = (l: string) =>
    setActiveLabels((cur) => (cur.includes(l) ? cur.filter((x) => x !== l) : [...cur, l]))

  const clonePlay = async (p: PlayRecord) => {
    const now = Date.now()
    await db.plays.add({
      ...structuredClone(p),
      id: nanoid(12),
      name: `${p.name} (copy)`,
      createdAt: now,
      updatedAt: now,
    })
    setMenuFor(null)
  }

  const deletePlay = async (id: string) => {
    await db.plays.delete(id)
    setMenuFor(null)
  }

  return (
    <div className="mx-auto h-full max-w-6xl overflow-y-auto px-4 py-6" onClick={() => setMenuFor(null)}>
      <header className="mb-6 flex items-center gap-4">
        <div className="flex items-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-orange-700 shadow-lg shadow-orange-500/30">
            <svg viewBox="0 0 24 24" className="h-5 w-5 text-white" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="9" />
              <path d="M3 12h18M12 3c-4 6-4 12 0 18M12 3c4 6 4 12 0 18" />
            </svg>
          </div>
          <h1 className="text-xl font-bold tracking-tight">PlayCoach</h1>
        </div>
        <div className="flex-1" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search plays and labels…"
          className="w-56 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm outline-none placeholder:text-zinc-600 focus:border-orange-500"
        />
        <button
          onClick={() => setWizardOpen(true)}
          className="rounded-xl bg-orange-600 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-orange-600/30 transition-colors hover:bg-orange-500"
        >
          + New play
        </button>
      </header>

      {allLabels.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <button
            onClick={() => setActiveLabels([])}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              activeLabels.length === 0
                ? 'bg-zinc-100 text-zinc-900'
                : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'
            }`}
          >
            All Labels
          </button>
          {allLabels.map((l) => (
            <button
              key={l}
              onClick={() => toggleLabel(l)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                activeLabels.includes(l)
                  ? 'bg-orange-600 text-white'
                  : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'
              }`}
            >
              {l}
            </button>
          ))}
        </div>
      )}

      {plays && plays.length === 0 ? (
        <div className="mt-24 flex flex-col items-center gap-4 text-center">
          <p className="text-lg text-zinc-400">Draw your first play</p>
          <p className="max-w-sm text-sm text-zinc-500">
            Screens, cuts, dribbles and frames — drawn like a whiteboard, saved on this device.
          </p>
          <button
            onClick={() => setWizardOpen(true)}
            className="rounded-xl bg-orange-600 px-5 py-2.5 font-semibold text-white shadow-lg shadow-orange-600/30 transition-colors hover:bg-orange-500"
          >
            Create a play
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {filtered.map((p) => (
            <div
              key={p.id}
              className="group relative overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900 shadow-lg transition-all hover:-translate-y-0.5 hover:border-zinc-600 hover:shadow-xl"
            >
              <button onClick={() => navigate(`/play/${p.id}`)} className="block w-full text-left">
                <CourtSVG league={p.doc.league} courtType={p.doc.courtType} className="pointer-events-none w-full">
                  <FrameScene doc={p.doc} frame={p.doc.frames[0]} />
                </CourtSVG>
                <div className="p-3">
                  <h3 className="truncate font-semibold">{p.name || 'Untitled play'}</h3>
                  <div className="mt-1 flex flex-wrap items-center gap-1">
                    {p.labels.map((l) => (
                      <span key={l} className="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-400">
                        {l}
                      </span>
                    ))}
                  </div>
                  <p className="mt-1.5 text-[11px] text-zinc-500">
                    {p.doc.frames.length} frame{p.doc.frames.length === 1 ? '' : 's'} · {timeAgo(p.updatedAt)}
                  </p>
                </div>
              </button>

              <button
                onClick={(e) => {
                  e.stopPropagation()
                  setMenuFor(menuFor === p.id ? null : p.id)
                }}
                className="absolute right-2 top-2 rounded-lg bg-zinc-900/80 p-1.5 text-zinc-400 opacity-0 backdrop-blur transition-opacity hover:text-zinc-100 group-hover:opacity-100"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
                  <circle cx="5" cy="12" r="1.8" />
                  <circle cx="12" cy="12" r="1.8" />
                  <circle cx="19" cy="12" r="1.8" />
                </svg>
              </button>

              {menuFor === p.id && (
                <div
                  className="absolute right-2 top-10 z-30 w-36 rounded-xl border border-zinc-700 bg-zinc-900 p-1 shadow-2xl"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    onClick={() => void clonePlay(p)}
                    className="w-full rounded-lg px-3 py-1.5 text-left text-sm text-zinc-200 hover:bg-zinc-800"
                  >
                    Clone
                  </button>
                  <button
                    onClick={() => void deletePlay(p.id)}
                    className="w-full rounded-lg px-3 py-1.5 text-left text-sm text-red-400 hover:bg-red-500/10"
                  >
                    Delete
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {wizardOpen && <CreatePlayWizard onClose={() => setWizardOpen(false)} />}
    </div>
  )
}
