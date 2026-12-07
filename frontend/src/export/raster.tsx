/** Client-side rasterization: React SVG scene -> PNG data URLs / canvases. */

import { renderToStaticMarkup } from 'react-dom/server'
import type { Frame, PlayDocument } from '../model/types'
import { courtSize } from '../model/court'
import CourtSVG from '../components/CourtSVG'
import FrameScene from '../components/FrameScene'

export function frameSvgMarkup(doc: PlayDocument, frame: Frame): string {
  const markup = renderToStaticMarkup(
    <CourtSVG league={doc.league} courtType={doc.courtType}>
      <FrameScene doc={doc} frame={frame} />
    </CourtSVG>,
  )
  // React omits xmlns, but standalone SVG images require it
  return markup.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"')
}

export interface RasterOptions {
  widthPx: number
  grayscale?: boolean
}

/** Aspect ratio (height / width) of a play's court including margins. */
export function courtAspect(doc: PlayDocument): number {
  const { w, l } = courtSize(doc.league, doc.courtType)
  const margin = 0.6
  return (l + margin * 2) / (w + margin * 2)
}

export async function svgToCanvas(svgMarkup: string, opts: RasterOptions, aspect: number): Promise<HTMLCanvasElement> {
  const canvas = document.createElement('canvas')
  canvas.width = opts.widthPx
  canvas.height = Math.round(opts.widthPx * aspect)
  const ctx = canvas.getContext('2d')!
  const img = new Image()
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve()
    img.onerror = () => reject(new Error('Failed to rasterize SVG'))
    img.src = url
  })
  if (opts.grayscale) ctx.filter = 'grayscale(1)'
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas
}

export async function frameToCanvas(
  doc: PlayDocument,
  frame: Frame,
  opts: RasterOptions,
): Promise<HTMLCanvasElement> {
  return svgToCanvas(frameSvgMarkup(doc, frame), opts, courtAspect(doc))
}

export async function frameToPngDataUrl(
  doc: PlayDocument,
  frame: Frame,
  opts: RasterOptions,
): Promise<string> {
  const canvas = await frameToCanvas(doc, frame, opts)
  return canvas.toDataURL('image/png')
}

export { downloadBlob, safeFilename } from './download'
