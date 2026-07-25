import React, { useState, useEffect, useRef } from 'react'
import { X, Lock, Mail, Sparkles } from 'lucide-react'
import { useStore } from '../../store/store'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3001/api'

const AuthModal = () => {
  const {
    isAuthModalOpen,
    closeAuthModal,
    setIsAuth,
    setToken,
    setUserProfile,
    addNotification
  } = useStore()

  const [activeTab, setActiveTab] = useState('signin') // 'signin' | 'signup'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [infoMsg, setInfoMsg] = useState('')

  const emailInputRef = useRef(null)

  useEffect(() => {
    if (isAuthModalOpen) {
      setEmail('')
      setPassword('')
      setConfirmPassword('')
      setErrorMsg('')
      setInfoMsg('')
      setTimeout(() => emailInputRef.current?.focus(), 50)
    }
  }, [isAuthModalOpen])

  if (!isAuthModalOpen) return null

  const handleGoogleLogin = async () => {
    setIsLoading(true)
    setErrorMsg('')
    setInfoMsg('')
    try {
      const result = await window.api.auth.google()
      if (result.success) {
        setIsAuth(true)
        setToken(result.token)
        setUserProfile(result.profile)
        addNotification('success', `Welcome back, ${result.profile.email}`)
        closeAuthModal()
      } else {
        setErrorMsg(result.error || 'Authentication failed')
      }
    } catch (err) {
      console.error('[AuthModal] Google auth exception:', err)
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
              window.atob(base64)
                .split('')
                .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
                .join('')
            )
            const payload = JSON.parse(jsonPayload)
            idVal = payload.sub
            emailVal = emailVal || payload.email
            nameVal = nameVal || payload.user_metadata?.full_name || payload.user_metadata?.name || emailVal?.split('@')[0] || 'User'
            console.log('[AuthModal] Reconstructed profile from JWT payload:', { idVal, emailVal, nameVal })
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm animate-fade-in">
      <div
        className="rounded-2xl shadow-2xl border w-[400px] overflow-hidden transform transition-all scale-100 flex flex-col"
        style={{
          background: 'var(--modal-bg)',
          borderColor: 'var(--modal-border)',
          color: 'var(--modal-text)'
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-5 py-4 border-b"
          style={{ borderColor: 'var(--modal-border)' }}
        >
          <h3 className="text-sm font-semibold flex items-center gap-2" style={{ color: 'var(--modal-text)' }}>
            <Sparkles size={16} className="text-purple-500 animate-pulse" />
            Connect Account
          </h3>
          <button
            onClick={closeAuthModal}
            className="transition-colors cursor-pointer"
            style={{ color: 'var(--modal-text-dim)' }}
            onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--modal-text)')}
            onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--modal-text-dim)')}
          >
            <X size={16} />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-4">
          <div
            className="flex p-0.5 rounded-lg border text-xs font-medium"
            style={{
              background: 'var(--modal-surface)',
              borderColor: 'var(--modal-border)'
            }}
          >
            <button
              onClick={() => {
                setActiveTab('signin')
                setErrorMsg('')
                setInfoMsg('')
              }}
              className={`flex-1 py-1.5 rounded-md cursor-pointer text-center transition-all ${
                activeTab === 'signin'
                  ? 'bg-purple-600/90 text-white shadow-sm font-semibold'
                  : 'hover:opacity-80'
              }`}
              style={activeTab !== 'signin' ? { color: 'var(--modal-text-dim)' } : {}}
            >
              Sign In
            </button>
            <button
              onClick={() => {
                setActiveTab('signup')
                setErrorMsg('')
                setInfoMsg('')
              }}
              className={`flex-1 py-1.5 rounded-md cursor-pointer text-center transition-all ${
                activeTab === 'signup'
                  ? 'bg-purple-600/90 text-white shadow-sm font-semibold'
                  : 'hover:opacity-80'
              }`}
              style={activeTab !== 'signup' ? { color: 'var(--modal-text-dim)' } : {}}
            >
              Sign Up
            </button>
          </div>
        </div>

        {/* Content */}
        <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-4">
          {errorMsg && (
            <div className="px-3.5 py-2.5 rounded-lg border text-xs bg-red-50 dark:bg-red-950/20 border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400">
              {errorMsg}
            </div>
          )}
          {infoMsg && (
            <div className="px-3.5 py-2.5 rounded-lg border text-xs bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-500/30 text-emerald-600 dark:text-emerald-400">
              {infoMsg}
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label 
              className="text-[11px] font-semibold uppercase tracking-wider flex items-center gap-1.5"
              style={{ color: 'var(--modal-text-dim)' }}
            >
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
              className="w-full px-3 py-2 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-purple-500 focus:border-purple-500 transition-all"
              style={{
                background: 'var(--modal-surface)',
                borderColor: 'var(--modal-border)',
                color: 'var(--modal-text)'
              }}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label 
              className="text-[11px] font-semibold uppercase tracking-wider flex items-center gap-1.5"
              style={{ color: 'var(--modal-text-dim)' }}
            >
              <Lock size={12} />
              Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              required
              minLength={6}
              className="w-full px-3 py-2 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-purple-500 focus:border-purple-500 transition-all"
              style={{
                background: 'var(--modal-surface)',
                borderColor: 'var(--modal-border)',
                color: 'var(--modal-text)'
              }}
            />
          </div>

          {activeTab === 'signup' && (
            <div className="flex flex-col gap-1.5 animate-slide-down">
              <label 
                className="text-[11px] font-semibold uppercase tracking-wider flex items-center gap-1.5"
                style={{ color: 'var(--modal-text-dim)' }}
              >
                <Lock size={12} />
                Confirm Password
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                required
                className="w-full px-3 py-2 rounded-lg text-xs focus:outline-none focus:ring-1 focus:ring-purple-500 focus:border-purple-500 transition-all"
                style={{
                  background: 'var(--modal-surface)',
                  borderColor: 'var(--modal-border)',
                  color: 'var(--modal-text)'
                }}
              />
            </div>
          )}

          <button
            type="submit"
            disabled={isLoading || !email.trim() || !password.trim()}
            className="w-full py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-semibold shadow-md transition-all hover:-translate-y-[1px] disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none cursor-pointer flex items-center justify-center gap-2"
          >
            {isLoading && (
              <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            )}
            {activeTab === 'signin' ? 'Sign In with Email' : 'Create Account'}
          </button>

          <div className="flex items-center gap-2 py-1.5">
            <div className="flex-1 h-px" style={{ background: 'var(--modal-border)' }} />
            <span 
              className="text-[10px] uppercase font-bold tracking-widest"
              style={{ color: 'var(--modal-text-dim)' }}
            >
              or
            </span>
            <div className="flex-1 h-px" style={{ background: 'var(--modal-border)' }} />
          </div>

          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={isLoading}
            className="w-full py-2 rounded-lg text-xs font-semibold shadow-sm border transition-all hover:-translate-y-[1px] disabled:opacity-50 disabled:cursor-not-allowed disabled:transform-none cursor-pointer flex items-center justify-center gap-2.5"
            style={{
              background: 'var(--modal-surface)',
              borderColor: 'var(--modal-border)',
              color: 'var(--modal-text)'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = 'var(--modal-hover)'
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'var(--modal-surface)'
            }}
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
        </form>
      </div>
    </div>
  )
}

export default AuthModal
