import { useEffect, useState } from 'react'
import { createShare, getShare, getToken, updateShare, type ShareState } from '../api'
import { syncNow } from '../sync'

export default function ShareDialog({
  targetType,
  targetId,
  name,
  onNeedAccount,
  onClose,
}: {
  targetType: 'play' | 'playbook'
  targetId: string
  name: string
  onNeedAccount: () => void
  onClose: () => void
}) {
  const [share, setShare] = useState<ShareState | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [password, setPassword] = useState('')
  const [copied, setCopied] = useState(false)
  const signedIn = !!getToken()

  useEffect(() => {
    if (!signedIn) {
      setLoading(false)
      return
    }
    getShare(targetId)
      .then((s) => setShare(s && s.active ? s : s))
      .catch(() => setError("Couldn't reach the server."))
      .finally(() => setLoading(false))
  }, [targetId, signedIn])

  const act = async (fn: () => Promise<ShareState>) => {
    setBusy(true)
    setError(null)
    try {
      setShare(await fn())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }

  const doShare = () =>
    act(async () => {
      await syncNow() // make sure the server has the latest content first
      return createShare(targetType, targetId)
    })

  const copy = async () => {
    if (!share) return
    await navigator.clipboard.writeText(share.url)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const isShared = share?.active

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <h2 className="mb-1 text-lg font-semibold">Share {targetType === 'playbook' ? 'playbook' : 'play'}</h2>
        <p className="mb-4 truncate text-sm text-zinc-500">{name || 'Untitled'}</p>

        {!signedIn ? (
          <div className="space-y-3">
            <p className="text-sm text-zinc-400">
              Sharing needs a free account, so the link stays up to date on every device.
            </p>
            <button onClick={onNeedAccount} className="w-full rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-500">
              Create account / log in
            </button>
          </div>
        ) : loading ? (
          <p className="py-6 text-center text-sm text-zinc-500">Loading…</p>
        ) : !isShared ? (
          <div className="space-y-3">
            <p className="text-sm text-zinc-400">
              A private link your team opens on any device — no account, no install, always your latest version.
            </p>
            <button
              onClick={() => void doShare()}
              disabled={busy}
              className="w-full rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-500 disabled:opacity-40"
            >
              {busy ? 'Sharing…' : share ? 'Share again (same link)' : 'Share'}
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <input
                readOnly
                value={share.url}
                className="min-w-0 flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-300 outline-none"
              />
              <button onClick={() => void copy()} className="rounded-xl bg-orange-600 px-3 py-2 text-xs font-semibold text-white hover:bg-orange-500">
                {copied ? 'Copied!' : 'Copy link'}
              </button>
              <a
                href={share.url}
                target="_blank"
                rel="noreferrer"
                className="rounded-xl border border-zinc-700 px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
              >
                Visit
              </a>
            </div>

            {/* password */}
            <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3">
              <p className="mb-2 text-xs font-medium text-zinc-400">
                {share.has_password ? 'Password is set' : 'Password (optional)'}
              </p>
              <div className="flex gap-2">
                <input
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={share.has_password ? 'New password…' : 'At least 4 characters'}
                  className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs outline-none placeholder:text-zinc-600 focus:border-orange-500"
                />
                <button
                  onClick={() => {
                    if (password.trim().length >= 4)
                      void act(() => updateShare(share.slug, { password: password.trim() })).then(() => setPassword(''))
                  }}
                  disabled={busy || password.trim().length < 4}
                  className="rounded-lg bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-700 disabled:opacity-40"
                >
                  {share.has_password ? 'Change' : 'Set'}
                </button>
                {share.has_password && (
                  <button
                    onClick={() => void act(() => updateShare(share.slug, { clear_password: true }))}
                    disabled={busy}
                    className="rounded-lg px-2 py-1.5 text-xs text-red-400 hover:bg-red-500/10"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>

            {/* team app */}
            {targetType === 'playbook' && (
              <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-zinc-200">Team app</p>
                    <p className="text-xs text-zinc-500">Players install this playbook on their home screen.</p>
                  </div>
                  <MiniToggle
                    value={share.app_enabled}
                    onChange={(v) => void act(() => updateShare(share.slug, { app_enabled: v }))}
                  />
                </div>
                {share.app_enabled && (
                  <div className="mt-3 flex items-center justify-between border-t border-zinc-800 pt-3">
                    <p className="text-xs text-zinc-400">Notify players of updates</p>
                    <MiniToggle
                      value={share.notify_on_update}
                      onChange={(v) => void act(() => updateShare(share.slug, { notify_on_update: v }))}
                    />
                  </div>
                )}
              </div>
            )}

            <button
              onClick={() => void act(() => updateShare(share.slug, { active: false }))}
              disabled={busy}
              className="w-full rounded-xl border border-red-500/30 px-4 py-2 text-sm font-medium text-red-400 hover:bg-red-500/10"
            >
              Stop sharing
            </button>
          </div>
        )}

        {error && <p className="mt-3 text-xs text-red-400">{error}</p>}
      </div>
    </div>
  )
}

function MiniToggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!value)}
      className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${value ? 'bg-orange-600' : 'bg-zinc-700'}`}
    >
      <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${value ? 'left-4.5' : 'left-0.5'}`} />
    </button>
  )
}
