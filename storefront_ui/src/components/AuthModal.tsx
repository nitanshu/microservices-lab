import { useState, type FormEvent } from 'react'
import { KeyRound, Loader2, UserPlus, X } from 'lucide-react'
import { loginWithEmail, registerCustomer } from '../api/client'
import type { AuthSession } from '../types/api'
import { SEEDED_CUSTOMERS } from '../utils/format'

interface AuthModalProps {
  open: boolean
  onClose: () => void
  onAuthenticated: (session: AuthSession) => void
  subtitle?: string
}

export function AuthModal({ open, onClose, onAuthenticated, subtitle }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!open) return null

  const handleQuickLogin = async (seededEmail: string) => {
    setError(null)
    setLoading(true)
    try {
      const session = await loginWithEmail(seededEmail)
      onAuthenticated(session)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in')
    } finally {
      setLoading(false)
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      const session =
        mode === 'login'
          ? await loginWithEmail(email)
          : await registerCustomer(name, email)
      onAuthenticated(session)
      setName('')
      setEmail('')
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {mode === 'login' ? 'Sign in to LabStore' : 'Create Customer Account'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {subtitle ?? 'Issues an HS256 client JWT from order_api (POST /auth/token)'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close sign in dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6">
          <div className="mb-5">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Quick Sign-In (Seeded Customers)
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {SEEDED_CUSTOMERS.map((cust) => (
                <button
                  key={cust.email}
                  type="button"
                  disabled={loading}
                  onClick={() => void handleQuickLogin(cust.email)}
                  className="flex flex-col items-start rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-left transition hover:border-indigo-300 hover:bg-indigo-50 disabled:opacity-60"
                >
                  <span className="text-sm font-semibold text-slate-900">{cust.name}</span>
                  <span className="truncate text-xs text-slate-500">{cust.email}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="mb-4 flex rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login')
                setError(null)
              }}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              Email Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register')
                setError(null)
              }}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                mode === 'register'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" />
              New Customer
            </button>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
            {mode === 'register' && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Aarav Patel"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
              />
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {mode === 'login' ? 'Sign In & Get JWT' : 'Create Account & Sign In'}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
