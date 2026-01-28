import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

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
            const { isEmpty, $head } = selection;
            
            // Only active if we have a cursor
            // (We apply classes always, CSS controls visibility via .focus-mode-editor parent)
            
            const decorations = [];
            
            // 1. Find the current block
            // $head.depth gives us the depth. $head.before(depth) gives start pos of node at that depth.
            // Usually depth 1 is the block level (paragraph, heading) inside doc.
            // Let's resolve the block node.
            
            let currentBlockPos = -1;
            
            // Find the immediate parent block of the cursor
            for (let d = $head.depth; d > 0; d--) {
              const node = $head.node(d);
              if (node.isBlock) {
                currentBlockPos = $head.before(d);
                break;
              }
            }

            if (currentBlockPos === -1) return DecorationSet.empty;

            // Helper to add decoration to a node at pos
            const addDeco = (pos, node) => {
              if (!node) return;
              decorations.push(
                Decoration.node(pos, pos + node.nodeSize, {
                  class: 'focus-visible',
                })
              );
            };

            // 2. Decorate Current Block
            const currentNode = doc.nodeAt(currentBlockPos);
            addDeco(currentBlockPos, currentNode);

            // 3. Find and Decorate Previous 2 Blocks
            // We traverse backwards from currentBlockPos
            let lookbackPos = currentBlockPos;
            let foundCount = 0;

            // Safety limit iterations
            let iterations = 0;
            
            while (foundCount < 2 && lookbackPos > 0 && iterations < 50) {
              iterations++;
              
              // Move pointer to end of previous node
              // (Current start - 1 usually puts us inside or at end of prev node depending on structure)
              // But resolvedPos.before() is reliable start. 
              // To get previous sibling:
              const $pos = doc.resolve(lookbackPos);
              
              // Get index of current node in its parent
              const index = $pos.index($pos.depth);
              
              if (index > 0) {
                // If we have a sibling at the same level
                const prevNode = $pos.parent.child(index - 1);
                // Position of prev node is: $pos.start() + offset of all children before it
                // Easier: Resolve position of child directly?
                // Or simply: previous block start = current - prevNodeSize
                
                // Let's just use resolve logic to be safe
                // $pos.pos is start of current node.
                // Prev node ends at $pos.pos.
                // Prev node starts at $pos.pos - prevNode.nodeSize.
                
                // Oops, $pos.before() returns start of THIS node.
                // So previous node ends at $pos.before().
                
                // Correct logic:
                // Node at lookbackPos is the one we just processed.
                // Its start is lookbackPos.
                
                // We need the node BEFORE the node at lookbackPos
                // doc.resolve(lookbackPos) -> $pos.index() is index of node at lookbackPos?
                // No, nodeAt(pos) gives node starting at pos.
                
                // Let's get the parent of the node at lookbackPos
                const $current = doc.resolve(lookbackPos + 1); // +1 to be inside the node
                const parent = $current.parent;
                const indexInParent = $current.index();
                
                if (indexInParent > 0) {
                  // Sibling exists
                  const prevNode = parent.child(indexInParent - 1);
                  // Determine pos of prevNode
                  // Start of parent is $current.start()
                  // We need to sum sizes of children 0 to index-2 to get start of index-1
                  // This is minimal overhead since we only obey 2-3 lookbacks.
                  
                  // Optimization: Previous node ends at lookbackPos.
                  // Previous node starts at lookbackPos - prevNode.nodeSize.
                  const prevNodePos = lookbackPos - prevNode.nodeSize;
                  
                  addDeco(prevNodePos, prevNode);
                  
                  lookbackPos = prevNodePos;
                  foundCount++;
                } else {
                  // No more siblings at this level.
                  // Stop looking (we only care about siblings for "context" usually)
                  break;
                }
              } else {
                break;
              }
            }

            return DecorationSet.create(doc, decorations);
          },
        },
      }),
    ];
  },
});

export default FocusContext;
