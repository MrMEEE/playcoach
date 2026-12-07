import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { verifyEmail } from '../api'
import { syncNow } from '../sync'

export default function VerifyPage() {
  const { token } = useParams<{ token: string }>()
  const navigate = useNavigate()
  const [state, setState] = useState<'working' | 'ok' | 'failed'>('working')
  const [error, setError] = useState('')
  const ran = useRef(false)

  useEffect(() => {
    if (!token || ran.current) return
    ran.current = true
    verifyEmail(token)
      .then(() => {
        setState('ok')
        void syncNow()
      })
      .catch((e) => {
        setState('failed')
        setError(e instanceof Error ? e.message : 'Verification failed')
      })
  }, [token])

  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 px-4 text-center">
      <img src="/icon-192.png" alt="PlayCoach" className="h-16 w-16 rounded-2xl shadow-lg shadow-orange-500/20" />
      {state === 'working' && <p className="text-zinc-400">Verifying your email…</p>}
      {state === 'ok' && (
        <>
          <h1 className="text-xl font-semibold">You're all set!</h1>
          <p className="max-w-sm text-sm text-zinc-400">
            Your email is verified and you're logged in. Your plays sync to your account from now on.
          </p>
          <button
            onClick={() => navigate('/')}
            className="rounded-xl bg-orange-600 px-5 py-2.5 font-semibold text-white shadow-lg shadow-orange-600/30 hover:bg-orange-500"
          >
            Open PlayCoach
          </button>
        </>
      )}
      {state === 'failed' && (
        <>
          <h1 className="text-xl font-semibold">That link didn't work</h1>
          <p className="max-w-sm text-sm text-zinc-400">{error}</p>
          <button
            onClick={() => navigate('/')}
            className="rounded-xl border border-zinc-700 px-5 py-2.5 font-medium text-zinc-300 hover:bg-zinc-800"
          >
            Back to PlayCoach
          </button>
        </>
      )}
    </div>
  )
}
