import { useState, useEffect, useRef, useCallback } from 'react'
import { useStore } from '../store/store'
import { grammarPluginKey } from '../extensions/GrammarHighlight'

/**
 * useGrammarCheck — Grammar/style analysis powered by GrammerChecker.js
 *
 * Architecture:
 * - Reads pre-computed issues from GrammarHighlight's ProseMirror plugin state
 *   instead of re-running checkText() — avoids duplicate processing and RAM spikes
 * - 300ms debounce to avoid thrashing on rapid edits
 * - Normalises issues into the shape expected by GrammarSidebar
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
 * @param {string} fullText - The full document text (used for context extraction)
 * @param {string} fileId - The active file ID
 * @param {object} editor - The TipTap editor instance
 * @returns {{ issues: Array, isLoading: boolean, issueCount: number }}
 */

// GrammerChecker types that map to "style" in the sidebar colour scheme.
// Everything else (grammar, apostrophe, word-confusion, eggcorn …) → 'grammar'.
const STYLE_TYPES = new Set(['style', 'spacing', 'punctuation', 'repeated-word'])
const EMPTY_ARRAY = []

function toSidebarType(ruleType) {
    return STYLE_TYPES.has(ruleType) ? 'style' : 'grammar'
}

/**
 * Build a plain-text offset → PM position lookup from the editor document.
 * Returns { text, pmPositions } where pmPositions[i] is the PM pos for text[i].
 */
function buildPlainTextMap(doc) {
    let text = ''
    const pmPositions = []
    let isFirst = true

    doc.descendants((node, pos) => {
        if (node.isTextblock) {
            if (!isFirst) {
                // Separator between blocks
                text += '\n'
                pmPositions.push(pos) // newline maps to block boundary
            }
            isFirst = false

            let inlineOffset = 0
            node.forEach((child) => {
                if (child.isText) {
                    for (let i = 0; i < child.text.length; i++) {
                        text += child.text[i]
                        pmPositions.push(pos + 1 + inlineOffset + i)
                    }
                    inlineOffset += child.nodeSize
                } else if (child.type.name === 'hardBreak') {
                    text += '\n'
                    pmPositions.push(pos + 1 + inlineOffset)
                    inlineOffset += child.nodeSize
                } else {
                    inlineOffset += child.nodeSize
                }
            })
            return false // don't descend into textblock children again
        }
        return true // descend into non-textblock containers
    })

    return { text, pmPositions }
}

function normalisePluginIssues(rawIssues, doc, fullText) {
    if (!rawIssues || rawIssues.length === 0) return EMPTY_ARRAY

    // Build a reverse map: PM position → plain-text offset
    const { pmPositions } = buildPlainTextMap(doc)
    const pmToPlain = new Map()
    for (let i = 0; i < pmPositions.length; i++) {
        // First plain-text offset wins (for positions that map to multiple chars)
        if (!pmToPlain.has(pmPositions[i])) {
            pmToPlain.set(pmPositions[i], i)
        }
    }

    return rawIssues.map((issue) => {
        const start = pmToPlain.get(issue.pmFrom)
        const end = pmToPlain.get(issue.pmTo)

        // Skip if we can't map positions (shouldn't happen but be safe)
        if (start === undefined || end === undefined) return null

        // Context clipped at newlines for stable hashing
        const contextBeforeFull = fullText.slice(Math.max(0, start - 30), start)
        const lastNewline = contextBeforeFull.lastIndexOf('\n')
        const contextBefore = lastNewline !== -1 ? contextBeforeFull.slice(lastNewline + 1) : contextBeforeFull

        const contextAfterFull = fullText.slice(end, Math.min(fullText.length, end + 30))
        const firstNewline = contextAfterFull.indexOf('\n')
        const contextAfter = firstNewline !== -1 ? contextAfterFull.slice(0, firstNewline) : contextAfterFull

        return {
            start,
            end,
            message: issue.message || `Consider: "${issue.suggestion}"`,
            actual: issue.match || fullText.slice(start, end),
            expected: issue.suggestion ? [issue.suggestion] : [],
            type: toSidebarType(issue.type),
            source: issue.category || issue.type || 'GrammerChecker',
            ruleId: issue.category || issue.type || null,
            context: {
                before: contextBefore,
                after: contextAfter,
            },
        }
    }).filter(Boolean)
}

export function useGrammarCheck(fullText, fileId, editor) {
    const [issues, setIssues] = useState([])
    const [isLoading, setIsLoading] = useState(false)
    const lastProcessedTextRef = useRef('')
    const debounceRef = useRef(null)
    const versionRef = useRef(0)

    const ignoredIssues = useStore(s => s.ignoredGrammarIssues[fileId] || EMPTY_ARRAY)
    const ignoredIssuesAll = useStore(s => s.ignoredGrammarIssuesAll[fileId] || EMPTY_ARRAY)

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
                let normalised = EMPTY_ARRAY

                // Read issues from GrammarHighlight's plugin state (already computed)
                if (editor && !editor.isDestroyed && editor.state) {
                    const pluginState = grammarPluginKey.getState(editor.state)
                    if (pluginState && pluginState.rawIssues) {
                        normalised = normalisePluginIssues(
                            pluginState.rawIssues,
                            editor.state.doc,
                            fullText
                        )
                    }
                }

                // Filter out ignored issues
                if (normalised.length > 0 && (ignoredIssues.length > 0 || ignoredIssuesAll.length > 0)) {
                    normalised = normalised.filter(issue => {
                        const hashOnce = `${issue.ruleId}|${issue.actual}|${issue.context.before}|${issue.context.after}`
                        const hashAll = `${issue.ruleId}|${issue.actual}`
                        return !ignoredIssues.includes(hashOnce) && !ignoredIssuesAll.includes(hashAll)
                    })
                }

                setIssues(normalised)
                lastProcessedTextRef.current = fullText
            } catch (err) {
                console.error('[useGrammarCheck] Error reading plugin state:', err)
                setIssues([])
            } finally {
                setIsLoading(false)
            }
        }, 300)

        return () => {
            if (debounceRef.current) clearTimeout(debounceRef.current)
        }
    }, [fullText, ignoredIssues, fileId, editor])

    const isStale = fullText !== lastProcessedTextRef.current
    const effectiveLoading = isLoading || !!(fullText && isStale)

    return {
        issues,
        isLoading: effectiveLoading,
        issueCount: issues.length,
    }
}

export default useGrammarCheck
