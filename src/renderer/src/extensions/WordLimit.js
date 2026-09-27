import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { useStore } from '../store/store'

let lastSoftWarningTime = 0
let lastHardErrorTime = 0
const THROTTLE_MS = 10000

function notifySoftLimitReached() {
  const now = Date.now()
  if (now - lastSoftWarningTime > THROTTLE_MS) {
    lastSoftWarningTime = now
    useStore
      .getState()
      .addNotification(
        'warning',
        'Word count has exceeded 50,000 words. Please consider finishing this chapter soon.'
      )
  }
}

function notifyHardLimitReached() {
  const now = Date.now()
  if (now - lastHardErrorTime > THROTTLE_MS) {
    lastHardErrorTime = now
    useStore
      .getState()
      .addNotification(
        'error',
        'Word limit reached! The document is strictly capped at 60,000 words.'
      )
  }
}

export const WordLimit = Extension.create({
  name: 'wordLimit',

  addOptions() {
    return {
      softLimit: 50000,
      hardLimit: 60000
    }
  },

  addCommands() {
    return {
      setContentBypass:
        (content, emitUpdate, parseOptions) =>
        ({ tr, commands }) => {
          tr.setMeta('preventWordLimit', true)
          if (commands && typeof commands.setContent === 'function') {
            return commands.setContent(content, emitUpdate, parseOptions)
          }
          return false
        }
    }
  },

  addProseMirrorPlugins() {
    const { softLimit, hardLimit } = this.options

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

          // Check limits
          if (newWords > hardLimit) {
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
              notifyHardLimitReached()
              return false
            }
          } else if (newWords > softLimit) {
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

            // Only warn if the word count is increasing
            if (newWords > oldWords) {
              notifySoftLimitReached()
            }
          }

          return true
        }
      })
    ]
  }
})

export default WordLimit
