// Validate in the main process as well as at project open. Traversal is iterative
// so a damaged or deeply nested tree cannot overflow the call stack.
export function validateProjectTree(tree) {
  if (!tree || typeof tree !== 'object' || Array.isArray(tree) || !tree.root)
    throw new Error('Project tree is missing its root')
  const parents = new Map()
  for (const [id, item] of Object.entries(tree)) {
    if (
      !item ||
      item.id !== id ||
      /[\\/\0]/.test(id) ||
      !['project-root', 'folder', 'file', 'note'].includes(item.type)
    )
      throw new Error('Project tree contains an invalid item')
    if (
      id === 'root' ? !['project-root', 'folder'].includes(item.type) : item.type === 'project-root'
    )
      throw new Error('Project tree contains an invalid root')
    const children = item.children ?? []
    if (!Array.isArray(children) || (item.type === 'note' && children.length))
      throw new Error('Project item cannot contain these children')
    for (const child of children) {
      if (typeof child !== 'string' || !Object.hasOwn(tree, child) || child === 'root')
        throw new Error('Project tree contains a missing or invalid child')
      if (parents.has(child)) throw new Error('Project item has more than one parent')
      if (item.type === 'file' && tree[child].type !== 'note')
        throw new Error('Only notes can be placed inside a manuscript file')
      parents.set(child, id)
    }
  }
  const visited = new Set(),
    pending = ['root']
  while (pending.length) {
    const id = pending.pop()
    if (visited.has(id)) throw new Error('Project tree contains a cycle')
    visited.add(id)
    pending.push(...(tree[id].children || []))
  }
  if (visited.size !== Object.keys(tree).length)
    throw new Error('Project tree contains a cycle or an unreachable item')
  return tree
}

export function assertMove(tree, itemId, parentId) {
  validateProjectTree(tree)
  if (itemId === 'root' || itemId === parentId) throw new Error('Invalid move')
  const item = tree[itemId],
    parent = tree[parentId]
  if (!item || !parent) throw new Error('Item or parent not found')
  if (
    !['project-root', 'folder', 'file'].includes(parent.type) ||
    (parent.type === 'file' && item.type !== 'note')
  )
    throw new Error('This item cannot be placed in that parent')
  const pending = [...(item.children || [])]
  while (pending.length) {
    const id = pending.pop()
    if (id === parentId) throw new Error('A folder cannot be moved inside one of its descendants')
    pending.push(...(tree[id].children || []))
  }
}
