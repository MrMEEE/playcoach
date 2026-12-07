import { useState } from 'react'
import { useEditor } from '../store/editor'
import { advanceFrame, bareFrame, cloneFrameStart } from '../model/playdoc'
import { acceptJumps, continuityIssues, lineUpWithPrevious } from '../model/rules'
import CourtSVG from '../components/CourtSVG'
import FrameScene from '../components/FrameScene'

export default function FrameStrip() {
  const play = useEditor((s) => s.play)
  const frameIndex = useEditor((s) => s.frameIndex)
  const setFrameIndex = useEditor((s) => s.setFrameIndex)
  const mutate = useEditor((s) => s.mutate)
  const [menuFor, setMenuFor] = useState<number | null>(null)
  const [jumpMenuFor, setJumpMenuFor] = useState<number | null>(null)

  if (!play) return null
  const doc = play.doc
  const issues = continuityIssues(doc)
  const issueAt = (i: number) => issues.find((x) => x.index === i)
  const playerLabel = (id: string) => doc.players.find((p) => p.id === id)?.label ?? '?'

  const addFrame = (mode: 'advance' | 'clone' | 'empty', after: number) => {
    mutate((d) => {
      const frames = d.doc.frames
      const src = frames[after]
      const nf =
        mode === 'advance'
          ? advanceFrame(src)
          : mode === 'clone'
            ? cloneFrameStart(src)
            : bareFrame(d.doc)
      frames.splice(after + 1, 0, nf)
    })
    setFrameIndex(after + 1)
    setMenuFor(null)
  }

  const deleteFrame = (i: number) => {
    if (doc.frames.length <= 1) return
    mutate((d) => {
      d.doc.frames.splice(i, 1)
    })
    setFrameIndex(Math.max(0, i - 1))
    setMenuFor(null)
  }

  return (
    <div className="flex h-full w-36 flex-col gap-2 overflow-y-auto border-r border-zinc-800 bg-zinc-900/60 p-2">
      {doc.frames.map((f, i) => (
        <div key={f.id} className="relative">
          <button
            onClick={() => (i === frameIndex ? setMenuFor(menuFor === i ? null : i) : setFrameIndex(i))}
            onContextMenu={(e) => {
              e.preventDefault()
              setMenuFor(menuFor === i ? null : i)
            }}
            className={`w-full overflow-hidden rounded-xl border-2 transition-colors ${
              i === frameIndex
                ? 'border-orange-500 shadow-lg shadow-orange-500/20'
                : 'border-zinc-800 hover:border-zinc-600'
            }`}
          >
            <CourtSVG league={doc.league} courtType={doc.courtType} className="pointer-events-none w-full">
              <FrameScene doc={doc} frame={f} />
            </CourtSVG>
            <div className="bg-zinc-900 py-0.5 text-center text-[10px] font-semibold text-zinc-400">
              {i + 1}
            </div>
          </button>

          {/* delete button on the selected frame */}
          {i === frameIndex && doc.frames.length > 1 && (
            <button
              title="Delete frame"
              onClick={(e) => {
                e.stopPropagation()
                deleteFrame(i)
              }}
              className="absolute right-1.5 top-1.5 z-10 flex h-6 w-6 items-center justify-center rounded-lg bg-zinc-900/85 text-zinc-400 shadow backdrop-blur transition-colors hover:bg-red-500/20 hover:text-red-400"
            >
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          )}

          {menuFor === i && (
            <div className="absolute left-full top-0 z-30 ml-2 w-44 rounded-xl border border-zinc-700 bg-zinc-900 p-1 shadow-2xl">
              <MenuItem label="Advance frame" hint="players end up" onClick={() => addFrame('advance', i)} />
              <MenuItem label="Clone frame" hint="same start" onClick={() => addFrame('clone', i)} />
              <MenuItem label="New empty frame" hint="bare court" onClick={() => addFrame('empty', i)} />
              {i > 0 && (
                <MenuItem
                  label="Line up with previous frame…"
                  onClick={() => {
                    mutate((d) => lineUpWithPrevious(d.doc, i - 1))
                    setMenuFor(null)
                  }}
                />
              )}
              {i < doc.frames.length - 1 && (
                <MenuItem
                  label="Line up with next frame…"
                  onClick={() => {
                    mutate((d) => lineUpWithPrevious(d.doc, i))
                    setMenuFor(null)
                  }}
                />
              )}
              {doc.frames.length > 1 && (
                <>
                  <div className="my-1 h-px bg-zinc-800" />
                  <MenuItem label="Delete frame" danger onClick={() => deleteFrame(i)} />
                </>
              )}
            </div>
          )}

          {/* broken-link mark between this frame and the next */}
          {issueAt(i) && (
            <div className="relative flex justify-center">
              <button
                title="Frames don't line up"
                onClick={(e) => {
                  e.stopPropagation()
                  setJumpMenuFor(jumpMenuFor === i ? null : i)
                }}
                className="z-10 -my-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-amber-500 text-amber-950 shadow-lg"
              >
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.4">
                  <path d="M9 12 h-2 a4 4 0 0 1 0 -8 h2 M15 12 h2 a4 4 0 0 0 0 -8 h-2 M5 20 L19 4" strokeLinecap="round" />
                </svg>
              </button>
              {jumpMenuFor === i && (
                <div className="absolute left-full top-0 z-30 ml-2 w-52 rounded-xl border border-zinc-700 bg-zinc-900 p-2 shadow-2xl">
                  <p className="px-1 pb-1 text-xs font-semibold text-zinc-200">Frames don't line up</p>
                  <p className="px-1 pb-2 text-[11px] text-zinc-400">
                    {issueAt(i)!
                      .players.map(playerLabel)
                      .map((l) => `Player ${l}`)
                      .join(', ')}{' '}
                    would jump between frame {i + 1} and {i + 2}.
                  </p>
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => {
                        mutate((d) => lineUpWithPrevious(d.doc, i))
                        setJumpMenuFor(null)
                      }}
                      className="flex-1 rounded-lg bg-orange-600 px-2 py-1.5 text-xs font-semibold text-white hover:bg-orange-500"
                    >
                      Update
                    </button>
                    <button
                      onClick={() => {
                        const players = issueAt(i)!.players
                        mutate((d) => acceptJumps(d.doc, i, players))
                        setJumpMenuFor(null)
                      }}
                      className="flex-1 rounded-lg bg-zinc-800 px-2 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-700"
                    >
                      Keep as is
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ))}

      <button
        title="Add frame (Shift+N)"
        onClick={() => addFrame('advance', frameIndex)}
        className="flex items-center justify-center rounded-xl border-2 border-dashed border-zinc-700 py-3 text-zinc-500 transition-colors hover:border-orange-500 hover:text-orange-500"
      >
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M12 5v14M5 12h14" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  )
}

function MenuItem({
  label,
  hint,
  danger,
  onClick,
}: {
  label: string
  hint?: string
  danger?: boolean
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      className={`flex w-full items-baseline justify-between rounded-lg px-3 py-1.5 text-left text-sm transition-colors hover:bg-zinc-800 ${
        danger ? 'text-red-400' : 'text-zinc-200'
      }`}
    >
      <span>{label}</span>
      {hint && <span className="text-[10px] text-zinc-500">{hint}</span>}
    </button>
  )
}
