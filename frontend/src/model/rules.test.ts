import { describe, expect, it } from 'vitest'
import type { Action, Frame, PlayDocument } from './types'
import { acceptJumps, continuityIssues, lineUpWithPrevious, simulateFrame } from './rules'

let n = 0
const makeAction = (partial: Partial<Action> & Pick<Action, 'kind' | 'from' | 'path'>): Action => ({
  id: `a${n++}`,
  to: null,
  isOption: false,
  ...partial,
})

const makeFrame = (partial: Partial<Frame>): Frame => ({
  id: `f${n++}`,
  positions: {},
  ball: { holder: null, pos: { x: 0, y: 0 } },
  cones: [],
  actions: [],
  timeline: [],
  instructions: '',
  ...partial,
})

const frameWith = (actions: Action[], frame: Partial<Frame>): Frame =>
  makeFrame({ ...frame, actions, timeline: actions.map((a) => [a.id]) })

describe('simulateFrame', () => {
  it('skips a move by the ball handler but runs a dribble', () => {
    const move = makeAction({ kind: 'move', from: 'p1', path: [{ x: 0, y: 0 }, { x: 5, y: 5 }] })
    const dribble = makeAction({ kind: 'dribble', from: 'p1', path: [{ x: 5, y: 5 }, { x: 8, y: 8 }] })
    const frame = frameWith([move, dribble], {
      positions: { p1: { x: 0, y: 0 } },
      ball: { holder: 'p1', pos: null },
    })
    const sim = simulateFrame(frame)
    expect(sim.statuses[move.id].kind).toBe('skipped')
    expect(sim.statuses[dribble.id].kind).toBe('runs')
    // skipped move must not displace the player; the dribble does
    expect(sim.endPositions.p1).toEqual({ x: 8, y: 8 })
  })

  it('skips a dribble without the ball', () => {
    const dribble = makeAction({ kind: 'dribble', from: 'p2', path: [{ x: 1, y: 1 }, { x: 3, y: 3 }] })
    const frame = frameWith([dribble], {
      positions: { p1: { x: 0, y: 0 }, p2: { x: 1, y: 1 } },
      ball: { holder: 'p1', pos: null },
    })
    expect(simulateFrame(frame).statuses[dribble.id].kind).toBe('skipped')
  })

  it('skips a pass that fires before the cutter arrives, runs it after the cut', () => {
    const cut = makeAction({ kind: 'move', from: 'p2', path: [{ x: 10, y: 10 }, { x: 5, y: 2 }] })
    const pass = makeAction({ kind: 'pass', from: 'p1', to: 'p2', path: [{ x: 0, y: 0 }, { x: 5, y: 2 }] })
    const base = {
      positions: { p1: { x: 0, y: 0 }, p2: { x: 10, y: 10 } },
      ball: { holder: 'p1', pos: null },
    }
    // pass before the cut: receiver not at the target yet
    const early = frameWith([pass, cut], base)
    expect(simulateFrame(early).statuses[pass.id].kind).toBe('skipped')
    // pass after the cut: receiver has arrived
    const late = frameWith([cut, pass], base)
    const sim = simulateFrame(late)
    expect(sim.statuses[pass.id].kind).toBe('runs')
    expect(sim.endBall.holder).toBe('p2')
  })

  it('treats options as options and does not run them', () => {
    const opt = makeAction({ kind: 'move', from: 'p2', path: [{ x: 1, y: 1 }, { x: 4, y: 4 }], isOption: true })
    const frame = frameWith([opt], {
      positions: { p2: { x: 1, y: 1 } },
      ball: { holder: null, pos: { x: 0, y: 0 } },
    })
    const sim = simulateFrame(frame)
    expect(sim.statuses[opt.id].kind).toBe('option')
    expect(sim.endPositions.p2).toEqual({ x: 1, y: 1 })
  })

  it('hands the ball to the other player on a handoff', () => {
    const handoff = makeAction({ kind: 'handoff', from: 'p1', to: 'p2', path: [{ x: 0, y: 0 }, { x: 1, y: 0 }] })
    const frame = frameWith([handoff], {
      positions: { p1: { x: 0, y: 0 }, p2: { x: 1, y: 0 } },
      ball: { holder: 'p1', pos: null },
    })
    expect(simulateFrame(frame).endBall.holder).toBe('p2')
  })
})

describe('continuity', () => {
  const doc = (): PlayDocument => {
    const cut = makeAction({ kind: 'move', from: 'p1', path: [{ x: 0, y: 0 }, { x: 5, y: 5 }] })
    const f1 = frameWith([cut], {
      positions: { p1: { x: 0, y: 0 } },
      ball: { holder: null, pos: { x: 2, y: 2 } },
    })
    const f2 = makeFrame({
      positions: { p1: { x: 0, y: 0 } }, // doesn't match the cut's end
      ball: { holder: null, pos: { x: 2, y: 2 } },
    })
    return {
      version: 1,
      league: 'FIBA',
      courtType: 'half',
      labelStyle: 'numbers',
      players: [{ id: 'p1', team: 'offense', label: '1' }],
      frames: [f1, f2],
    }
  }

  it('detects a player that jumps between frames', () => {
    const issues = continuityIssues(doc())
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({ index: 0, players: ['p1'] })
  })

  it('lineUpWithPrevious aligns the next frame and clears the issue', () => {
    const d = doc()
    lineUpWithPrevious(d, 0)
    expect(d.frames[1].positions.p1).toEqual({ x: 5, y: 5 })
    expect(continuityIssues(d)).toHaveLength(0)
  })

  it('acceptJumps silences the issue without moving anyone', () => {
    const d = doc()
    acceptJumps(d, 0, ['p1'])
    expect(d.frames[1].positions.p1).toEqual({ x: 0, y: 0 })
    expect(continuityIssues(d)).toHaveLength(0)
  })
})
