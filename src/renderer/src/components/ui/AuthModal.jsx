import { useModalAccessibility } from '../../hooks/useModalAccessibility'
import { useState, useEffect, useRef } from 'react'
import {
  X,
  Lock,
  Mail,
  Sparkles,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  Loader2
} from 'lucide-react'
import { useStore } from '../../store/store'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'

const AuthModal = () => {
  const { isAuthModalOpen, closeAuthModal, setIsAuth, setToken, setUserProfile, addNotification } =
    useStore()

  const [activeTab, setActiveTab] = useState('signin') // 'signin' | 'signup'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [infoMsg, setInfoMsg] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)

  const modal = useModalAccessibility(isAuthModalOpen, closeAuthModal, 'Account sign in')
  const emailInputRef = useRef(null)

  useEffect(() => {
    if (isAuthModalOpen) {
      setEmail('')
      setPassword('')
      setConfirmPassword('')
      setErrorMsg('')
      setInfoMsg('')
      setShowPassword(false)
      setShowConfirmPassword(false)
      setTimeout(() => emailInputRef.current?.focus(), 50)
    }
  }, [isAuthModalOpen])

  if (!isAuthModalOpen) return null

  const handleGoogleLogin = async () => {
    setIsLoading(true)
    setErrorMsg('')
    setInfoMsg(
      'Opening browser for Google sign in... Please complete authentication in your browser.'
    )
    try {
      const result = await window.api.auth.google()
      if (result.success) {
        setIsAuth(true)
        setToken(result.token)
        setUserProfile(result.profile)
        addNotification('success', `Welcome back, ${result.profile.email}`)
        closeAuthModal()
      } else {
        setInfoMsg('')
        setErrorMsg(result.error || 'Authentication failed')
      }
    } catch (err) {
      console.error('[AuthModal] Google auth exception:', err)
      setInfoMsg('')
      setErrorMsg(err.message || 'Window closed or Google login failed')
    } finally {
      setIsLoading(false)
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setErrorMsg('')
    setInfoMsg('')

    if (activeTab === 'signup' && password !== confirmPassword) {
      setErrorMsg('Passwords do not match')
      return
    }

    setIsLoading(true)
    try {
      const endpoint = activeTab === 'signin' ? '/auth/email-login' : '/auth/email-signup'
      const response = await fetch(`${API_URL}${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Client-Secret': import.meta.env.VITE_APP_SECRET || ''
        },
        body: JSON.stringify({ email, password })
      })

      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || 'Authentication failed')
      }

      if (activeTab === 'signup' && data.confirmationRequired) {
        setInfoMsg('Verification email sent! Please check your inbox and verify your email.')
        setPassword('')
        setConfirmPassword('')
      } else if (data.redirectUrl) {
        // Parse access tokens from backend success redirection URL string
        const urlObj = new URL(data.redirectUrl)
        const access_token = urlObj.searchParams.get('access_token')
        const refresh_token = urlObj.searchParams.get('refresh_token')
        let emailVal = urlObj.searchParams.get('email')
        let nameVal = urlObj.searchParams.get('name')
        let idVal = urlObj.searchParams.get('id')

        // Fallback: If id is missing, decode the JWT payload directly
        if (!idVal && access_token) {
          try {
            const base64Url = access_token.split('.')[1]
            const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/')
            const jsonPayload = decodeURIComponent(
              window
                .atob(base64)
                .split('')
                .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
                .join('')
            )
            const payload = JSON.parse(jsonPayload)
            idVal = payload.sub
            emailVal = emailVal || payload.email
            nameVal =
              nameVal ||
              payload.user_metadata?.full_name ||
              payload.user_metadata?.name ||
              emailVal?.split('@')[0] ||
              'User'
            console.log('[AuthModal] Reconstructed profile from JWT payload:', {
              idVal,
              emailVal,
              nameVal
            })
          } catch (decodeErr) {
            console.error('[AuthModal] Failed to decode JWT payload:', decodeErr)
          }
        }

        const session = {
          access_token,
          refresh_token,
          provider_token: '',
          provider_refresh_token: '',
          user: { id: idVal, email: emailVal, name: nameVal }
        }

        // Save securely to local client safeStorage
        await window.api.auth.saveSession(session)

        // Populate React client session store
        setIsAuth(true)
        setToken(access_token)
        setUserProfile(session.user)

        addNotification('success', `Authenticated as ${emailVal}`)
        closeAuthModal()
      } else {
        throw new Error('Server redirect data was corrupted')
      }
    } catch (err) {
      console.error('[AuthModal] Email login/signup exception:', err)
      setErrorMsg(err.message || 'Connection to server failed')
    } finally {
      setIsLoading(false)
    }
  }

  const inputClass =
    'w-full px-3.5 py-2.5 rounded-xl text-sm bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-800 text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 dark:placeholder-neutral-600 outline-none transition-all focus:border-purple-500 focus:ring-4 focus:ring-purple-500/10'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm animate-fade-in p-4">
      <div
        {...modal}
        className="relative w-full max-w-[420px] rounded-3xl overflow-hidden bg-white/95 dark:bg-neutral-900/95 backdrop-blur-xl border border-neutral-200/70 dark:border-neutral-800 shadow-2xl shadow-black/40"
      >
        {/* Ambient glow */}
        <div className="pointer-events-none absolute -top-24 -right-24 h-48 w-48 rounded-full bg-purple-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-24 h-48 w-48 rounded-full bg-indigo-500/10 blur-3xl" />

        {/* Header */}
        <div className="relative flex items-start justify-between px-6 pt-6 pb-4">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-purple-600/10 dark:bg-purple-500/15">
                <Sparkles size={16} className="text-purple-500" />
              </div>
              <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                {activeTab === 'signin' ? 'Welcome back' : 'Create your account'}
              </h3>
            </div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 pl-10">
              {activeTab === 'signin'
                ? 'Sign in to sync your projects and Muse AI.'
                : 'Start writing with a free Zen account.'}
            </p>
          </div>
          <button
            onClick={closeAuthModal}
            aria-label="Close"
            className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-6">
          <div className="relative flex p-1 rounded-xl bg-neutral-100 dark:bg-neutral-800/60 text-xs font-medium">
            <span
              className={`absolute top-1 bottom-1 w-[calc(50%-4px)] rounded-lg bg-white dark:bg-neutral-700 shadow-sm transition-transform duration-300 ease-out ${
                activeTab === 'signup' ? 'translate-x-[calc(100%+8px)]' : 'translate-x-0'
              }`}
            />
            <button
              onClick={() => {
                setActiveTab('signin')
                setErrorMsg('')
                setInfoMsg('')
              }}
              className={`relative z-10 flex-1 py-1.5 rounded-lg text-center transition-colors cursor-pointer ${
                activeTab === 'signin'
                  ? 'text-neutral-900 dark:text-neutral-100 font-semibold'
                  : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'
              }`}
            >
              Sign In
            </button>
            <button
              onClick={() => {
                setActiveTab('signup')
                setErrorMsg('')
                setInfoMsg('')
              }}
              className={`relative z-10 flex-1 py-1.5 rounded-lg text-center transition-colors cursor-pointer ${
                activeTab === 'signup'
                  ? 'text-neutral-900 dark:text-neutral-100 font-semibold'
                  : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200'
              }`}
            >
              Sign Up
            </button>
          </div>
        </div>

        {/* Content */}
        <form onSubmit={handleSubmit} className="relative p-6 flex flex-col gap-4">
          {errorMsg && (
            <div className="flex items-start gap-2.5 px-3.5 py-3 rounded-xl text-xs bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400">
              <AlertCircle size={14} className="shrink-0 mt-0.5" />
              <span className="leading-relaxed">{errorMsg}</span>
            </div>
          )}
          {infoMsg && (
            <div className="flex items-start gap-2.5 px-3.5 py-3 rounded-xl text-xs bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-500/30 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 size={14} className="shrink-0 mt-0.5" />
              <span className="leading-relaxed">{infoMsg}</span>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-semibold uppercase tracking-wider flex items-center gap-1.5 text-neutral-500 dark:text-neutral-400">
              <Mail size={12} />
              Email Address
            </label>
            <input
              ref={emailInputRef}
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="writer@zen.app"
              required
              className={inputClass}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-semibold uppercase tracking-wider flex items-center gap-1.5 text-neutral-500 dark:text-neutral-400">
              <Lock size={12} />
              Password
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                required
                minLength={6}
                className={`${inputClass} pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 transition-colors cursor-pointer"
              >
                {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          {activeTab === 'signup' && (
            <div className="flex flex-col gap-1.5 animate-slide-down">
              <label className="text-[11px] font-semibold uppercase tracking-wider flex items-center gap-1.5 text-neutral-500 dark:text-neutral-400">
                <Lock size={12} />
                Confirm Password
              </label>
              <div className="relative">
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className={`${inputClass} pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((v) => !v)}
                  aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 transition-colors cursor-pointer"
                >
                  {showConfirmPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={isLoading || !email.trim() || !password.trim()}
            className="w-full py-2.5 rounded-xl text-sm font-semibold text-white bg-purple-600 hover:bg-purple-700 shadow-lg shadow-purple-600/25 hover:shadow-purple-600/35 transition-all active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none cursor-pointer flex items-center justify-center gap-2"
          >
            {isLoading && <Loader2 size={15} className="animate-spin" />}
            {activeTab === 'signin' ? 'Sign In with Email' : 'Create Account'}
          </button>

          <div className="flex items-center gap-2 py-0.5">
            <div className="flex-1 h-px bg-neutral-200 dark:bg-neutral-800" />
            <span className="text-[10px] uppercase font-bold tracking-widest text-neutral-400 dark:text-neutral-600">
              or
            </span>
            <div className="flex-1 h-px bg-neutral-200 dark:bg-neutral-800" />
          </div>

          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={isLoading}
            className="w-full py-2.5 rounded-xl text-sm font-semibold bg-white dark:bg-neutral-800/60 border border-neutral-200 dark:border-neutral-700 text-neutral-800 dark:text-neutral-100 hover:bg-neutral-50 dark:hover:bg-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-600 transition-all active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2.5"
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4">
              <path
                fill="#EA4335"
                d="M12 5.04c1.66 0 3.2.57 4.38 1.69l3.27-3.27C17.67 1.48 15.02 1 12 1 7.35 1 3.4 3.65 1.5 7.5l3.86 3C6.27 7.55 8.9 5.04 12 5.04z"
              />
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.81-.07-1.59-.2-2.36H12v4.51h6.46c-.29 1.48-1.14 2.73-2.4 3.58l3.73 2.89c2.18-2.01 3.7-4.97 3.7-8.62z"
              />
              <path
                fill="#FBBC05"
                d="M5.36 14.5c-.24-.72-.38-1.49-.38-2.3c0-.81.14-1.58.38-2.3L1.5 6.9C.54 8.82 0 10.97 0 13.2c0 2.23.54 4.38 1.5 6.3l3.86-3z"
              />
              <path
                fill="#34A853"
                d="M12 23c3.24 0 5.97-1.07 7.96-2.91l-3.73-2.89c-1.03.69-2.35 1.1-4.23 1.1-3.1 0-5.73-2.51-6.64-5.46L1.5 15.8C3.4 19.65 7.35 23 12 23z"
              />
            </svg>
            Continue with Google
          </button>

          <p className="text-[10px] text-center text-neutral-400 dark:text-neutral-600 leading-relaxed pt-1">
            By continuing you agree to the Terms of Service and Privacy Policy.
          </p>
        </form>
      </div>
    </div>
  )
}

export default AuthModal
