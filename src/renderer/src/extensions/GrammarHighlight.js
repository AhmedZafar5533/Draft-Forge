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
                        return {
                            decos: buildDecorationSet(doc, []),
                            ignoredIssues: []
                        }
                    },
                    apply(tr, prevState) {
                        const meta = tr.getMeta(grammarPluginKey)
                        let { decos, ignoredIssues } = prevState

                        if (meta && meta.ignoredIssues) {
                            ignoredIssues = meta.ignoredIssues
                        }

                        if (tr.docChanged || (meta && meta.forceRefresh)) {
                            decos = buildDecorationSet(tr.doc, ignoredIssues)
                        }

                        return { decos, ignoredIssues }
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
function buildDecorationSet(doc, ignoredIssues = []) {
    const decos = []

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
            if (ignoredIssues.length > 0) {
                const ruleId = issue.category || issue.type || null
                const actual = issue.match || node.textContent.slice(issue.from, issue.to)
                const contextBefore = node.textContent.slice(Math.max(0, issue.from - 30), issue.from)
                const contextAfter = node.textContent.slice(issue.to, Math.min(node.textContent.length, issue.to + 30))
                
                const hash = `${ruleId}|${actual}|${contextBefore}|${contextAfter}`
                if (ignoredIssues.includes(hash)) continue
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
        }
    })

    return DecorationSet.create(doc, decos)
}
