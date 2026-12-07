import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useNavigate } from 'react-router-dom'
import { nanoid } from 'nanoid'
import { db, deletePlaybookWithTombstone, deletePlayWithTombstone } from '../db'
import type { PlaybookRecord, PlayRecord } from '../model/types'
import CourtSVG from '../components/CourtSVG'
import FrameScene from '../components/FrameScene'
import CreatePlayWizard from './CreatePlayWizard'
import EditPlayDialog from './EditPlayDialog'
import ExportDialog from '../export/ExportDialog'
import AccountDialog from './AccountDialog'
import { getUser } from '../api'

function timeAgo(ts: number): string {
  const s = Math.floor((Date.now() - ts) / 1000)
  if (s < 60) return 'just now'
  const m = Math.floor(s / 60)
  if (m < 60) return `${m} min ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} h ago`
  return `${Math.floor(h / 24)} d ago`
}

export default function Dashboard() {
  const navigate = useNavigate()
  const plays = useLiveQuery(() => db.plays.orderBy('updatedAt').reverse().toArray(), [])
  const playbooks = useLiveQuery(() => db.playbooks.orderBy('updatedAt').reverse().toArray(), [])
  const [wizardOpen, setWizardOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [activeLabels, setActiveLabels] = useState<string[]>([])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [addToBookOpen, setAddToBookOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const [editDetails, setEditDetails] = useState<PlayRecord | null>(null)

  const allLabels = useMemo(() => {
    const set = new Set<string>()
    for (const p of plays ?? []) for (const l of p.labels) set.add(l)
    return [...set].sort()
  }, [plays])

  const filtered = useMemo(() => {
    let list = plays ?? []
    if (activeLabels.length > 0) list = list.filter((p) => activeLabels.every((l) => p.labels.includes(l)))
    if (search.trim()) {
      const q = search.trim().toLowerCase()
      list = list.filter((p) => p.name.toLowerCase().includes(q) || p.labels.some((l) => l.toLowerCase().includes(q)))
    }
    return list
  }, [plays, search, activeLabels])

  const toggleLabel = (l: string) =>
    setActiveLabels((cur) => (cur.includes(l) ? cur.filter((x) => x !== l) : [...cur, l]))

  const toggleSelect = (id: string) =>
    setSelected((cur) => {
      const next = new Set(cur)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const selectedPlays = (plays ?? []).filter((p) => selected.has(p.id))

  const cloneSelected = async () => {
    const now = Date.now()
    for (const p of selectedPlays) {
      await db.plays.add({ ...structuredClone(p), id: nanoid(12), name: `${p.name} (copy)`, createdAt: now, updatedAt: now })
    }
    setSelected(new Set())
  }

  const deleteSelected = async () => {
    if (!window.confirm(`Delete ${selected.size} play${selected.size === 1 ? '' : 's'}? They are removed from every playbook too.`)) return
    for (const id of selected) await deletePlayWithTombstone(id)
    for (const pb of playbooks ?? []) {
      if (pb.entries.some((e) => e.kind === 'play' && selected.has(e.playId))) {
        const draft = structuredClone(pb)
        draft.entries = draft.entries.filter((e) => e.kind !== 'play' || !selected.has(e.playId))
        draft.updatedAt = Date.now()
        await db.playbooks.put(draft)
      }
    }
    setSelected(new Set())
  }

  const createPlaybook = async () => {
    const rec: PlaybookRecord = {
      id: nanoid(12),
      title: '',
      description: '',
      entries: [],
      theme: null,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }
    await db.playbooks.add(rec)
    setCreateOpen(false)
    navigate(`/playbook/${rec.id}`)
  }

  const deletePlaybook = async (id: string) => {
    if (!window.confirm('Delete this playbook? Its plays stay in your library.')) return
    await deletePlaybookWithTombstone(id)
  }

  return (
    <div className="mx-auto h-full max-w-6xl overflow-y-auto px-4 py-6" onClick={() => setCreateOpen(false)}>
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
        <div className="relative">
          <button
            onClick={(e) => {
              e.stopPropagation()
              setCreateOpen((v) => !v)
            }}
            className="rounded-xl bg-orange-600 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-orange-600/30 transition-colors hover:bg-orange-500"
          >
            + Create new
          </button>
          {createOpen && (
            <div className="absolute right-0 top-11 z-30 w-44 rounded-xl border border-zinc-700 bg-zinc-900 p-1 shadow-2xl" onClick={(e) => e.stopPropagation()}>
              <button
                onClick={() => {
                  setCreateOpen(false)
                  setWizardOpen(true)
                }}
                className="w-full rounded-lg px-3 py-2 text-left text-sm text-zinc-200 hover:bg-zinc-800"
              >
                New play
              </button>
              <button onClick={() => void createPlaybook()} className="w-full rounded-lg px-3 py-2 text-left text-sm text-zinc-200 hover:bg-zinc-800">
                New playbook
              </button>
            </div>
          )}
        </div>
        <button
          onClick={() => setAccountOpen(true)}
          title={getUser() ? getUser()!.email : 'Account & sync'}
          className="flex h-9 w-9 items-center justify-center rounded-full border border-zinc-700 bg-zinc-900 text-sm font-bold text-zinc-300 transition-colors hover:border-zinc-500"
        >
          {getUser() ? (getUser()!.username || getUser()!.email)[0].toUpperCase() : (
            <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="8" r="3.5" />
              <path d="M5 20a7 7 0 0 1 14 0" strokeLinecap="round" />
            </svg>
          )}
        </button>
      </header>

      {/* playbooks */}
      {(playbooks?.length ?? 0) > 0 && (
        <section className="mb-7">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-500">Playbooks</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {playbooks!.map((pb) => {
              const count = pb.entries.filter((e) => e.kind === 'play').length
              return (
                <div key={pb.id} className="group relative">
                  <button
                    onClick={() => navigate(`/playbook/${pb.id}`)}
                    className="w-full rounded-2xl border border-zinc-800 bg-gradient-to-br from-zinc-900 to-zinc-800/60 p-4 text-left shadow-lg transition-all hover:-translate-y-0.5 hover:border-zinc-600"
                  >
                    <svg viewBox="0 0 24 24" className="mb-2 h-6 w-6 text-orange-500" fill="none" stroke="currentColor" strokeWidth="1.8">
                      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4a1 1 0 0 0-1-1H6.5A2.5 2.5 0 0 0 4 5.5v14z" />
                      <path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" />
                    </svg>
                    <h3 className="truncate font-semibold">{pb.title || 'Untitled playbook'}</h3>
                    <p className="mt-0.5 text-xs text-zinc-500">
                      {count} play{count === 1 ? '' : 's'} · {timeAgo(pb.updatedAt)}
                    </p>
                  </button>
                  <button
                    onClick={() => void deletePlaybook(pb.id)}
                    title="Delete playbook"
                    className="absolute right-2 top-2 rounded-lg bg-zinc-900/80 p-1.5 text-zinc-500 opacity-0 backdrop-blur transition-opacity hover:text-red-400 group-hover:opacity-100"
                  >
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {/* label filter */}
      {allLabels.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <button
            onClick={() => setActiveLabels([])}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
              activeLabels.length === 0 ? 'bg-zinc-100 text-zinc-900' : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'
            }`}
          >
            All Labels
          </button>
          {allLabels.map((l) => (
            <button
              key={l}
              onClick={() => toggleLabel(l)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                activeLabels.includes(l) ? 'bg-orange-600 text-white' : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'
              }`}
            >
              {l}
            </button>
          ))}
        </div>
      )}

      {/* plays */}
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
          {filtered.map((p) => {
            const isSel = selected.has(p.id)
            return (
              <div
                key={p.id}
                className={`group relative overflow-hidden rounded-2xl border bg-zinc-900 shadow-lg transition-all hover:-translate-y-0.5 hover:shadow-xl ${
                  isSel ? 'border-orange-500' : 'border-zinc-800 hover:border-zinc-600'
                }`}
              >
                <button
                  onClick={() => (selected.size > 0 ? toggleSelect(p.id) : navigate(`/play/${p.id}`))}
                  className="block w-full text-left"
                >
                  <CourtSVG league={p.doc.league} courtType={p.doc.courtType} className="pointer-events-none w-full">
                    <FrameScene doc={p.doc} frame={p.doc.frames[0]} />
                  </CourtSVG>
                  <div className="p-3">
                    <h3 className="truncate font-semibold">{p.name || 'Untitled play'}</h3>
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      {p.labels.map((l) => (
                        <span key={l} className="rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] text-zinc-400">{l}</span>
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
                    toggleSelect(p.id)
                  }}
                  title="Select play"
                  className={`absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-lg border backdrop-blur transition-all ${
                    isSel
                      ? 'border-orange-500 bg-orange-600 text-white opacity-100'
                      : 'border-zinc-600 bg-zinc-900/80 text-transparent opacity-0 hover:text-zinc-400 group-hover:opacity-100'
                  }`}
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="3">
                    <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </div>
            )
          })}
        </div>
      )}

      {/* selection toolbar */}
      {selected.size > 0 && (
        <div className="fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-2xl border border-zinc-700 bg-zinc-900/95 px-3 py-2 shadow-2xl backdrop-blur">
          <span className="px-2 text-sm font-medium text-zinc-300">{selected.size} selected</span>
          <div className="h-6 w-px bg-zinc-700" />
          {selected.size === 1 && (
            <ToolbarBtn label="Edit details" onClick={() => setEditDetails(selectedPlays[0])} />
          )}
          <ToolbarBtn label="Add to Playbook" onClick={() => setAddToBookOpen(true)} />
          <ToolbarBtn label="Export" onClick={() => setExportOpen(true)} />
          <ToolbarBtn label="Clone" onClick={() => void cloneSelected()} />
          <ToolbarBtn label="Delete" danger onClick={() => void deleteSelected()} />
          <div className="h-6 w-px bg-zinc-700" />
          <ToolbarBtn label="✕" onClick={() => setSelected(new Set())} />
        </div>
      )}

      {wizardOpen && <CreatePlayWizard onClose={() => setWizardOpen(false)} />}

      {exportOpen && <ExportDialog plays={selectedPlays} onClose={() => setExportOpen(false)} />}

      {accountOpen && <AccountDialog onClose={() => setAccountOpen(false)} />}

      {editDetails && (
        <EditPlayDialog
          play={editDetails}
          onApply={(fn) => {
            const draft = structuredClone(editDetails)
            fn(draft)
            draft.updatedAt = Date.now()
            void db.plays.put(draft)
            setEditDetails(draft)
          }}
          onClose={() => {
            setEditDetails(null)
            setSelected(new Set())
          }}
        />
      )}

      {addToBookOpen && (
        <AddToPlaybookDialog
          playbooks={playbooks ?? []}
          onPick={async (playbookId) => {
            let pb = playbookId ? await db.playbooks.get(playbookId) : null
            if (!pb) {
              pb = {
                id: nanoid(12),
                title: '',
                description: '',
                entries: [],
                theme: null,
                createdAt: Date.now(),
                updatedAt: Date.now(),
              }
              await db.playbooks.add(pb)
            }
            const draft = structuredClone(pb)
            const existing = new Set(
              draft.entries.filter((e) => e.kind === 'play').map((e) => (e as { playId: string }).playId),
            )
            const newEntries = [...selected]
              .filter((pid) => !existing.has(pid))
              .map((playId) => ({ id: nanoid(8), kind: 'play' as const, playId }))
            // plays added from the dashboard go above the first section
            const firstSection = draft.entries.findIndex((e) => e.kind === 'section')
            if (firstSection < 0) draft.entries.push(...newEntries)
            else draft.entries.splice(firstSection, 0, ...newEntries)
            draft.updatedAt = Date.now()
            await db.playbooks.put(draft)
            setAddToBookOpen(false)
            setSelected(new Set())
            navigate(`/playbook/${draft.id}`)
          }}
          onClose={() => setAddToBookOpen(false)}
        />
      )}
    </div>
  )
}

function ToolbarBtn({ label, danger, onClick }: { label: string; danger?: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors ${
        danger ? 'text-red-400 hover:bg-red-500/10' : 'text-zinc-300 hover:bg-zinc-800'
      }`}
    >
      {label}
    </button>
  )
}

function AddToPlaybookDialog({
  playbooks,
  onPick,
  onClose,
}: {
  playbooks: PlaybookRecord[]
  onPick: (playbookId: string | null) => void
  onClose: () => void
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-zinc-900 p-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="mb-3 text-lg font-semibold">Add to Playbook</h2>
        <div className="max-h-64 space-y-1 overflow-y-auto">
          {playbooks.map((pb) => (
            <button
              key={pb.id}
              onClick={() => onPick(pb.id)}
              className="w-full rounded-xl border border-zinc-800 px-3 py-2.5 text-left text-sm font-medium text-zinc-200 transition-colors hover:border-zinc-600"
            >
              {pb.title || 'Untitled playbook'}
              <span className="ml-2 text-xs text-zinc-500">
                {pb.entries.filter((e) => e.kind === 'play').length} plays
              </span>
            </button>
          ))}
          <button
            onClick={() => onPick(null)}
            className="w-full rounded-xl border border-dashed border-zinc-700 px-3 py-2.5 text-left text-sm font-medium text-orange-400 transition-colors hover:border-orange-500"
          >
            + New playbook
          </button>
        </div>
      </div>
    </div>
  )
}
