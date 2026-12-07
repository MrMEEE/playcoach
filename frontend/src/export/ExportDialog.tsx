import { useState } from 'react'
import type { PlaybookRecord, PlayRecord } from '../model/types'
import CourtSVG from '../components/CourtSVG'
import FrameScene from '../components/FrameScene'
import { downloadBlob, safeFilename } from './download'
import type { PdfOptions } from './pdf'
import { estimateVideoSeconds } from './estimate'

type Format = 'pdf' | 'single-image' | 'diagram-images' | 'video'

export default function ExportDialog({
  plays,
  playbook,
  playMap,
  onClose,
}: {
  plays: PlayRecord[]
  /** When set, exports the whole playbook (PDF only). */
  playbook?: PlaybookRecord
  playMap?: Map<string, PlayRecord>
  onClose: () => void
}) {
  const [format, setFormat] = useState<Format>('pdf')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  // pdf options
  const [layout, setLayout] = useState<'grid' | 'row' | 'images'>('grid')
  const [imageSize, setImageSize] = useState<'small' | 'large'>('small')
  const [printerFriendly, setPrinterFriendly] = useState(false)
  const [pageBreak, setPageBreak] = useState(true)
  // image options
  const [titleAndDescription, setTitleAndDescription] = useState(true)
  const [padding, setPadding] = useState(true)
  const [diagramWidth, setDiagramWidth] = useState<720 | 1080 | 1920>(1080)
  const [frameNumbers, setFrameNumbers] = useState(true)
  // video options
  const [vAspect, setVAspect] = useState<'original' | 'square' | 'portrait' | 'landscape'>('original')
  const [vQuality, setVQuality] = useState<'low' | 'medium' | 'high'>('medium')
  const [vSpeed, setVSpeed] = useState<0.5 | 1 | 1.5 | 2>(1)

  const previewPlay = plays[0] ?? (playbook && playMap ? playMap.get((playbook.entries.find((e) => e.kind === 'play') as { playId: string } | undefined)?.playId ?? '') : undefined)

  const isPlaybook = !!playbook
  const formats: { id: Format; label: string; disabled?: boolean }[] = [
    { id: 'pdf', label: 'PDF' },
    { id: 'single-image', label: 'Single Image', disabled: isPlaybook },
    { id: 'diagram-images', label: 'Diagram Images', disabled: isPlaybook },
    { id: 'video', label: 'Video', disabled: isPlaybook },
  ]

  const run = async () => {
    setBusy(true)
    setError(null)
    try {
      const pdfOpts: PdfOptions = { layout, imageSize, printerFriendly, pageBreakBetweenPlays: pageBreak }
      if (format === 'pdf') {
        const { exportPlaysPdf, exportPlaybookPdf } = await import('./pdf')
        if (playbook && playMap) {
          const blob = await exportPlaybookPdf(playbook, playMap, pdfOpts)
          downloadBlob(blob, `${safeFilename(playbook.title || 'playbook')}.pdf`)
        } else {
          const blob = await exportPlaysPdf(plays, pdfOpts)
          downloadBlob(blob, `${plays.length === 1 ? safeFilename(plays[0].name) : 'plays'}.pdf`)
        }
      } else if (format === 'single-image') {
        const { exportSingleImage } = await import('./images')
        if (plays.length === 1) {
          const blob = await exportSingleImage(plays[0], { layout, titleAndDescription, padding, printerFriendly })
          downloadBlob(blob, `${safeFilename(plays[0].name)}.png`)
        } else {
          const { default: JSZip } = await import('jszip')
          const zip = new JSZip()
          for (const p of plays) {
            const blob = await exportSingleImage(p, { layout, titleAndDescription, padding, printerFriendly })
            zip.file(`${safeFilename(p.name)}.png`, blob)
          }
          downloadBlob(await zip.generateAsync({ type: 'blob' }), 'plays-images.zip')
        }
      } else if (format === 'diagram-images') {
        const { exportDiagramImages } = await import('./images')
        await exportDiagramImages(plays, { widthPx: diagramWidth, frameNumbers, printerFriendly })
      } else if (format === 'video') {
        const { exportVideo } = await import('./video')
        if (plays.length === 1) {
          setProgress(0)
          const { blob, extension } = await exportVideo(plays[0], { aspect: vAspect, quality: vQuality, speed: vSpeed }, setProgress)
          downloadBlob(blob, `${safeFilename(plays[0].name)}.${extension}`)
        } else {
          const { default: JSZip } = await import('jszip')
          const zip = new JSZip()
          for (let i = 0; i < plays.length; i++) {
            setProgress(0)
            const { blob, extension } = await exportVideo(plays[i], { aspect: vAspect, quality: vQuality, speed: vSpeed }, (f) =>
              setProgress((i + f) / plays.length),
            )
            zip.file(`${safeFilename(plays[i].name)}.${extension}`, blob)
          }
          downloadBlob(await zip.generateAsync({ type: 'blob' }), 'plays-videos.zip')
        }
        setProgress(null)
      }
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Export failed')
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onClick={busy ? undefined : onClose}>
      <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl border border-zinc-800 bg-zinc-900 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="border-b border-zinc-800 p-4">
          <h2 className="text-lg font-semibold">
            Export {playbook ? (playbook.title || 'playbook') : plays.length === 1 ? plays[0].name || 'play' : `${plays.length} plays`}
          </h2>
        </div>

        <div className="flex min-h-0 flex-1 gap-4 overflow-y-auto p-4">
          <div className="w-56 shrink-0 space-y-4">
            <div className="flex flex-col gap-1">
              {formats.map((f) => (
                <button
                  key={f.id}
                  disabled={f.disabled}
                  onClick={() => setFormat(f.id)}
                  className={`rounded-xl px-3 py-2 text-left text-sm font-medium transition-colors disabled:opacity-30 ${
                    format === f.id ? 'bg-orange-600 text-white' : 'bg-zinc-800/60 text-zinc-300 hover:bg-zinc-800'
                  }`}
                >
                  {f.label}
                </button>
              ))}
              {isPlaybook && <p className="px-1 text-[10px] text-zinc-600">A playbook exports as a PDF. Select plays on the dashboard for images or video.</p>}
            </div>

            <div className="space-y-3 border-t border-zinc-800 pt-3 text-sm">
              {(format === 'pdf' || format === 'single-image') && (
                <Choice
                  label="Content layout"
                  options={[['grid', 'Grid'], ['row', 'Row'], ['images', 'Images only']]}
                  value={layout}
                  onChange={(v) => setLayout(v as typeof layout)}
                />
              )}
              {format === 'pdf' && (
                <>
                  <Choice label="Image size" options={[['small', 'Small'], ['large', 'Large']]} value={imageSize} onChange={(v) => setImageSize(v as typeof imageSize)} />
                  {(plays.length > 1 || isPlaybook) && (
                    <Toggle label="Page break between plays" value={pageBreak} onChange={setPageBreak} />
                  )}
                  <Toggle label="Printer-friendly" value={printerFriendly} onChange={setPrinterFriendly} />
                </>
              )}
              {format === 'single-image' && (
                <>
                  <Toggle label="Title and description" value={titleAndDescription} onChange={setTitleAndDescription} />
                  <Toggle label="Padding" value={padding} onChange={setPadding} />
                </>
              )}
              {format === 'diagram-images' && (
                <>
                  <Choice label="Image size" options={[['720', '720 px'], ['1080', '1080 px'], ['1920', '1920 px']]} value={String(diagramWidth)} onChange={(v) => setDiagramWidth(Number(v) as typeof diagramWidth)} />
                  <Toggle label="Diagram numbers" value={frameNumbers} onChange={setFrameNumbers} />
                  <Toggle label="Printer-friendly" value={printerFriendly} onChange={setPrinterFriendly} />
                </>
              )}
              {format === 'video' && (
                <>
                  <Choice label="Aspect ratio" options={[['original', 'Original'], ['square', 'Square'], ['portrait', 'Portrait'], ['landscape', 'Landscape']]} value={vAspect} onChange={(v) => setVAspect(v as typeof vAspect)} />
                  <Choice label="Quality" options={[['low', 'Low'], ['medium', 'Medium'], ['high', 'High']]} value={vQuality} onChange={(v) => setVQuality(v as typeof vQuality)} />
                  <Choice label="Playback speed" options={[['0.5', '0.5×'], ['1', '1×'], ['1.5', '1.5×'], ['2', '2×']]} value={String(vSpeed)} onChange={(v) => setVSpeed(Number(v) as typeof vSpeed)} />
                  {plays[0] && (
                    <p className="text-xs text-zinc-500">
                      Estimated length: ~{Math.ceil(estimateVideoSeconds(plays[0], vSpeed))}s (recorded in real time)
                    </p>
                  )}
                </>
              )}
            </div>
          </div>

          {/* preview */}
          <div className="min-w-0 flex-1">
            {previewPlay ? (
              <div className={`overflow-hidden rounded-xl border border-zinc-800 ${printerFriendly ? 'grayscale' : ''}`}>
                <CourtSVG league={previewPlay.doc.league} courtType={previewPlay.doc.courtType} className="pointer-events-none w-full">
                  <FrameScene doc={previewPlay.doc} frame={previewPlay.doc.frames[0]} />
                </CourtSVG>
              </div>
            ) : (
              <p className="p-6 text-center text-sm text-zinc-500">Nothing to preview.</p>
            )}
            {error && <p className="mt-3 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300">{error}</p>}
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-zinc-800 p-3">
          <button onClick={onClose} disabled={busy} className="rounded-xl px-4 py-2 text-sm font-medium text-zinc-400 hover:bg-zinc-800 disabled:opacity-40">
            Cancel
          </button>
          <button
            onClick={() => void run()}
            disabled={busy || (!playbook && plays.length === 0)}
            className="rounded-xl bg-orange-600 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-orange-500 disabled:opacity-40"
          >
            {busy ? (progress !== null ? `Recording… ${Math.round(progress * 100)}%` : 'Exporting…') : 'Download'}
          </button>
        </div>
      </div>
    </div>
  )
}

function Choice({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: [string, string][]
  value: string
  onChange: (v: string) => void
}) {
  return (
    <div>
      <p className="mb-1 text-xs font-medium text-zinc-400">{label}</p>
      <div className="flex flex-wrap gap-1">
        {options.map(([v, t]) => (
          <button
            key={v}
            onClick={() => onChange(v)}
            className={`rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
              value === v ? 'bg-zinc-100 text-zinc-900' : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700'
            }`}
          >
            {t}
          </button>
        ))}
      </div>
    </div>
  )
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button onClick={() => onChange(!value)} className="flex w-full items-center justify-between text-sm">
      <span className="text-zinc-300">{label}</span>
      <span className={`relative h-5 w-9 rounded-full transition-colors ${value ? 'bg-orange-600' : 'bg-zinc-700'}`}>
        <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${value ? 'left-4.5' : 'left-0.5'}`} />
      </span>
    </button>
  )
}
