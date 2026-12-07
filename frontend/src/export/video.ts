/** Video export: renders the play animation onto a canvas and records it
 *  with MediaRecorder (MP4 where the browser supports it, else WebM). */

import type { PlayRecord } from '../model/types'
import { buildSchedule, sceneAt } from '../model/animate'
import { courtSize } from '../model/court'
import { frameSvgMarkup, courtAspect } from './raster'
import { MAX_VIDEO_SECONDS } from './estimate'
import { OFFENSE_COLOR, DEFENSE_COLOR } from '../components/FrameScene'

export interface VideoOptions {
  aspect: 'original' | 'square' | 'portrait' | 'landscape'
  quality: 'low' | 'medium' | 'high'
  speed: 0.5 | 1 | 1.5 | 2
}

const MAX_SECONDS = MAX_VIDEO_SECONDS

function pickMime(): string {
  const candidates = [
    'video/mp4;codecs=avc1',
    'video/mp4',
    'video/webm;codecs=vp9',
    'video/webm',
  ]
  for (const m of candidates) if (MediaRecorder.isTypeSupported(m)) return m
  return ''
}

export async function exportVideo(
  play: PlayRecord,
  opts: VideoOptions,
  onProgress?: (fraction: number) => void,
): Promise<{ blob: Blob; extension: string }> {
  const doc = play.doc
  const schedule = buildSchedule(doc)
  const durationSec = Math.min(MAX_SECONDS, schedule.total / opts.speed)

  // court background rendered once from the SVG (without entities)
  const bgMarkup = frameSvgMarkup(doc, {
    ...doc.frames[0],
    positions: {},
    cones: [],
    actions: [],
    ball: { holder: null, pos: null },
    timeline: [],
  })
  const bgImg = new Image()
  await new Promise<void>((resolve, reject) => {
    bgImg.onload = () => resolve()
    bgImg.onerror = () => reject(new Error('court render failed'))
    bgImg.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(bgMarkup)}`
  })

  const courtAsp = courtAspect(doc) // h / w
  const base = { low: 720, medium: 1080, high: 1440 }[opts.quality]

  let width: number
  let height: number
  switch (opts.aspect) {
    case 'square':
      width = height = base
      break
    case 'portrait':
      width = Math.round((base * 9) / 16)
      height = base
      break
    case 'landscape':
      width = base
      height = Math.round((base * 9) / 16)
      break
    default:
      width = Math.round(base / courtAsp)
      height = base
  }
  width += width % 2
  height += height % 2

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!

  // court fit (contain) inside the canvas
  const courtW = Math.min(width, height / courtAsp)
  const courtH = courtW * courtAsp
  const offX = (width - courtW) / 2
  const offY = (height - courtH) / 2

  const { w: courtMeters, l: courtMetersL } = courtSize(doc.league, doc.courtType)
  const margin = 0.6
  const scale = courtW / (courtMeters + margin * 2)
  const toPx = (x: number, y: number): [number, number] => [
    offX + (x + margin) * scale,
    offY + (y + margin) * scale,
  ]
  void courtMetersL

  const playerR = 0.55 * scale

  const drawScene = (t: number) => {
    // blurred backdrop fill for non-original aspects
    ctx.fillStyle = '#0c0a09'
    ctx.fillRect(0, 0, width, height)
    if (opts.aspect !== 'original') {
      ctx.save()
      ctx.filter = 'blur(28px) brightness(0.55)'
      const bw = Math.max(width, height / courtAsp) * 1.2
      ctx.drawImage(bgImg, (width - bw) / 2, (height - bw * courtAsp) / 2, bw, bw * courtAsp)
      ctx.restore()
    }
    ctx.drawImage(bgImg, offX, offY, courtW, courtH)

    const scene = sceneAt(doc, schedule, t * opts.speed)
    for (const p of doc.players) {
      const pos = scene.positions[p.id]
      if (!pos) continue
      const [x, y] = toPx(pos.x, pos.y)
      ctx.beginPath()
      ctx.arc(x, y, playerR, 0, Math.PI * 2)
      if (p.team === 'offense') {
        ctx.fillStyle = OFFENSE_COLOR
        ctx.fill()
        ctx.fillStyle = '#fff'
      } else {
        ctx.fillStyle = '#f8fafc'
        ctx.fill()
        ctx.lineWidth = playerR * 0.18
        ctx.strokeStyle = DEFENSE_COLOR
        ctx.stroke()
        ctx.fillStyle = DEFENSE_COLOR
      }
      ctx.font = `bold ${playerR}px sans-serif`
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(p.label.toUpperCase(), x, y + playerR * 0.06)

      if (scene.ball.holder === p.id) {
        ctx.beginPath()
        ctx.arc(x + playerR * 0.95, y - playerR * 0.95, playerR * 0.45, 0, Math.PI * 2)
        ctx.fillStyle = '#c2540a'
        ctx.fill()
      }
    }
    const loose = scene.ballFlight ?? (scene.ball.holder === null ? scene.ball.pos : null)
    if (loose) {
      const [x, y] = toPx(loose.x, loose.y)
      ctx.beginPath()
      ctx.arc(x, y, playerR * 0.5, 0, Math.PI * 2)
      ctx.fillStyle = '#c2540a'
      ctx.fill()
      ctx.lineWidth = 1.5
      ctx.strokeStyle = '#7c2d12'
      ctx.stroke()
    }
  }

  const mime = pickMime()
  const stream = canvas.captureStream(30)
  const recorder = new MediaRecorder(stream, {
    mimeType: mime || undefined,
    videoBitsPerSecond: { low: 2_500_000, medium: 5_000_000, high: 9_000_000 }[opts.quality],
  })
  const chunks: Blob[] = []
  recorder.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data)

  drawScene(0)
  recorder.start(250)

  await new Promise<void>((resolve) => {
    const t0 = performance.now()
    const tick = () => {
      const elapsed = (performance.now() - t0) / 1000
      if (elapsed >= durationSec) {
        drawScene(durationSec)
        resolve()
        return
      }
      drawScene(elapsed)
      onProgress?.(elapsed / durationSec)
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })

  const done = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve()
  })
  recorder.stop()
  await done

  const type = mime || 'video/webm'
  const extension = type.includes('mp4') ? 'mp4' : 'webm'
  return { blob: new Blob(chunks, { type }), extension }
}
