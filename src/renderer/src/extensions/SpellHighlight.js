import { Extension } from '@tiptap/core'
import { Decoration, DecorationSet } from 'prosemirror-view'
import { Plugin, PluginKey } from 'prosemirror-state'
import spellCheckService from '../services/SpellCheckService'
import { buildOffsetMap } from '../utils/pmOffsetMap'

export const spellHighlightKey = new PluginKey('spellHighlight')

// Use the same text-to-document map as sidebar selection and replacement.
// Results belong to a text snapshot; never cache empty/loading results by node.
export function buildSpellDecorations(doc, errors, offsetMap = buildOffsetMap(doc, '\n')) {
  const decorations = []
  for (const error of errors) {
    const { globalStart, globalEnd, word } = error
    if (
      !Number.isInteger(globalStart) ||
      !Number.isInteger(globalEnd) ||
      globalStart < 0 ||
      globalEnd <= globalStart ||
      globalEnd > offsetMap.length ||
      offsetMap.text.slice(globalStart, globalEnd) !== word
    )
      continue
    const from = offsetMap.map[globalStart]
    const to = offsetMap.map[globalEnd - 1] + 1
    if (from >= to || to > doc.content.size || doc.textBetween(from, to, '\n') !== word) continue
    decorations.push(
      Decoration.inline(from, to, {
        class: 'spell-squiggle',
        'data-spell-error': 'true'
      })
    )
  }
  return DecorationSet.create(doc, decorations)
}

export const SpellHighlight = Extension.create({
  name: 'spellHighlight',

  addCommands() {
    return {
      setSpellCheckFileId:
        (fileId) =>
        ({ tr, dispatch }) => {
          if (dispatch) {
            tr.setMeta(spellHighlightKey, { type: 'fileId', fileId })
          }
          return true
        }
    }
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: spellHighlightKey,
        state: {
          init() {
            return {
              decorations: DecorationSet.empty,
              activeFileId: null
            }
          },
          apply(tr, prevState) {
            let { decorations, activeFileId } = prevState

            const meta = tr.getMeta(spellHighlightKey)
            if (meta) {
              if (meta.type === 'fileId') {
                // Always bind the highlighter, including documents read from disk.
                activeFileId = meta.fileId
                decorations = DecorationSet.empty
              } else if (meta.type === 'decorations') {
                // Fresh decoration set computed by updateDecorations()
                decorations = meta.decorations
              }
            } else if (tr.docChanged) {
              // Keep surviving underlines aligned until fresh results arrive.
              decorations = decorations.map(tr.mapping, tr.doc)
            }

            return { decorations, activeFileId }
          }
        },
        props: {
          decorations(state) {
            return this.getState(state).decorations
          },
          attributes: {
            spellcheck: 'false'
          }
        },
        view(editorView) {
          const updateDecorations = (documentId) => {
            const pluginState = spellHighlightKey.getState(editorView.state)
            if (!pluginState || pluginState.activeFileId !== documentId) return
            if (editorView.isDestroyed) return

            if (spellCheckService.isLoading(documentId)) return
            const snapshot = spellCheckService.documents.get(documentId)
            if (!snapshot) return
            const doc = editorView.state.doc
            const offsetMap = buildOffsetMap(doc, '\n')
            if (snapshot.text !== offsetMap.text) return
            const decorationSet = buildSpellDecorations(doc, snapshot.flatErrors, offsetMap)
            const tr = editorView.state.tr.setMeta(spellHighlightKey, {
              type: 'decorations',
              decorations: decorationSet
            })
            editorView.dispatch(tr)
          }

          let refreshQueued = false
          let destroyed = false
          let latestDocumentId = null
          const queueRefresh = (documentId) => {
            if (spellHighlightKey.getState(editorView.state)?.activeFileId !== documentId) return
            latestDocumentId = documentId
            if (refreshQueued) return
            refreshQueued = true
            queueMicrotask(() => {
              refreshQueued = false
              if (!destroyed) updateDecorations(latestDocumentId)
            })
          }
          const unsubscribe = spellCheckService.subscribe((documentId) => {
            queueRefresh(documentId)
          })

          return {
            update(view, previousState) {
              const current = spellHighlightKey.getState(view.state)
              const previous = spellHighlightKey.getState(previousState)
              if (
                current.activeFileId !== previous.activeFileId ||
                view.state.doc !== previousState.doc
              ) {
                queueRefresh(current.activeFileId)
              }
            },
            destroy() {
              destroyed = true
              unsubscribe()
            }
          }
        }
      })
    ]
  }
})
