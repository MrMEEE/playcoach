import Dexie, { type EntityTable } from 'dexie'
import type { PlaybookRecord, PlayRecord } from './model/types'

export interface Tombstone {
  id: string
  type: 'play' | 'playbook'
  deletedAt: number
}

export const db = new Dexie('playcoach') as Dexie & {
  plays: EntityTable<PlayRecord, 'id'>
  playbooks: EntityTable<PlaybookRecord, 'id'>
  tombstones: EntityTable<Tombstone, 'id'>
}

db.version(1).stores({
  plays: 'id, name, updatedAt, *labels',
})

db.version(2).stores({
  plays: 'id, name, updatedAt, *labels',
  playbooks: 'id, title, updatedAt',
})

db.version(3).stores({
  plays: 'id, name, updatedAt, *labels',
  playbooks: 'id, title, updatedAt',
  tombstones: 'id, type',
})

export async function deletePlayWithTombstone(id: string): Promise<void> {
  await db.plays.delete(id)
  await db.tombstones.put({ id, type: 'play', deletedAt: Date.now() })
}

export async function deletePlaybookWithTombstone(id: string): Promise<void> {
  await db.playbooks.delete(id)
  await db.tombstones.put({ id, type: 'playbook', deletedAt: Date.now() })
}
