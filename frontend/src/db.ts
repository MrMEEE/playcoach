import Dexie, { type EntityTable } from 'dexie'
import type { PlaybookRecord, PlayRecord } from './model/types'

export const db = new Dexie('playcoach') as Dexie & {
  plays: EntityTable<PlayRecord, 'id'>
  playbooks: EntityTable<PlaybookRecord, 'id'>
}

db.version(1).stores({
  plays: 'id, name, updatedAt, *labels',
})

db.version(2).stores({
  plays: 'id, name, updatedAt, *labels',
  playbooks: 'id, title, updatedAt',
})
