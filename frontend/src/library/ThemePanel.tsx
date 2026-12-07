import { useRef, useState } from 'react'
import type { PlaybookTheme } from '../model/types'

export const DEFAULT_THEME: PlaybookTheme = {
  backdrop: 'none',
  courtSurface: '#e8d5b7',
  courtPaint: '#d9b98c',
  logo: null,
}

export const BACKDROPS: Record<string, { label: string; css: string }> = {
  none: { label: 'None', css: '' },
  navy: { label: 'Navy', css: 'linear-gradient(160deg, #0f1f3d 0%, #1e3a6e 100%)' },
  crimson: { label: 'Crimson', css: 'linear-gradient(160deg, #3d0f17 0%, #7a1b2b 100%)' },
  forest: { label: 'Forest', css: 'linear-gradient(160deg, #0e2a1b 0%, #1d5c3a 100%)' },
  slate: { label: 'Slate', css: 'linear-gradient(160deg, #1c1f26 0%, #3a4150 100%)' },
  sunset: { label: 'Sunset', css: 'linear-gradient(160deg, #431407 0%, #b45309 100%)' },
}

const COURT_PRESETS: { label: string; surface: string; paint: string }[] = [
  { label: 'Maple', surface: '#e8d5b7', paint: '#d9b98c' },
  { label: 'Sand', surface: '#f0e4cf', paint: '#e2cda6' },
  { label: 'Royal', surface: '#dbe4f0', paint: '#aec4e0' },
  { label: 'Charcoal', surface: '#d6d3d1', paint: '#a8a29e' },
  { label: 'Clay', surface: '#eed6c4', paint: '#dfb290' },
  { label: 'Mint', surface: '#ddeadd', paint: '#b7d4b7' },
]

export default function ThemePanel({
  theme,
  onChange,
  onSave,
  onReset,
  onClose,
}: {
  theme: PlaybookTheme
  onChange: (t: PlaybookTheme) => void
  onSave: () => void
  onReset: () => void
  onClose: () => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [logoError, setLogoError] = useState<string | null>(null)

  const pickLogo = (file: File | undefined) => {
    setLogoError(null)
    if (!file) return
    if (file.size > 5 * 1024 * 1024) {
      setLogoError('The logo must be 5 MB or less.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => onChange({ ...theme, logo: reader.result as string })
    reader.readAsDataURL(file)
  }

  return (
    <div className="fixed right-4 top-16 z-40 w-72 rounded-2xl border border-zinc-700 bg-zinc-900 p-4 shadow-2xl">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-zinc-200">Playbook Theme</h3>
        <button onClick={onClose} className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      <p className="mb-1.5 text-xs font-medium text-zinc-400">Backdrop</p>
      <div className="mb-4 grid grid-cols-3 gap-1.5">
        {Object.entries(BACKDROPS).map(([key, b]) => (
          <button
            key={key}
            onClick={() => onChange({ ...theme, backdrop: key })}
            className={`h-10 rounded-lg border text-[10px] font-medium text-white/80 transition-all ${
              theme.backdrop === key ? 'border-orange-500 ring-1 ring-orange-500' : 'border-zinc-700'
            }`}
            style={{ background: b.css || '#18181b' }}
          >
            {b.label}
          </button>
        ))}
      </div>

      <p className="mb-1.5 text-xs font-medium text-zinc-400">Court colors</p>
      <div className="mb-2 grid grid-cols-3 gap-1.5">
        {COURT_PRESETS.map((c) => (
          <button
            key={c.label}
            onClick={() => onChange({ ...theme, courtSurface: c.surface, courtPaint: c.paint })}
            className={`flex h-10 items-end justify-center rounded-lg border pb-0.5 text-[10px] font-medium text-zinc-700 transition-all ${
              theme.courtSurface === c.surface ? 'border-orange-500 ring-1 ring-orange-500' : 'border-zinc-700'
            }`}
            style={{ background: `linear-gradient(135deg, ${c.surface} 60%, ${c.paint} 60%)` }}
          >
            {c.label}
          </button>
        ))}
      </div>
      <div className="mb-4 flex items-center gap-2 text-xs text-zinc-400">
        <label className="flex items-center gap-1.5">
          Surface
          <input
            type="color"
            value={theme.courtSurface}
            onChange={(e) => onChange({ ...theme, courtSurface: e.target.value })}
            className="h-6 w-8 cursor-pointer rounded border border-zinc-700 bg-transparent"
          />
        </label>
        <label className="flex items-center gap-1.5">
          Paint
          <input
            type="color"
            value={theme.courtPaint}
            onChange={(e) => onChange({ ...theme, courtPaint: e.target.value })}
            className="h-6 w-8 cursor-pointer rounded border border-zinc-700 bg-transparent"
          />
        </label>
      </div>

      <p className="mb-1.5 text-xs font-medium text-zinc-400">Logo</p>
      <div className="mb-1 flex items-center gap-2">
        {theme.logo ? (
          <img src={theme.logo} alt="logo" className="h-10 w-10 rounded-lg border border-zinc-700 object-contain" />
        ) : (
          <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-dashed border-zinc-700 text-zinc-600">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8">
              <rect x="3" y="3" width="18" height="18" rx="3" />
              <circle cx="9" cy="9" r="2" />
              <path d="M21 15l-5-5L5 21" />
            </svg>
          </div>
        )}
        <button
          onClick={() => fileRef.current?.click()}
          className="rounded-lg bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-700"
        >
          Upload logo
        </button>
        {theme.logo && (
          <button onClick={() => onChange({ ...theme, logo: null })} className="rounded-lg px-2 py-1.5 text-xs text-red-400 hover:bg-red-500/10">
            Remove
          </button>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          className="hidden"
          onChange={(e) => pickLogo(e.target.files?.[0])}
        />
      </div>
      {logoError && <p className="mb-2 text-xs text-red-400">{logoError}</p>}
      <p className="mb-4 text-[10px] text-zinc-600">PNG, JPG, WebP or SVG, up to 5 MB. Transparent backgrounds look best.</p>

      <div className="flex gap-2">
        <button onClick={onSave} className="flex-1 rounded-xl bg-orange-600 px-3 py-2 text-sm font-semibold text-white hover:bg-orange-500">
          Save
        </button>
        <button onClick={onReset} className="rounded-xl bg-zinc-800 px-3 py-2 text-sm font-medium text-zinc-300 hover:bg-zinc-700">
          Reset
        </button>
      </div>
    </div>
  )
}
