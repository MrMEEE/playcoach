import { useEffect, useMemo, useRef, useState } from 'react'
import type { PlayDocument } from '../model/types'
import { buildSchedule, sceneAt } from '../model/animate'
import CourtSVG from '../components/CourtSVG'
import { OFFENSE_COLOR, DEFENSE_COLOR, PLAYER_R } from '../components/FrameScene'
import { pathToSvg } from '../model/playdoc'

const SPEEDS = [0.5, 1, 2]

export default function PlaybackOverlay({
  doc,
  onClose,
}: {
  doc: PlayDocument
  onClose: () => void
}) {
  const schedule = useMemo(() => buildSchedule(doc), [doc])
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(true)
  const [speed, setSpeed] = useState(1)
  const [frameByFrame, setFrameByFrame] = useState(false)
  const raf = useRef(0)
  const last = useRef<number | null>(null)
  const stopAt = useRef<number | null>(null)

  // drive the clock
  useEffect(() => {
    if (!playing) {
      last.current = null
      return
    }
    const tick = (now: number) => {
      if (last.current === null) last.current = now
      const dt = ((now - last.current) / 1000) * speed
      last.current = now
      setTime((t) => {
        const nt = t + dt
        if (stopAt.current !== null && nt >= stopAt.current) {
          setPlaying(false)
          const s = stopAt.current
          stopAt.current = null
          return s
        }
        if (nt >= schedule.total) {
          setPlaying(false)
          return schedule.total
        }
        return nt
      })
      raf.current = requestAnimationFrame(tick)
    }
    raf.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf.current)
  }, [playing, speed, schedule.total])

  const scene = sceneAt(doc, schedule, time)
  const players = doc.players

  const togglePlay = () => {
    setPlaying((p) => {
      if (!p) {
        // restart from the beginning when finished
        setTime((t) => {
          const from = t >= schedule.total - 1e-3 ? 0 : t
          if (frameByFrame) {
            // run until the next frame start
            const next = schedule.frameStart.find((fs) => fs > from + 1e-3)
            stopAt.current = next ?? schedule.total
          }
          return from
        })
      }
      return !p
    })
  }
  const togglePlayRef = useRef(togglePlay)
  useEffect(() => {
    togglePlayRef.current = togglePlay
  })

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === ' ') {
        e.preventDefault()
        togglePlayRef.current()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const stepFrame = (dir: -1 | 1) => {
    setPlaying(false)
    const starts = schedule.frameStart
    let idx = scene.frameIndex + dir
    idx = Math.max(0, Math.min(starts.length - 1, idx))
    setTime(starts[idx])
  }

  const scrub = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPlaying(false)
    setTime(Number(e.target.value))
  }

  const cycleSpeed = () => setSpeed((s) => SPEEDS[(SPEEDS.indexOf(s) + 1) % SPEEDS.length])

  const activeActions = new Set(scene.activeActionIds)
  const frame = doc.frames[scene.frameIndex]

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-zinc-950/95 backdrop-blur">
      <div className="flex items-center justify-between px-5 py-3">
        <span className="text-sm font-medium text-zinc-400">
          Frame {scene.frameIndex + 1} / {doc.frames.length}
        </span>
        <button
          onClick={onClose}
          className="rounded-lg p-2 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
          title="Close (Esc)"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      <div className="min-h-0 flex-1 px-6">
        <CourtSVG league={doc.league} courtType={doc.courtType} className="mx-auto h-full w-full">
          {/* faint paths of currently running actions */}
          {frame.actions
            .filter((a) => activeActions.has(a.id))
            .map((a) => (
              <path
                key={a.id}
                d={pathToSvg(a.path)}
                stroke="#1f2937"
                strokeOpacity={0.35}
                strokeWidth={0.09}
                strokeDasharray={
                  a.kind === 'pass' || a.kind === 'shoot'
                    ? '0.3 0.25'
                    : a.kind === 'dribble'
                      ? '0.02 0.3'
                      : undefined
                }
                strokeLinecap="round"
                fill="none"
              />
            ))}

          {players.map((p) => {
            const pos = scene.positions[p.id]
            if (!pos) return null
            const hasBall = scene.ball.holder === p.id
            return (
              <g key={p.id} transform={`translate(${pos.x} ${pos.y})`}>
                {p.team === 'offense' ? (
                  <circle r={PLAYER_R} fill={OFFENSE_COLOR} />
                ) : (
                  <circle r={PLAYER_R} fill="#f8fafc" stroke={DEFENSE_COLOR} strokeWidth={0.1} />
                )}
                <text
                  y={0.02}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={0.55}
                  fontWeight={700}
                  fill={p.team === 'offense' ? '#fff' : DEFENSE_COLOR}
                >
                  {p.label.toUpperCase()}
                </text>
                {hasBall && (
                  <circle cx={PLAYER_R * 0.95} cy={-PLAYER_R * 0.95} r={0.26} fill="#c2540a" stroke="#7c2d12" strokeWidth={0.04} />
                )}
              </g>
            )
          })}

          {(scene.ballFlight || (scene.ball.holder === null && scene.ball.pos)) && (
            <circle
              cx={(scene.ballFlight ?? scene.ball.pos)!.x}
              cy={(scene.ballFlight ?? scene.ball.pos)!.y}
              r={0.3}
              fill="#c2540a"
              stroke="#7c2d12"
              strokeWidth={0.05}
            />
          )}
        </CourtSVG>
      </div>

      <div className="flex items-center gap-4 px-6 py-4">
        <button
          onClick={() => stepFrame(-1)}
          className="rounded-lg p-2 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
          title="Previous frame"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor"><path d="M6 5h2v14H6zM20 5v14L9 12z" /></svg>
        </button>

        <button
          onClick={togglePlay}
          className="rounded-full bg-orange-600 p-3 text-white shadow-lg shadow-orange-600/30 transition-colors hover:bg-orange-500"
          title="Play / pause (Space)"
        >
          {playing ? (
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor"><path d="M7 5h4v14H7zM13 5h4v14h-4z" /></svg>
          ) : (
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor"><path d="M7 4.5v15l13-7.5z" /></svg>
          )}
        </button>

        <button
          onClick={() => stepFrame(1)}
          className="rounded-lg p-2 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
          title="Next frame"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor"><path d="M16 5h2v14h-2zM4 5v14l11-7z" /></svg>
        </button>

        <input
          type="range"
          min={0}
          max={schedule.total}
          step={0.01}
          value={time}
          onChange={scrub}
          className="flex-1 accent-orange-500"
        />

        <button
          onClick={cycleSpeed}
          className="w-12 rounded-lg bg-zinc-800 px-2 py-1.5 text-sm font-semibold text-zinc-300 transition-colors hover:bg-zinc-700"
          title="Playback speed"
        >
          {speed}×
        </button>

        <button
          onClick={() => setFrameByFrame((v) => !v)}
          className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
            frameByFrame ? 'bg-orange-600 text-white' : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'
          }`}
          title="Stop at the start of every frame"
        >
          Frame by frame
        </button>
      </div>
    </div>
  )
}
