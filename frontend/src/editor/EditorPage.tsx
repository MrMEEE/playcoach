import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useEditor } from '../store/editor'
import { advanceFrame, removeActionFromFrame, removePlayerEverywhere } from '../model/playdoc'
import Toolbar, { TOOLS } from './Toolbar'
import FrameStrip from './FrameStrip'
import EditorCanvas from './EditorCanvas'
import TimelinePanel from './TimelinePanel'
import PlaybackOverlay from './PlaybackOverlay'
import EditPlayDialog from '../library/EditPlayDialog'
import ExportDialog from '../export/ExportDialog'
import ShareDialog from '../library/ShareDialog'
import AccountDialog from '../library/AccountDialog'

export default function EditorPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const play = useEditor((s) => s.play)
  const frameIndex = useEditor((s) => s.frameIndex)
  const selection = useEditor((s) => s.selection)
  const {
    loadPlay,
    closePlay,
    setTool,
    setSelection,
    mutate,
    updateMeta,
    undo,
    redo,
  } = useEditor()
  const [notFound, setNotFound] = useState(false)
  const [panel, setPanel] = useState<'none' | 'instructions' | 'timeline'>('timeline')
  const [playback, setPlayback] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [accountOpen, setAccountOpen] = useState(false)

  useEffect(() => {
    if (!id) return
    void loadPlay(id).then((ok) => setNotFound(!ok))
    return () => closePlay()
  }, [id, loadPlay, closePlay])

  const deleteSelection = () => {
    const st = useEditor.getState()
    const sel = st.selection
    if (!st.play || !sel) return
    st.mutate((d) => {
      const f = d.doc.frames[st.frameIndex]
      switch (sel.type) {
        case 'player':
          removePlayerEverywhere(d.doc, sel.id)
          break
        case 'cone':
          f.cones = f.cones.filter((c) => c.id !== sel.id)
          break
        case 'action':
          removeActionFromFrame(f, sel.id)
          break
        case 'ball':
          break
      }
    })
    st.setSelection(null)
  }

  // keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) return

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'r') {
        e.preventDefault()
        redo()
        return
      }
      if (e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault()
        const st = useEditor.getState()
        if (!st.play) return
        st.mutate((d) => {
          d.doc.frames.splice(st.frameIndex + 1, 0, advanceFrame(d.doc.frames[st.frameIndex]))
        })
        st.setFrameIndex(st.frameIndex + 1)
        return
      }
      if (e.key === 'Escape') {
        setSelection(null)
        return
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        deleteSelection()
        return
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const tool = TOOLS.find((t) => t.key.toLowerCase() === e.key.toLowerCase())
      if (tool) setTool(tool.id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])


  if (notFound)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4">
        <p className="text-zinc-400">Play not found.</p>
        <button onClick={() => navigate('/')} className="rounded-xl bg-orange-600 px-4 py-2 font-medium">
          Back to library
        </button>
      </div>
    )
  if (!play) return <div className="flex h-full items-center justify-center text-zinc-500">Loading…</div>

  const frame = play.doc.frames[frameIndex]
  const selPlayer =
    selection?.type === 'player' ? play.doc.players.find((p) => p.id === selection.id) : null
  const selAction =
    selection?.type === 'action' ? frame.actions.find((a) => a.id === selection.id) : null

  return (
    <div className="flex h-full flex-col">
      {/* top bar */}
      <header className="flex items-center gap-3 border-b border-zinc-800 bg-zinc-900/80 px-4 py-2">
        <button
          onClick={() => navigate('/')}
          className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
          title="Back to library"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M15 19l-7-7 7-7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <input
          value={play.name}
          onChange={(e) => updateMeta((d) => void (d.name = e.target.value))}
          className="min-w-0 flex-1 bg-transparent text-lg font-semibold outline-none placeholder:text-zinc-600"
          placeholder="Untitled play"
        />
        <button
          onClick={() => setShareOpen(true)}
          title="Share"
          className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="6" cy="12" r="2.5" /><circle cx="17" cy="6" r="2.5" /><circle cx="17" cy="18" r="2.5" />
            <path d="M8.3 10.8l6.4-3.6M8.3 13.2l6.4 3.6" />
          </svg>
        </button>
        <button
          onClick={() => setExportOpen(true)}
          title="Export as…"
          className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M12 3v12M8 11l4 4 4-4M5 19h14" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        <button
          onClick={() => setDetailsOpen(true)}
          title="Edit details…"
          className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor">
            <circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" />
          </svg>
        </button>
        <span className="text-xs text-zinc-500">
          Frame {frameIndex + 1}/{play.doc.frames.length}
        </span>
        <button
          onClick={() => setPanel(panel === 'timeline' ? 'none' : 'timeline')}
          className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
            panel === 'timeline' ? 'bg-orange-600 text-white' : 'text-zinc-400 hover:bg-zinc-800'
          }`}
        >
          Timeline
        </button>
        <button
          onClick={() => setPanel(panel === 'instructions' ? 'none' : 'instructions')}
          className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
            panel === 'instructions' ? 'bg-orange-600 text-white' : 'text-zinc-400 hover:bg-zinc-800'
          }`}
        >
          Instructions
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        <FrameStrip />

        <main className="relative flex min-w-0 flex-1 flex-col items-center">
          <div className="z-20 mt-3">
            <Toolbar />
          </div>

          {/* selection context toolbar */}
          {(selPlayer || selection?.type === 'cone' || selection?.type === 'ball' || selAction) && (
            <div className="z-20 mt-2 flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/90 px-3 py-1.5 text-sm shadow-lg backdrop-blur">
              {selPlayer && (
                <>
                  <span className="text-zinc-400">Player</span>
                  <input
                    value={selPlayer.label}
                    maxLength={5}
                    onChange={(e) =>
                      mutate((d) => {
                        const p = d.doc.players.find((x) => x.id === selPlayer.id)
                        if (p) p.label = e.target.value
                      })
                    }
                    className="w-16 rounded-lg border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-center uppercase outline-none focus:border-orange-500"
                  />
                  <button
                    onClick={() =>
                      mutate((d) => {
                        const p = d.doc.players.find((x) => x.id === selPlayer.id)
                        if (p) p.team = p.team === 'offense' ? 'defense' : 'offense'
                      })
                    }
                    className="rounded-lg px-2 py-0.5 text-zinc-300 transition-colors hover:bg-zinc-800"
                  >
                    Switch team
                  </button>
                </>
              )}
              {selAction && (
                <>
                  <span className="capitalize text-zinc-400">{selAction.kind}</span>
                  <button
                    onClick={() =>
                      mutate((d) => {
                        const a = d.doc.frames[frameIndex].actions.find((x) => x.id === selAction.id)
                        if (a) a.isOption = !a.isOption
                      })
                    }
                    className={`rounded-lg px-2 py-0.5 transition-colors hover:bg-zinc-800 ${
                      selAction.isOption ? 'text-orange-400' : 'text-zinc-300'
                    }`}
                  >
                    {selAction.isOption ? 'Option ✓' : 'Mark as option'}
                  </button>
                </>
              )}
              {selection?.type !== 'ball' && (
                <button
                  onClick={deleteSelection}
                  className="rounded-lg px-2 py-0.5 text-red-400 transition-colors hover:bg-red-500/10"
                >
                  Delete
                </button>
              )}
            </div>
          )}

          <div className="min-h-0 w-full flex-1 p-3">
            <EditorCanvas />
          </div>
        </main>

        {panel === 'timeline' && <TimelinePanel onPlay={() => setPlayback(true)} />}

        {panel === 'instructions' && (
          <aside className="flex w-72 flex-col border-l border-zinc-800 bg-zinc-900/60 p-3">
            <h3 className="mb-2 text-sm font-semibold text-zinc-300">
              Frame {frameIndex + 1} instructions
            </h3>
            <textarea
              value={frame.instructions}
              onChange={(e) => {
                const st = useEditor.getState()
                st.updateLive((d) => {
                  d.doc.frames[st.frameIndex].instructions = e.target.value
                })
                st.commit()
              }}
              placeholder="What to read, where to go next, what to watch for…"
              className="min-h-0 flex-1 resize-none rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-sm outline-none placeholder:text-zinc-600 focus:border-orange-500"
            />
          </aside>
        )}
      </div>

      {playback && <PlaybackOverlay doc={play.doc} onClose={() => setPlayback(false)} />}

      {detailsOpen && (
        <EditPlayDialog
          play={play}
          onApply={(fn) => {
            // doc-level changes go through mutate (undoable); meta through updateMeta
            mutate((d) => fn(d))
          }}
          onClose={() => setDetailsOpen(false)}
        />
      )}

      {exportOpen && <ExportDialog plays={[play]} onClose={() => setExportOpen(false)} />}

      {shareOpen && (
        <ShareDialog
          targetType="play"
          targetId={play.id}
          name={play.name}
          onNeedAccount={() => {
            setShareOpen(false)
            setAccountOpen(true)
          }}
          onClose={() => setShareOpen(false)}
        />
      )}

      {accountOpen && <AccountDialog onClose={() => setAccountOpen(false)} />}
    </div>
  )
}
