import React, { useState, useEffect, useMemo, useRef } from 'react'
import debounce from 'lodash.debounce'
import nlpEngine from '../utils/nlpEngine'

const GrammarEditor = () => {
    const [text, setText] = useState('')
    const [issues, setIssues] = useState([])

    // We use a ref to track the current text. This allows our debounced function
    // to access the latest text without needing to be re-created on every render,
    // preventing the debounce timer from resetting unexpectedly.
    const textRef = useRef(text)
    useEffect(() => {
        textRef.current = text
    }, [text])

    // Memoize the debounced NLP processing function to prevent re-renders from destroying the timer.
    // We use a 500ms delay so the heavy NLP engine does not fire on every single keystroke.
    const processText = useMemo(
        () =>
            debounce(async (currentText) => {
                if (!currentText.trim()) {
                    setIssues([])
                    return
                }

                try {
                    // Process text entirely client-side with Harper
                    const file = await nlpEngine.process(currentText)

                    const newIssues = file.messages.map(msg => {
                        // Harper provides character offsets directly
                        const startIndex = msg.position?.start?.offset ?? 0
                        const endIndex = msg.position?.end?.offset ?? (startIndex + (msg.actual ? msg.actual.length : 0))

                        // Extract the exact text snippet that broke the rule
                        const snippet = currentText.substring(startIndex, endIndex) || msg.actual || ''

                        return {
                            id: `${msg.ruleId}-${startIndex}-${endIndex}`,
                            ruleId: msg.ruleId,
                            source: msg.source,
                            reason: msg.reason,
                            snippet: snippet,
                            line: 0,
                            column: 0,
                            start: startIndex,
                            end: endIndex,
                            expected: msg.expected || []
                        }
                    })

                    setIssues(newIssues)
                } catch (error) {
                    console.error("NLP Engine Error:", error)
                }
            }, 500),
        [] // Empty dependency array ensures this is only created once
    )

    // Cleanup the debounce timer when the component unmounts to prevent memory leaks
    useEffect(() => {
        return () => {
            processText.cancel()
        }
    }, [processText])

    const handleChange = (e) => {
        const value = e.target.value
        setText(value)

        // Trigger the debounced analysis function
        processText(value)
    }

    const applyFix = (issue, suggestion) => {
        if (issue.start === undefined || issue.end === undefined) return;

        // Simple string slice replacement based on absolute offsets
        const newText = text.substring(0, issue.start) + suggestion + text.substring(issue.end)
        setText(newText)

        // Re-run the processor on the new text
        processText(newText)
    }

    return (
        <div style={{ display: 'flex', gap: '24px', padding: '24px', fontFamily: 'system-ui, sans-serif' }}>
            {/* ======================= Editor Pane ======================= */}
            <div style={{ flex: '1', display: 'flex', flexDirection: 'column' }}>
                <h2 style={{ margin: '0 0 12px 0', fontSize: '20px', color: '#1f2937' }}>
                    Real-Time Grammar & Style Checker
                </h2>
                <textarea
                    value={text}
                    onChange={handleChange}
                    placeholder="Start typing to check for grammar, passive voice, and punctuation styling issues... (e.g. Type 'He go to the store' or 'The ball was thrown by him')"
                    style={{
                        width: '100%',
                        height: '400px',
                        padding: '16px',
                        fontSize: '16px',
                        lineHeight: '1.6',
                        borderRadius: '8px',
                        border: '1px solid #d1d5db',
                        resize: 'vertical',
                        outline: 'none',
                        boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
                    }}
                />
            </div>

            {/* ======================= Issues Sidebar Pane ======================= */}
            <div style={{
                width: '380px',
                borderLeft: '1px solid #e5e7eb',
                paddingLeft: '24px',
                display: 'flex',
                flexDirection: 'column'
            }}>
                <h3 style={{ margin: '0 0 16px 0', fontSize: '18px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    Issues Detected
                    {issues.length > 0 && (
                        <span style={{
                            background: '#fee2e2',
                            color: '#ef4444',
                            padding: '2px 8px',
                            borderRadius: '999px',
                            fontSize: '14px'
                        }}>
                            {issues.length}
                        </span>
                    )}
                </h3>

                <div style={{ overflowY: 'auto', flex: 1, paddingRight: '8px' }}>
                    {issues.length === 0 ? (
                        <div style={{
                            background: '#f3f4f6',
                            padding: '16px',
                            borderRadius: '8px',
                            color: '#6b7280',
                            fontStyle: 'italic',
                            textAlign: 'center'
                        }}>
                            No issues found. Your text looks good!
                        </div>
                    ) : (
                        issues.map((issue) => (
                            <div
                                key={issue.id}
                                style={{
                                    border: '1px solid #fcd34d',
                                    padding: '16px',
                                    marginBottom: '16px',
                                    borderRadius: '8px',
                                    background: '#fffbeb',
                                    boxShadow: '0 1px 2px rgba(0,0,0,0.05)'
                                }}
                            >
                                {/* Rule ID Header */}
                                <div style={{ fontWeight: '600', marginBottom: '8px', color: '#b45309', fontSize: '13px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                                    {issue.source} • {issue.ruleId}
                                </div>

                                {/* Reason */}
                                <div style={{ fontSize: '15px', marginBottom: '12px', color: '#1f2937', lineHeight: '1.4' }}>
                                    {issue.reason}
                                </div>

                                {/* Text Snippet w/ Line Info */}
                                <div style={{
                                    fontSize: '14px',
                                    background: 'rgba(255,255,255,0.7)',
                                    padding: '8px 12px',
                                    borderRadius: '6px',
                                    border: '1px solid #fde68a',
                                    color: '#4b5563',
                                    marginBottom: issue.expected?.length ? '12px' : '0'
                                }}>
                                    Found: <em style={{ color: '#000', fontStyle: 'normal', fontWeight: '500' }}>"{issue.snippet}"</em>
                                    <span style={{ fontSize: '12px', marginLeft: '8px', color: '#9ca3af' }}>
                                        (Ln {issue.line}, Col {issue.column})
                                    </span>
                                </div>

                                {/* Fix Suggestions */}
                                {issue.expected && issue.expected.length > 0 && (
                                    <div style={{ fontSize: '14px' }}>
                                        <strong style={{ color: '#047857', display: 'block', marginBottom: '6px' }}>Suggested fixes:</strong>
                                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                            {issue.expected.map((suggestion, idx) => (
                                                <button
                                                    key={idx}
                                                    onClick={() => applyFix(issue, suggestion)}
                                                    style={{
                                                        padding: '4px 10px',
                                                        background: '#d1fae5',
                                                        border: '1px solid #34d399',
                                                        borderRadius: '6px',
                                                        color: '#065f46',
                                                        cursor: 'pointer',
                                                        fontSize: '13px',
                                                        fontWeight: '500',
                                                        transition: 'all 0.1s'
                                                    }}
                                                    onMouseOver={(e) => e.target.style.background = '#a7f3d0'}
                                                    onMouseOut={(e) => e.target.style.background = '#d1fae5'}
                                                >
                                                    {suggestion}
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        ))
                    )}
                </div>
            </div>
        </div>
    )
}

export default GrammarEditor
