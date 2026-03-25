import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from 'prosemirror-state'
import { DecorationSet, Decoration } from 'prosemirror-view'
import { checkText } from '../extensions/GrammerChecker'

export const grammarPluginKey = new PluginKey('grammarHighlight')

// ── WeakMap cache ──────────────────────────────────────────────
// Keyed by the exact ProseMirror Node object reference.
//
// ProseMirror is a persistent data structure: when a transaction
// only modifies one paragraph, every other paragraph node keeps
// the SAME JavaScript object identity. A WeakMap hit therefore
// means "this node's content hasn't changed — reuse the issues
// array we already computed", skipping checkText() entirely for
// the untouched nodes.
//
// Declared outside the Plugin so the cache persists across all
// state updates for the lifetime of the editor.
const grammarCache = new WeakMap()

export const GrammarHighlight = Extension.create({
    name: 'grammarHighlight',

    addProseMirrorPlugins() {
        return [
            new Plugin({
                key: grammarPluginKey,
                state: {
                    init(_, { doc }) {
                        const { decos, rawIssues } = buildDecorationSet(doc, [], [])
                        return {
                            decos,
                            rawIssues,
                            ignoredIssues: [],
                            ignoredIssuesAll: []
                        }
                    },
                    apply(tr, prevState) {
                        const meta = tr.getMeta(grammarPluginKey)
                        let { decos, rawIssues, ignoredIssues, ignoredIssuesAll } = prevState

                        if (meta && meta.ignoredIssues !== undefined) {
                            ignoredIssues = meta.ignoredIssues
                        }
                        if (meta && meta.ignoredIssuesAll !== undefined) {
                            ignoredIssuesAll = meta.ignoredIssuesAll
                        }

                        if (tr.docChanged || (meta && meta.forceRefresh)) {
                            const result = buildDecorationSet(tr.doc, ignoredIssues, ignoredIssuesAll)
                            decos = result.decos
                            rawIssues = result.rawIssues
                        }

                        return { decos, rawIssues, ignoredIssues, ignoredIssuesAll }
                    }
                },
                props: {
                    decorations(state) {
                        const pluginState = grammarPluginKey.getState(state)
                        return pluginState ? pluginState.decos : DecorationSet.empty
                    }
                }
            })
        ]
    }
})

// ── Node-level cached decoration builder ──────────────────────
// Iterates every node in the document once via doc.descendants().
// For each text block:
//   Cache HIT  → reuse the previously computed issues array (free)
//   Cache MISS → call checkText() and store the result
// Issue positions are mapped to absolute document positions:
//   from = pos + 1 + issue.from
//   to   = pos + 1 + issue.to
// (pos + 1 skips the opening token of the textblock node itself)
function buildDecorationSet(doc, ignoredIssues = [], ignoredIssuesAll = []) {
    const decos = []
    const rawIssues = []

    doc.descendants((node, pos) => {
        if (!node.isTextblock) return

        // ── Cache check ──────────────────────────────────────
        let issues
        if (grammarCache.has(node)) {
            // Cache hit: this node is structurally identical to the last
            // time we saw it — reuse the issues without calling checkText.
            issues = grammarCache.get(node)
        } else {
            // Cache miss: new or modified node — run the grammar engine.
            issues = checkText(node.textContent)
            grammarCache.set(node, issues)
        }

        // ── Map issues → absolute PM positions ───────────────
        for (const issue of issues) {
            if (ignoredIssues.length > 0 || ignoredIssuesAll.length > 0) {
                const ruleId = issue.category || issue.type || null
                const actual = issue.match || node.textContent.slice(issue.from, issue.to)
                
                const hashAll = `${ruleId}|${actual}`
                if (ignoredIssuesAll.includes(hashAll)) continue

                // Ensure context also clips at newlines if they exist within a textblock (e.g. hardBreak)
                // for absolute consistency with useGrammarCheck's newline clipping.
                const contextBeforeFull = node.textContent.slice(Math.max(0, issue.from - 30), issue.from)
                const lastNewline = contextBeforeFull.lastIndexOf('\n')
                const contextBefore = lastNewline !== -1 ? contextBeforeFull.slice(lastNewline + 1) : contextBeforeFull

                const contextAfterFull = node.textContent.slice(issue.to, Math.min(node.textContent.length, issue.to + 30))
                const firstNewline = contextAfterFull.indexOf('\n')
                const contextAfter = firstNewline !== -1 ? contextAfterFull.slice(0, firstNewline) : contextAfterFull
                
                const hashOnce = `${ruleId}|${actual}|${contextBefore}|${contextAfter}`
                if (ignoredIssues.includes(hashOnce)) continue
            }

            const from = pos + 1 + issue.from
            const to   = pos + 1 + issue.to

            // Skip malformed ranges
            if (from >= to || to > doc.content.size) continue

            const isGrammar = issue.type === 'grammar'

            decos.push(
                Decoration.inline(from, to, {
                    class: isGrammar ? 'grammar-squiggle-grammar' : 'grammar-squiggle-style',
                    'data-grammar-msg':   issue.message,
                    'data-grammar-rule':  issue.category ?? null,
                    'data-grammar-fixes': JSON.stringify(issue.suggestion ? [issue.suggestion] : [])
                })
            )

            // Collect raw issues with absolute text offsets for the sidebar.
            // These offsets are plain-text positions relative to the node,
            // mapped to the full-document plain-text offset later by useGrammarCheck.
            rawIssues.push({
                ...issue,
                // Store the absolute PM positions so useGrammarCheck can
                // compute plain-text offsets from the document separately.
                pmFrom: from,
                pmTo: to,
            })
        }
    })

    return { decos: DecorationSet.create(doc, decos), rawIssues }
}
