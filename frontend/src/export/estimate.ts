import type { PlayRecord } from '../model/types'
import { buildSchedule } from '../model/animate'

export const MAX_VIDEO_SECONDS = 120

export function estimateVideoSeconds(play: PlayRecord, speed: number): number {
  const schedule = buildSchedule(play.doc)
  return Math.min(MAX_VIDEO_SECONDS, schedule.total / speed)
}
