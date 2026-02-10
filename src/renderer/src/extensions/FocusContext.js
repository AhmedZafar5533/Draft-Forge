import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

/**
 * FocusContext Extension
 *
 * Automatically adds a 'focus-visible' class to:
 * 1. The currently active block (where cursor is)
 * 2. The 2 preceding blocks (context)
 *
 * This enables the "Trailing Focus" effect in Focus Mode.
 */
export const FocusContext = Extension.create({
  name: 'focusContext',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('focusContext'),
        props: {
          decorations: ({ doc, selection }) => {
            const { isEmpty, $head } = selection

            // Only active if we have a cursor
            // (We apply classes always, CSS controls visibility via .focus-mode-editor parent)

            const decorations = []

            // 1. Find the current block
            // $head.depth gives us the depth. $head.before(depth) gives start pos of node at that depth.
            // Usually depth 1 is the block level (paragraph, heading) inside doc.
            // Let's resolve the block node.

            let currentBlockPos = -1

            // Find the immediate parent block of the cursor
            for (let d = $head.depth; d > 0; d--) {
              const node = $head.node(d)
              if (node.isBlock) {
                currentBlockPos = $head.before(d)
                break
              }
            }

            if (currentBlockPos === -1) return DecorationSet.empty

            // Helper to add decoration to a node at pos
            const addDeco = (pos, node) => {
              if (!node) return
              decorations.push(
                Decoration.node(pos, pos + node.nodeSize, {
                  class: 'focus-visible'
                })
              )
            }

            // 2. Decorate Current Block
            const currentNode = doc.nodeAt(currentBlockPos)
            if (currentNode) {
              decorations.push(
                Decoration.node(currentBlockPos, currentBlockPos + currentNode.nodeSize, {
                  class: 'focus-visible'
                })
              )
            }

            // 3. Find and Decorate Previous 2 Blocks
            // Optimized: Resolve once to get parent and index, then iterate indices
            try {
              const $pos = doc.resolve(currentBlockPos + 1) // +1 to be inside current node
              const parent = $pos.parent
              const index = $pos.index()

              // We need previous 2 siblings
              let found = 0
              let currentIndex = index - 1

              // Track position for decoration. 
              // Start position of current node is currentBlockPos.
              // Previous node ends at currentBlockPos.
              let currentPosTracker = currentBlockPos

              while (found < 2 && currentIndex >= 0) {
                const prevNode = parent.child(currentIndex)
                if (!prevNode) break

                const prevNodeStart = currentPosTracker - prevNode.nodeSize

                decorations.push(
                  Decoration.node(prevNodeStart, prevNodeStart + prevNode.nodeSize, {
                    class: 'focus-visible'
                  })
                )

                currentPosTracker = prevNodeStart
                currentIndex--
                found++
              }
            } catch (e) {
              // Ignore resolve errors in edge cases
            }

            return DecorationSet.create(doc, decorations)
          }
        }
      })
    ]
  }
})

export default FocusContext
