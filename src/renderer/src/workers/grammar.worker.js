/**
 * grammar.worker.js
 * Background Web Worker for grammar & style analysis using Harper.js (WASM).
 * Completely separate from the spell check worker.
 */

import { LocalLinter, binaryInlined as binary } from 'harper.js'

// Category mapping: Harper lint kinds → grammar or style
const GRAMMAR_KINDS = new Set([
    'Repetition',
    'Miscellaneous',
    'Formatting',
    'Capitalization',
    'WordChoice',
    'Readability'
])

function categorize(kind) {
    return GRAMMAR_KINDS.has(kind) ? 'grammar' : 'style'
}

let linter = null

// Rules to DISABLE — spelling is handled by the dedicated spellcheck worker,
// and quote-matching rules produce false positives on creative writing.
const RULES_TO_DISABLE = new Set([
    // Spelling — already handled by spellcheck.worker.js
    'Spelling',
    'SpellCheck',
    'spell_check',
    // Quote-matching — false positives on dialogue/creative writing
    'UnclosedQuotes',
    'MatchingQuotes',
    'matching_quotes',
    'unclosed_quotes',
])

// Initialize the linter once on worker start
async function initLinter() {
    linter = new LocalLinter({ binary })
    await linter.setup()

    // Configure lint rules: enable all EXCEPT spelling and quote-matching
    try {
        const config = await linter.getLintConfig()
        const tuned = {}
        for (const [rule, value] of Object.entries(config)) {
            const ruleLower = rule.toLowerCase()
            // Disable spelling and quote rules
            if (RULES_TO_DISABLE.has(rule) ||
                ruleLower.includes('spell') ||
                ruleLower.includes('quote')) {
                tuned[rule] = false
            } else {
                // Enable everything else
                tuned[rule] = true
            }
        }
        await linter.setLintConfig(tuned)

        // Log enabled rules for debugging
        const enabled = Object.entries(tuned).filter(([, v]) => v === true).map(([k]) => k)
        const disabled = Object.entries(tuned).filter(([, v]) => v === false).map(([k]) => k)
        console.log('[GrammarWorker] Enabled rules:', enabled)
        console.log('[GrammarWorker] Disabled rules:', disabled)
    } catch (e) {
        console.warn('[GrammarWorker] Could not configure lint rules:', e)
    }
}

const linterReady = initLinter()

self.onmessage = async (e) => {
    const { text, requestId } = e.data

    if (!text || !text.trim()) {
        self.postMessage({ issues: [], requestId, text })
        return
    }

    try {
        // Wait for linter to be ready (should only actually wait on first call)
        await linterReady

        // Use 'plaintext' since we extract raw text from the editor (not markdown)
        const lints = await linter.lint(text, { language: 'plaintext' })

        const issues = lints.map((lint) => {
            const span = lint.span()
            const start = span.start
            const end = span.end
            const message = lint.message()
            const problemText = lint.get_problem_text()
            const kind = lint.lint_kind()
            const kindPretty = lint.lint_kind_pretty()

            // Extract suggestions
            const suggestions = lint.suggestions()
            const expected = suggestions.map((s) => {
                const text = s.get_replacement_text()
                s.free()
                return text
            }).filter(t => t !== '')

            // Build issue object matching existing sidebar shape
            const issue = {
                message,
                start,
                end,
                source: kindPretty || kind || 'harper',
                type: categorize(kind),
                ruleId: kind || null,
                actual: problemText || text.slice(start, end),
                expected,
                context: {
                    before: text.slice(Math.max(0, start - 30), start),
                    after: text.slice(end, Math.min(text.length, end + 30))
                }
            }

            // Free WASM objects to prevent memory leaks
            span.free()
            lint.free()

            return issue
        }).filter(issue => issue.actual.toLowerCase() !== 'ok')

        self.postMessage({ issues, requestId, text })
    } catch (err) {
        console.error('[GrammarWorker] Processing error:', err)
        self.postMessage({ issues: [], requestId, text, error: err.message })
    }
}
