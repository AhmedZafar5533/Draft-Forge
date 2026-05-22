import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { useStore } from '../store/store'

let lastNotificationTime = 0
const THROTTLE_MS = 3000

function notifyLimitExceeded() {
  const now = Date.now()
  if (now - lastNotificationTime > THROTTLE_MS) {
    lastNotificationTime = now
    useStore
      .getState()
      .addNotification(
        'error',
        'Word limit reached! The document is strictly capped at 50,000 words.'
      )
  }
}

export const WordLimit = Extension.create({
  name: 'wordLimit',

  addOptions() {
    return {
      limit: 50000
    }
  },

  addCommands() {
    return {
      setContentBypass:
        (content, emitUpdate, parseOptions) =>
        ({ tr, commands }) => {
          tr.setMeta('preventWordLimit', true)
          return commands.setContent(content, emitUpdate, parseOptions)
        }
    }
  },

  addProseMirrorPlugins() {
    const { limit } = this.options

    return [
      new Plugin({
        key: new PluginKey('wordLimit'),
        filterTransaction: (transaction, state) => {
          // If the document content hasn't changed, allow the transaction
          if (!transaction.docChanged) {
            return true
          }

          // If the transaction is marked to bypass the limit check
          if (transaction.getMeta('preventWordLimit') === true) {
            return true
          }

          // Count words in the proposed document state
          let newWords = 0
          transaction.doc.descendants((node) => {
            if (node.isText) {
              const text = node.text.trim()
              if (text) {
                const match = text.match(/\S+/g)
                if (match) newWords += match.length
              }
            }
          })

          // If the new word count exceeds the limit
          if (newWords > limit) {
            // Count words in the current (old) state
            let oldWords = 0
            state.doc.descendants((node) => {
              if (node.isText) {
                const text = node.text.trim()
                if (text) {
                  const match = text.match(/\S+/g)
                  if (match) oldWords += match.length
                }
              }
            })

            // Block only if the word count is increasing
            if (newWords > oldWords) {
              notifyLimitExceeded()
              return false
            }
          }

          return true
        }
      })
    ]
  }
})

export default WordLimit
