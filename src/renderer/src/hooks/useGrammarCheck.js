import { useState, useEffect, useRef } from 'react'
import { useStore } from '../store/store'
import { checkText } from '../extensions/GrammerChecker'

/**
 * useGrammarCheck — Grammar/style analysis powered by GrammerChecker.js
 *
 * Architecture:
 * - Calls checkText() directly (pure JS, no Web Worker needed)
 * - 800ms debounce to avoid firing on every keystroke
 * - Normalises GrammerChecker issues into the shape expected by
 *   GrammarHighlight (squiggles) and GrammarSidebar
 *
 * Issue shape produced:
 * {
 *   start:   number,   // plain-text char offset — start
 *   end:     number,   // plain-text char offset — end
 *   message: string,   // human-readable description
 *   actual:  string,   // the matched text in the document
 *   expected:string[], // suggested replacement(s)
 *   type:    'grammar' | 'style',
 *   source:  string,   // rule category
 *   ruleId:  string,   // rule category (same value, kept for sidebar compat)
 *   context: { before: string, after: string }
 * }
 *
 * @param {string} fullText - The full document text
 * @returns {{ issues: Array, isLoading: boolean, issueCount: number }}
 */

// GrammerChecker types that map to "style" in the sidebar colour scheme.
// Everything else (grammar, apostrophe, word-confusion, eggcorn …) → 'grammar'.
const STYLE_TYPES = new Set(['style', 'spacing', 'punctuation', 'repeated-word'])
const EMPTY_ARRAY = []

function toSidebarType(ruleType) {
    return STYLE_TYPES.has(ruleType) ? 'style' : 'grammar'
}

function normaliseIssues(rawIssues, text) {
    return rawIssues.map((issue) => {
        const start = issue.from
        const end = issue.to

        const contextBefore = text.slice(Math.max(0, start - 30), start)
        const contextAfter = text.slice(end, Math.min(text.length, end + 30))

        return {
            start,
            end,
            message: issue.message || `Consider: "${issue.suggestion}"`,
            actual: issue.match || text.slice(start, end),
            expected: issue.suggestion ? [issue.suggestion] : [],
            type: toSidebarType(issue.type),
            source: issue.category || issue.type || 'GrammerChecker',
            ruleId: issue.category || issue.type || null,
            context: {
                before: contextBefore,
                after: contextAfter,
            },
        }
    })
}

export function useGrammarCheck(fullText, fileId) {
    const [issues, setIssues] = useState([])
    const [isLoading, setIsLoading] = useState(false)
    const lastProcessedTextRef = useRef('')
    const debounceRef = useRef(null)
    const versionRef = useRef(0)

    const ignoredIssues = useStore(s => s.ignoredGrammarIssues[fileId] || EMPTY_ARRAY)

    useEffect(() => {
        versionRef.current += 1
        const currentVersion = versionRef.current

        if (debounceRef.current) clearTimeout(debounceRef.current)

        if (!fullText || !fullText.trim()) {
            setIssues([])
            lastProcessedTextRef.current = ''
            setIsLoading(false)
            return
        }

        setIsLoading(true)

        debounceRef.current = setTimeout(() => {
            // Guard against stale invocations
            if (currentVersion !== versionRef.current) return

            try {
                const raw = checkText(fullText)
                let normalised = normaliseIssues(raw, fullText)

                // Filter out ignored issues
                if (ignoredIssues.length > 0) {
                    normalised = normalised.filter(issue => {
                        const hash = `${issue.ruleId}|${issue.actual}|${issue.context.before}|${issue.context.after}`
                        return !ignoredIssues.includes(hash)
                    })
                }

                setIssues(normalised)
                lastProcessedTextRef.current = fullText
            } catch (err) {
                console.error('[useGrammarCheck] checkText error:', err)
                setIssues([])
            } finally {
                setIsLoading(false)
            }
        }, 800)

        return () => {
            if (debounceRef.current) clearTimeout(debounceRef.current)
        }
    }, [fullText, ignoredIssues, fileId])

    const isStale = fullText !== lastProcessedTextRef.current
    const effectiveLoading = isLoading || !!(fullText && isStale)

    return {
        issues,
        isLoading: effectiveLoading,
        issueCount: issues.length,
    }
}

export default useGrammarCheck
