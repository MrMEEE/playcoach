import { nanoid } from 'nanoid'
import type {
  Action,
  BallState,
  CourtType,
  Frame,
  League,
  PlayDocument,
  PlayRecord,
  Player,
  PlayerLabelStyle,
  Point,
  Team,
} from './types'
import { POSITION_LABELS } from './types'
import { courtSize, COURT_SPECS } from './court'
import { simulateFrame } from './rules'

export interface NewPlayOptions {
  name: string
  description: string
  labels: string[]
  league: League
  courtType: CourtType
  withOffense: boolean
  withDefense: boolean
  labelStyle: PlayerLabelStyle
}

/** 1-2-2 offensive formation, normalized to a half court (x 0..1, y 0..1). */
const OFFENSE_122: Point[] = [
  { x: 0.5, y: 0.72 },  // 1 - point
  { x: 0.22, y: 0.52 }, // 2 - left wing
  { x: 0.78, y: 0.52 }, // 3 - right wing
  { x: 0.3, y: 0.18 },  // 4 - left low
  { x: 0.7, y: 0.18 },  // 5 - right low
]

function playerLabel(style: PlayerLabelStyle, i: number): string {
  if (style === 'positions') return POSITION_LABELS[i] ?? String(i + 1)
  return String(i + 1)
}

export function createPlayDocument(opts: NewPlayOptions): PlayDocument {
  const { w, l } = courtSize(opts.league, opts.courtType)
  const spec = COURT_SPECS[opts.league]
  const halfL = opts.courtType === 'half' ? l : spec.length / 2

  const players: Player[] = []
  const positions: Record<string, Point> = {}

  if (opts.withOffense) {
    OFFENSE_122.forEach((p, i) => {
      const id = nanoid(8)
      players.push({ id, team: 'offense', label: playerLabel(opts.labelStyle, i) })
      positions[id] = { x: p.x * w, y: p.y * halfL }
    })
  }
  if (opts.withDefense) {
    // Man-to-man: each defender between their mark and the basket.
    const rim = { x: w / 2, y: spec.rimFromBaseline }
    OFFENSE_122.forEach((p, i) => {
      const id = nanoid(8)
      players.push({ id, team: 'defense', label: playerLabel(opts.labelStyle, i) })
      const ox = p.x * w
      const oy = p.y * halfL
      positions[id] = {
        x: ox + (rim.x - ox) * 0.25,
        y: oy + (rim.y - oy) * 0.25,
      }
    })
  }

  const ball: BallState =
    opts.withOffense && players.length > 0
      ? { holder: players[0].id, pos: null }
      : { holder: null, pos: { x: w / 2, y: halfL * 0.6 } }

  return {
    version: 1,
    league: opts.league,
    courtType: opts.courtType,
    labelStyle: opts.labelStyle,
    players,
    frames: [emptyFrame(positions, ball)],
  }
}

export function createPlayRecord(opts: NewPlayOptions): PlayRecord {
  const now = Date.now()
  return {
    id: nanoid(12),
    name: opts.name,
    description: opts.description,
    labels: opts.labels,
    createdAt: now,
    updatedAt: now,
    doc: createPlayDocument(opts),
  }
}

export function emptyFrame(positions: Record<string, Point>, ball: BallState): Frame {
  return {
    id: nanoid(8),
    positions,
    ball,
    cones: [],
    actions: [],
    timeline: [],
    instructions: '',
  }
}

/** End-of-frame state: players moved along their actions, ball with its final
 *  holder. Respects the rules engine — skipped actions move nothing. */
export function frameEndState(frame: Frame): { positions: Record<string, Point>; ball: BallState } {
  const sim = simulateFrame(frame)
  return { positions: sim.endPositions, ball: sim.endBall }
}

/** New frame continuing from where `prev` ended. */
export function advanceFrame(prev: Frame): Frame {
  const end = frameEndState(prev)
  const f = emptyFrame(end.positions, end.ball)
  f.cones = structuredClone(prev.cones)
  return f
}

/** New frame starting where `frame` starts (pre-action state). */
export function cloneFrameStart(frame: Frame): Frame {
  return {
    ...emptyFrame(
      structuredClone(frame.positions),
      structuredClone(frame.ball),
    ),
    cones: structuredClone(frame.cones),
  }
}

/** Bare frame: no players placed, loose ball at a sensible spot. */
export function bareFrame(doc: PlayDocument): Frame {
  const { w, l } = courtSize(doc.league, doc.courtType)
  return emptyFrame({}, { holder: null, pos: { x: w / 2, y: l * 0.55 } })
}

export function addActionToTimeline(frame: Frame, action: Action): void {
  frame.actions.push(action)
  frame.timeline.push([action.id])
}

export function removeActionFromFrame(frame: Frame, actionId: string): void {
  frame.actions = frame.actions.filter((a) => a.id !== actionId)
  frame.timeline = frame.timeline
    .map((g) => g.filter((id) => id !== actionId))
    .filter((g) => g.length > 0)
}

/** Remove a player from the whole play: positions and their actions in every frame. */
export function removePlayerEverywhere(doc: PlayDocument, playerId: string): void {
  doc.players = doc.players.filter((p) => p.id !== playerId)
  for (const f of doc.frames) {
    delete f.positions[playerId]
    if (f.ball.holder === playerId) {
      const pos = f.positions[playerId]
      f.ball = { holder: null, pos: pos ? { ...pos } : { x: 1, y: 1 } }
    }
    const dead = f.actions.filter((a) => a.from === playerId || a.to === playerId)
    for (const a of dead) removeActionFromFrame(f, a.id)
  }
}

export function nextFreeLabel(doc: PlayDocument, team: Team): string {
  const used = new Set(doc.players.filter((p) => p.team === team).map((p) => p.label))
  if (doc.labelStyle === 'positions') {
    for (const pos of POSITION_LABELS) if (!used.has(pos)) return pos
  }
  for (let i = 1; i < 100; i++) if (!used.has(String(i))) return String(i)
  return '?'
}

// ---------- geometry helpers ----------

export function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

/** Nearest player (id) within `radius` of point, optionally excluding one. */
export function nearestPlayer(
  frame: Frame,
  p: Point,
  radius: number,
  excludeId?: string,
): string | null {
  let best: string | null = null
  let bestD = radius
  for (const [id, pos] of Object.entries(frame.positions)) {
    if (id === excludeId) continue
    const d = dist(pos, p)
    if (d < bestD) {
      bestD = d
      best = id
    }
  }
  return best
}

/** Ramer–Douglas–Peucker simplification for drawn paths. */
export function simplifyPath(points: Point[], tolerance = 0.12): Point[] {
  if (points.length <= 2) return points
  const sqTol = tolerance * tolerance

  const sqSegDist = (p: Point, a: Point, b: Point): number => {
    let x = a.x
    let y = a.y
    let dx = b.x - x
    let dy = b.y - y
    if (dx !== 0 || dy !== 0) {
      const t = ((p.x - x) * dx + (p.y - y) * dy) / (dx * dx + dy * dy)
      if (t > 1) {
        x = b.x
        y = b.y
      } else if (t > 0) {
        x += dx * t
        y += dy * t
      }
    }
    dx = p.x - x
    dy = p.y - y
    return dx * dx + dy * dy
  }

  const simplify = (pts: Point[], first: number, last: number, out: Point[]) => {
    let maxD = sqTol
    let index = -1
    for (let i = first + 1; i < last; i++) {
      const d = sqSegDist(pts[i], pts[first], pts[last])
      if (d > maxD) {
        index = i
        maxD = d
      }
    }
    if (index !== -1) {
      if (index - first > 1) simplify(pts, first, index, out)
      out.push(pts[index])
      if (last - index > 1) simplify(pts, index, last, out)
    }
  }

  const out: Point[] = [points[0]]
  simplify(points, 0, points.length - 1, out)
  out.push(points[points.length - 1])
  return out
}

/** Smooth polyline into an SVG path with Catmull-Rom → bezier conversion. */
export function pathToSvg(points: Point[]): string {
  if (points.length === 0) return ''
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`
  if (points.length === 2)
    return `M ${points[0].x} ${points[0].y} L ${points[1].x} ${points[1].y}`

  let d = `M ${points[0].x} ${points[0].y}`
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[Math.min(points.length - 1, i + 2)]
    const c1x = p1.x + (p2.x - p0.x) / 6
    const c1y = p1.y + (p2.y - p0.y) / 6
    const c2x = p2.x - (p3.x - p1.x) / 6
    const c2y = p2.y - (p3.y - p1.y) / 6
    d += ` C ${c1x} ${c1y} ${c2x} ${c2y} ${p2.x} ${p2.y}`
  }
  return d
}

/** Total length of a polyline. */
export function pathLength(points: Point[]): number {
  let len = 0
  for (let i = 1; i < points.length; i++) len += dist(points[i - 1], points[i])
  return len
}

/** Resample a polyline to roughly equal segments of `step` meters. */
export function resamplePath(points: Point[], step: number): Point[] {
  if (points.length < 2) return points
  const out: Point[] = [points[0]]
  let acc = 0
  for (let i = 1; i < points.length; i++) {
    let prev = points[i - 1]
    const cur = points[i]
    let segLen = dist(prev, cur)
    while (acc + segLen >= step) {
      const t = (step - acc) / segLen
      const np = { x: prev.x + (cur.x - prev.x) * t, y: prev.y + (cur.y - prev.y) * t }
      out.push(np)
      prev = np
      segLen = dist(prev, cur)
      acc = 0
    }
    acc += segLen
  }
  out.push(points[points.length - 1])
  return out
}

/** Zigzag version of a path (for dribbles), amplitude in meters. */
export function zigzagPath(points: Point[], amplitude = 0.22, wavelength = 0.55): string {
  const rs = resamplePath(points, wavelength)
  if (rs.length < 3) return pathToSvg(points)
  let d = `M ${rs[0].x} ${rs[0].y}`
  for (let i = 1; i < rs.length - 1; i++) {
    const dx = rs[i + 1].x - rs[i - 1].x
    const dy = rs[i + 1].y - rs[i - 1].y
    const len = Math.hypot(dx, dy) || 1
    const nx = -dy / len
    const ny = dx / len
    const side = i % 2 === 0 ? 1 : -1
    d += ` L ${rs[i].x + nx * amplitude * side} ${rs[i].y + ny * amplitude * side}`
  }
  d += ` L ${rs[rs.length - 1].x} ${rs[rs.length - 1].y}`
  return d
}

// ---------- court / league change ----------

/** How many things a switch to this court would remove (backcourt cleanup). */
export function countCourtRemovals(
  doc: PlayDocument,
  league: League,
  courtType: CourtType,
): number {
  if (courtType === 'full' || doc.courtType === 'half') return 0
  const old = courtSize(doc.league, doc.courtType)
  const next = courtSize(league, courtType)
  const sx = next.w / old.w
  const sy = (next.l * 2) / old.l // scale as if full court, then cut
  let count = 0
  for (const f of doc.frames) {
    for (const pos of Object.values(f.positions)) if (pos.y * sy > next.l) count++
    for (const c of f.cones) if (c.y * sy > next.l) count++
    for (const a of f.actions) if (a.path.some((p) => p.y * sy > next.l || p.x * sx > next.w)) count++
    if (f.ball.pos && f.ball.pos.y * sy > next.l) count++
  }
  return count
}

/** Switch league and/or half/full court. Positions scale with the court so
 *  players keep their spots relative to the lines (proportional mapping).
 *  Going full -> half removes everything in the back court. */
export function changeCourt(doc: PlayDocument, league: League, courtType: CourtType): void {
  const old = courtSize(doc.league, doc.courtType)
  const next = courtSize(league, courtType)

  // y scale maps the drawable length; when cutting a full court in half the
  // front court maps onto the new half court
  const sx = next.w / old.w
  const sy =
    doc.courtType === courtType
      ? next.l / old.l
      : courtType === 'full'
        ? next.l / 2 / old.l // half -> full: old half court becomes the top half
        : (next.l * 2) / old.l // full -> half (cut below)

  const cut = doc.courtType === 'full' && courtType === 'half'

  const mapPoint = (p: Point): Point => ({ x: p.x * sx, y: p.y * sy })
  const out = (p: Point): boolean => cut && p.y > next.l + 1e-6

  for (const f of doc.frames) {
    for (const [id, pos] of Object.entries(f.positions)) {
      const np = mapPoint(pos)
      if (out(np)) delete f.positions[id]
      else f.positions[id] = np
    }
    f.cones = f.cones.map((c) => ({ ...c, ...mapPoint(c) })).filter((c) => !out(c))
    const kept: typeof f.actions = []
    for (const a of f.actions) {
      const np = a.path.map(mapPoint)
      if (np.some(out)) continue
      kept.push({ ...a, path: np })
    }
    const keptIds = new Set(kept.map((a) => a.id))
    f.actions = kept
    f.timeline = f.timeline.map((g) => g.filter((id) => keptIds.has(id))).filter((g) => g.length > 0)

    if (f.ball.pos) {
      const np = mapPoint(f.ball.pos)
      f.ball.pos = out(np) ? { x: next.w / 2, y: next.l * 0.75 } : np
    }
    if (f.ball.holder && !f.positions[f.ball.holder]) {
      f.ball = { holder: null, pos: { x: next.w / 2, y: next.l * 0.75 } }
    }
  }

  // drop players that no longer appear in any frame
  doc.players = doc.players.filter((p) => doc.frames.some((f) => f.positions[p.id]))

  doc.league = league
  doc.courtType = courtType
}
