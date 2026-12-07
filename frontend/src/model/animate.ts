/** Animation scheduling: turns a play document into a time-indexed schedule
 *  and computes the scene (positions, ball) at any moment. Pure module. */

import type { Action, BallState, PlayDocument, Point } from './types'
import { pathLength, resamplePath } from './playdoc'
import { simulateFrame, type ActionStatus } from './rules'

const PLAYER_SPEED = 4.5 // m/s for cuts, dribbles, screens
const BALL_SPEED = 11 // m/s for passes and shots
const MIN_ACTION_SEC = 0.45
const FRAME_GAP_SEC = 0.5

interface ScheduledAction {
  action: Action
  /** Dense path for smooth interpolation. */
  densePath: Point[]
  duration: number
}

export interface Segment {
  frameIndex: number
  groupIndex: number
  start: number
  duration: number
  actions: ScheduledAction[]
  /** Player positions at the start of this segment. */
  positions: Record<string, Point>
  /** Ball state at the start of this segment. */
  ball: BallState
}

export interface Schedule {
  segments: Segment[]
  frameStart: number[]
  total: number
  statuses: Record<string, ActionStatus>[]
}

function actionDuration(a: Action): number {
  const len = pathLength(a.path)
  const speed = a.kind === 'pass' || a.kind === 'shoot' ? BALL_SPEED : PLAYER_SPEED
  return Math.max(MIN_ACTION_SEC, len / speed)
}

export function buildSchedule(doc: PlayDocument): Schedule {
  const segments: Segment[] = []
  const frameStart: number[] = []
  const statuses: Record<string, ActionStatus>[] = []
  let t = 0

  doc.frames.forEach((frame, fi) => {
    frameStart.push(t)
    const sim = simulateFrame(frame)
    statuses.push(sim.statuses)

    let positions = structuredClone(frame.positions)
    let ball = structuredClone(frame.ball)
    const byId = new Map(frame.actions.map((a) => [a.id, a]))

    frame.timeline.forEach((group, gi) => {
      const running = group
        .map((id) => byId.get(id))
        .filter((a): a is Action => !!a && sim.statuses[a.id]?.kind === 'runs')
      if (running.length === 0) return

      const scheduled: ScheduledAction[] = running.map((a) => ({
        action: a,
        densePath: resamplePath(a.path, 0.1),
        duration: actionDuration(a),
      }))
      const duration = Math.max(...scheduled.map((s) => s.duration))

      segments.push({
        frameIndex: fi,
        groupIndex: gi,
        start: t,
        duration,
        actions: scheduled,
        positions: structuredClone(positions),
        ball: structuredClone(ball),
      })
      t += duration

      // apply effects for the next segment's start state
      for (const { action: a } of scheduled) {
        const end = a.path[a.path.length - 1]
        switch (a.kind) {
          case 'move':
          case 'dribble':
          case 'screen':
            if (a.from) positions[a.from] = { ...end }
            break
          case 'pass':
            ball = a.to ? { holder: a.to, pos: null } : { holder: null, pos: { ...end } }
            break
          case 'handoff': {
            const other = ball.holder === a.from ? a.to : a.from
            if (other) ball = { holder: other, pos: null }
            break
          }
          case 'shoot':
            break
        }
      }
    })

    // hold each frame briefly, even when it has no running actions
    t += FRAME_GAP_SEC
  })

  return { segments, frameStart, total: Math.max(t - FRAME_GAP_SEC, 0.001), statuses }
}

export interface Scene {
  positions: Record<string, Point>
  ball: BallState
  /** Ball position override while flying (pass/shoot). */
  ballFlight: Point | null
  frameIndex: number
  /** Actions currently animating (for faint path display). */
  activeActionIds: string[]
}

function pointAlong(dense: Point[], f: number): Point {
  if (dense.length === 0) return { x: 0, y: 0 }
  const idx = Math.min(dense.length - 1, Math.max(0, Math.floor(f * (dense.length - 1))))
  return dense[idx]
}

/** Scene at time t: start from the segment's start state and interpolate. */
export function sceneAt(doc: PlayDocument, schedule: Schedule, t: number): Scene {
  const { segments, frameStart } = schedule

  // which frame are we in (for the frame label)
  let frameIndex = 0
  for (let i = 0; i < frameStart.length; i++) if (t >= frameStart[i] - 1e-6) frameIndex = i

  // find the active or last-passed segment
  let active: Segment | null = null
  let lastDone: Segment | null = null
  for (const s of segments) {
    if (t >= s.start + s.duration) lastDone = s
    else if (t >= s.start) {
      active = s
      break
    } else break
  }

  const base = active ?? lastDone
  if (!base) {
    const f = doc.frames[0]
    return {
      positions: structuredClone(f.positions),
      ball: structuredClone(f.ball),
      ballFlight: null,
      frameIndex: 0,
      activeActionIds: [],
    }
  }

  const positions = structuredClone(base.positions)
  let ball = structuredClone(base.ball)
  let ballFlight: Point | null = null
  const activeActionIds: string[] = []

  const frac = active ? Math.min(1, (t - active.start) / active.duration) : 1

  for (const sa of base.actions) {
    const a = sa.action
    const f = active ? Math.min(1, (frac * active!.duration) / sa.duration) : 1
    if (active) activeActionIds.push(a.id)

    switch (a.kind) {
      case 'move':
      case 'dribble':
      case 'screen':
        if (a.from) positions[a.from] = pointAlong(sa.densePath, f)
        break
      case 'pass': {
        if (f >= 1) {
          ball = a.to ? { holder: a.to, pos: null } : { holder: null, pos: { ...a.path[a.path.length - 1] } }
        } else {
          const end = a.to && positions[a.to] ? positions[a.to] : a.path[a.path.length - 1]
          const start = a.path[0]
          ballFlight = { x: start.x + (end.x - start.x) * f, y: start.y + (end.y - start.y) * f }
          ball = { holder: null, pos: null }
        }
        break
      }
      case 'shoot': {
        if (f < 1) {
          const end = a.path[a.path.length - 1]
          const start = a.path[0]
          ballFlight = { x: start.x + (end.x - start.x) * f, y: start.y + (end.y - start.y) * f }
          ball = { holder: null, pos: null }
        } else {
          ball = { holder: null, pos: { ...a.path[a.path.length - 1] } }
        }
        break
      }
      case 'handoff': {
        if (f >= 1) {
          const other = base.ball.holder === a.from ? a.to : a.from
          if (other) ball = { holder: other, pos: null }
        }
        break
      }
    }
  }

  return { positions, ball, ballFlight, frameIndex, activeActionIds }
}

/** Nearest frame start time at or before t (for frame-by-frame stepping). */
export function frameAtTime(schedule: Schedule, t: number): number {
  let idx = 0
  for (let i = 0; i < schedule.frameStart.length; i++) if (t >= schedule.frameStart[i] - 1e-6) idx = i
  return idx
}
