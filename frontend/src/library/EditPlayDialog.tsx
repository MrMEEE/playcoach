import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import type { CourtType, League, PlayRecord } from '../model/types'
import { POSITION_LABELS } from '../model/types'
import { COURT_SPECS } from '../model/court'
import { changeCourt, countCourtRemovals } from '../model/playdoc'

type Page = 'menu' | 'name' | 'court' | 'players' | 'labels'
const LEAGUES: League[] = ['FIBA', 'NBA', 'WNBA', 'NCAA', 'HS']

export default function EditPlayDialog({
  play,
  onApply,
  onClose,
}: {
  play: PlayRecord
  /** Applies a mutation to the play (dashboard: db put, editor: store mutate). */
  onApply: (fn: (draft: PlayRecord) => void) => void
  onClose: () => void
}) {
  const [page, setPage] = useState<Page>('menu')

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        {page === 'menu' && (
          <>
            <h2 className="mb-4 text-lg font-semibold">Edit Play</h2>
            <div className="space-y-1.5">
              <PageButton label="Edit Name & Description" onClick={() => setPage('name')} />
              <PageButton label="Change Court" onClick={() => setPage('court')} />
              <PageButton label="Rename Players" onClick={() => setPage('players')} />
              <PageButton label={play.labels.length ? 'Edit Labels' : 'Add Labels'} onClick={() => setPage('labels')} />
            </div>
            <div className="mt-5 flex justify-end">
              <button onClick={onClose} className="rounded-xl bg-orange-600 px-5 py-2 text-sm font-semibold text-white hover:bg-orange-500">
                Done
              </button>
            </div>
          </>
        )}
        {page === 'name' && <NamePage play={play} onApply={onApply} onBack={() => setPage('menu')} />}
        {page === 'court' && <CourtPage play={play} onApply={onApply} onBack={() => setPage('menu')} />}
        {page === 'players' && <PlayersPage play={play} onApply={onApply} onBack={() => setPage('menu')} />}
        {page === 'labels' && <LabelsPage play={play} onApply={onApply} onBack={() => setPage('menu')} />}
      </div>
    </div>
  )
}

function PageButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex w-full items-center justify-between rounded-xl border border-zinc-800 bg-zinc-800/50 px-4 py-3 text-left text-sm font-medium text-zinc-200 transition-colors hover:border-zinc-600"
    >
      {label}
      <svg viewBox="0 0 24 24" className="h-4 w-4 text-zinc-500" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M9 5l7 7-7 7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  )
}

function PageShell({
  title,
  children,
  onBack,
  onSave,
  saveLabel = 'Save',
}: {
  title: string
  children: React.ReactNode
  onBack: () => void
  onSave: () => void
  saveLabel?: string
}) {
  return (
    <>
      <h2 className="mb-4 text-lg font-semibold">{title}</h2>
      {children}
      <div className="mt-5 flex justify-between">
        <button onClick={onBack} className="rounded-xl px-4 py-2 text-sm font-medium text-zinc-400 hover:bg-zinc-800">
          Back
        </button>
        <button onClick={onSave} className="rounded-xl bg-orange-600 px-5 py-2 text-sm font-semibold text-white hover:bg-orange-500">
          {saveLabel}
        </button>
      </div>
    </>
  )
}

type PageProps = {
  play: PlayRecord
  onApply: (fn: (draft: PlayRecord) => void) => void
  onBack: () => void
}

function NamePage({ play, onApply, onBack }: PageProps) {
  const [name, setName] = useState(play.name)
  const [description, setDescription] = useState(play.description)
  return (
    <PageShell
      title="Name & Description"
      onBack={onBack}
      onSave={() => {
        onApply((d) => {
          d.name = name.trim() || 'Untitled play'
          d.description = description
        })
        onBack()
      }}
    >
      <div className="space-y-3">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 outline-none focus:border-orange-500"
        />
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={4}
          placeholder="Reads, counters and coaching points…"
          className="w-full resize-none rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none placeholder:text-zinc-600 focus:border-orange-500"
        />
      </div>
    </PageShell>
  )
}

function CourtPage({ play, onApply, onBack }: PageProps) {
  const [league, setLeague] = useState<League>(play.doc.league)
  const [courtType, setCourtType] = useState<CourtType>(play.doc.courtType)
  const removals = useMemo(
    () =>
      league === play.doc.league && courtType === play.doc.courtType
        ? 0
        : countCourtRemovals(play.doc, league, courtType),
    [play, league, courtType],
  )

  return (
    <PageShell
      title="Change Court"
      onBack={onBack}
      onSave={() => {
        if (removals > 0 && !window.confirm(`This removes ${removals} thing${removals === 1 ? '' : 's'} in the back court from the play. Continue?`))
          return
        onApply((d) => changeCourt(d.doc, league, courtType))
        onBack()
      }}
    >
      <div className="space-y-4">
        <div>
          <label className="mb-1 block text-sm font-medium text-zinc-300">League</label>
          <select
            value={league}
            onChange={(e) => setLeague(e.target.value as League)}
            className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-orange-500"
          >
            {LEAGUES.map((l) => (
              <option key={l} value={l}>{COURT_SPECS[l].name}</option>
            ))}
          </select>
        </div>
        <div className="flex rounded-xl bg-zinc-800 p-0.5">
          {(['half', 'full'] as CourtType[]).map((t) => (
            <button
              key={t}
              onClick={() => setCourtType(t)}
              className={`flex-1 rounded-[10px] px-3 py-1.5 text-xs font-medium transition-colors ${
                courtType === t ? 'bg-zinc-100 text-zinc-900' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {t === 'half' ? 'Half court' : 'Full court'}
            </button>
          ))}
        </div>
        <p className="text-xs text-zinc-500">
          Players keep their spots relative to the court when you switch leagues.
        </p>
        {removals > 0 && (
          <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-300">
            Going to a half court removes {removals} player{removals === 1 ? '' : 's'}, action{removals === 1 ? '' : 's'} or
            marker{removals === 1 ? '' : 's'} in the back court from the play.
          </p>
        )}
      </div>
    </PageShell>
  )
}

function PlayersPage({ play, onApply, onBack }: PageProps) {
  const [names, setNames] = useState<Record<string, string>>(
    Object.fromEntries(play.doc.players.map((p) => [p.id, p.label])),
  )

  const fillWith = (style: 'positions' | 'numbers') => {
    const next = { ...names }
    for (const team of ['offense', 'defense'] as const) {
      play.doc.players
        .filter((p) => p.team === team)
        .forEach((p, i) => {
          next[p.id] = style === 'positions' ? (POSITION_LABELS[i] ?? String(i + 1)) : String(i + 1)
        })
    }
    setNames(next)
  }

  const team = (t: 'offense' | 'defense') => play.doc.players.filter((p) => p.team === t)

  return (
    <PageShell
      title="Rename Players"
      onBack={onBack}
      onSave={() => {
        onApply((d) => {
          for (const p of d.doc.players) {
            const v = (names[p.id] ?? p.label).trim().slice(0, 5)
            if (v) p.label = v
          }
        })
        onBack()
      }}
    >
      <div className="mb-3 flex items-center gap-2 text-xs">
        <span className="text-zinc-500">Fill with</span>
        <button onClick={() => fillWith('positions')} className="rounded-lg bg-zinc-800 px-2 py-1 font-medium text-zinc-300 hover:bg-zinc-700">
          Positions
        </button>
        <button onClick={() => fillWith('numbers')} className="rounded-lg bg-zinc-800 px-2 py-1 font-medium text-zinc-300 hover:bg-zinc-700">
          Numbers
        </button>
      </div>
      <div className="max-h-64 space-y-3 overflow-y-auto">
        {(['offense', 'defense'] as const).map(
          (t) =>
            team(t).length > 0 && (
              <div key={t}>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-zinc-500">{t}</p>
                <div className="grid grid-cols-3 gap-2">
                  {team(t).map((p) => (
                    <input
                      key={p.id}
                      value={names[p.id] ?? ''}
                      maxLength={5}
                      onChange={(e) => setNames({ ...names, [p.id]: e.target.value })}
                      className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-center text-sm uppercase outline-none focus:border-orange-500"
                    />
                  ))}
                </div>
              </div>
            ),
        )}
      </div>
    </PageShell>
  )
}

function LabelsPage({ play, onApply, onBack }: PageProps) {
  const [labels, setLabels] = useState<string[]>(play.labels)
  const [input, setInput] = useState('')
  const plays = useLiveQuery(() => db.plays.toArray(), [])
  const suggestions = useMemo(() => {
    const set = new Set<string>()
    for (const p of plays ?? []) for (const l of p.labels) set.add(l)
    return [...set].filter((l) => !labels.includes(l)).sort()
  }, [plays, labels])

  const add = (l: string) => {
    const v = l.trim().slice(0, 24)
    if (v && !labels.includes(v)) setLabels([...labels, v])
    setInput('')
  }

  return (
    <PageShell
      title="Labels"
      onBack={onBack}
      onSave={() => {
        onApply((d) => void (d.labels = labels))
        onBack()
      }}
    >
      <div className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {labels.map((l) => (
            <button key={l} onClick={() => setLabels(labels.filter((x) => x !== l))} className="rounded-full bg-orange-600 px-3 py-1 text-xs font-medium text-white">
              {l} ✕
            </button>
          ))}
        </div>
        <input
          autoFocus
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add(input)}
          maxLength={24}
          placeholder="Type a label…"
          className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 outline-none placeholder:text-zinc-600 focus:border-orange-500"
        />
        <div className="flex flex-wrap gap-1.5">
          {input.trim() && !labels.includes(input.trim()) && (
            <button onClick={() => add(input)} className="rounded-full border border-dashed border-orange-500 px-3 py-1 text-xs font-medium text-orange-400">
              + {input.trim()}
            </button>
          )}
          {suggestions
            .filter((s) => s.toLowerCase().includes(input.trim().toLowerCase()))
            .slice(0, 8)
            .map((s) => (
              <button key={s} onClick={() => add(s)} className="rounded-full bg-zinc-800 px-3 py-1 text-xs text-zinc-300 hover:bg-zinc-700">
                {s}
              </button>
            ))}
        </div>
      </div>
    </PageShell>
  )
}
