import type { League, CourtType, Point } from './types'

/** Court geometry per league, in meters. Half court renders with the basket
 *  at the top; full court stacks two mirrored halves. */
export interface CourtSpec {
  name: string
  width: number
  length: number
  rimFromBaseline: number
  rimRadius: number
  backboardFromBaseline: number
  backboardWidth: number
  threePointRadius: number
  /** Distance of the corner-three line from the sideline. */
  cornerThreeOffset: number
  keyWidth: number
  keyDepth: number
  freeThrowCircleRadius: number
  centerCircleRadius: number
  restrictedAreaRadius: number
}

export const COURT_SPECS: Record<League, CourtSpec> = {
  FIBA: {
    name: 'FIBA',
    width: 15,
    length: 28,
    rimFromBaseline: 1.575,
    rimRadius: 0.225,
    backboardFromBaseline: 1.2,
    backboardWidth: 1.8,
    threePointRadius: 6.75,
    cornerThreeOffset: 0.9,
    keyWidth: 4.9,
    keyDepth: 5.8,
    freeThrowCircleRadius: 1.8,
    centerCircleRadius: 1.8,
    restrictedAreaRadius: 1.25,
  },
  NBA: {
    name: 'NBA',
    width: 15.24,
    length: 28.65,
    rimFromBaseline: 1.6,
    rimRadius: 0.225,
    backboardFromBaseline: 1.22,
    backboardWidth: 1.83,
    threePointRadius: 7.24,
    cornerThreeOffset: 0.914,
    keyWidth: 4.88,
    keyDepth: 5.79,
    freeThrowCircleRadius: 1.8,
    centerCircleRadius: 1.83,
    restrictedAreaRadius: 1.22,
  },
  WNBA: {
    name: 'WNBA',
    width: 15.24,
    length: 28.65,
    rimFromBaseline: 1.6,
    rimRadius: 0.225,
    backboardFromBaseline: 1.22,
    backboardWidth: 1.83,
    threePointRadius: 6.75,
    cornerThreeOffset: 0.914,
    keyWidth: 4.88,
    keyDepth: 5.79,
    freeThrowCircleRadius: 1.8,
    centerCircleRadius: 1.83,
    restrictedAreaRadius: 1.22,
  },
  NCAA: {
    name: 'NCAA',
    width: 15.24,
    length: 28.65,
    rimFromBaseline: 1.6,
    rimRadius: 0.225,
    backboardFromBaseline: 1.22,
    backboardWidth: 1.83,
    threePointRadius: 6.75,
    cornerThreeOffset: 1.0,
    keyWidth: 3.66,
    keyDepth: 5.79,
    freeThrowCircleRadius: 1.8,
    centerCircleRadius: 1.83,
    restrictedAreaRadius: 1.22,
  },
  HS: {
    name: 'High School',
    width: 15.24,
    length: 25.6,
    rimFromBaseline: 1.6,
    rimRadius: 0.225,
    backboardFromBaseline: 1.22,
    backboardWidth: 1.83,
    threePointRadius: 6.02,
    cornerThreeOffset: 1.6,
    keyWidth: 3.66,
    keyDepth: 5.79,
    freeThrowCircleRadius: 1.8,
    centerCircleRadius: 1.83,
    restrictedAreaRadius: 1.22,
  },
}

export function courtSize(league: League, type: CourtType): { w: number; l: number } {
  const s = COURT_SPECS[league]
  return { w: s.width, l: type === 'half' ? s.length / 2 : s.length }
}

/** Position of the (top) basket rim center. */
export function rimCenter(league: League): Point {
  const s = COURT_SPECS[league]
  return { x: s.width / 2, y: s.rimFromBaseline }
}

/** Where the corner-three straight line meets the arc (y from baseline). */
export function cornerThreeLength(s: CourtSpec): number {
  const dx = s.width / 2 - s.cornerThreeOffset
  if (dx >= s.threePointRadius) return 0
  return s.rimFromBaseline + Math.sqrt(s.threePointRadius ** 2 - dx ** 2)
}
