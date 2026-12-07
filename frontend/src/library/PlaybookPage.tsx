import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { nanoid } from 'nanoid'
import { db } from '../db'
import type { PlaybookEntry, PlaybookRecord, PlayRecord } from '../model/types'
import CourtSVG from '../components/CourtSVG'
import FrameScene from '../components/FrameScene'
import ExportDialog from '../export/ExportDialog'
import ThemePanel, { BACKDROPS, DEFAULT_THEME } from './ThemePanel'
import ShareDialog from './ShareDialog'
import AccountDialog from './AccountDialog'
import type { PlaybookTheme } from '../model/types'
function sectionEnd(entries: PlaybookEntry[], sectionIdx: number): number {
  let i = sectionIdx + 1
  while (i < entries.length && entries[i].kind === 'play') i++
  return i
}

export default function PlaybookPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const playbook = useLiveQuery(() => db.playbooks.get(id!), [id])
  const plays = useLiveQuery(() => db.plays.toArray(), [])
  const [addOpen, setAddOpen] = useState<{ sectionId: string | null } | null>(null)
  const [exportOpen, setExportOpen] = useState(false)
  const [themeOpen, setThemeOpen] = useState(false)
  const [themeDraft, setThemeDraft] = useState<PlaybookTheme | null>(null)
  const [shareOpen, setShareOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)
  const [viewer, setViewer] = useState<string | null>(null)
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [drag, setDrag] = useState<string | null>(null)
  const [dropAt, setDropAt] = useState<{ id: string; pos: 'before' | 'after' } | null>(null)

  const playMap = useMemo(() => new Map((plays ?? []).map((p) => [p.id, p])), [plays])

  if (playbook === undefined || plays === undefined)
    return <div className="flex h-full items-center justify-center text-zinc-500">Loading…</div>
  if (!playbook)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4">
        <p className="text-zinc-400">Playbook not found.</p>
        <button onClick={() => navigate('/')} className="rounded-xl bg-orange-600 px-4 py-2 font-medium">
          Back to library
        </button>
      </div>
    )

  const update = (fn: (draft: PlaybookRecord) => void) => {
    const draft = structuredClone(playbook)
    fn(draft)
    draft.updatedAt = Date.now()
    void db.playbooks.put(draft)
  }

  const playIdsInBook = new Set(
    playbook.entries.filter((e) => e.kind === 'play').map((e) => (e as { playId: string }).playId),
  )

  const addPlays = (ids: string[], sectionId: string | null) => {
    update((d) => {
      const newEntries: PlaybookEntry[] = ids.map((playId) => ({ id: nanoid(8), kind: 'play', playId }))
      if (sectionId) {
        const si = d.entries.findIndex((e) => e.id === sectionId)
        if (si >= 0) {
          d.entries.splice(sectionEnd(d.entries, si), 0, ...newEntries)
          return
        }
      }
      d.entries.push(...newEntries)
    })
    setAddOpen(null)
  }

  const removeEntry = (entryId: string) => {
    update((d) => {
      const i = d.entries.findIndex((e) => e.id === entryId)
      if (i < 0) return
      if (d.entries[i].kind === 'section') d.entries.splice(i, sectionEnd(d.entries, i) - i)
      else d.entries.splice(i, 1)
    })
    setMenuFor(null)
  }

  const addSection = () => {
    const entry: PlaybookEntry = { id: nanoid(8), kind: 'section', title: 'New section' }
    update((d) => void d.entries.push(entry))
    setRenaming(entry.id)
  }

  // ---------- drag ordering ----------

  const findDrop = (e: React.PointerEvent): { id: string; pos: 'before' | 'after' } | null => {
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-entry-id]')
    if (!el) return null
    const rect = el.getBoundingClientRect()
    return {
      id: el.dataset.entryId!,
      pos: e.clientY < rect.top + rect.height / 2 ? 'before' : 'after',
    }
  }

  const onDragEnd = () => {
    if (!drag || !dropAt || drag === dropAt.id) {
      setDrag(null)
      setDropAt(null)
      return
    }
    update((d) => {
      const fromIdx = d.entries.findIndex((e) => e.id === drag)
      if (fromIdx < 0) return
      const moving =
        d.entries[fromIdx].kind === 'section'
          ? d.entries.splice(fromIdx, sectionEnd(d.entries, fromIdx) - fromIdx)
          : d.entries.splice(fromIdx, 1)
      let toIdx = d.entries.findIndex((e) => e.id === dropAt.id)
      if (toIdx < 0) {
        d.entries.push(...moving)
        return
      }
      // dropping after a section header drops into its top; after a play drops below it
      if (dropAt.pos === 'after') toIdx += 1
      // a section block must not land inside another section's play run unless moving plays
      d.entries.splice(toIdx, 0, ...moving)
    })
    setDrag(null)
    setDropAt(null)
  }

  const viewerPlay = viewer ? playMap.get(viewer) : null
  const activeTheme = themeDraft ?? playbook.theme ?? DEFAULT_THEME
  const backdropCss = BACKDROPS[activeTheme.backdrop]?.css || undefined

  return (
    <div
      className="h-full overflow-y-auto"
      style={
        {
          background: backdropCss,
          '--color-court': activeTheme.courtSurface,
          '--color-court-paint': activeTheme.courtPaint,
        } as React.CSSProperties
      }
      onClick={() => setMenuFor(null)}
      onPointerMove={(e) => drag && setDropAt(findDrop(e))}
      onPointerUp={onDragEnd}
    >
      <div className="mx-auto max-w-3xl px-4 py-6">
        {activeTheme.logo && (
          <img src={activeTheme.logo} alt="Team logo" className="mx-auto mb-2 max-h-20 object-contain" />
        )}
        <header className="mb-4 flex items-center gap-3">
          <button
            onClick={() => navigate('/')}
            className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
            title="Back to library"
          >
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M15 19l-7-7 7-7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <div className="flex-1" />
          <button
            onClick={() => {
              setThemeDraft(playbook.theme ?? DEFAULT_THEME)
              setThemeOpen(true)
            }}
            className="rounded-xl border border-zinc-700 px-3 py-1.5 text-sm font-medium text-zinc-300 transition-colors hover:bg-zinc-800"
          >
            Theme
          </button>
          <button
            onClick={() => setExportOpen(true)}
            className="rounded-xl border border-zinc-700 px-3 py-1.5 text-sm font-medium text-zinc-300 transition-colors hover:bg-zinc-800"
          >
            Export
          </button>
          <button
            onClick={addSection}
            className="rounded-xl border border-zinc-700 px-3 py-1.5 text-sm font-medium text-zinc-300 transition-colors hover:bg-zinc-800"
          >
            New Section
          </button>
          <button
            onClick={() => setAddOpen({ sectionId: null })}
            className="rounded-xl border border-zinc-700 px-3 py-1.5 text-sm font-medium text-zinc-300 transition-colors hover:bg-zinc-800"
          >
            Add Plays
          </button>
          <button
            onClick={() => setShareOpen(true)}
            className="rounded-xl bg-orange-600 px-4 py-1.5 text-sm font-semibold text-white transition-colors hover:bg-orange-500"
          >
            Share
          </button>
        </header>

        <input
          value={playbook.title}
          onChange={(e) => update((d) => void (d.title = e.target.value))}
          placeholder="Untitled playbook"
          className="w-full bg-transparent text-3xl font-bold tracking-tight outline-none placeholder:text-zinc-600"
        />
        <textarea
          value={playbook.description}
          onChange={(e) => update((d) => void (d.description = e.target.value))}
          placeholder="Your introduction for the team: philosophy, terminology, what to learn first…"
          rows={2}
          className="mt-2 w-full resize-none bg-transparent text-sm text-zinc-400 outline-none placeholder:text-zinc-600"
        />

        {playbook.entries.length === 0 ? (
          <button
            onClick={() => setAddOpen({ sectionId: null })}
            className="mt-6 flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-zinc-700 py-12 text-zinc-500 transition-colors hover:border-orange-500 hover:text-orange-400"
          >
            <span className="text-lg font-medium">This playbook is empty</span>
            <span className="text-sm">Add plays from your library</span>
          </button>
        ) : (
          <div className="mt-6 space-y-1.5">
            {playbook.entries.map((entry) => {
              const dropping = dropAt?.id === entry.id
              const dropCls = dropping
                ? dropAt!.pos === 'before'
                  ? 'border-t-2 border-t-orange-500'
                  : 'border-b-2 border-b-orange-500'
                : ''

              if (entry.kind === 'section') {
                return (
                  <div
                    key={entry.id}
                    data-entry-id={entry.id}
                    className={`relative mt-5 flex items-center gap-2 border-b border-zinc-800 pb-1.5 ${dropCls} ${
                      drag === entry.id ? 'opacity-40' : ''
                    }`}
                  >
                    {renaming === entry.id ? (
                      <input
                        autoFocus
                        defaultValue={entry.title}
                        onBlur={(e) => {
                          const v = e.target.value.trim() || 'Untitled section'
                          update((d) => {
                            const s = d.entries.find((x) => x.id === entry.id)
                            if (s && s.kind === 'section') s.title = v
                          })
                          setRenaming(null)
                        }}
                        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                        className="flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 text-lg font-semibold outline-none focus:border-orange-500"
                      />
                    ) : (
                      <h2
                        onDoubleClick={() => setRenaming(entry.id)}
                        className="flex-1 text-lg font-semibold text-zinc-100"
                      >
                        {entry.title}
                      </h2>
                    )}
                    <EntryMenu
                      open={menuFor === entry.id}
                      onToggle={() => setMenuFor(menuFor === entry.id ? null : entry.id)}
                      items={[
                        { label: 'Add plays to section', onClick: () => setAddOpen({ sectionId: entry.id }) },
                        { label: 'Rename section', onClick: () => setRenaming(entry.id) },
                        { label: 'Remove section', danger: true, onClick: () => removeEntry(entry.id) },
                      ]}
                    />
                    <DragGrip onPointerDown={() => setDrag(entry.id)} />
                  </div>
                )
              }

              const play = playMap.get(entry.playId)
              return (
                <div
                  key={entry.id}
                  data-entry-id={entry.id}
                  className={`relative flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900 p-2 transition-colors hover:border-zinc-600 ${dropCls} ${
                    drag === entry.id ? 'opacity-40' : ''
                  }`}
                >
                  {play ? (
                    <>
                      <button
                        onClick={() => setViewer(play.id)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <div className="w-20 shrink-0 overflow-hidden rounded-lg border border-zinc-800">
                          <CourtSVG league={play.doc.league} courtType={play.doc.courtType} className="pointer-events-none w-full">
                            <FrameScene doc={play.doc} frame={play.doc.frames[0]} />
                          </CourtSVG>
                        </div>
                        <div className="min-w-0">
                          <h3 className="truncate font-semibold">{play.name || 'Untitled play'}</h3>
                          <p className="text-xs text-zinc-500">
                            {play.doc.frames.length} frame{play.doc.frames.length === 1 ? '' : 's'}
                          </p>
                        </div>
                      </button>
                      <EntryMenu
                        open={menuFor === entry.id}
                        onToggle={() => setMenuFor(menuFor === entry.id ? null : entry.id)}
                        items={[
                          { label: 'View play', onClick: () => setViewer(play.id) },
                          { label: 'Edit play', onClick: () => navigate(`/play/${play.id}`) },
                          { label: 'Remove play', danger: true, onClick: () => removeEntry(entry.id) },
                        ]}
                      />
                    </>
                  ) : (
                    <>
                      <p className="flex-1 px-2 text-sm text-zinc-500">This play was deleted from the library.</p>
                      <button onClick={() => removeEntry(entry.id)} className="rounded-lg px-2 py-1 text-xs text-red-400 hover:bg-red-500/10">
                        Remove
                      </button>
                    </>
                  )}
                  <DragGrip onPointerDown={() => setDrag(entry.id)} />
                </div>
              )
            })}
          </div>
        )}
      </div>

      {addOpen && (
        <AddPlaysDialog
          plays={(plays ?? []).filter((p) => !playIdsInBook.has(p.id))}
          onAdd={(ids) => addPlays(ids, addOpen.sectionId)}
          onClose={() => setAddOpen(null)}
        />
      )}

      {viewerPlay && <PlayViewer play={viewerPlay} onClose={() => setViewer(null)} onEdit={() => navigate(`/play/${viewerPlay.id}`)} />}

      {exportOpen && (
        <ExportDialog plays={[]} playbook={playbook} playMap={playMap} onClose={() => setExportOpen(false)} />
      )}

      {themeOpen && themeDraft && (
        <ThemePanel
          theme={themeDraft}
          onChange={setThemeDraft}
          onSave={() => {
            update((d) => void (d.theme = themeDraft))
            setThemeOpen(false)
            setThemeDraft(null)
          }}
          onReset={() => setThemeDraft(playbook.theme ?? DEFAULT_THEME)}
          onClose={() => {
            setThemeOpen(false)
            setThemeDraft(null)
          }}
        />
      )}

      {shareOpen && (
        <ShareDialog
          targetType="playbook"
          targetId={playbook.id}
          name={playbook.title}
          onNeedAccount={() => {
            setShareOpen(false)
            setAccountOpen(true)
          }}
          onClose={() => setShareOpen(false)}
        />
      )}

      {accountOpen && <AccountDialog onClose={() => setAccountOpen(false)} />}
    </div>
  )
}

function DragGrip({ onPointerDown }: { onPointerDown: () => void }) {
  return (
    <button
      onPointerDown={(e) => {
        e.preventDefault()
        onPointerDown()
      }}
      className="cursor-grab touch-none rounded p-1 text-zinc-600 hover:text-zinc-300 active:cursor-grabbing"
      title="Drag to reorder"
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
        <circle cx="9" cy="6" r="1.5" /><circle cx="15" cy="6" r="1.5" />
        <circle cx="9" cy="12" r="1.5" /><circle cx="15" cy="12" r="1.5" />
        <circle cx="9" cy="18" r="1.5" /><circle cx="15" cy="18" r="1.5" />
      </svg>
    </button>
  )
}

function EntryMenu({
  open,
  onToggle,
  items,
}: {
  open: boolean
  onToggle: () => void
  items: { label: string; danger?: boolean; onClick: () => void }[]
}) {
  return (
    <div className="relative">
      <button
        onClick={(e) => {
          e.stopPropagation()
          onToggle()
        }}
        className="rounded-lg p-1.5 text-zinc-500 transition-colors hover:bg-zinc-800 hover:text-zinc-200"
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
          <circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" />
        </svg>
      </button>
      {open && (
        <div className="absolute right-0 top-8 z-30 w-44 rounded-xl border border-zinc-700 bg-zinc-900 p-1 shadow-2xl" onClick={(e) => e.stopPropagation()}>
          {items.map((it) => (
            <button
              key={it.label}
              onClick={it.onClick}
              className={`w-full rounded-lg px-3 py-1.5 text-left text-sm transition-colors hover:bg-zinc-800 ${
                it.danger ? 'text-red-400' : 'text-zinc-200'
              }`}
            >
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function AddPlaysDialog({
  plays,
  onAdd,
  onClose,
}: {
  plays: PlayRecord[]
  onAdd: (ids: string[]) => void
  onClose: () => void
}) {
  const [search, setSearch] = useState('')
  const [label, setLabel] = useState<string | null>(null)
  const [ticked, setTicked] = useState<Set<string>>(new Set())

  const labels = useMemo(() => [...new Set(plays.flatMap((p) => p.labels))].sort(), [plays])
  const filtered = plays.filter(
    (p) =>
      (!label || p.labels.includes(label)) &&
      (!search.trim() || p.name.toLowerCase().includes(search.trim().toLowerCase())),
  )

  const toggle = (id: string) =>
    setTicked((cur) => {
      const next = new Set(cur)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="flex max-h-[80vh] w-full max-w-lg flex-col rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="border-b border-zinc-800 p-4">
          <h2 className="mb-3 text-lg font-semibold">Select plays to add</h2>
          <input
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name…"
            className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none placeholder:text-zinc-600 focus:border-orange-500"
          />
          {labels.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {labels.map((l) => (
                <button
                  key={l}
                  onClick={() => setLabel(label === l ? null : l)}
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium transition-colors ${
                    label === l ? 'bg-orange-600 text-white' : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {filtered.length === 0 && <p className="p-6 text-center text-sm text-zinc-500">No plays to add.</p>}
          {filtered.map((p) => (
            <label key={p.id} className="flex cursor-pointer items-center gap-3 rounded-xl p-2 transition-colors hover:bg-zinc-800/60">
              <input
                type="checkbox"
                checked={ticked.has(p.id)}
                onChange={() => toggle(p.id)}
                className="h-4 w-4 accent-orange-500"
              />
              <div className="w-16 shrink-0 overflow-hidden rounded-lg border border-zinc-800">
                <CourtSVG league={p.doc.league} courtType={p.doc.courtType} className="pointer-events-none w-full">
                  <FrameScene doc={p.doc} frame={p.doc.frames[0]} />
                </CourtSVG>
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{p.name || 'Untitled play'}</p>
                <div className="mt-0.5 flex flex-wrap gap-1">
                  {p.labels.map((l) => (
                    <span key={l} className="rounded-full bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-400">{l}</span>
                  ))}
                </div>
              </div>
            </label>
          ))}
        </div>

        <div className="flex justify-between border-t border-zinc-800 p-3">
          <button onClick={onClose} className="rounded-xl px-4 py-2 text-sm font-medium text-zinc-400 hover:bg-zinc-800">
            Cancel
          </button>
          <button
            onClick={() => onAdd([...ticked])}
            disabled={ticked.size === 0}
            className="rounded-xl bg-orange-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-orange-500 disabled:opacity-40"
          >
            Add {ticked.size} play{ticked.size === 1 ? '' : 's'}
          </button>
        </div>
      </div>
    </div>
  )
}

export function PlayViewer({
  play,
  onClose,
  onEdit,
}: {
  play: PlayRecord
  onClose: () => void
  onEdit?: () => void
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-zinc-800 p-4">
          <h2 className="min-w-0 flex-1 truncate text-lg font-semibold">{play.name || 'Untitled play'}</h2>
          {onEdit && (
            <button onClick={onEdit} className="rounded-xl border border-zinc-700 px-3 py-1.5 text-sm font-medium text-zinc-300 hover:bg-zinc-800">
              Edit play
            </button>
          )}
          <button onClick={onClose} className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {play.description && <p className="mb-4 whitespace-pre-wrap text-sm text-zinc-400">{play.description}</p>}
          <div className="space-y-5">
            {play.doc.frames.map((f, i) => (
              <div key={f.id}>
                <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-zinc-500">Frame {i + 1}</p>
                <div className="overflow-hidden rounded-xl border border-zinc-800">
                  <CourtSVG league={play.doc.league} courtType={play.doc.courtType} className="pointer-events-none w-full">
                    <FrameScene doc={play.doc} frame={f} />
                  </CourtSVG>
                </div>
                {f.instructions && <p className="mt-1.5 whitespace-pre-wrap text-sm text-zinc-300">{f.instructions}</p>}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
