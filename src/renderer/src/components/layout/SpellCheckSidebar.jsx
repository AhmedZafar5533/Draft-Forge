import { useState, useCallback, useEffect, useRef, useMemo } from 'react'
import { List, useDynamicRowHeight } from 'react-window'
import { SpellCheck, X, RefreshCw, Check, Loader2 } from 'lucide-react'
import { useStore } from '../../store/store'
import spellCheckService from '../../services/SpellCheckService'
import { SpellRow as SpellCheckRow } from '../ui/ProofreadingCard'
import { getErrorKey } from '../../utils/proofreading'

const SpellCheckSidebar = () => {
  const {
    isSpellCheckSidebarOpen,
    closeSpellCheckSidebar,
    rightSidebarWidth,
    setRightSidebarWidth,
    windowWidth
  } = useStore()

  // Subscribe to SpellCheckService (read-only)
  const [errors, setErrors] = useState([])
  const [isLoading, setIsLoading] = useState(false)
  const [fullTextLength, setFullTextLength] = useState(0)
  const [selectedKey, setSelectedKey] = useState(null)
  const [suggestions, setSuggestions] = useState([])
  const [loadingSuggestions, setLoadingSuggestions] = useState(false)
  const [isResizing, setIsResizing] = useState(false)
  const sidebarRef = useRef(null)
  const isOverlayMode = windowWidth < 900

  // --- Resizing ---
  const startResizing = useCallback((e) => {
    e.preventDefault()
    setIsResizing(true)
  }, [])
  const stopResizing = useCallback(() => {
    setIsResizing(false)
  }, [])
  const resize = useCallback(
    (e) => {
      if (isResizing && sidebarRef.current) {
        const newWidth = window.innerWidth - e.clientX
        if (newWidth >= 280 && newWidth <= 600) setRightSidebarWidth(newWidth)
      }
    },
    [isResizing, setRightSidebarWidth]
  )
  useEffect(() => {
    if (isResizing) {
      window.addEventListener('mousemove', resize)
      window.addEventListener('mouseup', stopResizing)
    }
    return () => {
      window.removeEventListener('mousemove', resize)
      window.removeEventListener('mouseup', stopResizing)
    }
  }, [isResizing, resize, stopResizing])

  // Subscribe to service updates
  useEffect(() => {
    const handleUpdate = (documentId, newErrors, loading) => {
      // Ignore updates for background documents
      if (documentId !== spellCheckService.activeDocumentId) return
      setErrors(newErrors || [])
      setIsLoading(loading)
      if (newErrors && newErrors.length > 0) {
        const lastError = newErrors[newErrors.length - 1]
        setFullTextLength((previous) => Math.max(previous, lastError.globalEnd + 100))
      }
    }
    const unsubscribe = spellCheckService.subscribe(handleUpdate)
    return unsubscribe
  }, [])

  // Auto-select first error when loading completes
  const prevLoadingRef = useRef(false)
  useEffect(() => {
    const wasLoading = prevLoadingRef.current
    prevLoadingRef.current = isLoading
    if (wasLoading && !isLoading && errors.length > 0 && !selectedKey) {
      const firstError = errors[0]
      const key = getErrorKey(firstError)
      setSelectedKey(key)
      setLoadingSuggestions(true)
      setSuggestions([])
      spellCheckService
        .getSuggestions(firstError.word)
        .then((result) => setSuggestions(result || []))
        .catch(() => setSuggestions([]))
        .finally(() => setLoadingSuggestions(false))
    }
  }, [isLoading, errors, selectedKey])
  const handleItemClick = useCallback(
    async (error) => {
      const key = getErrorKey(error)
      if (selectedKey === key) {
        setSelectedKey(null)
        setSuggestions([])
        return
      }
      setSelectedKey(key)
      window.dispatchEvent(
        new CustomEvent('spellcheck:scrollTo', {
          detail: {
            globalStart: error.globalStart,
            globalEnd: error.globalEnd,
            word: error.word,
            fileId: spellCheckService.activeDocumentId
          }
        })
      )
      setLoadingSuggestions(true)
      setSuggestions([])
      try {
        const result = await spellCheckService.getSuggestions(error.word)
        setSuggestions(result || [])
      } catch (err) {
        console.error('[SpellCheckSidebar] Failed to get suggestions:', err)
        setSuggestions([])
      } finally {
        setLoadingSuggestions(false)
      }
    },
    [selectedKey]
  )
  const handleSuggestionClick = useCallback((error, suggestion) => {
    setErrors((prev) => prev.filter((e) => e !== error))
    window.dispatchEvent(
      new CustomEvent('spellcheck:replace', {
        detail: {
          globalStart: error.globalStart,
          globalEnd: error.globalEnd,
          replacement: suggestion,
          word: error.word,
          fileId: spellCheckService.activeDocumentId
        }
      })
    )
    setSelectedKey(null)
    setSuggestions([])
  }, [])
  const handleAddToDictionary = useCallback(async (word) => {
    setErrors((prev) => prev.filter((e) => e.word !== word))
    try {
      await spellCheckService.addWordToDictionary(word)
    } catch (err) {
      console.error('[SpellCheckSidebar] Failed to add word:', err)
    } finally {
      setSelectedKey(null)
      setSuggestions([])
    }
  }, [])
  const handleRefresh = useCallback(() => {
    spellCheckService.refreshDocument()
  }, [])
  useRef(null)
  const listRef = useRef(null)
  const [listHeight, setListHeight] = useState(500)
  useEffect(() => {
    const updateHeight = () => {
      if (sidebarRef.current) {
        const height = sidebarRef.current.clientHeight - 92
        setListHeight(Math.max(height, 200))
      }
    }
    updateHeight()
    window.addEventListener('resize', updateHeight)
    return () => window.removeEventListener('resize', updateHeight)
  }, [])

  // Force react-window to re-measure rows when selection or suggestions change
  useEffect(() => {
    if (listRef.current) {
      listRef.current.resetAfterIndex?.(0, false)
    }
  }, [selectedKey, suggestions, loadingSuggestions])
  const rowHeight = useDynamicRowHeight({ defaultRowHeight: 100 })
  const rowProps = useMemo(
    () => ({
      errors,
      selectedKey,
      suggestions,
      loadingSuggestions,
      onItemClick: handleItemClick,
      onSuggestionClick: handleSuggestionClick,
      onAddToDictionary: handleAddToDictionary,
      fullTextLength
    }),
    [
      errors,
      selectedKey,
      suggestions,
      loadingSuggestions,
      handleItemClick,
      handleSuggestionClick,
      handleAddToDictionary,
      fullTextLength
    ]
  )
  if (!isSpellCheckSidebarOpen) return null
  const hasErrors = errors.length > 0 && !isLoading
  const isChecking = isLoading && errors.length === 0
  const isClean = !isLoading && errors.length === 0
  return (
    <div
      ref={sidebarRef}
      className="h-full flex flex-col border-l relative"
      style={{
        width: isOverlayMode ? 320 : rightSidebarWidth,
        ...(isOverlayMode
          ? {
              position: 'fixed',
              right: 0,
              top: '32px',
              height: 'calc(100vh - 32px)',
              zIndex: 50
            }
          : {}),
        background: 'var(--color-notion-sidebar)',
        borderLeftColor: 'var(--color-notion-border)'
      }}
    >
      {/* Resize Handle */}
      {!isOverlayMode && (
        <div
          onMouseDown={startResizing}
          className={`
            absolute top-0 left-0 w-[5px] h-full cursor-col-resize z-10
            flex items-center justify-center
            group/resize transition-colors duration-150
            ${isResizing ? 'bg-blue-500/40' : 'hover:bg-blue-500/20'}
          `}
        >
          <div
            className={`
              w-[3px] h-8 rounded-full transition-all duration-200
              ${isResizing ? 'bg-blue-500/60 scale-y-100' : 'bg-transparent group-hover/resize:bg-blue-400/40 scale-y-75 group-hover/resize:scale-y-100'}
            `}
          />
        </div>
      )}

      {/* ── Header ── */}
      <div
        className="shrink-0 px-4 pt-3.5 pb-3"
        style={{
          borderBottom: '1px solid var(--color-notion-border)'
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <SpellCheck
              size={12}
              strokeWidth={2}
              className="text-red-500/80 dark:text-red-400/80 shrink-0"
            />
            <span
              className="text-[10.5px] font-semibold uppercase tracking-[0.14em]"
              style={{
                color: 'var(--color-notion-text-dim)'
              }}
            >
              Spelling
            </span>

            {isLoading && (
              <Loader2 size={11} className="animate-spin text-stone-400 dark:text-stone-500" />
            )}

            {hasErrors && (
              <>
                <span
                  className="text-[10.5px] opacity-40"
                  style={{
                    color: 'var(--color-notion-text-dim)'
                  }}
                >
                  ·
                </span>
                <span className="text-[10.5px] font-mono text-red-600 dark:text-red-400 opacity-90">
                  {errors.length} {errors.length === 1 ? 'error' : 'errors'}
                </span>
              </>
            )}

            {isClean && (
              <>
                <span
                  className="text-[10.5px] opacity-40"
                  style={{
                    color: 'var(--color-notion-text-dim)'
                  }}
                >
                  ·
                </span>
                <span className="text-[10.5px] font-mono text-emerald-600 dark:text-emerald-400 opacity-90">
                  clean
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              onClick={handleRefresh}
              className="
                p-1 rounded cursor-pointer
                text-stone-400 hover:text-stone-600
                dark:text-stone-500 dark:hover:text-stone-300
                hover:bg-stone-100 dark:hover:bg-stone-800
                transition-colors duration-150
              "
              title="Refresh"
            >
              <RefreshCw size={13} className={isLoading ? 'animate-spin' : ''} />
            </button>
            <button
              onClick={closeSpellCheckSidebar}
              className="
                p-1 rounded cursor-pointer
                text-stone-400 hover:text-stone-600
                dark:text-stone-500 dark:hover:text-stone-300
                hover:bg-stone-100 dark:hover:bg-stone-800
                transition-colors duration-150
              "
              title="Close"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* ── Content ── */}
      <div className="flex-1 min-h-0">
        {isChecking /* Loading state — quiet, no giant icon */ ? (
          <div className="h-full flex flex-col items-center justify-center pb-16 px-6">
            <Loader2
              size={16}
              strokeWidth={1.8}
              className="animate-spin text-red-500/70 dark:text-red-400/60 mb-3"
            />
            <p
              className="text-[12px] mb-0.5"
              style={{
                color: 'var(--color-notion-text-dim)'
              }}
            >
              Checking spelling
            </p>
            <p className="text-[10.5px] text-stone-400 dark:text-stone-600">
              Scanning your document…
            </p>

            <div className="w-full max-w-[240px] mt-6 space-y-1.5 opacity-25">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="rounded h-8 animate-pulse"
                  style={{
                    background: 'var(--color-notion-hover)',
                    animationDelay: `${i * 150}ms`
                  }}
                />
              ))}
            </div>
          </div>
        ) : errors.length === 0 /* All clear state — subtle, not celebratory */ ? (
          <div className="h-full flex flex-col items-center justify-center pb-16 px-6">
            <Check
              size={14}
              strokeWidth={2.2}
              className="text-emerald-500/70 dark:text-emerald-400/60 mb-3"
            />
            <p
              className="text-[12px] mb-0.5"
              style={{
                color: 'var(--color-notion-text)'
              }}
            >
              Looking great
            </p>
            <p className="text-[10.5px] text-stone-400 dark:text-stone-600 text-center max-w-[200px] leading-relaxed">
              No spelling errors found
            </p>
          </div>
        ) : (
          <List
            listRef={listRef}
            style={{
              height: listHeight
            }}
            rowCount={errors.length}
            rowHeight={rowHeight}
            rowComponent={SpellCheckRow}
            rowProps={rowProps}
            overscanCount={5}
          />
        )}
      </div>

      {/* ── Footer ── */}
      {errors.length > 0 && (
        <div
          className="shrink-0 px-4 py-2.5"
          style={{
            borderTop: '1px solid var(--color-notion-border)'
          }}
        >
          <div
            className="flex items-center gap-2 text-[10.5px]"
            style={{
              color: 'var(--color-notion-text-dim)',
              opacity: 0.6
            }}
          >
            <div className="w-1 h-1 rounded-full bg-red-400/70 dark:bg-red-500/50" />
            <span>Click an error to see suggestions</span>
          </div>
        </div>
      )}
    </div>
  )
}
export default SpellCheckSidebar
