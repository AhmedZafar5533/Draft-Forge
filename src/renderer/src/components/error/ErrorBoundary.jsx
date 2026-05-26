import React from 'react'
import { AlertTriangle, RefreshCw, ChevronDown } from 'lucide-react'

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null, showDetails: false }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, errorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo)
  }

  handleReload = () => {
    window.location.reload()
  }

  handleClearCacheAndReload = () => {
    try {
      localStorage.clear()
      sessionStorage.clear()
    } catch (e) {}
    window.location.reload()
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center justify-center min-h-screen w-full p-6 eb-container select-none animate-fade-in duration-300">
          <style>{`
            .eb-container {
              background: var(--color-notion-bg, #fbfbfb);
              color: var(--color-notion-text, #37352f);
              font-family: 'Inter', sans-serif;
            }
            .eb-card {
              background: var(--modal-bg, #ffffff);
              border: 1px solid var(--modal-border, var(--color-notion-border, #dfdfde));
              color: var(--modal-text, var(--color-notion-text, #37352f));
              box-shadow: 0 20px 40px -15px rgba(0, 0, 0, 0.08);
            }
            .dark .eb-card {
              box-shadow: 0 30px 60px -15px rgba(0, 0, 0, 0.45);
            }
            .eb-active-glow-1 {
              background: var(--color-notion-active, #3b82f6);
            }
            .eb-active-glow-2 {
              background: var(--color-notion-active, #3b82f6);
            }
            .eb-icon-container {
              background-color: color-mix(in srgb, var(--color-notion-active, #3b82f6) 12%, transparent);
              color: var(--color-notion-active, #3b82f6);
            }
            .eb-title {
              color: var(--color-notion-text, #37352f);
            }
            .eb-desc {
              color: var(--color-notion-text-dim, rgba(55, 53, 47, 0.8));
            }
            .eb-btn-primary {
              background-color: var(--color-notion-active, #3b82f6);
              color: var(--modal-bg, #ffffff);
              transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
            }
            .eb-btn-primary:hover {
              filter: brightness(0.9) contrast(1.1);
              transform: translateY(-1px);
            }
            .eb-btn-primary:active {
              transform: translateY(0);
            }
            .eb-btn-secondary {
              border: 1px solid var(--color-notion-border, #dfdfde);
              background-color: transparent;
              color: var(--color-notion-text, #37352f);
              transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
            }
            .eb-btn-secondary:hover {
              background-color: var(--color-notion-hover, #e6e6e4);
            }
            .eb-btn-secondary:active {
              background-color: var(--color-notion-hover, #e6e6e4);
            }
            .eb-divider {
              border-color: var(--color-notion-border, #dfdfde);
              opacity: 0.6;
            }
            .eb-toggle-details {
              color: var(--color-notion-text-dim, rgba(55, 53, 47, 0.8));
              transition: color 0.2s;
            }
            .eb-toggle-details:hover {
              color: var(--color-notion-text, #37352f);
            }
            .eb-console {
              background-color: var(--color-notion-sidebar, #f4f4f2);
              border: 1px solid var(--color-notion-border, #dfdfde);
            }
            .eb-stack-text {
              color: color-mix(in srgb, var(--color-notion-text, #37352f) 80%, #ef4444);
            }
          `}</style>

          <div className="w-full max-w-md p-8 rounded-2xl border eb-card backdrop-blur-xl shadow-2xl flex flex-col items-center text-center relative overflow-hidden">
            {/* Ambient decorative glow in background */}
            <div className="absolute -top-12 -right-12 w-32 h-32 eb-active-glow-1 rounded-full blur-2xl pointer-events-none opacity-20" />
            <div className="absolute -bottom-12 -left-12 w-32 h-32 eb-active-glow-2 rounded-full blur-2xl pointer-events-none opacity-10" />

            {/* Premium Theme-accented Alert Icon */}
            <div className="w-14 h-14 eb-icon-container rounded-xl flex items-center justify-center mb-5 shadow-inner animate-pulse">
              <AlertTriangle size={24} className="stroke-[2]" />
            </div>

            <h2 className="text-lg font-semibold eb-title mb-2 tracking-tight">
              Temporary Interruption
            </h2>
            <p className="text-xs eb-desc mb-6 leading-relaxed max-w-xs">
              The application encountered an unexpected runtime exception. We saved your writing state safely before stopping.
            </p>

            {/* Action Buttons */}
            <div className="w-full flex flex-col gap-2.5 mb-6">
              <button
                onClick={this.handleReload}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl eb-btn-primary text-xs font-semibold shadow-sm cursor-pointer"
              >
                <RefreshCw size={13} className="animate-spin-slow" />
                Reload Workspace
              </button>

              <button
                onClick={this.handleClearCacheAndReload}
                className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl eb-btn-secondary text-xs font-medium cursor-pointer"
              >
                Reset App Cache & Reload
              </button>
            </div>

            {/* Expandable Technical Details */}
            <div className="w-full border-t eb-divider pt-4 text-left">
              <button
                onClick={() => this.setState((prev) => ({ showDetails: !prev }))}
                className="w-full flex items-center justify-between text-[11px] font-semibold eb-toggle-details cursor-pointer bg-transparent border-0 p-0"
              >
                <span>Technical Specifications</span>
                <ChevronDown
                  size={12}
                  className={`transition-transform duration-200 ${this.state.showDetails ? 'rotate-180' : ''}`}
                />
              </button>

              {this.state.showDetails && (
                <div className="mt-2.5 p-3.5 eb-console rounded-xl overflow-hidden max-h-[140px] overflow-y-auto chat-scrollbar">
                  <pre className="font-mono text-[10px] eb-stack-text leading-relaxed whitespace-pre-wrap select-text">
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

export default ErrorBoundary
