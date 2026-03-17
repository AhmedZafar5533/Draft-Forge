import { LocalLinter, binaryInlined as binary } from 'harper.js'

/**
 * NLP Engine backed by Harper.js
 * Provides a process(text) method that returns issues in a format
 * compatible with GrammarEditor's existing consumption pattern.
 */

let linterInstance = null
let setupPromise = null

async function getLinter() {
    if (linterInstance) return linterInstance
    if (!setupPromise) {
        setupPromise = (async () => {
            linterInstance = new LocalLinter({ binary })
            await linterInstance.setup()
            return linterInstance
        })()
    }
    return setupPromise
}

const nlpEngine = {
    async process(text) {
        const linter = await getLinter()
        const lints = await linter.lint(text, { language: 'plaintext' })

        // Convert Harper lints into a shape matching the old VFile message format
        // so GrammarEditor.jsx can consume them with minimal changes
        const messages = lints.map((lint) => {
            const span = lint.span()
            const start = span.start
            const end = span.end
            const message = lint.message()
            const problemText = lint.get_problem_text()
            const kind = lint.lint_kind()

            const suggestions = lint.suggestions()
            const expected = suggestions.map((s) => {
                const t = s.get_replacement_text()
                s.free()
                return t
            }).filter(t => t !== '')

            const result = {
                ruleId: kind || 'unknown',
                source: lint.lint_kind_pretty() || kind || 'harper',
                reason: message,
                actual: problemText || text.slice(start, end),
                position: {
                    start: { offset: start },
                    end: { offset: end }
                },
                expected
            }

            span.free()
            lint.free()

            return result
        }).filter(msg => msg.actual.toLowerCase() !== 'ok')

        return { messages }
    }
}

export default nlpEngine
