import { useRef, useState, useCallback } from 'react'
import { nanoid } from 'nanoid'
import type { Action, ActionKind, Point } from '../model/types'
import {
  addActionToTimeline,
  dist,
  nearestPlayer,
  nextFreeLabel,
  simplifyPath,
} from '../model/playdoc'
import { rimCenter } from '../model/court'
import { simulateFrame } from '../model/rules'
import { useEditor, type Selection } from '../store/editor'
import CourtSVG from '../components/CourtSVG'
import FrameScene from '../components/FrameScene'

const SNAP_RADIUS = 0.9
const MIN_POINT_DIST = 0.18

interface Draft {
  kind: ActionKind
  from: string | null
  path: Point[]
}

interface DragState {
  sel: Selection
  offset: Point
}

interface EndpointDrag {
  actionId: string
  end: 'start' | 'end'
}

export default function EditorCanvas() {
  const svgRef = useRef<SVGSVGElement>(null)
  const play = useEditor((s) => s.play)
  const frameIndex = useEditor((s) => s.frameIndex)
  const tool = useEditor((s) => s.tool)
  const selection = useEditor((s) => s.selection)
  const {
    setTool,
    setSelection,
    mutate,
    beginTransaction,
    updateLive,
    commit,
  } = useEditor()

  const [draft, setDraft] = useState<Draft | null>(null)
  const [snapTarget, setSnapTarget] = useState<string | null>(null)
  const dragRef = useRef<DragState | null>(null)
  const endpointRef = useRef<EndpointDrag | null>(null)
  const drawingRef = useRef(false)

  const toCourt = useCallback((e: React.PointerEvent): Point => {
    const svg = svgRef.current!
    const pt = new DOMPoint(e.clientX, e.clientY)
    const m = svg.getScreenCTM()
    if (!m) return { x: 0, y: 0 }
    const p = pt.matrixTransform(m.inverse())
    return { x: p.x, y: p.y }
  }, [])

  if (!play) return null
  const doc = play.doc
  const frame = doc.frames[frameIndex]
  const rim = rimCenter(doc.league)

  const isActionTool = ['move', 'dribble', 'pass', 'screen', 'shoot'].includes(tool)

  // ---------- entity interactions (select tool + action starts) ----------

  const onEntityPointerDown = (sel: Selection, e: React.PointerEvent) => {
    e.stopPropagation()
    const p = toCourt(e)

    if (isActionTool && sel.type === 'player') {
      drawingRef.current = true
      const start = frame.positions[sel.id]
      setDraft({ kind: tool as ActionKind, from: sel.id, path: [{ ...start }, p] })
      svgRef.current?.setPointerCapture(e.pointerId)
      return
    }

    if (tool === 'ball' && sel.type === 'player') {
      mutate((d) => {
        d.doc.frames[frameIndex].ball = { holder: sel.id, pos: null }
      })
      return
    }

    if (tool === 'select' || !isActionTool) {
      setSelection(sel)
      if (sel.type === 'player' || sel.type === 'cone' || sel.type === 'ball') {
        beginTransaction()
        let pos: Point | undefined
        if (sel.type === 'player') pos = frame.positions[sel.id]
        else if (sel.type === 'cone') pos = frame.cones.find((c) => c.id === sel.id)
        else pos = frame.ball.pos ?? undefined
        dragRef.current = {
          sel,
          offset: pos ? { x: p.x - pos.x, y: p.y - pos.y } : { x: 0, y: 0 },
        }
        svgRef.current?.setPointerCapture(e.pointerId)
      }
    }
  }

  // ---------- canvas-level pointer handlers ----------

  const onPointerDown = (e: React.PointerEvent) => {
    const p = toCourt(e)

    switch (tool) {
      case 'offense':
      case 'defense': {
        mutate((d) => {
          const id = nanoid(8)
          const team = tool as 'offense' | 'defense'
          const label = nextFreeLabel(d.doc, team)
          d.doc.players.push({ id, team, label })
          for (const f of d.doc.frames) f.positions[id] = { ...p }
        })
        return
      }
      case 'cone': {
        mutate((d) => {
          d.doc.frames[frameIndex].cones.push({ id: nanoid(8), x: p.x, y: p.y })
        })
        return
      }
      case 'ball': {
        const near = nearestPlayer(frame, p, 1.1)
        mutate((d) => {
          d.doc.frames[frameIndex].ball = near
            ? { holder: near, pos: null }
            : { holder: null, pos: { ...p } }
        })
        return
      }
      case 'handoff': {
        const a = nearestPlayer(frame, p, 2.5)
        if (!a) return
        const b = nearestPlayer(frame, p, 2.5, a)
        if (!b) return
        // ball goes from whoever holds it (or a) to the other
        const holder = frame.ball.holder
        const from = holder === b ? b : a
        const to = from === a ? b : a
        mutate((d) => {
          const f = d.doc.frames[frameIndex]
          const action: Action = {
            id: nanoid(8),
            kind: 'handoff',
            from,
            to,
            path: [{ ...f.positions[from] }, { ...f.positions[to] }],
            isOption: false,
          }
          addActionToTimeline(f, action)
        })
        setTool('select')
        return
      }
      default: {
        // action tools can start anywhere: snap to a nearby player, or draw free
        if (isActionTool) {
          const near = nearestPlayer(frame, p, SNAP_RADIUS)
          const start = near ? { ...frame.positions[near] } : p
          drawingRef.current = true
          setDraft({ kind: tool as ActionKind, from: near, path: [start, p] })
          svgRef.current?.setPointerCapture(e.pointerId)
          return
        }
        // empty court click with select tool clears selection
        if (tool === 'select') setSelection(null)
      }
    }
  }

  const onPointerMove = (e: React.PointerEvent) => {
    const p = toCourt(e)

    // endpoint dragging of a selected action
    if (endpointRef.current) {
      const { actionId, end } = endpointRef.current
      updateLive((d) => {
        const f = d.doc.frames[frameIndex]
        const a = f.actions.find((x) => x.id === actionId)
        if (!a) return
        if (end === 'end') a.path[a.path.length - 1] = { ...p }
        else a.path[0] = { ...p }
      })
      setSnapTarget(nearestPlayer(frame, p, SNAP_RADIUS))
      return
    }

    // entity dragging
    if (dragRef.current) {
      const { sel, offset } = dragRef.current
      const np = { x: p.x - offset.x, y: p.y - offset.y }
      updateLive((d) => {
        const f = d.doc.frames[frameIndex]
        if (sel.type === 'player') {
          const old = f.positions[sel.id]
          if (old) {
            const dx = np.x - old.x
            const dy = np.y - old.y
            // attached actions follow the player: warp the path so the
            // moved anchor tracks them while the other anchor stays put
            for (const a of f.actions) {
              const n = a.path.length
              if (a.from === sel.id) {
                a.path = a.path.map((pt, i) => {
                  const w = n > 1 ? 1 - i / (n - 1) : 1
                  return { x: pt.x + dx * w, y: pt.y + dy * w }
                })
              }
              if (a.to === sel.id) {
                a.path = a.path.map((pt, i) => {
                  const w = n > 1 ? i / (n - 1) : 1
                  return { x: pt.x + dx * w, y: pt.y + dy * w }
                })
              }
            }
          }
          f.positions[sel.id] = np
        } else if (sel.type === 'cone') {
          const c = f.cones.find((x) => x.id === sel.id)
          if (c) {
            c.x = np.x
            c.y = np.y
          }
        } else if (sel.type === 'ball') f.ball = { holder: null, pos: np }
      })
      return
    }

    // drawing a draft action
    if (drawingRef.current && draft) {
      setSnapTarget(nearestPlayer(frame, p, SNAP_RADIUS, draft.from ?? undefined))
      setDraft((prev) => {
        if (!prev) return prev
        if (prev.kind === 'pass' || prev.kind === 'shoot') {
          return { ...prev, path: [prev.path[0], p] }
        }
        const last = prev.path[prev.path.length - 1]
        if (dist(last, p) < MIN_POINT_DIST) return prev
        return { ...prev, path: [...prev.path, p] }
      })
    }
  }

  const onPointerUp = (e: React.PointerEvent) => {
    const p = toCourt(e)

    if (endpointRef.current) {
      const { actionId, end } = endpointRef.current
      const target = nearestPlayer(frame, p, SNAP_RADIUS)
      updateLive((d) => {
        const f = d.doc.frames[frameIndex]
        const a = f.actions.find((x) => x.id === actionId)
        if (!a) return
        if (end === 'end') {
          a.to = target
          if (target) a.path[a.path.length - 1] = { ...f.positions[target] }
        } else if (target) {
          a.from = target
          a.path[0] = { ...f.positions[target] }
        }
      })
      commit()
      endpointRef.current = null
      setSnapTarget(null)
      return
    }

    if (dragRef.current) {
      commit()
      dragRef.current = null
      return
    }

    if (drawingRef.current && draft) {
      drawingRef.current = false
      finalizeDraft(draft, p)
      setDraft(null)
      setSnapTarget(null)
    }
  }

  const finalizeDraft = (d: Draft, endPoint: Point) => {
    const start = d.path[0]
    // too-short stroke: ignore (prevents accidental dots)
    if (d.kind !== 'shoot' && dist(start, endPoint) < 0.5) return

    let to: string | null = null
    let path: Point[]

    if (d.kind === 'shoot') {
      // shots go to the rim unless dragged somewhere else meaningful
      const target = dist(start, endPoint) < 0.5 ? rim : endPoint
      const endsAtRim = dist(target, rim) < 1.5
      path = [start, endsAtRim ? { ...rim } : target]
    } else if (d.kind === 'pass') {
      to = nearestPlayer(frame, endPoint, SNAP_RADIUS, d.from ?? undefined)
      path = [start, to ? { ...frame.positions[to] } : endPoint]
    } else {
      to = nearestPlayer(frame, endPoint, SNAP_RADIUS, d.from ?? undefined)
      const pts = simplifyPath(d.path)
      if (to) pts[pts.length - 1] = { ...frame.positions[to] }
      path = pts
    }

    const action: Action = {
      id: nanoid(8),
      kind: d.kind,
      from: d.from,
      to,
      path,
      isOption: false,
    }
    mutate((dr) => {
      addActionToTimeline(dr.doc.frames[frameIndex], action)
    })
    setSelection({ type: 'action', id: action.id })
    setTool('select')
  }

  // ---------- endpoint handles for selected action ----------

  const selectedAction =
    selection?.type === 'action'
      ? frame.actions.find((a) => a.id === selection.id)
      : undefined

  const startEndpointDrag = (end: 'start' | 'end') => (e: React.PointerEvent) => {
    e.stopPropagation()
    if (!selectedAction) return
    beginTransaction()
    endpointRef.current = { actionId: selectedAction.id, end }
    svgRef.current?.setPointerCapture(e.pointerId)
  }

  return (
    <CourtSVG
      league={doc.league}
      courtType={doc.courtType}
      svgRef={svgRef}
      className="court-surface h-full w-full"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      <FrameScene
        doc={doc}
        frame={frame}
        selection={selection}
        onEntityPointerDown={onEntityPointerDown}
        draft={draft}
        snapTarget={snapTarget}
        statuses={simulateFrame(frame).statuses}
      />
      {selectedAction && selectedAction.kind !== 'handoff' && (
        <g>
          <circle
            cx={selectedAction.path[0].x}
            cy={selectedAction.path[0].y}
            r={0.3}
            fill="#0ea5e9"
            opacity={0.85}
            style={{ cursor: 'move' }}
            onPointerDown={startEndpointDrag('start')}
          />
          <circle
            cx={selectedAction.path[selectedAction.path.length - 1].x}
            cy={selectedAction.path[selectedAction.path.length - 1].y}
            r={0.3}
            fill="#0ea5e9"
            opacity={0.85}
            style={{ cursor: 'move' }}
            onPointerDown={startEndpointDrag('end')}
          />
        </g>
      )}
    </CourtSVG>
  )
}
