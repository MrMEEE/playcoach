/** Core play document model. All coordinates are in meters in court space:
 *  origin at the top-left corner of the court, x across the width,
 *  y along the length (basket at the top for half court). */

export type League = 'FIBA' | 'NBA' | 'WNBA' | 'NCAA' | 'HS'
export type CourtType = 'half' | 'full'
export type Team = 'offense' | 'defense'
export type PlayerLabelStyle = 'numbers' | 'positions'

export type ActionKind =
  | 'move'
  | 'dribble'
  | 'pass'
  | 'screen'
  | 'shoot'
  | 'handoff'

export interface Point {
  x: number
  y: number
}

export interface Player {
  id: string
  team: Team
  /** Display label, max 5 chars, shown uppercase (e.g. "1", "PG"). */
  label: string
}

export interface Cone {
  id: string
  x: number
  y: number
}

export interface BallState {
  /** Player id holding the ball, or null for a loose ball at `pos`. */
  holder: string | null
  pos: Point | null
}

export interface Action {
  id: string
  kind: ActionKind
  /** Player the action starts from (null if drawn unattached). */
  from: string | null
  /** Player the action ends on, if it snapped to one. */
  to: string | null
  /** Polyline of the action in court space. Pass/shoot are 2 points. */
  path: Point[]
  /** Shown as an option (forked arrow) instead of running. */
  isOption: boolean
}

export interface Frame {
  id: string
  /** Starting position of each player in this frame. */
  positions: Record<string, Point>
  ball: BallState
  cones: Cone[]
  actions: Action[]
  /** Execution order: each inner array is a simultaneous group of action ids. */
  timeline: string[][]
  /** Rich-text (HTML subset) instructions for this frame. */
  instructions: string
  /** Player ids whose jump from the previous frame is intentional. */
  acceptedJumps?: string[]
}

export interface PlayDocument {
  version: 1
  league: League
  courtType: CourtType
  labelStyle: PlayerLabelStyle
  players: Player[]
  frames: Frame[]
}

export interface PlayMeta {
  id: string
  name: string
  description: string
  labels: string[]
  createdAt: number
  updatedAt: number
}

export interface PlayRecord extends PlayMeta {
  doc: PlayDocument
}

export const POSITION_LABELS = ['PG', 'SG', 'SF', 'PF', 'C'] as const

// ---------- playbooks ----------

export type PlaybookEntry =
  | { id: string; kind: 'section'; title: string }
  | { id: string; kind: 'play'; playId: string }

export interface PlaybookTheme {
  /** Backdrop CSS background around the playbook. */
  backdrop: string
  courtSurface: string
  courtPaint: string
  /** Logo as a data URL, shown at the top of the playbook. */
  logo: string | null
}

export interface PlaybookRecord {
  id: string
  title: string
  description: string
  /** Ordered: plays before the first section sit at the top; a play
   *  belongs to the nearest section entry above it. */
  entries: PlaybookEntry[]
  theme: PlaybookTheme | null
  createdAt: number
  updatedAt: number
}
