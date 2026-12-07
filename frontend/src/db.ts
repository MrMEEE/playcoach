import Dexie, { type EntityTable } from 'dexie'
import type { PlayRecord } from './model/types'

export const db = new Dexie('playcoach') as Dexie & {
  plays: EntityTable<PlayRecord, 'id'>
}

db.version(1).stores({
  plays: 'id, name, updatedAt, *labels',
})
