/** Image exports: single composite image and per-frame diagram images. */

import JSZip from 'jszip'
import type { PlayRecord } from '../model/types'
import { courtAspect, downloadBlob, frameToCanvas, safeFilename } from './raster'

export interface SingleImageOptions {
  layout: 'grid' | 'row' | 'images'
  titleAndDescription: boolean
  padding: boolean
  printerFriendly?: boolean
}

export interface DiagramImagesOptions {
  widthPx: 720 | 1080 | 1920
  frameNumbers: boolean
  printerFriendly: boolean
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(/\s+/)
  const lines: string[] = []
  let line = ''
  for (const w of words) {
    const test = line ? `${line} ${w}` : w
    if (ctx.measureText(test).width > maxW && line) {
      lines.push(line)
      line = w
    } else line = test
  }
  if (line) lines.push(line)
  return lines
}

export async function exportSingleImage(play: PlayRecord, opts: SingleImageOptions): Promise<Blob> {
  const aspect = courtAspect(play.doc)
  const frames = play.doc.frames
  const cols = opts.layout === 'row' ? 1 : Math.min(3, Math.max(2, Math.ceil(Math.sqrt(frames.length))))
  const frameW = opts.layout === 'row' ? 560 : 440
  const frameH = Math.round(frameW * aspect)
  const pad = opts.padding ? 40 : 16
  const gap = 18
  const textW = opts.layout === 'row' ? 420 : frameW

  // pre-render frames
  const rendered = await Promise.all(
    frames.map((f) => frameToCanvas(play.doc, f, { widthPx: frameW * 2, grayscale: opts.printerFriendly })),
  )

  // measure
  const measure = document.createElement('canvas').getContext('2d')!
  measure.font = '15px sans-serif'
  const instrLines = frames.map((f) =>
    f.instructions.trim() && opts.layout !== 'images' ? wrapText(measure, f.instructions, textW) : [],
  )

  const headerH = opts.titleAndDescription
    ? 56 + (play.description.trim() ? wrapText(measure, play.description, cols * (frameW + gap) - gap).length * 20 + 8 : 0)
    : 0

  let width: number
  let height: number
  if (opts.layout === 'row') {
    width = pad * 2 + frameW + gap + textW
    height = pad * 2 + headerH + frames.reduce((acc) => acc + frameH + gap, 0)
  } else {
    width = pad * 2 + cols * frameW + (cols - 1) * gap
    const rows: number[] = []
    for (let i = 0; i < frames.length; i += cols) {
      const textH = Math.max(...instrLines.slice(i, i + cols).map((l) => l.length), 0) * 20
      rows.push(frameH + (textH ? textH + 10 : 0) + gap)
    }
    height = pad * 2 + headerH + rows.reduce((a, b) => a + b, 0)
  }

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)

  let y = pad
  if (opts.titleAndDescription) {
    ctx.fillStyle = '#111827'
    ctx.font = 'bold 26px sans-serif'
    ctx.fillText(play.name || 'Untitled play', pad, y + 26)
    y += 40
    if (play.description.trim()) {
      ctx.fillStyle = '#52525b'
      ctx.font = '15px sans-serif'
      for (const line of wrapText(ctx, play.description, width - pad * 2)) {
        ctx.fillText(line, pad, y + 15)
        y += 20
      }
      y += 8
    }
    y += 8
  }

  if (opts.layout === 'row') {
    for (let i = 0; i < frames.length; i++) {
      ctx.drawImage(rendered[i], pad, y, frameW, frameH)
      ctx.fillStyle = '#3f3f46'
      ctx.font = '15px sans-serif'
      instrLines[i].forEach((line, k) => ctx.fillText(line, pad + frameW + gap, y + 20 + k * 20))
      y += frameH + gap
    }
  } else {
    for (let i = 0; i < frames.length; i += cols) {
      let rowTextH = 0
      for (let j = 0; j < Math.min(cols, frames.length - i); j++) {
        const x = pad + j * (frameW + gap)
        ctx.drawImage(rendered[i + j], x, y, frameW, frameH)
        ctx.fillStyle = '#3f3f46'
        ctx.font = '15px sans-serif'
        instrLines[i + j].forEach((line, k) => ctx.fillText(line, x, y + frameH + 22 + k * 20))
        rowTextH = Math.max(rowTextH, instrLines[i + j].length * 20 + (instrLines[i + j].length ? 10 : 0))
      }
      y += frameH + rowTextH + gap
    }
  }

  return new Promise((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'))
}

export async function exportDiagramImages(plays: PlayRecord[], opts: DiagramImagesOptions): Promise<void> {
  const zip = new JSZip()
  for (const play of plays) {
    const folder = plays.length > 1 ? zip.folder(safeFilename(play.name))! : zip
    for (let i = 0; i < play.doc.frames.length; i++) {
      const canvas = await frameToCanvas(play.doc, play.doc.frames[i], {
        widthPx: opts.widthPx,
        grayscale: opts.printerFriendly,
      })
      if (opts.frameNumbers) {
        const ctx = canvas.getContext('2d')!
        ctx.filter = 'none'
        const s = canvas.width / 24
        ctx.fillStyle = 'rgba(24,24,27,0.85)'
        ctx.beginPath()
        ctx.roundRect(s * 0.5, s * 0.5, s * 1.4, s * 1.4, s * 0.3)
        ctx.fill()
        ctx.fillStyle = '#ffffff'
        ctx.font = `bold ${s}px sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(String(i + 1), s * 1.2, s * 1.25)
      }
      const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'))
      folder.file(`frame-${String(i + 1).padStart(2, '0')}.png`, blob)
    }
  }
  if (plays.length === 1 && plays[0].doc.frames.length === 1) {
    // single frame: download the png directly
    const file = Object.values(zip.files)[0]
    downloadBlob(await file.async('blob'), `${safeFilename(plays[0].name)}.png`)
    return
  }
  const blob = await zip.generateAsync({ type: 'blob' })
  const name = plays.length === 1 ? safeFilename(plays[0].name) : 'plays'
  downloadBlob(blob, `${name}-diagrams.zip`)
}
