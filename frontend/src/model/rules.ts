/** Basketball rules engine: simulates a frame's timeline, decides which
 *  actions run, why actions are skipped, and what the end state is.
 *  Pure module — no UI dependencies. */

import type { Action, BallState, Frame, PlayDocument, Point } from './types'

function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

export type ActionStatus =
  | { kind: 'runs' }
  | { kind: 'option' }
  | { kind: 'skipped'; reason: string }

export interface FrameSimulation {
  /** Status per action id. */
  statuses: Record<string, ActionStatus>
  /** Player positions after the frame has run. */
  endPositions: Record<string, Point>
  /** Ball state after the frame has run. */
  endBall: BallState
}

const ARRIVE_TOLERANCE = 1.0

/** Simulate a frame's timeline in order and classify every action. */
export function simulateFrame(frame: Frame): FrameSimulation {
  const positions: Record<string, Point> = structuredClone(frame.positions)
  let ball: BallState = structuredClone(frame.ball)
  const statuses: Record<string, ActionStatus> = {}

  const byId = new Map(frame.actions.map((a) => [a.id, a]))

  for (const group of frame.timeline) {
    // Evaluate all actions in a group against the state at the group start,
    // then apply the effects of the ones that run.
    const toApply: Action[] = []

    for (const id of group) {
      const a = byId.get(id)
      if (!a) continue

      if (a.isOption) {
        statuses[a.id] = { kind: 'option' }
        continue
      }

      const holder = ball.holder
      const holds = a.from !== null && a.from === holder

      let status: ActionStatus = { kind: 'runs' }
      switch (a.kind) {
        case 'move':
          if (holds)
            status = {
              kind: 'skipped',
              reason: "This player holds the ball, but the action isn't a dribble.",
            }
          break
        case 'screen':
          if (holds)
            status = {
              kind: 'skipped',
              reason: "The ball handler can't set a screen. Pass first, or use a dribble.",
            }
          break
        case 'dribble':
          if (!holds)
            status = {
              kind: 'skipped',
              reason: "This player doesn't have the ball, so they can't dribble. A move would run.",
            }
          break
        case 'pass': {
          if (!holds) {
            status = {
              kind: 'skipped',
              reason: "This player doesn't have the ball at this point, so they can't pass.",
            }
          } else if (a.to) {
            // receiver must be near the pass target when the pass fires
            const end = a.path[a.path.length - 1]
            const receiverPos = positions[a.to]
            if (receiverPos && dist(receiverPos, end) > ARRIVE_TOLERANCE) {
              status = {
                kind: 'skipped',
                reason:
                  'The receiver is not at the pass target when it fires. Move the pass after their cut, or before they leave.',
              }
            }
          }
          break
        }
        case 'shoot':
          if (!holds)
            status = {
              kind: 'skipped',
              reason: "This player doesn't have the ball, so they can't shoot.",
            }
          break
        case 'handoff': {
          if (a.from && ball.holder !== a.from && a.to && ball.holder !== a.to) {
            status = {
              kind: 'skipped',
              reason: 'Neither player has the ball at this point, so there is nothing to hand off.',
            }
          }
          break
        }
      }

      statuses[a.id] = status
      if (status.kind === 'runs') toApply.push(a)
    }

    for (const a of toApply) {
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
          // ball goes to whichever of the two doesn't hold it
          const other = ball.holder === a.from ? a.to : a.from
          if (other) ball = { holder: other, pos: null }
          break
        }
        case 'shoot':
          break
      }
    }
  }

  return { statuses, endPositions: positions, endBall: ball }
}

// ---------- frame continuity ----------

export interface ContinuityIssue {
  /** Issue sits between frames[index] and frames[index + 1]. */
  index: number
  /** Players whose start in the next frame differs from where they ended. */
  players: string[]
}

const JUMP_TOLERANCE = 0.35

/** Players that jump between consecutive frames (excluding accepted jumps). */
export function continuityIssues(doc: PlayDocument): ContinuityIssue[] {
  const issues: ContinuityIssue[] = []
  for (let i = 0; i < doc.frames.length - 1; i++) {
    const sim = simulateFrame(doc.frames[i])
    const next = doc.frames[i + 1]
    const accepted = new Set(next.acceptedJumps ?? [])
    const players: string[] = []
    for (const [id, endPos] of Object.entries(sim.endPositions)) {
      const startPos = next.positions[id]
      if (!startPos) continue
      if (accepted.has(id)) continue
      if (dist(endPos, startPos) > JUMP_TOLERANCE) players.push(id)
    }
    if (players.length > 0) issues.push({ index: i, players })
  }
  return issues
}

/** Align the start of frames[index + 1] with the end of frames[index]. */
export function lineUpWithPrevious(doc: PlayDocument, index: number): void {
  const sim = simulateFrame(doc.frames[index])
  const next = doc.frames[index + 1]
  for (const [id, endPos] of Object.entries(sim.endPositions)) {
    if (next.positions[id]) next.positions[id] = { ...endPos }
  }
  next.ball = structuredClone(sim.endBall)
  next.acceptedJumps = []
}

/** Mark the current jumps between frames[index] and frames[index + 1] as intentional. */
export function acceptJumps(doc: PlayDocument, index: number, players: string[]): void {
  const next = doc.frames[index + 1]
  const set = new Set(next.acceptedJumps ?? [])
  for (const p of players) set.add(p)
  next.acceptedJumps = [...set]
}
