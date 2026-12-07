import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from 'prosemirror-state'
import { DecorationSet, Decoration } from 'prosemirror-view'
import { checkText } from './GrammerChecker.js'
import { grammarSidebarType, isGrammarIgnored } from '../utils/grammarIssues.js'

export const grammarPluginKey = new PluginKey('grammarHighlight')
const grammarCache = new WeakMap()

// Keep one character per inline atom so issues after images and hard breaks
// retain their actual ProseMirror positions. Code and links are not prose.
export function grammarBlockText(node, protect = true) {
  let text = ''
  node.forEach((child) => {
    if (child.isText) {
      const protectedText =
        protect && child.marks.some((mark) => ['code', 'link'].includes(mark.type.name))
      text += protectedText ? '\uFFFC'.repeat(child.text.length) : child.text
    } else {
      text += child.type.name === 'hardBreak' ? '\n' : '\uFFFC'.repeat(child.nodeSize)
    }
  })
  return text
}

export function buildGrammarDecorations(
  doc,
  ignoredIssues = [],
  ignoredIssuesAll = [],
  options = {}
) {
  const decos = []
  const rawIssues = []
  const once = new Set(ignoredIssues)
  const all = new Set(ignoredIssuesAll)
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true
    if (node.type.spec.code || node.type.name === 'codeBlock') return false
    let cached = grammarCache.get(node)
    if (!cached || cached.includeOptional !== !!options.includeOptional) {
      const text = grammarBlockText(node)
      cached = {
        text,
        actualText: grammarBlockText(node, false),
        issues: checkText(text, options),
        includeOptional: !!options.includeOptional
      }
      grammarCache.set(node, cached)
    }
    for (const issue of cached.issues) {
      if (once.size || all.size) {
        const text = cached.actualText.replace(/\uFFFC/g, '')
        const from = cached.actualText.slice(0, issue.from).replace(/\uFFFC/g, '').length
        if (isGrammarIgnored({ ...issue, from, to: from + issue.match.length }, text, once, all))
          continue
      }
      const from = pos + 1 + issue.from
      const to = pos + 1 + issue.to
      if (from >= to || to > pos + 1 + node.content.size) continue
      const type = grammarSidebarType(issue)
      decos.push(
        Decoration.inline(from, to, {
          class: `grammar-squiggle-${type}`,
          'data-grammar-msg': issue.message,
          'data-grammar-rule': issue.ruleId,
          'data-grammar-fixes': JSON.stringify(
            typeof issue.suggestion === 'string' ? [issue.suggestion] : []
          )
        })
      )
      rawIssues.push({ ...issue, pmFrom: from, pmTo: to })
    }
    return false
  })
  return { decos: DecorationSet.create(doc, decos), rawIssues, checkedDoc: doc, pending: false }
}

export const GrammarHighlight = Extension.create({
  name: 'grammarHighlight',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: grammarPluginKey,
        state: {
          init: (_, { doc }) => ({
            ...buildGrammarDecorations(doc),
            ignoredIssues: [],
            ignoredIssuesAll: [],
            options: {}
          }),
          apply(tr, previous) {
            const meta = tr.getMeta(grammarPluginKey)
            const options = meta?.options ?? previous.options
            const ignoredIssues = meta?.ignoredIssues ?? previous.ignoredIssues
            const ignoredIssuesAll = meta?.ignoredIssuesAll ?? previous.ignoredIssuesAll
            if (meta?.type === 'refresh' && meta.checkedDoc === tr.doc) {
              return { ...previous, ...meta, ignoredIssues, ignoredIssuesAll, options }
            }
            if (
              meta?.options ||
              meta?.forceRefresh ||
              meta?.ignoredIssues !== undefined ||
              meta?.ignoredIssuesAll !== undefined
            ) {
              return {
                ...buildGrammarDecorations(tr.doc, ignoredIssues, ignoredIssuesAll, options),
                ignoredIssues,
                ignoredIssuesAll,
                options
              }
            }
            if (tr.docChanged) {
              // Keep unaffected underlines steady while removing every touched
              // range. Pending cards cannot be applied against a changed document.
              let decos = previous.decos.map(tr.mapping, tr.doc)
              const touched = new Set()
              tr.mapping.maps.forEach((stepMap, index) => {
                const remaining = tr.mapping.slice(index + 1)
                stepMap.forEach((_oldFrom, _oldTo, from, to) => {
                  for (const decoration of decos.find(
                    remaining.map(from, -1),
                    remaining.map(to, 1)
                  ))
                    touched.add(decoration)
                })
              })
              decos = decos.remove([...touched])
              return {
                ...previous,
                decos,
                rawIssues: [],
                checkedDoc: null,
                pending: true
              }
            }
            return previous
          }
        },
        props: {
          decorations: (state) => grammarPluginKey.getState(state)?.decos || DecorationSet.empty
        },
        view(editorView) {
          let timer
          const refresh = () => {
            if (editorView.isDestroyed) return
            if (editorView.composing) {
              timer = setTimeout(refresh, 100)
              return
            }
            const state = editorView.state
            const current = grammarPluginKey.getState(state)
            const result = buildGrammarDecorations(
              state.doc,
              current.ignoredIssues,
              current.ignoredIssuesAll,
              current.options
            )
            editorView.dispatch(state.tr.setMeta(grammarPluginKey, { type: 'refresh', ...result }))
          }
          return {
            update(view, previous) {
              if (view.state.doc === previous.doc) return
              clearTimeout(timer)
              timer = setTimeout(refresh, 300)
            },
            destroy: () => clearTimeout(timer)
          }
        }
      })
    ]
  }
})
