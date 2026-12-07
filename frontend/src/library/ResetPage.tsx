import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { resetPassword } from '../api'
import { syncNow } from '../sync'

export default function ResetPage() {
  const { token } = useParams<{ token: string }>()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    if (password !== confirm) {
      setError("The passwords don't match.")
      return
    }
    setBusy(true)
    setError(null)
    try {
      await resetPassword(token!, password)
      setDone(true)
      void syncNow()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 px-4 text-center">
      <img src="/icon-192.png" alt="PlayCoach" className="h-16 w-16 rounded-2xl shadow-lg shadow-orange-500/20" />
      {done ? (
        <>
          <h1 className="text-xl font-semibold">Password updated</h1>
          <p className="max-w-sm text-sm text-zinc-400">You're logged in with your new password.</p>
          <button
            onClick={() => navigate('/')}
            className="rounded-xl bg-orange-600 px-5 py-2.5 font-semibold text-white shadow-lg shadow-orange-600/30 hover:bg-orange-500"
          >
            Open PlayCoach
          </button>
        </>
      ) : (
        <>
          <h1 className="text-xl font-semibold">Choose a new password</h1>
          <div className="w-full max-w-xs space-y-2.5 text-left">
            <input
              autoFocus
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="New password (min. 6 characters)"
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm outline-none placeholder:text-zinc-600 focus:border-orange-500"
            />
            <input
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void submit()}
              placeholder="Repeat new password"
              className="w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm outline-none placeholder:text-zinc-600 focus:border-orange-500"
            />
          </div>
          {error && <p className="text-xs text-red-400">{error}</p>}
          <button
            onClick={() => void submit()}
            disabled={busy || password.length < 6}
            className="rounded-xl bg-orange-600 px-5 py-2.5 font-semibold text-white shadow-lg shadow-orange-600/30 hover:bg-orange-500 disabled:opacity-40"
          >
            {busy ? 'Saving…' : 'Set new password'}
          </button>
        </>
      )}
    </div>
  )
}
