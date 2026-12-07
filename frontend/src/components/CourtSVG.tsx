import type { ReactNode } from 'react'
import type { League, CourtType } from '../model/types'
import { COURT_SPECS, cornerThreeLength, courtSize } from '../model/court'

interface CourtSVGProps {
  league: League
  courtType: CourtType
  children?: ReactNode
  className?: string
  /** Out-of-bounds margin around the lines, meters. */
  margin?: number
  svgRef?: React.Ref<SVGSVGElement>
  onPointerDown?: React.PointerEventHandler<SVGSVGElement>
  onPointerMove?: React.PointerEventHandler<SVGSVGElement>
  onPointerUp?: React.PointerEventHandler<SVGSVGElement>
  onPointerLeave?: React.PointerEventHandler<SVGSVGElement>
}

const LINE = '#4a3524'
const LINE_W = 0.06

/** Arc sampled as a polyline to avoid SVG arc-flag pitfalls. */
function arcPoints(
  cx: number,
  cy: number,
  r: number,
  a1: number,
  a2: number,
  n = 48,
): string {
  const pts: string[] = []
  for (let i = 0; i <= n; i++) {
    const a = a1 + ((a2 - a1) * i) / n
    pts.push(`${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`)
  }
  return pts.join(' ')
}

/** Lines for one half (basket at y=0 side). */
function HalfLines({ league }: { league: League }) {
  const s = COURT_SPECS[league]
  const w = s.width
  const keyX = (w - s.keyWidth) / 2
  const rimY = s.rimFromBaseline
  const yCorner = cornerThreeLength(s)
  const dx = w / 2 - s.cornerThreeOffset
  const a1 = Math.atan2(yCorner - rimY, -dx)
  const a2 = Math.atan2(yCorner - rimY, dx)

  return (
    <g stroke={LINE} strokeWidth={LINE_W} fill="none" strokeLinecap="round">
      {/* key */}
      <rect x={keyX} y={0} width={s.keyWidth} height={s.keyDepth} />
      {/* free-throw circle: solid away from basket, dashed inside the key */}
      <path
        d={`M ${w / 2 - s.freeThrowCircleRadius} ${s.keyDepth} A ${s.freeThrowCircleRadius} ${s.freeThrowCircleRadius} 0 0 0 ${w / 2 + s.freeThrowCircleRadius} ${s.keyDepth}`}
      />
      <path
        d={`M ${w / 2 - s.freeThrowCircleRadius} ${s.keyDepth} A ${s.freeThrowCircleRadius} ${s.freeThrowCircleRadius} 0 0 1 ${w / 2 + s.freeThrowCircleRadius} ${s.keyDepth}`}
        strokeDasharray="0.35 0.3"
      />
      {/* backboard + rim */}
      <line
        x1={w / 2 - s.backboardWidth / 2}
        y1={s.backboardFromBaseline}
        x2={w / 2 + s.backboardWidth / 2}
        y2={s.backboardFromBaseline}
        strokeWidth={LINE_W * 1.6}
      />
      <circle cx={w / 2} cy={rimY} r={s.rimRadius} />
      {/* restricted area */}
      <polyline points={arcPoints(w / 2, rimY, s.restrictedAreaRadius, Math.PI, 0, 24)} />
      {/* three-point line */}
      {yCorner > 0 && (
        <>
          <line x1={s.cornerThreeOffset} y1={0} x2={s.cornerThreeOffset} y2={yCorner} />
          <line x1={w - s.cornerThreeOffset} y1={0} x2={w - s.cornerThreeOffset} y2={yCorner} />
          <polyline points={arcPoints(w / 2, rimY, s.threePointRadius, a1, a2)} />
        </>
      )}
    </g>
  )
}

export default function CourtSVG({
  league,
  courtType,
  children,
  className,
  margin = 0.6,
  svgRef,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerLeave,
}: CourtSVGProps) {
  const s = COURT_SPECS[league]
  const { w, l } = courtSize(league, courtType)

  return (
    <svg
      ref={svgRef}
      viewBox={`${-margin} ${-margin} ${w + margin * 2} ${l + margin * 2}`}
      className={className}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={onPointerLeave}
    >
      {/* surface */}
      <rect
        x={-margin}
        y={-margin}
        width={w + margin * 2}
        height={l + margin * 2}
        fill="var(--color-court, #e8d5b7)"
        rx={0.15}
      />
      <rect
        x={(w - s.keyWidth) / 2}
        y={0}
        width={s.keyWidth}
        height={s.keyDepth}
        fill="var(--color-court-paint, #d9b98c)"
      />
      {courtType === 'full' && (
        <rect
          x={(w - s.keyWidth) / 2}
          y={l - s.keyDepth}
          width={s.keyWidth}
          height={s.keyDepth}
          fill="var(--color-court-paint, #d9b98c)"
        />
      )}

      {/* boundary */}
      <rect x={0} y={0} width={w} height={l} stroke={LINE} strokeWidth={LINE_W} fill="none" />

      <HalfLines league={league} />
      {courtType === 'full' ? (
        <>
          <g transform={`translate(0 ${l}) scale(1 -1)`}>
            <HalfLines league={league} />
          </g>
          <line x1={0} y1={l / 2} x2={w} y2={l / 2} stroke={LINE} strokeWidth={LINE_W} />
          <circle
            cx={w / 2}
            cy={l / 2}
            r={s.centerCircleRadius}
            stroke={LINE}
            strokeWidth={LINE_W}
            fill="none"
          />
        </>
      ) : (
        <>
          {/* half-court line at the bottom with half center circle */}
          <polyline
            points={arcPoints(w / 2, l, s.centerCircleRadius, Math.PI, 2 * Math.PI)}
            stroke={LINE}
            strokeWidth={LINE_W}
            fill="none"
          />
        </>
      )}

      {children}
    </svg>
  )
}
