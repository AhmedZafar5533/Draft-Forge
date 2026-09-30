import { resolve, relative, isAbsolute, sep } from 'path'
import { existsSync, realpathSync } from 'fs'

export function resolveWithin(root, candidate) {
  if (typeof candidate !== 'string' || candidate.includes('\0'))
    throw new Error('Invalid file path')
  const base = resolve(root)
  const target = resolve(base, candidate)
  const child = relative(base, target)
  if (child === '..' || child.startsWith(`..${sep}`) || isAbsolute(child))
    throw new Error('Path is outside the project')
  // Existing symlinks and symlinked ancestors must remain within the real root.
  let ancestor = target
  while (!existsSync(ancestor)) {
    const parent = resolve(ancestor, '..')
    if (parent === ancestor) break
    ancestor = parent
  }
  if (existsSync(base) && existsSync(ancestor)) {
    const realChild = relative(realpathSync(base), realpathSync(ancestor))
    if (realChild === '..' || realChild.startsWith(`..${sep}`) || isAbsolute(realChild))
      throw new Error('Symlink is outside the project')
  }
  return target
}
