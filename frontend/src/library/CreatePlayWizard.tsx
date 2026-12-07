import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db'
import type { CourtType, League, PlayerLabelStyle } from '../model/types'
import { COURT_SPECS } from '../model/court'
import { createPlayRecord } from '../model/playdoc'
import CourtSVG from '../components/CourtSVG'

const LEAGUES: League[] = ['FIBA', 'NBA', 'WNBA', 'NCAA', 'HS']

export default function CreatePlayWizard({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate()
  const [step, setStep] = useState(0)

  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [labels, setLabels] = useState<string[]>([])
  const [labelInput, setLabelInput] = useState('')
  const [league, setLeague] = useState<League>('FIBA')
  const [courtType, setCourtType] = useState<CourtType>('half')
  const [withOffense, setWithOffense] = useState(true)
  const [withDefense, setWithDefense] = useState(false)
  const [labelStyle, setLabelStyle] = useState<PlayerLabelStyle>('numbers')

  const plays = useLiveQuery(() => db.plays.toArray(), [])
  const suggestions = useMemo(() => {
    const set = new Set<string>()
    for (const p of plays ?? []) for (const l of p.labels) set.add(l)
    return [...set].filter((l) => !labels.includes(l)).sort()
  }, [plays, labels])

  const addLabel = (l: string) => {
    const v = l.trim().slice(0, 24)
    if (v && !labels.includes(v)) setLabels([...labels, v])
    setLabelInput('')
  }

  const create = async () => {
    const rec = createPlayRecord({
      name: name.trim() || 'Untitled play',
      description: description.trim(),
      labels,
      league,
      courtType,
      withOffense,
      withDefense,
      labelStyle,
    })
    await db.plays.add(rec)
    onClose()
    navigate(`/play/${rec.id}`)
  }

  const steps = ['Name', 'Labels', 'Court']

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onClick={onClose}>
      <div
        className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-center gap-2">
          {steps.map((s, i) => (
            <div key={s} className="flex flex-1 items-center gap-2">
              <div
                className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                  i <= step ? 'bg-orange-600 text-white' : 'bg-zinc-800 text-zinc-500'
                }`}
              >
                {i + 1}
              </div>
              <span className={`text-xs font-medium ${i <= step ? 'text-zinc-200' : 'text-zinc-500'}`}>{s}</span>
              {i < steps.length - 1 && <div className="h-px flex-1 bg-zinc-800" />}
            </div>
          ))}
        </div>

        {step === 0 && (
          <div className="space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium text-zinc-300">Play name</label>
              <input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Horns"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 outline-none placeholder:text-zinc-600 focus:border-orange-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-zinc-300">
                Description <span className="font-normal text-zinc-500">(reads and coaching points, optional)</span>
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                className="w-full resize-none rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none placeholder:text-zinc-600 focus:border-orange-500"
              />
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-3">
            <label className="block text-sm font-medium text-zinc-300">
              Labels <span className="font-normal text-zinc-500">(sort by situation, age group or team)</span>
            </label>
            <div className="flex flex-wrap gap-1.5">
              {labels.map((l) => (
                <button
                  key={l}
                  onClick={() => setLabels(labels.filter((x) => x !== l))}
                  className="rounded-full bg-orange-600 px-3 py-1 text-xs font-medium text-white"
                >
                  {l} ✕
                </button>
              ))}
            </div>
            <input
              autoFocus
              value={labelInput}
              onChange={(e) => setLabelInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') addLabel(labelInput)
              }}
              maxLength={24}
              placeholder="BLOB, U14, Press break…"
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 outline-none placeholder:text-zinc-600 focus:border-orange-500"
            />
            <div className="flex flex-wrap gap-1.5">
              {labelInput.trim() && !labels.includes(labelInput.trim()) && (
                <button
                  onClick={() => addLabel(labelInput)}
                  className="rounded-full border border-dashed border-orange-500 px-3 py-1 text-xs font-medium text-orange-400"
                >
                  + {labelInput.trim()}
                </button>
              )}
              {suggestions
                .filter((s) => s.toLowerCase().includes(labelInput.trim().toLowerCase()))
                .slice(0, 8)
                .map((s) => (
                  <button
                    key={s}
                    onClick={() => addLabel(s)}
                    className="rounded-full bg-zinc-800 px-3 py-1 text-xs text-zinc-300 hover:bg-zinc-700"
                  >
                    {s}
                  </button>
                ))}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="flex gap-5">
            <div className="flex-1 space-y-4">
              <div>
                <label className="mb-1 block text-sm font-medium text-zinc-300">League</label>
                <select
                  value={league}
                  onChange={(e) => setLeague(e.target.value as League)}
                  className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none focus:border-orange-500"
                >
                  {LEAGUES.map((l) => (
                    <option key={l} value={l}>
                      {COURT_SPECS[l].name}
                    </option>
                  ))}
                </select>
              </div>
              <Segmented
                label="Court"
                options={[
                  { v: 'half', t: 'Half court' },
                  { v: 'full', t: 'Full court' },
                ]}
                value={courtType}
                onChange={(v) => setCourtType(v as CourtType)}
              />
              <Toggle label="Offense (5 in a 1-2-2)" value={withOffense} onChange={setWithOffense} />
              <Toggle label="Defense (man-to-man)" value={withDefense} onChange={setWithDefense} />
              <Segmented
                label="Player labels"
                options={[
                  { v: 'numbers', t: 'Numbers' },
                  { v: 'positions', t: 'Positions' },
                ]}
                value={labelStyle}
                onChange={(v) => setLabelStyle(v as PlayerLabelStyle)}
              />
            </div>
            <div className="w-36 shrink-0 overflow-hidden rounded-xl border border-zinc-800">
              <CourtSVG league={league} courtType={courtType} className="pointer-events-none w-full" />
            </div>
          </div>
        )}

        <div className="mt-6 flex justify-between">
          <button
            onClick={() => (step === 0 ? onClose() : setStep(step - 1))}
            className="rounded-xl px-4 py-2 text-sm font-medium text-zinc-400 transition-colors hover:bg-zinc-800"
          >
            {step === 0 ? 'Cancel' : 'Back'}
          </button>
          {step < 2 ? (
            <button
              onClick={() => setStep(step + 1)}
              className="rounded-xl bg-orange-600 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-orange-500"
            >
              Continue
            </button>
          ) : (
            <button
              onClick={() => void create()}
              className="rounded-xl bg-orange-600 px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-orange-500"
            >
              Create play
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button onClick={() => onChange(!value)} className="flex w-full items-center justify-between py-1 text-sm">
      <span className="text-zinc-300">{label}</span>
      <span
        className={`relative h-5 w-9 rounded-full transition-colors ${value ? 'bg-orange-600' : 'bg-zinc-700'}`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${value ? 'left-4.5' : 'left-0.5'}`}
        />
      </span>
    </button>
  )
}

function Segmented({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: { v: string; t: string }[]
  value: string
  onChange: (v: string) => void
}) {
  return (
    <div>
      <label className="mb-1 block text-sm font-medium text-zinc-300">{label}</label>
      <div className="flex rounded-xl bg-zinc-800 p-0.5">
        {options.map((o) => (
          <button
            key={o.v}
            onClick={() => onChange(o.v)}
            className={`flex-1 rounded-[10px] px-3 py-1.5 text-xs font-medium transition-colors ${
              value === o.v ? 'bg-zinc-100 text-zinc-900' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {o.t}
          </button>
        ))}
      </div>
    </div>
  )
}
