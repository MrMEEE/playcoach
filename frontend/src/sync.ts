/** Offline-first sync engine: full-state exchange with last-write-wins.
 *  Pushes all local records + tombstones, merges the server's response
 *  back into IndexedDB. Runs after login, on an interval, on reconnect
 *  and on demand. */

import { db } from './db'
import { getToken, postSync } from './api'

export type SyncStatus = 'idle' | 'syncing' | 'synced' | 'offline' | 'error' | 'signed-out'

let status: SyncStatus = getToken() ? 'idle' : 'signed-out'
let lastSyncedAt: number | null = null
let timer: ReturnType<typeof setInterval> | null = null
let inFlight = false

const listeners = new Set<() => void>()

export function getSyncStatus(): { status: SyncStatus; lastSyncedAt: number | null } {
  return { status, lastSyncedAt }
}

export function onSyncChange(fn: () => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

function setStatus(s: SyncStatus): void {
  status = s
  for (const fn of listeners) fn()
}

export async function syncNow(): Promise<void> {
  if (inFlight) return
  if (!getToken()) {
    setStatus('signed-out')
    return
  }
  if (!navigator.onLine) {
    setStatus('offline')
    return
  }
  inFlight = true
  setStatus('syncing')
  try {
    const [plays, playbooks, tombstones] = await Promise.all([
      db.plays.toArray(),
      db.playbooks.toArray(),
      db.tombstones.toArray(),
    ])
    const deleted_plays: Record<string, number> = {}
    const deleted_playbooks: Record<string, number> = {}
    for (const t of tombstones) {
      if (t.type === 'play') deleted_plays[t.id] = t.deletedAt
      else deleted_playbooks[t.id] = t.deletedAt
    }

    const res = await postSync({ plays, playbooks, deleted_plays, deleted_playbooks })

    // merge server state back (server wins only with a newer updatedAt)
    await db.transaction('rw', db.plays, db.playbooks, db.tombstones, async () => {
      const localPlays = new Map((await db.plays.toArray()).map((p) => [p.id, p.updatedAt]))
      for (const p of res.plays) {
        const local = localPlays.get(p.id)
        if (local === undefined || p.updatedAt > local) await db.plays.put(p)
      }
      const localBooks = new Map((await db.playbooks.toArray()).map((p) => [p.id, p.updatedAt]))
      for (const b of res.playbooks) {
        const local = localBooks.get(b.id)
        if (local === undefined || b.updatedAt > local) await db.playbooks.put(b)
      }
      if (res.deleted_plays.length) await db.plays.bulkDelete(res.deleted_plays)
      if (res.deleted_playbooks.length) await db.playbooks.bulkDelete(res.deleted_playbooks)
      await db.tombstones.clear()
    })

    lastSyncedAt = Date.now()
    setStatus('synced')
  } catch (e) {
    console.error('sync failed', e)
    setStatus(navigator.onLine ? 'error' : 'offline')
  } finally {
    inFlight = false
  }
}

export function startSyncLoop(): void {
  if (timer) return
  timer = setInterval(() => void syncNow(), 60_000)
  window.addEventListener('online', () => void syncNow())
  window.addEventListener('playcoach-auth', () => void syncNow())
  if (getToken()) void syncNow()
}
