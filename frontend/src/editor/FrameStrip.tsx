import { useState } from 'react'
import { useEditor } from '../store/editor'
import { advanceFrame, bareFrame, cloneFrameStart } from '../model/playdoc'
import CourtSVG from '../components/CourtSVG'
import FrameScene from '../components/FrameScene'

export default function FrameStrip() {
  const play = useEditor((s) => s.play)
  const frameIndex = useEditor((s) => s.frameIndex)
  const setFrameIndex = useEditor((s) => s.setFrameIndex)
  const mutate = useEditor((s) => s.mutate)
  const [menuFor, setMenuFor] = useState<number | null>(null)

  if (!play) return null
  const doc = play.doc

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

          {menuFor === i && (
            <div className="absolute left-full top-0 z-30 ml-2 w-44 rounded-xl border border-zinc-700 bg-zinc-900 p-1 shadow-2xl">
              <MenuItem label="Advance frame" hint="players end up" onClick={() => addFrame('advance', i)} />
              <MenuItem label="Clone frame" hint="same start" onClick={() => addFrame('clone', i)} />
              <MenuItem label="New empty frame" hint="bare court" onClick={() => addFrame('empty', i)} />
              {doc.frames.length > 1 && (
                <>
                  <div className="my-1 h-px bg-zinc-800" />
                  <MenuItem label="Delete frame" danger onClick={() => deleteFrame(i)} />
                </>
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
