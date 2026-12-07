import PropTypes from 'prop-types'
import React from 'react'
import { AlertTriangle, RotateCw, ChevronDown } from 'lucide-react'
import { resetWorkspacePreferences, exportRecoveryCopies } from '../../utils/crashRecovery'

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null, showDetails: false, recoveryError: '' }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, errorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo)
    try {
      window.dispatchEvent(new CustomEvent('emergency-save'))
    } catch {
      /* Optional operation; failure leaves the current state unchanged. */
    }
  }

  handleReload = () => {
    window.location.reload()
  }

  handleClearCacheAndReload = () => {
    try {
      resetWorkspacePreferences(localStorage)
    } catch {
      /* Optional operation; failure leaves the current state unchanged. */
    }
    window.location.reload()
  }

  handleExportRecovery = () => {
    try {
      const url = URL.createObjectURL(
        new Blob([exportRecoveryCopies(localStorage)], { type: 'application/json' })
      )
      const link = document.createElement('a')
      link.href = url
      link.download = 'writing-recovery.json'
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) {
      this.setState({ recoveryError: `Recovery export failed: ${error.message}` })
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          className="flex items-center justify-center min-h-screen w-full p-6"
          style={{
            background: 'var(--color-notion-bg, #fbfbfb)',
            color: 'var(--color-notion-text, #37352f)',
            fontFamily: 'Inter, sans-serif'
          }}
        >
          <div className="w-full max-w-md">
            {/* ── Mono header, matching other section labels ── */}
            <div className="flex items-center gap-2 mb-6">
              <AlertTriangle
                size={12}
                strokeWidth={2}
                className="text-amber-500/80 dark:text-amber-400/80"
              />
              <span
                className="text-[10.5px] font-semibold uppercase tracking-[0.14em]"
                style={{ color: 'var(--color-notion-text-dim)' }}
              >
                Interruption
              </span>
              <span
                className="text-[10.5px] opacity-40"
                style={{ color: 'var(--color-notion-text-dim)' }}
              >
                ·
              </span>
              <span
                className="text-[10.5px] font-mono"
                style={{ color: 'var(--color-notion-text-dim)', opacity: 0.7 }}
              >
                runtime exception
              </span>
            </div>

            {/* ── Title + description ── */}
            <h2
              className="text-[15px] font-semibold mb-2 tracking-tight leading-snug"
              style={{ color: 'var(--color-notion-text)' }}
            >
              Something went wrong
            </h2>
            <p
              className="text-[12.5px] leading-relaxed mb-6"
              style={{ color: 'var(--color-notion-text-dim)' }}
            >
              The app hit an unexpected error. We could not verify that every edit was saved.
              Reloading preserves local recovery copies; you can also export them before continuing.
            </p>

            {/* ── Actions ── */}
            <div className="flex flex-col gap-2 mb-8">
              <button
                onClick={this.handleReload}
                className="
                  flex items-center justify-center gap-2 py-2.5 rounded-lg
                  text-[12.5px] font-medium transition-all duration-150
                  cursor-pointer hover:brightness-95 active:scale-[0.99]
                "
                style={{
                  background: 'var(--color-notion-active, #3b82f6)',
                  color: '#ffffff'
                }}
              >
                <RotateCw size={12} strokeWidth={2.2} />
                Reload workspace
              </button>
              <button
                onClick={this.handleClearCacheAndReload}
                className="
                  flex items-center justify-center py-2.5 rounded-lg
                  text-[12.5px] font-medium transition-colors duration-150
                  cursor-pointer border
                "
                style={{
                  color: 'var(--color-notion-text)',
                  borderColor: 'var(--color-notion-border)',
                  background: 'transparent'
                }}
                onMouseEnter={(e) =>
                  (e.currentTarget.style.background = 'var(--color-notion-hover)')
                }
                onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
              >
                Reset appearance and reload
              </button>
              <button onClick={this.handleExportRecovery} className="py-2 text-xs underline">
                Export recovery copies
              </button>
              {this.state.recoveryError && <p role="alert">{this.state.recoveryError}</p>}
            </div>

            {/* ── Technical details — matches disclosure pattern elsewhere ── */}
            <div className="border-t pt-4" style={{ borderColor: 'var(--color-notion-border)' }}>
              <button
                onClick={() => this.setState((prev) => ({ showDetails: !prev.showDetails }))}
                className="
                  inline-flex items-center gap-1.5 text-[11px]
                  transition-colors cursor-pointer
                "
                style={{ color: 'var(--color-notion-text-dim)' }}
                onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--color-notion-text)')}
                onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--color-notion-text-dim)')}
              >
                <ChevronDown
                  size={11}
                  className={`transition-transform duration-200 ${
                    this.state.showDetails ? 'rotate-180' : ''
                  }`}
                />
                <span className="font-medium">Technical details</span>
              </button>

              {this.state.showDetails && (
                <div
                  className="mt-2.5 p-3 rounded-md overflow-hidden max-h-[140px] overflow-y-auto border"
                  style={{
                    background: 'var(--color-notion-sidebar)',
                    borderColor: 'var(--color-notion-border)'
                  }}
                >
                  <pre
                    className="font-mono text-[10.5px] leading-relaxed whitespace-pre-wrap select-text"
                    style={{ color: 'var(--color-notion-text-dim)' }}
                  >
                    {this.state.error?.stack || this.state.error?.toString()}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}
ErrorBoundary.propTypes = {
  children: PropTypes.node
}

export default ErrorBoundary
