import { useEditor, type Tool } from '../store/editor'

interface ToolDef {
  id: Tool
  name: string
  key: string
  icon: React.ReactNode
}

const I = (d: string) => (
  <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
)

export const TOOLS: ToolDef[] = [
  { id: 'select', name: 'Select', key: 'V', icon: I('M4 3l7 17 2.5-6.5L20 11z') },
  { id: 'move', name: 'Move', key: 'M', icon: I('M4 18 Q 10 14 13 9 M13 9 l-3.2 .8 M13 9 l.6 3.4') },
  { id: 'dribble', name: 'Dribble', key: 'D', icon: I('M4.5 18 l.01 0 M7.5 15.4 l.01 0 M10.5 12.8 l.01 0 M13.5 10.2 l.01 0 M16.5 7.6 l-3.2 .5 M16.5 7.6 l-.5 3.2') },
  { id: 'pass', name: 'Pass', key: 'P', icon: I('M4 17 l5 -4 M12 10 l4 -3 M16 7 l-3.2 .4 M16 7 l-.8 3.2') },
  { id: 'screen', name: 'Screen', key: 'S', icon: I('M4 18 Q 10 15 14 10 M11 6 l6 5') },
  { id: 'shoot', name: 'Shoot', key: 'F', icon: I('M5 19 L17 7 M17 7 l-3.5 .5 M17 7 l-.5 3.5 M19 4 a1.5 1.5 0 1 0 .01 0') },
  { id: 'handoff', name: 'Handoff', key: 'H', icon: I('M6 10 h12 M6 14 h12') },
  { id: 'offense', name: 'Offense', key: 'O', icon: I('M12 5 a7 7 0 1 0 .01 0 M12 9 v6 M9.5 12 h5') },
  { id: 'defense', name: 'Defense', key: 'X', icon: I('M7 7 l10 10 M17 7 L7 17') },
  { id: 'cone', name: 'Cone', key: 'C', icon: I('M12 5 L7 18 h10 Z') },
  { id: 'ball', name: 'Ball', key: 'B', icon: I('M12 4 a8 8 0 1 0 .01 0 M4 12 h16 M12 4 q -5 8 0 16 M12 4 q 5 8 0 16') },
]

export default function Toolbar() {
  const tool = useEditor((s) => s.tool)
  const setTool = useEditor((s) => s.setTool)
  const undo = useEditor((s) => s.undo)
  const redo = useEditor((s) => s.redo)
  const canUndo = useEditor((s) => s.undoStack.length > 0)
  const canRedo = useEditor((s) => s.redoStack.length > 0)

  return (
    <div className="flex items-center gap-1 rounded-2xl border border-zinc-800 bg-zinc-900/90 px-2 py-1.5 shadow-xl backdrop-blur">
      {TOOLS.map((t) => (
        <button
          key={t.id}
          title={`${t.name} (${t.key})`}
          onClick={() => setTool(t.id)}
          className={`flex flex-col items-center gap-0.5 rounded-xl px-2.5 py-1.5 text-[10px] font-medium transition-colors ${
            tool === t.id
              ? 'bg-orange-600 text-white shadow'
              : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100'
          }`}
        >
          {t.icon}
          <span className="hidden sm:block">{t.name}</span>
        </button>
      ))}
      <div className="mx-1 h-8 w-px bg-zinc-800" />
      <button
        title="Undo (Ctrl+Z)"
        onClick={undo}
        disabled={!canUndo}
        className="rounded-xl p-2 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-30"
      >
        {I('M8 5 L3 10 l5 5 M3 10 h11 a6 6 0 0 1 6 6 v3')}
      </button>
      <button
        title="Redo (Ctrl+R)"
        onClick={redo}
        disabled={!canRedo}
        className="rounded-xl p-2 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-30"
      >
        {I('M16 5 l5 5 -5 5 M21 10 H10 a6 6 0 0 0 -6 6 v3')}
      </button>
    </div>
  )
}
