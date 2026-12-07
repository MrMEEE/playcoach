import { create } from 'zustand'
import { db } from '../db'
import type { PlayRecord, PlayDocument } from '../model/types'

export type Tool =
  | 'select'
  | 'move'
  | 'dribble'
  | 'pass'
  | 'screen'
  | 'shoot'
  | 'handoff'
  | 'offense'
  | 'defense'
  | 'cone'
  | 'ball'

export interface Selection {
  type: 'player' | 'cone' | 'ball' | 'action'
  id: string
}

const MAX_UNDO = 100

interface EditorState {
  play: PlayRecord | null
  frameIndex: number
  tool: Tool
  selection: Selection | null
  undoStack: PlayDocument[]
  redoStack: PlayDocument[]

  loadPlay: (id: string) => Promise<boolean>
  closePlay: () => void
  setTool: (tool: Tool) => void
  setSelection: (sel: Selection | null) => void
  setFrameIndex: (i: number) => void

  /** One-shot mutation: snapshot for undo, mutate draft, persist. */
  mutate: (fn: (draft: PlayRecord) => void) => void
  /** Begin a drag transaction: pushes one undo snapshot. */
  beginTransaction: () => void
  /** Mutation during a transaction: no new snapshot. */
  updateLive: (fn: (draft: PlayRecord) => void) => void
  /** Persist at the end of a transaction. */
  commit: () => void
  updateMeta: (fn: (draft: PlayRecord) => void) => void

  undo: () => void
  redo: () => void
}

let saveTimer: ReturnType<typeof setTimeout> | null = null

function persist(play: PlayRecord) {
  if (saveTimer) clearTimeout(saveTimer)
  const snapshot = structuredClone(play)
  saveTimer = setTimeout(() => {
    void db.plays.put(snapshot)
  }, 400)
}

export const useEditor = create<EditorState>((set, get) => ({
  play: null,
  frameIndex: 0,
  tool: 'select',
  selection: null,
  undoStack: [],
  redoStack: [],

  loadPlay: async (id) => {
    const rec = await db.plays.get(id)
    if (!rec) return false
    set({
      play: rec,
      frameIndex: 0,
      tool: 'select',
      selection: null,
      undoStack: [],
      redoStack: [],
    })
    return true
  },

  closePlay: () => {
    if (saveTimer) {
      clearTimeout(saveTimer)
      saveTimer = null
    }
    const { play } = get()
    if (play) void db.plays.put(structuredClone(play))
    set({ play: null, undoStack: [], redoStack: [], selection: null })
  },

  setTool: (tool) => set({ tool }),
  setSelection: (selection) => set({ selection }),
  setFrameIndex: (i) => {
    const { play } = get()
    if (!play) return
    const clamped = Math.max(0, Math.min(i, play.doc.frames.length - 1))
    set({ frameIndex: clamped, selection: null })
  },

  mutate: (fn) => {
    get().beginTransaction()
    get().updateLive(fn)
    get().commit()
  },

  beginTransaction: () => {
    const { play, undoStack } = get()
    if (!play) return
    const stack = [...undoStack, structuredClone(play.doc)]
    if (stack.length > MAX_UNDO) stack.shift()
    set({ undoStack: stack, redoStack: [] })
  },

  updateLive: (fn) => {
    const { play } = get()
    if (!play) return
    const draft = structuredClone(play)
    fn(draft)
    draft.updatedAt = Date.now()
    // Clamp frame index in case frames were removed
    const fi = Math.min(get().frameIndex, draft.doc.frames.length - 1)
    set({ play: draft, frameIndex: fi })
  },

  commit: () => {
    const { play } = get()
    if (play) persist(play)
  },

  updateMeta: (fn) => {
    const { play } = get()
    if (!play) return
    const draft = structuredClone(play)
    fn(draft)
    draft.updatedAt = Date.now()
    set({ play: draft })
    persist(draft)
  },

  undo: () => {
    const { play, undoStack, redoStack } = get()
    if (!play || undoStack.length === 0) return
    const prev = undoStack[undoStack.length - 1]
    const draft = structuredClone(play)
    const redo = [...redoStack, structuredClone(play.doc)]
    draft.doc = prev
    draft.updatedAt = Date.now()
    set({
      play: draft,
      undoStack: undoStack.slice(0, -1),
      redoStack: redo,
      selection: null,
      frameIndex: Math.min(get().frameIndex, prev.frames.length - 1),
    })
    persist(draft)
  },

  redo: () => {
    const { play, undoStack, redoStack } = get()
    if (!play || redoStack.length === 0) return
    const next = redoStack[redoStack.length - 1]
    const draft = structuredClone(play)
    const undo = [...undoStack, structuredClone(play.doc)]
    draft.doc = next
    draft.updatedAt = Date.now()
    set({
      play: draft,
      undoStack: undo,
      redoStack: redoStack.slice(0, -1),
      selection: null,
      frameIndex: Math.min(get().frameIndex, next.frames.length - 1),
    })
    persist(draft)
  },
}))
