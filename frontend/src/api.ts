/** API client: auth token storage and typed calls to the PlayCoach backend. */

import type { PlaybookRecord, PlayRecord } from './model/types'

export const API_URL: string =
  (import.meta.env.VITE_API_URL as string | undefined) ??
  // dev default: local backend; production default: same origin (path-based routes)
  (import.meta.env.DEV ? 'http://localhost:8000' : '')

const TOKEN_KEY = 'playcoach.token'
const USER_KEY = 'playcoach.user'

export interface AuthUser {
  user_id: string
  email: string
  username: string
}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function getUser(): AuthUser | null {
  const raw = localStorage.getItem(USER_KEY)
  return raw ? (JSON.parse(raw) as AuthUser) : null
}

export function setAuth(token: string, user: AuthUser): void {
  localStorage.setItem(TOKEN_KEY, token)
  localStorage.setItem(USER_KEY, JSON.stringify(user))
  window.dispatchEvent(new Event('playcoach-auth'))
}

export function clearAuth(): void {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(USER_KEY)
  window.dispatchEvent(new Event('playcoach-auth'))
}

async function request<T>(path: string, init: RequestInit = {}, withAuth = true): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string>),
  }
  const token = getToken()
  if (withAuth && token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(`${API_URL}${path}`, { ...init, headers })
  if (!res.ok) {
    let detail = res.statusText
    try {
      const body = await res.json()
      detail = body.detail ?? JSON.stringify(body)
    } catch {
      /* keep statusText */
    }
    throw new ApiError(res.status, detail)
  }
  return (await res.json()) as T
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

// ---------- auth ----------

export interface SignupResult {
  verification_required: boolean
  email: string
  token?: string | null
  user_id?: string | null
  username?: string | null
}

export async function signup(email: string, password: string, username = ''): Promise<SignupResult> {
  const res = await request<SignupResult>(
    '/api/auth/signup',
    { method: 'POST', body: JSON.stringify({ email, password, username }) },
    false,
  )
  if (!res.verification_required && res.token) {
    setAuth(res.token, { user_id: res.user_id!, email: res.email, username: res.username ?? '' })
  }
  return res
}

export async function verifyEmail(token: string): Promise<AuthUser> {
  const res = await request<{ token: string; user_id: string; email: string; username: string }>(
    '/api/auth/verify',
    { method: 'POST', body: JSON.stringify({ token }) },
    false,
  )
  setAuth(res.token, res)
  return res
}

export async function resendVerification(email: string): Promise<void> {
  await request('/api/auth/resend', { method: 'POST', body: JSON.stringify({ email }) }, false)
}

export async function forgotPassword(email: string): Promise<void> {
  await request('/api/auth/forgot', { method: 'POST', body: JSON.stringify({ email }) }, false)
}

export async function resetPassword(token: string, password: string): Promise<AuthUser> {
  const res = await request<{ token: string; user_id: string; email: string; username: string }>(
    '/api/auth/reset',
    { method: 'POST', body: JSON.stringify({ token, password }) },
    false,
  )
  setAuth(res.token, res)
  return res
}

export async function login(email: string, password: string): Promise<AuthUser> {
  const res = await request<{ token: string; user_id: string; email: string; username: string }>(
    '/api/auth/login',
    { method: 'POST', body: JSON.stringify({ email, password }) },
    false,
  )
  setAuth(res.token, res)
  return res
}

// ---------- sync ----------

export interface SyncPayload {
  plays: PlayRecord[]
  playbooks: PlaybookRecord[]
  deleted_plays: Record<string, number>
  deleted_playbooks: Record<string, number>
}

export interface SyncResult {
  plays: PlayRecord[]
  playbooks: PlaybookRecord[]
  deleted_plays: string[]
  deleted_playbooks: string[]
}

export function postSync(payload: SyncPayload): Promise<SyncResult> {
  return request<SyncResult>('/api/sync', { method: 'POST', body: JSON.stringify(payload) })
}

// ---------- shares ----------

export interface ShareState {
  slug: string
  active: boolean
  has_password: boolean
  app_enabled: boolean
  notify_on_update: boolean
  url: string
}

export function createShare(targetType: 'play' | 'playbook', targetId: string): Promise<ShareState> {
  return request<ShareState>('/api/shares', {
    method: 'POST',
    body: JSON.stringify({ target_type: targetType, target_id: targetId }),
  })
}

export function getShare(targetId: string): Promise<ShareState | null> {
  return request<ShareState | null>(`/api/shares/${targetId}`)
}

export function updateShare(
  slug: string,
  patch: Partial<{
    active: boolean
    password: string
    clear_password: boolean
    app_enabled: boolean
    notify_on_update: boolean
  }>,
): Promise<ShareState> {
  return request<ShareState>(`/api/shares/${slug}`, { method: 'PATCH', body: JSON.stringify(patch) })
}

// ---------- shared (public) ----------

export interface SharedPayload {
  type: 'play' | 'playbook'
  play?: PlayRecord
  playbook?: PlaybookRecord
  plays?: PlayRecord[]
  appEnabled: boolean
  notifyOnUpdate: boolean
  vapidPublicKey: string | null
}

export async function fetchShared(slug: string, password?: string): Promise<SharedPayload> {
  const headers: Record<string, string> = {}
  if (password) headers['X-Share-Password'] = password
  const res = await fetch(`${API_URL}/api/s/${slug}`, { headers })
  if (res.status === 401) throw new ApiError(401, 'passwordRequired')
  if (!res.ok) throw new ApiError(res.status, "This link can't be found")
  return (await res.json()) as SharedPayload
}

export async function subscribePush(slug: string, subscription: PushSubscriptionJSON): Promise<void> {
  await fetch(`${API_URL}/api/s/${slug}/subscribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subscription }),
  })
}
