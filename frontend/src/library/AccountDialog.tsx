import { useEffect, useState } from 'react'
import { clearAuth, forgotPassword, getUser, login, resendVerification, signup } from '../api'
import { getSyncStatus, onSyncChange, syncNow } from '../sync'

export default function AccountDialog({ onClose }: { onClose: () => void }) {
  const [user, setUser] = useState(getUser())
  const [mode, setMode] = useState<'login' | 'signup' | 'check-email' | 'forgot' | 'forgot-sent'>('signup')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [needsVerify, setNeedsVerify] = useState(false)
  const [resent, setResent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [, force] = useState(0)

  useEffect(() => onSyncChange(() => force((n) => n + 1)), [])

  const submit = async () => {
    setBusy(true)
    setError(null)
    setNeedsVerify(false)
    try {
      if (mode === 'signup') {
        const res = await signup(email, password, username)
        if (res.verification_required) {
          setMode('check-email')
        } else {
          setUser(getUser())
          void syncNow()
        }
      } else {
        const u = await login(email, password)
        setUser(u)
        void syncNow()
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Something went wrong'
      setError(msg)
      if (msg.toLowerCase().includes('verify')) setNeedsVerify(true)
    } finally {
      setBusy(false)
    }
  }

  const resend = async () => {
    await resendVerification(email)
    setResent(true)
    setTimeout(() => setResent(false), 4000)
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
        ) : mode === 'check-email' ? (
          <>
            <h2 className="mb-1 text-lg font-semibold">Check your email</h2>
            <p className="mb-4 text-sm text-zinc-400">
              We sent a verification link to <span className="font-medium text-zinc-200">{email}</span>.
              Open it to activate your account — it logs you in right away.
            </p>
            <button
              onClick={() => void resend()}
              className="w-full rounded-xl border border-zinc-700 px-4 py-2 text-sm font-medium text-zinc-300 hover:bg-zinc-800"
            >
              {resent ? 'Sent again ✓' : "Didn't get it? Send again"}
            </button>
            <button onClick={onClose} className="mt-2 w-full rounded-xl bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-500">
              Done
            </button>
          </>
        ) : mode === 'forgot' || mode === 'forgot-sent' ? (
          <>
            <h2 className="mb-1 text-lg font-semibold">Reset your password</h2>
            {mode === 'forgot-sent' ? (
              <>
                <p className="mb-4 text-sm text-zinc-400">
                  If an account exists for <span className="font-medium text-zinc-200">{email}</span>, a reset
                  link is on its way. It works for one hour.
                </p>
                <button onClick={onClose} className="w-full rounded-xl bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-500">
                  Done
                </button>
              </>
            ) : (
              <>
                <p className="mb-4 text-sm text-zinc-500">We'll email you a link to choose a new password.</p>
                <input
                  autoFocus
                  value={email}
                  type="email"
                  onChange={(e) => setEmail(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && email && void forgotPassword(email).then(() => setMode('forgot-sent'))}
                  placeholder="Email"
                  className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm outline-none placeholder:text-zinc-600 focus:border-orange-500"
                />
                <button
                  onClick={() => void forgotPassword(email).then(() => setMode('forgot-sent'))}
                  disabled={!email}
                  className="mt-3 w-full rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-500 disabled:opacity-40"
                >
                  Send reset link
                </button>
                <button onClick={() => setMode('login')} className="mt-2 w-full rounded-xl px-4 py-2 text-xs font-medium text-zinc-400 hover:bg-zinc-800">
                  Back to log in
                </button>
              </>
            )}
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
            {needsVerify && (
              <button
                onClick={() => void resend()}
                className="mt-2 w-full rounded-xl border border-zinc-700 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
              >
                {resent ? 'Verification email sent ✓' : 'Resend verification email'}
              </button>
            )}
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
            {mode === 'login' && (
              <button
                onClick={() => setMode('forgot')}
                className="w-full rounded-xl px-4 py-1.5 text-xs font-medium text-zinc-500 hover:bg-zinc-800 hover:text-zinc-300"
              >
                Forgot your password?
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}
