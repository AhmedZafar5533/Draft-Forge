/**
 * grammar.worker.js
 * Background Web Worker for grammar & style analysis using the retext (unified) ecosystem.
 * Completely separate from the spell check worker.
 */

import { unified } from 'unified'
import retextEnglish from 'retext-english'
import retextStringify from 'retext-stringify'
import retextPassive from 'retext-passive'
import retextSimplify from 'retext-simplify'
import retextReadability from 'retext-readability'
import retextEquality from 'retext-equality'
import retextRepeatedWords from 'retext-repeated-words'

// Initialize processor once (outside message handler for performance)
const processor = unified()
    .use(retextEnglish)
    .use(retextPassive)
    .use(retextSimplify)
    .use(retextReadability, { age: 18 })
    .use(retextEquality, { noBinary: true })
    .use(retextRepeatedWords)
    .use(retextStringify)

// Categorize plugin source → issue type
const GRAMMAR_SOURCES = new Set([
    'retext-passive',
    'retext-equality',
    'retext-repeated-words'
])

function categorize(source) {
    return GRAMMAR_SOURCES.has(source) ? 'grammar' : 'style'
}

/**
 * Format raw retext messages into natural, human-friendly descriptions.
 * Raw messages like "Unexpected `very`, remove it" are too technical.
 */
function formatMessage(msg) {
    const source = msg.source || ''
    const actual = msg.actual || ''
    const expected = msg.expected || []

    switch (source) {
        case 'retext-passive':
            return `Passive voice detected: "${actual}"`

        case 'retext-simplify':
            if (expected.length > 0) {
                return `"${actual}" can be simplified — try "${expected[0]}"`
            }
            return `"${actual}" may be unnecessary — consider removing it`

        case 'retext-equality':
            if (expected.length > 0) {
                const alts = expected.slice(0, 2).join('" or "')
                return `"${actual}" may be insensitive — consider "${alts}"`
            }
            return `"${actual}" may be considered insensitive`

        case 'retext-repeated-words': {
            const word = actual.split(/\s+/)[0] || msg.ruleId || 'word'
            return `"${word}" is repeated — remove the duplicate`
        }

        case 'retext-readability':
            return 'This sentence may be difficult to read — try breaking it up'

        default:
            // Clean up backtick formatting from other plugins
            return (msg.reason || msg.message || 'Style issue detected')
                .replace(/`([^`]+)`/g, '"$1"')
    }
}

self.onmessage = async (e) => {
    const { text, requestId } = e.data

    if (!text || !text.trim()) {
        self.postMessage({ issues: [], requestId })
        return
    }

    try {
        const file = await processor.process(text)

        const issues = file.messages
            .filter((msg) => {
                // VFile messages store position on msg.place (not msg.position)
                const place = msg.place
                return place && place.start && place.end &&
                    place.start.offset !== undefined && place.end.offset !== undefined
            })
            .map((msg) => {
                const place = msg.place
                const start = place.start.offset
                const end = place.end.offset

                return {
                    message: formatMessage(msg),
                    start,
                    end,
                    source: msg.source || 'unknown',
                    type: categorize(msg.source || ''),
                    ruleId: msg.ruleId || null,
                    actual: msg.actual || text.slice(start, end),
                    expected: msg.expected || [],
                    context: {
                        before: text.slice(Math.max(0, start - 30), start),
                        after: text.slice(end, Math.min(text.length, end + 30))
                    }
                }
            })

        self.postMessage({ issues, requestId })
    } catch (err) {
        console.error('[GrammarWorker] Processing error:', err)
        self.postMessage({ issues: [], requestId, error: err.message })
    }
}
