import { useRef, useState } from 'react'
import { useEditor } from '../store/editor'
import { simulateFrame } from '../model/rules'

/** Remove an action id from the timeline, dropping empty groups. */
function timelineWithout(timeline: string[][], id: string): string[][] {
  return timeline.map((g) => g.filter((x) => x !== id)).filter((g) => g.length > 0)
}

interface DropTarget {
  groupIndex: number
  rowId?: string
  pos: 'before' | 'after' | 'merge'
}

export default function TimelinePanel({ onPlay }: { onPlay: () => void }) {
  const play = useEditor((s) => s.play)
  const frameIndex = useEditor((s) => s.frameIndex)
  const selection = useEditor((s) => s.selection)
  const { mutate, setSelection } = useEditor()

  const [drag, setDrag] = useState<{ type: 'row' | 'group'; id: string; groupIndex: number } | null>(null)
  const [dropTarget, setDropTarget] = useState<DropTarget | null>(null)
  const listRef = useRef<HTMLDivElement>(null)

  if (!play) return null
  const frame = play.doc.frames[frameIndex]
  const sim = simulateFrame(frame)
  const players = new Map(play.doc.players.map((p) => [p.id, p]))

  const actionName = (id: string): string => {
    const a = frame.actions.find((x) => x.id === id)
    if (!a) return '?'
    const who = a.from ? (players.get(a.from)?.label ?? '?') : '—'
    return `${who} ${a.kind}`
  }

  const findTarget = (e: React.PointerEvent): DropTarget | null => {
    const el = document.elementFromPoint(e.clientX, e.clientY)
    if (!el) return null
    const rowEl = el.closest<HTMLElement>('[data-row-id]')
    if (rowEl) {
      const rect = rowEl.getBoundingClientRect()
      const rel = (e.clientY - rect.top) / rect.height
      const groupIndex = Number(rowEl.dataset.groupIndex)
      const rowId = rowEl.dataset.rowId!
      if (drag?.type === 'group') {
        return { groupIndex, pos: rel < 0.5 ? 'before' : 'after' }
      }
      if (rel < 0.28) return { groupIndex, rowId, pos: 'before' }
      if (rel > 0.72) return { groupIndex, rowId, pos: 'after' }
      return { groupIndex, rowId, pos: 'merge' }
    }
    return null
  }

  const onDragMove = (e: React.PointerEvent) => {
    if (!drag) return
    setDropTarget(findTarget(e))
  }

  const onDragEnd = () => {
    if (!drag || !dropTarget) {
      setDrag(null)
      setDropTarget(null)
      return
    }
    const { type, id } = drag
    const target = dropTarget
    mutate((d) => {
      const f = d.doc.frames[frameIndex]
      if (type === 'row') {
        if (target.pos === 'merge' && target.rowId && target.rowId !== id) {
          const without = timelineWithout(f.timeline, id)
          const gi = without.findIndex((g) => g.includes(target.rowId!))
          if (gi >= 0) without[gi].push(id)
          else without.push([id])
          f.timeline = without
        } else {
          const without = timelineWithout(f.timeline, id)
          let gi = target.rowId
            ? without.findIndex((g) => g.includes(target.rowId!))
            : Math.min(target.groupIndex, without.length)
          if (gi < 0) gi = without.length
          const insertAt = target.pos === 'after' ? gi + 1 : gi
          without.splice(insertAt, 0, [id])
          f.timeline = without
        }
      } else {
        // moving a whole group
        const fromIdx = drag.groupIndex
        const group = f.timeline[fromIdx]
        if (!group) return
        const rest = f.timeline.filter((_, i) => i !== fromIdx)
        let toIdx = target.groupIndex
        if (toIdx > fromIdx) toIdx -= 1
        if (target.pos === 'after') toIdx += 1
        rest.splice(Math.max(0, Math.min(toIdx, rest.length)), 0, group)
        f.timeline = rest
      }
    })
    setDrag(null)
    setDropTarget(null)
  }

  return (
    <aside
      className="flex w-72 flex-col border-l border-zinc-800 bg-zinc-900/60"
      onPointerMove={onDragMove}
      onPointerUp={onDragEnd}
    >
      <div className="flex items-center justify-between border-b border-zinc-800 p-3">
        <h3 className="text-sm font-semibold text-zinc-300">Timeline — frame {frameIndex + 1}</h3>
        <button
          onClick={onPlay}
          title="Play the animation"
          className="flex items-center gap-1.5 rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-orange-500"
        >
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor">
            <path d="M7 4.5v15l13-7.5z" />
          </svg>
          Play
        </button>
      </div>

      <div ref={listRef} className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2">
        {frame.timeline.length === 0 && (
          <p className="p-3 text-center text-xs text-zinc-500">
            No actions in this frame yet. Draw one on the court.
          </p>
        )}

        {frame.timeline.map((group, gi) => {
          const isGroup = group.length > 1
          const groupDrop =
            dropTarget && dropTarget.groupIndex === gi && (drag?.type === 'group' || !dropTarget.rowId)

          return (
            <div
              key={gi}
              className={`rounded-xl ${isGroup ? 'border border-zinc-700 bg-zinc-800/40 p-1.5' : ''} ${
                groupDrop && dropTarget!.pos === 'before' ? 'border-t-2 border-t-orange-500' : ''
              } ${groupDrop && dropTarget!.pos === 'after' ? 'border-b-2 border-b-orange-500' : ''}`}
            >
              {isGroup && (
                <div className="mb-1 flex items-center justify-between px-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                    At the same time
                  </span>
                  <DragHandle
                    onPointerDown={(e) => {
                      e.preventDefault()
                      setDrag({ type: 'group', id: `g${gi}`, groupIndex: gi })
                    }}
                  />
                </div>
              )}
              <div className="space-y-1">
                {group.map((id) => {
                  const a = frame.actions.find((x) => x.id === id)
                  if (!a) return null
                  const status = sim.statuses[id]
                  const selected = selection?.type === 'action' && selection.id === id
                  const rowDrop = dropTarget?.rowId === id ? dropTarget : null
                  const dragging = drag?.type === 'row' && drag.id === id

                  return (
                    <div
                      key={id}
                      data-row-id={id}
                      data-group-index={gi}
                      onClick={() => setSelection({ type: 'action', id })}
                      className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-sm transition-colors ${
                        dragging
                          ? 'opacity-40'
                          : selected
                            ? 'border-sky-500 bg-sky-500/10'
                            : 'border-transparent bg-zinc-800/70 hover:bg-zinc-800'
                      } ${rowDrop?.pos === 'before' ? 'border-t-2 border-t-orange-500' : ''} ${
                        rowDrop?.pos === 'after' ? 'border-b-2 border-b-orange-500' : ''
                      } ${rowDrop?.pos === 'merge' ? 'border-orange-500 bg-orange-500/10' : ''}`}
                    >
                      <span className="flex-1 truncate capitalize text-zinc-200">{actionName(id)}</span>

                      {status?.kind === 'skipped' && (
                        <span title={status.reason} className="flex h-4.5 w-4.5 cursor-help items-center justify-center rounded-full bg-amber-500/20 text-[11px] font-bold text-amber-400">
                          !
                        </span>
                      )}

                      <button
                        title={a.isOption ? 'Shown as an option — click to run it' : 'Mark as an option'}
                        onClick={(e) => {
                          e.stopPropagation()
                          mutate((d) => {
                            const x = d.doc.frames[frameIndex].actions.find((y) => y.id === id)
                            if (x) x.isOption = !x.isOption
                          })
                        }}
                        className={`rounded p-0.5 transition-colors ${
                          a.isOption ? 'text-orange-400' : 'text-zinc-600 hover:text-zinc-300'
                        }`}
                      >
                        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                          <path d="M4 18 L4 12 Q4 8 8 8 L17 8 M17 8 l-3 -3 M17 8 l-3 3 M4 12 Q4 16 8 16 L13 16" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                      </button>

                      <DragHandle
                        onPointerDown={(e) => {
                          e.preventDefault()
                          setDrag({ type: 'row', id, groupIndex: gi })
                        }}
                      />
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>

      <p className="border-t border-zinc-800 p-2 text-center text-[10px] text-zinc-600">
        Drag rows to reorder · drop onto a row to run together
      </p>
    </aside>
  )
}

function DragHandle({ onPointerDown }: { onPointerDown: (e: React.PointerEvent) => void }) {
  return (
    <button
      onPointerDown={onPointerDown}
      className="cursor-grab touch-none rounded p-0.5 text-zinc-600 hover:text-zinc-300 active:cursor-grabbing"
      title="Drag to reorder"
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor">
        <circle cx="9" cy="6" r="1.5" />
        <circle cx="15" cy="6" r="1.5" />
        <circle cx="9" cy="12" r="1.5" />
        <circle cx="15" cy="12" r="1.5" />
        <circle cx="9" cy="18" r="1.5" />
        <circle cx="15" cy="18" r="1.5" />
      </svg>
    </button>
  )
}
