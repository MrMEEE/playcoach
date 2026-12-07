import type { Action, Frame, PlayDocument, Point } from '../model/types'
import { pathToSvg } from '../model/playdoc'
import type { ActionStatus } from '../model/rules'
import type { Selection } from '../store/editor'

export const OFFENSE_COLOR = '#ea580c'
export const DEFENSE_COLOR = '#2563eb'
const ACTION_COLOR = '#1f2937'
const SELECT_COLOR = '#0ea5e9'
export const PLAYER_R = 0.55

interface FrameSceneProps {
  doc: PlayDocument
  frame: Frame
  selection?: Selection | null
  /** Interactive handlers; omit for static previews. */
  onEntityPointerDown?: (sel: Selection, e: React.PointerEvent) => void
  /** Draft action being drawn right now. */
  draft?: { kind: Action['kind']; path: Point[] } | null
  /** Highlighted snap target player id while drawing. */
  snapTarget?: string | null
  /** Rules-engine statuses (shows ! marks on skipped actions). */
  statuses?: Record<string, ActionStatus>
}

function actionStroke(kind: Action['kind']): {
  dash?: string
  marker: 'arrow' | 'tee' | 'none'
} {
  switch (kind) {
    case 'pass':
      return { dash: '0.35 0.25', marker: 'arrow' }
    case 'shoot':
      return { dash: '0.12 0.18', marker: 'arrow' }
    case 'dribble':
      return { dash: '0.02 0.3', marker: 'arrow' }
    case 'screen':
      return { marker: 'tee' }
    case 'handoff':
      return { marker: 'none' }
    default:
      return { marker: 'arrow' }
  }
}

function ActionPath({
  action,
  selected,
  status,
  onPointerDown,
}: {
  action: Action
  selected?: boolean
  status?: ActionStatus
  onPointerDown?: (e: React.PointerEvent) => void
}) {
  const { dash, marker } = actionStroke(action.kind)
  const d = pathToSvg(action.path)
  const color = selected ? SELECT_COLOR : ACTION_COLOR
  const markerId = marker === 'arrow' ? 'url(#pc-arrow)' : marker === 'tee' ? 'url(#pc-tee)' : undefined

  if (action.kind === 'handoff') {
    // small double-bar symbol at the midpoint between the two players
    const end = action.path[action.path.length - 1]
    const start = action.path[0]
    const mx = (start.x + end.x) / 2
    const my = (start.y + end.y) / 2
    const angle = (Math.atan2(end.y - start.y, end.x - start.x) * 180) / Math.PI
    return (
      <g
        transform={`translate(${mx} ${my}) rotate(${angle + 90})`}
        onPointerDown={onPointerDown}
        style={onPointerDown ? { cursor: 'pointer' } : undefined}
      >
        <rect x={-0.6} y={-0.45} width={1.2} height={0.9} fill="transparent" />
        <line x1={-0.4} y1={-0.12} x2={0.4} y2={-0.12} stroke={color} strokeWidth={0.09} />
        <line x1={-0.4} y1={0.12} x2={0.4} y2={0.12} stroke={color} strokeWidth={0.09} />
      </g>
    )
  }

  return (
    <g onPointerDown={onPointerDown} style={onPointerDown ? { cursor: 'pointer' } : undefined}>
      {/* fat invisible stroke for hit testing */}
      <path d={d} stroke="transparent" strokeWidth={0.7} fill="none" />
      <path
        d={d}
        stroke={color}
        strokeWidth={0.09}
        strokeDasharray={dash}
        fill="none"
        markerEnd={markerId}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {action.isOption && action.path.length > 0 && (
        <text
          x={action.path[action.path.length - 1].x + 0.3}
          y={action.path[action.path.length - 1].y - 0.3}
          fontSize={0.5}
          fill={color}
        >
          ?
        </text>
      )}
      {status?.kind === 'skipped' && (
        <g transform={`translate(${midpoint(action.path).x} ${midpoint(action.path).y})`}>
          <title>Action skipped: {status.reason}</title>
          <circle r={0.32} fill="#f59e0b" />
          <text textAnchor="middle" dominantBaseline="middle" y={0.03} fontSize={0.45} fontWeight={800} fill="#451a03">
            !
          </text>
        </g>
      )}
    </g>
  )
}

function midpoint(path: Point[]): Point {
  return path[Math.floor(path.length / 2)] ?? { x: 0, y: 0 }
}

function PlayerToken({
  id,
  label,
  team,
  pos,
  selected,
  highlight,
  hasBall,
  onPointerDown,
}: {
  id: string
  label: string
  team: 'offense' | 'defense'
  pos: Point
  selected?: boolean
  highlight?: boolean
  hasBall?: boolean
  onPointerDown?: (e: React.PointerEvent) => void
}) {
  const color = team === 'offense' ? OFFENSE_COLOR : DEFENSE_COLOR
  return (
    <g
      data-player={id}
      transform={`translate(${pos.x} ${pos.y})`}
      onPointerDown={onPointerDown}
      style={onPointerDown ? { cursor: 'grab' } : undefined}
    >
      {(selected || highlight) && (
        <circle r={PLAYER_R + 0.18} fill="none" stroke={SELECT_COLOR} strokeWidth={0.08} />
      )}
      {team === 'offense' ? (
        <circle r={PLAYER_R} fill={color} />
      ) : (
        <circle r={PLAYER_R} fill="#f8fafc" stroke={color} strokeWidth={0.1} />
      )}
      <text
        y={0.02}
        textAnchor="middle"
        dominantBaseline="middle"
        fontSize={0.55}
        fontWeight={700}
        fill={team === 'offense' ? '#fff' : color}
        style={{ pointerEvents: 'none' }}
      >
        {label.toUpperCase()}
      </text>
      {hasBall && (
        <circle cx={PLAYER_R * 0.95} cy={-PLAYER_R * 0.95} r={0.26} fill="#c2540a" stroke="#7c2d12" strokeWidth={0.04} />
      )}
    </g>
  )
}

export default function FrameScene({
  doc,
  frame,
  selection,
  onEntityPointerDown,
  draft,
  snapTarget,
  statuses,
}: FrameSceneProps) {
  const interactive = !!onEntityPointerDown

  return (
    <g>
      <defs>
        <marker
          id="pc-arrow"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="5.5"
          markerHeight="5.5"
          orient="auto-start-reverse"
        >
          <path d="M 0 1 L 9 5 L 0 9" fill="none" stroke="context-stroke" strokeWidth="1.6" strokeLinecap="round" />
        </marker>
        <marker
          id="pc-tee"
          viewBox="0 0 10 10"
          refX="5"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto"
        >
          <line x1="5" y1="0.5" x2="5" y2="9.5" stroke="context-stroke" strokeWidth="1.8" strokeLinecap="round" />
        </marker>
      </defs>

      {/* actions under players */}
      {frame.actions.map((a) => (
        <ActionPath
          key={a.id}
          action={a}
          selected={selection?.type === 'action' && selection.id === a.id}
          status={statuses?.[a.id]}
          onPointerDown={
            interactive
              ? (e) => onEntityPointerDown!({ type: 'action', id: a.id }, e)
              : undefined
          }
        />
      ))}

      {/* draft action while drawing */}
      {draft && draft.path.length > 1 && (
        <ActionPath
          action={{
            id: '__draft',
            kind: draft.kind,
            from: null,
            to: null,
            path: draft.path,
            isOption: false,
          }}
        />
      )}

      {/* cones */}
      {frame.cones.map((c) => {
        const sel = selection?.type === 'cone' && selection.id === c.id
        return (
          <g
            key={c.id}
            transform={`translate(${c.x} ${c.y})`}
            onPointerDown={
              interactive
                ? (e) => onEntityPointerDown!({ type: 'cone', id: c.id }, e)
                : undefined
            }
            style={interactive ? { cursor: 'grab' } : undefined}
          >
            {sel && <circle r={0.55} fill="none" stroke={SELECT_COLOR} strokeWidth={0.08} />}
            <path d="M -0.3 0.25 L 0 -0.4 L 0.3 0.25 Z" fill="#f59e0b" stroke="#b45309" strokeWidth={0.05} />
          </g>
        )
      })}

      {/* players */}
      {doc.players.map((p) => {
        const pos = frame.positions[p.id]
        if (!pos) return null
        return (
          <PlayerToken
            key={p.id}
            id={p.id}
            label={p.label}
            team={p.team}
            pos={pos}
            selected={selection?.type === 'player' && selection.id === p.id}
            highlight={snapTarget === p.id}
            hasBall={frame.ball.holder === p.id}
            onPointerDown={
              interactive
                ? (e) => onEntityPointerDown!({ type: 'player', id: p.id }, e)
                : undefined
            }
          />
        )
      })}

      {/* loose ball */}
      {frame.ball.holder === null && frame.ball.pos && (
        <g
          transform={`translate(${frame.ball.pos.x} ${frame.ball.pos.y})`}
          onPointerDown={
            interactive
              ? (e) => onEntityPointerDown!({ type: 'ball', id: 'ball' }, e)
              : undefined
          }
          style={interactive ? { cursor: 'grab' } : undefined}
        >
          {selection?.type === 'ball' && (
            <circle r={0.5} fill="none" stroke={SELECT_COLOR} strokeWidth={0.08} />
          )}
          <circle r={0.3} fill="#c2540a" stroke="#7c2d12" strokeWidth={0.05} />
          <path d="M -0.3 0 H 0.3 M 0 -0.3 V 0.3" stroke="#7c2d12" strokeWidth={0.04} fill="none" />
        </g>
      )}
    </g>
  )
}
