/** Scrivener 2/3 importer. Original files and metadata accompany every import. */
import { XMLParser, XMLValidator } from 'fast-xml-parser'
import {
  existsSync,
  readdirSync,
  readFileSync,
  mkdirSync,
  writeFileSync,
  statSync,
  lstatSync,
  cpSync,
  mkdtempSync,
  renameSync,
  rmSync,
  realpathSync
} from 'fs'
import { join, basename, dirname, extname, resolve, relative, isAbsolute, sep } from 'path'
import crypto from 'crypto'
import { gzipSync } from 'zlib'
import { jsonToDocx, docxToHtml } from './docxService.js'
import { normalizeManuscript } from './manuscriptHtml.js'
import { scrivenerRtfToJson } from './scrivenerRtf.js'
import { resolveWithin } from './projectPaths.js'
import { validateProjectTree } from '../../shared/projectTree.js'

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: false,
  isArray: (name) => ['BinderItem', 'Snapshot'].includes(name)
})
const array = (value) => (value == null ? [] : Array.isArray(value) ? value : [value])
const value = (input) => String(input?.['#text'] ?? input ?? '')
const childrenOf = (item) => array(item.Children).flatMap((entry) => array(entry.BinderItem))
const emptyDoc = () => ({ type: 'doc', content: [{ type: 'paragraph' }] })
const textDoc = (text) => ({
  type: 'doc',
  content: text.split(/\r\n|\r|\n/).map((line) => ({
    type: 'paragraph',
    ...(line ? { content: [{ type: 'text', text: line }] } : {})
  }))
})
function plainText(node) {
  if (node.type === 'text') return node.text
  if (node.type === 'hardBreak') return '\n'
  return (node.content || [])
    .map(plainText)
    .join(['paragraph', 'heading', 'codeBlock'].includes(node.type) ? '' : '\n')
}
function readXml(path) {
  const xml = readFileSync(path, 'utf8')
  const valid = XMLValidator.validate(xml)
  if (valid !== true) throw new Error(`Invalid XML in ${basename(path)}: ${valid.err.msg}`)
  return parser.parse(xml)
}
function safeId(id) {
  if (id && (!/^[\w{}-]+$/.test(id) || id === '.' || id === '..'))
    throw new Error('Invalid Scrivener document identifier')
  return id
}
// Windows projects also arrive on case-sensitive filesystems. Resolve actual
// names one component at a time, keeping every lookup inside the source package.
function locate(root, ...parts) {
  let current = root
  for (const part of parts) {
    if (!existsSync(current) || !statSync(current).isDirectory()) return null
    const names = readdirSync(current)
    const name = names.includes(part)
      ? part
      : names.find((entry) => entry.toLowerCase() === part.toLowerCase())
    if (!name) return null
    current = resolveWithin(root, relative(root, join(current, name)))
  }
  return current
}
function sourceProject(input) {
  const selected = resolve(input)
  if (!existsSync(selected)) throw new Error(`Scrivener project not found: ${input}`)
  if (statSync(selected).isFile()) {
    if (!/\.scrivx$/i.test(selected))
      throw new Error('Select a .scriv folder or .scrivx project file')
    return { root: realpathSync(dirname(selected)), scrivx: selected }
  }
  const root = realpathSync(selected)
  const names = readdirSync(root).filter(
    (entry) => /\.scrivx$/i.test(entry) && statSync(join(root, entry)).isFile()
  )
  const expected = basename(root)
    .replace(/\.scriv$/i, '')
    .toLowerCase()
  const match = names.find((entry) => entry.slice(0, -7).toLowerCase() === expected)
  if (!names.length) throw new Error('No .scrivx project file found inside the selected folder')
  if (names.length > 1 && !match)
    throw new Error('Several .scrivx files found; select the project file to import')
  return { root, scrivx: join(root, match || names[0]) }
}
function contained(root, target) {
  const child = relative(root, target)
  return !child || (child !== '..' && !child.startsWith(`..${sep}`) && !isAbsolute(child))
}
function payload(root, item) {
  const uuid = safeId(value(item['@_UUID'] || item.UUID))
  const id = safeId(value(item['@_ID'] || item.ID))
  const data = uuid && locate(root, 'Files', 'Data', uuid)
  const legacy = locate(root, 'Files', 'Docs')
  const extension = value(item.MetaData?.FileExtension || item.FileExtension).replace(/^\./, '')
  let body = null
  if (data) {
    if (extension && /^[\w-]+$/.test(extension)) body = locate(data, `content.${extension}`)
    body ||= locate(data, 'content.rtf') || locate(data, 'content.txt')
    if (!body) {
      const candidate = readdirSync(data).find(
        (name) => /^content\./i.test(name) && !/\.(comments|styles|links)$/i.test(name)
      )
      if (candidate) body = locate(data, candidate)
    }
  }
  if (!body && legacy) {
    for (const identifier of [...new Set([id, uuid].filter(Boolean))]) {
      for (const ext of [...new Set([extension, 'rtf', 'txt'].filter(Boolean))]) {
        if (!/^[\w-]+$/.test(ext)) continue
        body ||= locate(legacy, `${identifier}.${ext}`)
      }
    }
  }
  const synopsis =
    (data && locate(data, 'synopsis.txt')) || (legacy && id && locate(legacy, `${id}_synopsis.txt`))
  const notes =
    (data && (locate(data, 'notes.rtf') || locate(data, 'notes.txt'))) ||
    (legacy && id && (locate(legacy, `${id}_notes.rtf`) || locate(legacy, `${id}_notes.txt`)))
  return { uuid, id, data, body, synopsis, notes }
}
function snapshotDate(input) {
  const text = value(input).trim()
  // Scrivener's macOS filename: YYYY-MM-DD-HH-MM-SS-SSS, optionally a zone.
  const match = text.match(/^(\d{4})-(\d\d)-(\d\d)-(\d\d)-(\d\d)-(\d\d)(?:-(\d{3,4}))?$/)
  const parsed = match
    ? Date.UTC(
        +match[1],
        +match[2] - 1,
        +match[3],
        +match[4],
        +match[5],
        +match[6],
        +(match[7] || 0)
      )
    : Date.parse(text.replace(/ ([+-]\d{4})$/, '$1'))
  return Number.isFinite(parsed) ? Math.max(0, parsed) : null
}
function snapshotsFor(root, source, warn) {
  const directories = new Set()
  for (const identifier of [...new Set([source.uuid, source.id].filter(Boolean))]) {
    for (const name of [`${identifier}.snapshots`, identifier]) {
      const directory = locate(root, 'Snapshots', name)
      if (directory) directories.add(directory)
    }
  }
  if (source.data) {
    const directory = locate(source.data, 'Snapshots')
    if (directory) directories.add(directory)
  }
  const result = []
  for (const directory of directories) {
    const paths = readdirSync(directory)
      .filter((name) => /\.rtf$/i.test(name))
      .sort()
    let entries = []
    const index = locate(directory, 'index.xml')
    if (index) {
      try {
        entries = array(readXml(index).Snapshots?.Snapshot)
      } catch (error) {
        warn(error.message)
      }
    }
    for (let i = 0; i < paths.length; i++) {
      const name = paths[i],
        stem = name.replace(/\.rtf$/i, '')
      const metadata =
        entries.find((entry) =>
          [
            entry['@_ID'],
            entry['@_UUID'],
            entry['@_FileName'],
            entry.FileName,
            entry.Filename,
            entry.ID
          ].some((id) => [name, stem].includes(value(id)))
        ) || entries[i]
      const path = locate(directory, name)
      result.push({
        path,
        title: value(metadata?.Title || metadata?.['@_Title']) || stem,
        timestamp:
          snapshotDate(metadata?.Date || metadata?.['@_Date']) ??
          snapshotDate(stem) ??
          Math.max(0, Math.floor(statSync(path).mtimeMs))
      })
    }
  }
  return result.sort((a, b) => a.timestamp - b.timestamp || a.path.localeCompare(b.path))
}

/** Build in an isolated directory and publish only a complete, validated project. */
export async function importScrivenerProject(scrivPath, destPath, onProgress = () => {}) {
  const stats = {
    folders: 0,
    files: 0,
    notes: 0,
    snapshots: 0,
    binderItems: 0,
    attachments: 0,
    errors: [],
    warnings: []
  }
  let staging = null
  const warn = (message) => {
    if (!stats.warnings.includes(message)) stats.warnings.push(message)
  }
  const progress = (data) => {
    try {
      onProgress(data)
    } catch {
      /* A closed window cannot interrupt a disk import. */
    }
  }
  try {
    progress({ phase: 'parsing', current: 0, total: 0, currentFile: 'Reading project structure…' })
    const { root: sourceRoot, scrivx } = sourceProject(scrivPath)
    const project = readXml(scrivx).ScrivenerProject
    if (!project?.Binder) throw new Error('Invalid .scrivx: missing ScrivenerProject or Binder')
    const binderItems = array(project.Binder.BinderItem)
    const destination = resolve(destPath)
    let ancestor = dirname(destination)
    while (!existsSync(ancestor)) ancestor = dirname(ancestor)
    const realDestination = resolve(realpathSync(ancestor), relative(ancestor, destination))
    if (contained(sourceRoot, realDestination) || contained(realDestination, sourceRoot))
      throw new Error('The destination must be separate from the Scrivener project')
    if (
      existsSync(destination) &&
      (!lstatSync(destination).isDirectory() || readdirSync(destination).length)
    )
      throw new Error(
        'Choose a new or empty destination folder; existing files will not be overwritten'
      )
    mkdirSync(dirname(destination), { recursive: true })
    staging = mkdtempSync(join(dirname(destination), '.scrivener-import-'))
    const archive = join(staging, '.scrivener', 'source')
    progress({
      phase: 'preserving',
      current: 0,
      total: 0,
      currentFile: 'Preserving original project files…'
    })
    cpSync(sourceRoot, archive, {
      recursive: true,
      preserveTimestamps: true,
      filter: (path) => {
        if (lstatSync(path).isSymbolicLink())
          throw new Error(
            'Scrivener project contains a symbolic link; import a local copy with regular files'
          )
        return true
      }
    })
    // Convert the archived copy so all output corresponds to preserved bytes.
    const root = archive
    const filesDir = join(staging, 'Documents'),
      notesDir = join(staging, 'Notes')
    mkdirSync(filesDir)
    mkdirSync(notesDir)
    const projectName =
      value(project.ProjectSettings?.ProjectTitle || project['@_Title']) ||
      basename(sourceRoot).replace(/\.scriv$/i, '') ||
      'Imported Project'
    const now = new Date().toISOString()
    const manifest = {
      id: crypto.randomUUID(),
      name: projectName,
      version: '1.0',
      projectPath: destination,
      created: now,
      lastModified: now,
      scrivener: {
        identifier: value(project['@_Identifier']),
        sourceArchive: '.scrivener/source',
        reportPath: '.scrivener/import-report.json'
      },
      tree: {
        root: {
          id: 'root',
          type: 'project-root',
          name: projectName,
          icon: 'folder-open',
          children: []
        }
      }
    }
    const report = {
      source: basename(sourceRoot),
      importedAt: now,
      sourceArchive: '.scrivener/source',
      representation: {
        documentContainers:
          'A folder contains its own text document first, followed by its original children.',
        inspectorNotes:
          'Synopsis and notes are displayed as plain-text child notes; richContent and original source files retain their formatting.',
        projectMetadata:
          'Original labels, statuses, keywords, collections, comments, compile settings and other Scrivener-specific data are retained in the source archive. Item metadata is also attached to imported tree items.',
        attachments:
          'Images appear in documents. Other media retain a binder entry referencing the archived original.'
      },
      items: [],
      stats
    }
    const pending = [...binderItems]
    let total = 0
    while (pending.length) {
      const item = pending.pop()
      total++
      pending.push(...childrenOf(item))
    }
    let processed = 0
    const sourcePath = (path) =>
      path ? `.scrivener/source/${relative(root, path).split(sep).join('/')}` : null
    const convert = async (path, title) => {
      if (!path) return emptyDoc()
      const buffer = readFileSync(path)
      if (/^\s*(?:\u00ef\u00bb\u00bf)?\{\\rtf/.test(buffer.toString('latin1', 0, 32)))
        return scrivenerRtfToJson(buffer, (message) => warn(`${title}: ${message}`))
      const extension = extname(path).toLowerCase()
      if (extension === '.rtf') throw new Error(`${title}: invalid RTF document`)
      if (extension === '.docx') return normalizeManuscript(await docxToHtml(buffer))
      if (['.txt', '.md', '.text', '.csv'].includes(extension)) {
        const text =
          buffer[0] === 0xff && buffer[1] === 0xfe
            ? buffer.subarray(2).toString('utf16le')
            : buffer.toString('utf8').replace(/^\uFEFF/, '')
        return textDoc(text)
      }
      if (['.html', '.htm'].includes(extension)) return normalizeManuscript(buffer.toString('utf8'))
      if (['.png', '.jpg', '.jpeg', '.gif', '.webp'].includes(extension)) {
        const mime =
          extension === '.jpg' || extension === '.jpeg'
            ? 'image/jpeg'
            : `image/${extension.slice(1)}`
        stats.attachments++
        return {
          type: 'doc',
          content: [
            {
              type: 'image',
              attrs: { src: `data:${mime};base64,${buffer.toString('base64')}`, alt: title }
            }
          ]
        }
      }
      stats.attachments++
      warn(
        `${title}: ${extension || 'unknown'} attachment preserved in ${sourcePath(path)}; it cannot be edited as text`
      )
      return textDoc(`Original attachment: ${sourcePath(path)}`)
    }
    const add = (parent, type, name, extra = {}) => {
      const id = `${type}-${crypto.randomBytes(8).toString('hex')}`
      manifest.tree[id] = {
        id,
        type,
        name,
        ...(['folder', 'file'].includes(type) ? { children: [] } : {}),
        ...extra
      }
      manifest.tree[parent].children.push(id)
      stats[{ file: 'files', folder: 'folders', note: 'notes' }[type]]++
      return id
    }
    const writeDocument = async (parent, title, doc, metadata) => {
      const id = add(parent, 'file', title, { icon: 'file', scrivener: metadata })
      const name = `${id}.docx`
      // Both files must exist before the manifest can reference this document.
      const docx = await jsonToDocx(doc, staging)
      writeFileSync(join(filesDir, name), docx)
      writeFileSync(join(filesDir, `${id}.json`), JSON.stringify(doc))
      manifest.tree[id].filePath = `Documents/${name}`
      return id
    }
    const note = (parent, title, doc, kind) => {
      if (kind === 'notes' && JSON.stringify(doc).includes('"marks"'))
        warn(
          `${title}: inspector notes display as plain text; rich formatting is retained in richContent and the source archive`
        )
      const id = add(parent, 'note', title, {
        icon: 'sticky-note',
        priority: 'low',
        scrivener: { kind }
      })
      const path = `Notes/${id}.json`
      writeFileSync(
        join(staging, path),
        JSON.stringify({
          id,
          content: plainText(doc),
          richContent: doc,
          priority: 'low',
          created: now,
          lastModified: now
        })
      )
      manifest.tree[id].filePath = path
    }
    async function importItem(item, parent) {
      const title = value(item.Title ?? item['@_Title']) || 'Untitled'
      progress({ phase: 'importing', current: ++processed, total, currentFile: title })
      const type = value(item['@_Type'] || item.Type) || 'Text'
      const source = payload(root, item),
        children = childrenOf(item)
      const metadata = { ...item }
      delete metadata.Children
      const provenance = {
        uuid: source.uuid,
        legacyId: source.id,
        type,
        metadata,
        originalContent: sourcePath(source.body)
      }
      const entry = {
        title,
        uuid: source.uuid,
        legacyId: source.id,
        type,
        parentId: parent,
        contentId: null,
        itemId: null,
        originalContent: sourcePath(source.body)
      }
      report.items.push(entry)
      const isFolder = /Folder$/i.test(type) || children.length > 0
      const container = isFolder
        ? add(parent, 'folder', title, {
            icon: type === 'DraftFolder' ? 'book' : type === 'ResearchFolder' ? 'box' : 'folder',
            scrivener: provenance
          })
        : parent
      entry.itemId = isFolder ? container : null
      if (children.length && !/Folder$/i.test(type))
        warn(
          `${title}: nested document represented by a folder with its own text first, followed by its children`
        )
      const snapshots = snapshotsFor(root, source, (message) => warn(`${title}: ${message}`))
      const hasMetadata = !!(
        source.synopsis ||
        source.notes ||
        item.MetaData?.Synopsis ||
        item.MetaData?.Notes ||
        item.Synopsis ||
        item.Notes
      )
      // Empty leaf documents are real binder items too. Containers get a text
      // document only when they have a body or inspector/history content.
      const needDocument = !isFolder || source.body || !/Folder$/i.test(type) || snapshots.length
      let fileId = null
      if (needDocument) {
        fileId = await writeDocument(
          container,
          title,
          await convert(source.body, title),
          provenance
        )
        entry.contentId = fileId
        entry.itemId ||= fileId
      }
      if (!source.body && !/Folder$/i.test(type)) {
        if (type !== 'Text') throw new Error(`${title}: missing ${type} attachment payload`)
        warn(`${title}: no saved body found; imported as an empty document`)
      }
      const inspectorParent = fileId || container
      if (hasMetadata) {
        const synopsis = source.synopsis
          ? readFileSync(source.synopsis, 'utf8')
          : value(item.MetaData?.Synopsis || item.Synopsis)
        if (synopsis) note(inspectorParent, `${title} — Synopsis`, textDoc(synopsis), 'synopsis')
        const inlineNotes = value(item.MetaData?.Notes || item.Notes)
        if (source.notes || inlineNotes) {
          const notesDoc = source.notes
            ? await convert(source.notes, `${title} — Notes`)
            : inlineNotes.startsWith('{\\rtf')
              ? scrivenerRtfToJson(Buffer.from(inlineNotes), (message) =>
                  warn(`${title} — Notes: ${message}`)
                )
              : textDoc(inlineNotes)
          note(inspectorParent, `${title} — Notes`, notesDoc, 'notes')
        }
      }
      if (fileId && snapshots.length) {
        const directory = join(staging, '.snapshots', fileId)
        mkdirSync(directory, { recursive: true })
        const index = []
        for (const snapshot of snapshots) {
          const versionId = index.length + 1,
            timestamp = snapshot.timestamp
          const id = `snap-${versionId}-${timestamp}`
          const compressed = gzipSync(
            Buffer.from(
              JSON.stringify(await convert(snapshot.path, `${title} — ${snapshot.title}`))
            )
          )
          writeFileSync(join(directory, `${id}.json.gz`), compressed)
          index.push({
            id,
            versionId,
            timestamp,
            label: snapshot.title,
            type: 'manual',
            size: compressed.length,
            compressed: true,
            scrivenerSource: sourcePath(snapshot.path)
          })
          stats.snapshots++
        }
        writeFileSync(join(directory, 'index.json'), JSON.stringify(index, null, 2))
      }
      stats.binderItems++
      for (const child of children) await importItem(child, container)
    }
    for (const item of binderItems) await importItem(item, 'root')
    validateProjectTree(manifest.tree)
    if (stats.binderItems !== total) throw new Error('Import did not account for every binder item')
    progress({
      phase: 'saving',
      current: total,
      total,
      currentFile: 'Saving project and import report…'
    })
    writeFileSync(
      join(staging, '.scrivener', 'import-report.json'),
      JSON.stringify(report, null, 2)
    )
    writeFileSync(join(staging, 'manifest.json'), JSON.stringify(manifest, null, 2))
    // Recheck just before publishing in case another process created files while
    // conversion was running. Never replace a project or an occupied directory.
    if (existsSync(destination)) {
      if (!lstatSync(destination).isDirectory() || readdirSync(destination).length)
        throw new Error('Destination is no longer empty; imported files were not published')
      // rename replaces an empty directory atomically on POSIX. Windows requires
      // removing the empty directory first (rmdir cannot remove occupied folders).
      if (process.platform === 'win32') {
        const { rmdirSync } = await import('fs')
        rmdirSync(destination)
      }
    }
    renameSync(staging, destination)
    staging = null
    progress({ phase: 'done', current: total, total, currentFile: 'Import complete' })
    return {
      success: true,
      path: destination,
      manifest,
      stats,
      reportPath: join(destination, '.scrivener', 'import-report.json')
    }
  } catch (error) {
    stats.errors.push(error.message)
    return { success: false, error: error.message, stats }
  } finally {
    if (staging) rmSync(staging, { recursive: true, force: true })
  }
}

export default { importScrivenerProject }
