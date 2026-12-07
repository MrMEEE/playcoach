import { useEffect, useState } from 'react'
import { clearAuth, getUser, login, signup } from '../api'
import { getSyncStatus, onSyncChange, syncNow } from '../sync'

export default function AccountDialog({ onClose }: { onClose: () => void }) {
  const [user, setUser] = useState(getUser())
  const [mode, setMode] = useState<'login' | 'signup'>('signup')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [, force] = useState(0)

  useEffect(() => onSyncChange(() => force((n) => n + 1)), [])

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      const u = mode === 'signup' ? await signup(email, password, username) : await login(email, password)
      setUser(u)
      void syncNow()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }

  const { status, lastSyncedAt } = getSyncStatus()
  const statusText: Record<string, string> = {
    idle: 'Waiting to sync',
    syncing: 'Syncing…',
    synced: `Everything synced${lastSyncedAt ? ` · ${new Date(lastSyncedAt).toLocaleTimeString()}` : ''}`,
    offline: 'Offline — changes stay on this device until you reconnect',
    error: "Couldn't reach the server. Your work is safe on this device.",
    'signed-out': 'Signed out',
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-zinc-900 p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        {user ? (
          <>
            <h2 className="mb-1 text-lg font-semibold">Your account</h2>
            <p className="mb-4 text-sm text-zinc-400">{user.email}</p>
            <div className="mb-4 rounded-xl border border-zinc-800 bg-zinc-950 p-3">
              <p className="text-xs font-medium text-zinc-400">Cloud Sync</p>
              <p className="mt-1 text-sm text-zinc-200">{statusText[status]}</p>
              <button
                onClick={() => void syncNow()}
                className="mt-2 rounded-lg bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-700"
              >
                Sync now
              </button>
            </div>
            <div className="flex justify-between">
              <button
                onClick={() => {
                  clearAuth()
                  setUser(null)
                }}
                className="rounded-xl px-4 py-2 text-sm font-medium text-red-400 hover:bg-red-500/10"
              >
                Log out
              </button>
              <button onClick={onClose} className="rounded-xl bg-orange-600 px-5 py-2 text-sm font-semibold text-white hover:bg-orange-500">
                Done
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 className="mb-1 text-lg font-semibold">{mode === 'signup' ? 'Create your account' : 'Welcome back'}</h2>
            <p className="mb-4 text-sm text-zinc-500">
              {mode === 'signup'
                ? 'Everything you’ve drawn on this device comes with you. Free, no limits.'
                : 'Log in to sync your plays across devices.'}
            </p>
            <div className="space-y-2.5">
              {mode === 'signup' && (
                <input
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Name (optional)"
                  className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none placeholder:text-zinc-600 focus:border-orange-500"
                />
              )}
              <input
                value={email}
                type="email"
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none placeholder:text-zinc-600 focus:border-orange-500"
              />
              <input
                value={password}
                type="password"
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void submit()}
                placeholder="Password (min. 6 characters)"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none placeholder:text-zinc-600 focus:border-orange-500"
              />
            </div>
            {error && <p className="mt-2 text-xs text-red-400">{error}</p>}
            <button
              onClick={() => void submit()}
              disabled={busy || !email || password.length < 6}
              className="mt-4 w-full rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-orange-500 disabled:opacity-40"
            >
              {busy ? 'Working…' : mode === 'signup' ? 'Create account' : 'Log in'}
            </button>
            <button
              onClick={() => setMode(mode === 'signup' ? 'login' : 'signup')}
              className="mt-2 w-full rounded-xl px-4 py-2 text-xs font-medium text-zinc-400 hover:bg-zinc-800"
            >
              {mode === 'signup' ? 'Already have an account? Log in' : 'New here? Create an account'}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
