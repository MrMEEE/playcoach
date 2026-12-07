/** PDF exports with jsPDF: single plays, multiple plays and whole playbooks. */

import { jsPDF } from 'jspdf'
import type { PlaybookRecord, PlayRecord } from '../model/types'
import { courtAspect, frameToPngDataUrl } from './raster'

export interface PdfOptions {
  layout: 'grid' | 'row' | 'images'
  imageSize: 'small' | 'large'
  printerFriendly: boolean
  pageBreakBetweenPlays: boolean
}

// A4 portrait in mm
const PAGE_W = 210
const PAGE_H = 297
const MARGIN = 16
const CONTENT_W = PAGE_W - MARGIN * 2

interface Cursor {
  pdf: jsPDF
  y: number
}

function ensureSpace(c: Cursor, needed: number): void {
  if (c.y + needed > PAGE_H - MARGIN) {
    c.pdf.addPage()
    c.y = MARGIN
  }
}

function writeWrapped(c: Cursor, text: string, size: number, color = '#27272a', maxW = CONTENT_W): void {
  if (!text.trim()) return
  c.pdf.setFontSize(size)
  c.pdf.setTextColor(color)
  const lines = c.pdf.splitTextToSize(text, maxW) as string[]
  const lineH = size * 0.42
  for (const line of lines) {
    ensureSpace(c, lineH)
    c.pdf.text(line, MARGIN, c.y)
    c.y += lineH
  }
}

/** Renders one play into the pdf at the cursor; returns nothing. */
async function writePlay(c: Cursor, play: PlayRecord, opts: PdfOptions, sectionName?: string): Promise<void> {
  const aspect = courtAspect(play.doc)
  const raster = { widthPx: opts.imageSize === 'large' ? 900 : 640, grayscale: opts.printerFriendly }

  if (sectionName) {
    ensureSpace(c, 8)
    c.pdf.setFontSize(9)
    c.pdf.setTextColor('#71717a')
    c.pdf.text(sectionName.toUpperCase(), MARGIN, c.y)
    c.y += 6
  }

  ensureSpace(c, 12)
  c.pdf.setFontSize(16)
  c.pdf.setTextColor('#111827')
  c.pdf.text(play.name || 'Untitled play', MARGIN, c.y)
  c.y += 8
  writeWrapped(c, play.description, 10, '#52525b')
  c.y += 2

  const frames = play.doc.frames

  if (opts.layout === 'grid' || opts.layout === 'images') {
    const cols = opts.imageSize === 'large' ? 2 : 3
    const gap = 5
    const imgW = (CONTENT_W - gap * (cols - 1)) / cols
    const imgH = imgW * aspect
    for (let i = 0; i < frames.length; i += cols) {
      const rowFrames = frames.slice(i, i + cols)
      ensureSpace(c, imgH + 6)
      const rowY = c.y
      let maxTextH = 0
      for (let j = 0; j < rowFrames.length; j++) {
        const x = MARGIN + j * (imgW + gap)
        const png = await frameToPngDataUrl(play.doc, rowFrames[j], raster)
        c.pdf.addImage(png, 'PNG', x, rowY, imgW, imgH)
        c.pdf.setFontSize(8)
        c.pdf.setTextColor('#71717a')
        c.pdf.text(String(i + j + 1), x + 1.5, rowY + 4)
        if (opts.layout === 'grid' && rowFrames[j].instructions.trim()) {
          c.pdf.setFontSize(8.5)
          c.pdf.setTextColor('#3f3f46')
          const lines = c.pdf.splitTextToSize(rowFrames[j].instructions, imgW) as string[]
          lines.forEach((line, k) => c.pdf.text(line, x, rowY + imgH + 4 + k * 3.6))
          maxTextH = Math.max(maxTextH, lines.length * 3.6 + 4)
        }
      }
      c.y = rowY + imgH + maxTextH + 5
    }
  } else {
    // row layout: one frame per row, instructions beside
    const imgW = opts.imageSize === 'large' ? 95 : 75
    const imgH = imgW * aspect
    for (let i = 0; i < frames.length; i++) {
      ensureSpace(c, imgH + 5)
      const png = await frameToPngDataUrl(play.doc, frames[i], raster)
      c.pdf.addImage(png, 'PNG', MARGIN, c.y, imgW, imgH)
      c.pdf.setFontSize(8)
      c.pdf.setTextColor('#71717a')
      c.pdf.text(String(i + 1), MARGIN + 1.5, c.y + 4)
      if (frames[i].instructions.trim()) {
        c.pdf.setFontSize(9)
        c.pdf.setTextColor('#3f3f46')
        const tx = MARGIN + imgW + 6
        const lines = c.pdf.splitTextToSize(frames[i].instructions, CONTENT_W - imgW - 6) as string[]
        lines.forEach((line, k) => c.pdf.text(line, tx, c.y + 5 + k * 4))
      }
      c.y += imgH + 5
    }
  }
}

export async function exportPlaysPdf(plays: PlayRecord[], opts: PdfOptions): Promise<Blob> {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
  const c: Cursor = { pdf, y: MARGIN }
  for (let i = 0; i < plays.length; i++) {
    if (i > 0) {
      if (opts.pageBreakBetweenPlays) {
        pdf.addPage()
        c.y = MARGIN
      } else {
        c.y += 10
      }
    }
    await writePlay(c, plays[i], opts)
  }
  return pdf.output('blob')
}

export async function exportPlaybookPdf(
  playbook: PlaybookRecord,
  playMap: Map<string, PlayRecord>,
  opts: PdfOptions,
  authorName = '',
): Promise<Blob> {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' })

  // page 1: cover
  pdf.setFillColor('#18181b')
  pdf.rect(0, 0, PAGE_W, PAGE_H, 'F')
  pdf.setTextColor('#ffffff')
  pdf.setFontSize(30)
  const title = playbook.title || 'Untitled playbook'
  pdf.text(pdf.splitTextToSize(title, CONTENT_W) as string[], PAGE_W / 2, PAGE_H / 2 - 10, { align: 'center' })
  pdf.setFontSize(11)
  pdf.setTextColor('#f97316')
  pdf.text('PLAYBOOK', PAGE_W / 2, PAGE_H / 2 - 28, { align: 'center' })

  // page 2: foreword + TOC (filled afterwards)
  pdf.addPage()

  // content pages
  const entries = playbook.entries
  const toc: { name: string; section: string | null; page: number }[] = []
  let currentSection: string | null = null
  const c: Cursor = { pdf, y: MARGIN }
  let first = true
  pdf.addPage()

  for (const entry of entries) {
    if (entry.kind === 'section') {
      currentSection = entry.title
      continue
    }
    const play = playMap.get(entry.playId)
    if (!play) continue
    if (!first) {
      if (opts.pageBreakBetweenPlays) {
        pdf.addPage()
        c.y = MARGIN
      } else {
        c.y += 10
      }
    }
    first = false
    toc.push({ name: play.name || 'Untitled play', section: currentSection, page: pdf.getNumberOfPages() })
    await writePlay(c, play, opts, currentSection ?? undefined)
  }

  // fill the foreword page
  pdf.setPage(2)
  const f: Cursor = { pdf, y: MARGIN + 6 }
  pdf.setFontSize(20)
  pdf.setTextColor('#111827')
  pdf.text(title, MARGIN, f.y)
  f.y += 10
  writeWrapped(f, playbook.description, 10.5, '#3f3f46')
  f.y += 4
  pdf.setFontSize(9)
  pdf.setTextColor('#71717a')
  pdf.text(
    [authorName, new Date().toLocaleDateString()].filter(Boolean).join(' · '),
    MARGIN,
    f.y,
  )
  f.y += 10
  pdf.setFontSize(13)
  pdf.setTextColor('#111827')
  pdf.text('Contents', MARGIN, f.y)
  f.y += 7
  let lastSection: string | null = null
  for (const t of toc) {
    if (t.section !== lastSection && t.section) {
      pdf.setFontSize(9)
      pdf.setTextColor('#71717a')
      pdf.text(t.section.toUpperCase(), MARGIN, f.y)
      f.y += 5
      lastSection = t.section
    }
    pdf.setFontSize(10.5)
    pdf.setTextColor('#27272a')
    pdf.text(t.name, MARGIN + 3, f.y)
    pdf.text(String(t.page), PAGE_W - MARGIN, f.y, { align: 'right' })
    f.y += 5.5
  }

  return pdf.output('blob')
}
