import { normalizeManuscript } from './manuscriptHtml.js'
import { manuscriptRevision } from './manuscriptWriter.js'

export async function collectExport({ fileIds, getProject, read }) {
  const project = getProject()
  if (!project?.path || !project.manifest) throw new Error('No project open')
  if (!Array.isArray(fileIds) || !fileIds.length || new Set(fileIds).size !== fileIds.length)
    throw new Error('Select distinct manuscript chapters to export')
  const selected = fileIds.map((id) => {
    const item = project.manifest.tree[id]
    if (item?.type !== 'file') throw new Error(`Selected chapter is missing: ${id}`)
    return { ...item }
  })
  const files = []
  for (const item of selected) {
    const result = await read(item.id, project.manifest.id)
    if (!result?.success)
      throw new Error(
        `Could not export “${item.name}”: ${result?.error || 'chapter could not be read'}`
      )
    files.push({
      id: item.id,
      title: item.name,
      content: normalizeManuscript(result.content),
      revision: manuscriptRevision(result.content)
    })
  }
  for (let index = 0; index < selected.length; index++) {
    const item = selected[index],
      current = getProject()
    if (
      current?.path !== project.path ||
      current?.manifest?.id !== project.manifest.id ||
      current.manifest.tree[item.id]?.filePath !== item.filePath ||
      current.manifest.tree[item.id]?.name !== item.name
    )
      throw new Error('Project or selected chapters changed during export. Retry the export.')
    const checked = await read(item.id, project.manifest.id)
    if (!checked?.success || manuscriptRevision(checked.content) !== files[index].revision)
      throw new Error(`“${item.name}” changed during export. Retry after saving.`)
  }
  return { projectPath: project.path, projectName: project.manifest.name, files }
}
