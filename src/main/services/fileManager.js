import { resolveWithin } from './projectPaths.js'
import { writeAtomicFile } from '../../shared/atomicFile.js'
/**
 * File Manager Service - Handles project and file operations
 * Manages project folders, manifest.json, and file I/O
 */
import path, { join, basename, dirname } from 'path'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  unlinkSync,
  statSync,
  appendFileSync
} from 'fs'
import crypto from 'crypto'
import { jsonToDocx, docxToHtml } from './docxService.js'
import snapshotManager from './snapshotManager.js'

// Helper: Find item by file path
const findItemByPath = (tree, searchPath) => {
  // searchPath e.g. "Documents/file.docx"
  // Normalize checking
  for (const key in tree) {
    const item = tree[key]
    if (item.filePath === searchPath) return item
    // Note: On Windows path separators might differ, but we usually store relative paths with forward slashes or consistent standard?
    // Let's assume consistent storage or normalize.
    if (item.filePath) {
      const normalizedItemPath = item.filePath.replace(/\\/g, '/').toLowerCase()
      const normalizedSearchPath = searchPath.replace(/\\/g, '/').toLowerCase()
      if (normalizedItemPath === normalizedSearchPath) return item
    }
  }
  return null
}

// Generate unique ID
const generateId = () => Math.random().toString(36).substr(2, 9)

/**
 * Atomic File Writer & Backup Helper
 * Prevents file corruption or truncation during app crashes.
 * 1. Creates a .bak backup copy of existing file if size > 0.
 * 2. Writes content to a temporary file in target directory.
 * 3. Atomically renames temporary file to targetPath.
 */
export const safeWriteFileSync = (targetPath, content, encoding = 'utf-8') => {
  try {
    const dir = dirname(targetPath)
    if (!existsSync(dir)) {
      mkdirSync(dir, {
        recursive: true
      })
    }
    if (existsSync(targetPath)) {
      try {
        const stats = statSync(targetPath)
        if (stats.size > 0) {
          const bakPath = targetPath + '.bak'
          writeFileSync(bakPath, readFileSync(targetPath))
        }
      } catch (e) {
        console.warn('[FileManager] Failed to create .bak copy:', e.message)
      }
    }
    writeAtomicFile(targetPath, content, { encoding })
    return true
  } catch (err) {
    console.error(`[FileManager] Atomic write failed for ${targetPath}:`, err)
    throw err
  }
}

/**
 * Safe File Reader with Automatic .bak Recovery
 * If primary file is missing, empty (0 bytes), or corrupted, falls back to .bak.
 */
export const safeReadFileSync = (targetPath, encoding = 'utf-8') => {
  const bakPath = targetPath + '.bak'
  if (existsSync(targetPath)) {
    try {
      const stats = statSync(targetPath)
      if (stats.size > 0) {
        const content = readFileSync(targetPath, encoding)
        if (targetPath.endsWith('.json')) {
          JSON.parse(content)
        }
        return content
      }
    } catch (err) {
      console.warn(
        `[FileManager] Primary file ${targetPath} corrupted/empty. Attempting recovery from .bak...`,
        err.message
      )
    }
  }
  if (existsSync(bakPath)) {
    try {
      const bakStats = statSync(bakPath)
      if (bakStats.size > 0) {
        const bakContent = readFileSync(bakPath, encoding)
        if (targetPath.endsWith('.json')) {
          JSON.parse(bakContent)
        }
        console.log(`[FileManager] Successfully recovered ${targetPath} from .bak backup!`)
        try {
          writeFileSync(targetPath, bakContent, encoding)
        } catch {
          /* Optional operation; failure leaves the current state unchanged. */
        }
        return bakContent
      }
    } catch (bakErr) {
      console.error(`[FileManager] .bak recovery failed for ${targetPath}:`, bakErr.message)
    }
  }
  return null
}

// Create proper HTML document structure (Word can open HTML files)

// Helper: Extract Base64 images to assets folder
const extractImages = (content, projectPath) => {
  const assetsDir = join(projectPath, 'assets')
  if (!existsSync(assetsDir)) {
    mkdirSync(assetsDir, {
      recursive: true
    })
  }
  const processNode = (node) => {
    if (node.type === 'image' && node.attrs && node.attrs.src) {
      const src = node.attrs.src

      // Case 1: Base64 Data
      if (src.startsWith('data:image')) {
        try {
          // Extract extension and data
          const matches = src.match(/^data:image\/([a-zA-Z+]+);base64,(.+)$/)
          if (matches && matches.length === 3) {
            const ext = matches[1] === 'jpeg' ? 'jpg' : matches[1]
            const data = matches[2]
            const buffer = Buffer.from(data, 'base64')

            // Generate Hash for Deduplication
            const hash = crypto.createHash('sha256').update(buffer).digest('hex').substring(0, 16)
            const filename = `${hash}.${ext}`
            const filePath = join(assetsDir, filename)

            // Write File
            if (!existsSync(filePath)) {
              writeFileSync(filePath, buffer)
            }

            // Update src to relative path
            node.attrs.src = `assets/${filename}`
          }
        } catch (e) {
          console.error('[FileManager] Image extraction failed:', e)
        }
      }
      // Case 2: Absolute file:// path (e.g. from Drag & Drop or previous load)
      // If it points to our assets folder, normalize it back to relative
      else if (src.startsWith('file://')) {
        const normalizedSrc = src.replace('file:///', '').replace('file://', '') // Handle varying slashes
        const normalizedAssets = assetsDir.replace(/\\/g, '/')
        // Check if src contains our assets path
        if (normalizedSrc.includes(normalizedAssets)) {
          // This logic is tricky across OS.
          // Simpler: Just check if the filename exists in assets.
          const filename = basename(normalizedSrc)
          if (existsSync(join(assetsDir, filename))) {
            node.attrs.src = `assets/${filename}`
          }
        }
      }
    }
    if (node.content) {
      node.content.forEach(processNode)
    }
  }

  // Deep clone to avoid mutating original if needed (though we usually want to mutate for save)
  const processedContent = JSON.parse(JSON.stringify(content))
  if (processedContent.content) {
    processedContent.content.forEach(processNode)
  } else if (Array.isArray(processedContent)) {
    // Handle array input just in case
    processedContent.forEach(processNode)
  }
  return processedContent
}

// Helper: Resolve relative assets paths to absolute file:// URLs for Renderer
const resolveImagePaths = (content, _projectPath) => {
  const processNode = (node) => {
    if (node.type === 'image' && node.attrs && node.attrs.src) {
      const src = node.attrs.src
      if (src.startsWith('assets/')) {
        // Convert 'assets/foo.png' -> 'media://assets/foo.png'
        // The main process will resolve this against project root.

        // Encode URI Components to handle spaces in filenames
        // We split by slash to encode each segment (folder/file), ensuring we don't encode the path separators
        const encodedPath = src
          .split('/')
          .map((part) => encodeURIComponent(part))
          .join('/')
        node.attrs.src = `media://${encodedPath}`
      }
    }
    if (node.content) {
      node.content.forEach(processNode)
    }
  }
  const processedContent = JSON.parse(JSON.stringify(content))
  if (processedContent.content) {
    processedContent.content.forEach(processNode)
  }
  return processedContent
}

// Sanitize filename (remove invalid characters)
const sanitizeFileName = (name) => {
  return name
    .replace(/[<>:"/\\|?*]/g, '') // Remove invalid Windows filename chars
    .replace(/\s+/g, ' ') // Collapse multiple spaces
    .trim()
}

// Get unique filename (append number if exists)
const getUniqueFilePath = (dir, baseName, extension) => {
  let fileName = `${baseName}${extension}`
  let filePath = join(dir, fileName)
  let counter = 1
  while (existsSync(filePath)) {
    fileName = `${baseName} (${counter})${extension}`
    filePath = join(dir, fileName)
    counter++
  }
  return {
    fileName,
    filePath
  }
}

// Default manifest structure - uses project name as root, no default folders
const createDefaultManifest = (name, projectPath) => ({
  id: crypto.randomUUID(),
  name,
  version: '1.0',
  projectPath,
  // Store project path for reference
  created: new Date().toISOString(),
  lastModified: new Date().toISOString(),
  tree: {
    root: {
      id: 'root',
      type: 'project-root',
      // Special type for project root (non-draggable)
      name,
      // Use project name as root folder name (like VS Code)
      icon: 'folder-open',
      children: [] // Start with no default folders - clean slate
    }
  }
})

// ============================================
// PROJECT OPERATIONS
// ============================================

/**
 * Create a new project at the specified path
 */
export const createProject = (projectPath, name) => {
  try {
    const sanitized = sanitizeFileName(name) || 'Untitled Project'
    const baseDirName = basename(projectPath)
    const normBase = baseDirName.toLowerCase().replace(/[-_\s]+/g, '')
    const normName = sanitized.toLowerCase().replace(/[-_\s]+/g, '')
    let targetPath = projectPath
    if (normBase !== normName) {
      targetPath = join(projectPath, sanitized)
    }

    // Create project directory
    if (!existsSync(targetPath)) {
      mkdirSync(targetPath, {
        recursive: true
      })
    }

    // Create subdirectories for files and notes
    const filesDir = join(targetPath, 'Documents')
    const notesDir = join(targetPath, 'Notes')
    if (!existsSync(filesDir))
      mkdirSync(filesDir, {
        recursive: true
      })
    if (!existsSync(notesDir))
      mkdirSync(notesDir, {
        recursive: true
      })

    // Create manifest.json
    const manifest = createDefaultManifest(name, targetPath)
    const manifestPath = join(targetPath, 'manifest.json')
    safeWriteFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf-8')
    return {
      success: true,
      manifest,
      path: targetPath
    }
  } catch (error) {
    console.error('[FileManager] Create project error:', error)
    return {
      success: false,
      error: error.message
    }
  }
}

/**
 * Open an existing project
 */
export const openProject = (projectPath) => {
  try {
    const manifestPath = join(projectPath, 'manifest.json')
    if (!existsSync(manifestPath) && !existsSync(manifestPath + '.bak')) {
      return {
        success: false,
        error: 'Invalid project: manifest.json not found'
      }
    }
    const manifestContent = safeReadFileSync(manifestPath, 'utf-8')
    if (!manifestContent) {
      return {
        success: false,
        error: 'Failed to read manifest.json or backup'
      }
    }
    const manifest = JSON.parse(manifestContent)
    if (!manifest.id) manifest.id = crypto.randomUUID()

    // Update project path in manifest (in case folder was moved)
    manifest.projectPath = projectPath

    // Update root folder name to match project name
    if (manifest.tree.root) {
      manifest.tree.root.name = manifest.name
      // Ensure root has children array
      if (!manifest.tree.root.children) manifest.tree.root.children = []
    }

    // HYDRATION STEP: Sync Manifest with Note Files (Source of Truth)
    const notesDir = join(projectPath, 'Notes')
    if (existsSync(notesDir)) {
      Object.values(manifest.tree).forEach((item) => {
        if (item.type === 'note' && item.filePath && item.filePath.endsWith('.json')) {
          try {
            const fullPath = resolveWithin(projectPath, item.filePath)
            if (existsSync(fullPath)) {
              const content = safeReadFileSync(fullPath, 'utf-8')
              if (content) {
                try {
                  const noteData = JSON.parse(content)
                  if (noteData.priority && noteData.priority !== item.priority) {
                    item.priority = noteData.priority
                  }
                } catch {
                  /* Optional operation; failure leaves the current state unchanged. */
                }
              }
            }
          } catch {
            /* Optional operation; failure leaves the current state unchanged. */
          }
        }
      })
    }

    // Update last modified
    manifest.lastModified = new Date().toISOString()

    // Save valid manifest back to disk if we made corrections
    safeWriteFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf-8')
    return {
      success: true,
      manifest,
      path: projectPath
    }
  } catch (error) {
    console.error('[FileManager] Open project error:', error)
    return {
      success: false,
      error: error.message
    }
  }
}

/**
 * Save project manifest
 */
export const saveProject = (projectPath, manifest) => {
  try {
    const manifestPath = join(projectPath, 'manifest.json')
    manifest.lastModified = new Date().toISOString()
    safeWriteFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf-8')
    return {
      success: true
    }
  } catch (error) {
    console.error('[FileManager] Save project error:', error)
    return {
      success: false,
      error: error.message
    }
  }
}

/**
 * Check if a parent folder already contains a sibling with the specified name
 */
export const hasSiblingWithName = (manifest, parentId, name, excludeItemId = null) => {
  if (!manifest?.tree || !manifest.tree[parentId] || !name) return false
  const parent = manifest.tree[parentId]
  const children = parent.children || []
  const normalizedTarget = name.trim().toLowerCase()
  return children.some((childId) => {
    if (excludeItemId && childId === excludeItemId) return false
    const child = manifest.tree[childId]
    return child && child.name && child.name.trim().toLowerCase() === normalizedTarget
  })
}

/**
 * Find parent ID for a given item ID in the manifest tree
 */
export const getParentId = (manifest, itemId) => {
  if (!manifest?.tree || !itemId) return null
  for (const [key, item] of Object.entries(manifest.tree)) {
    if (item.children && item.children.includes(itemId)) {
      return key
    }
  }
  return null
}

// ============================================
// FILE OPERATIONS
// ============================================

/**
 * Create a new file with human-readable name (.html - opens in Word correctly)
 */
export const createFile = async (projectPath, manifest, parentId, name) => {
  try {
    if (hasSiblingWithName(manifest, parentId, name)) {
      return {
        success: false,
        error: `An item named "${name.trim()}" already exists in this folder.`
      }
    }
    const fileId = `file-${generateId()}`
    const sanitizedName = sanitizeFileName(name)
    const filesDir = join(projectPath, 'Documents')
    if (!existsSync(filesDir))
      mkdirSync(filesDir, {
        recursive: true
      })

    // Use Human-Readable Name (Immutable from this point on)
    const { fileName, filePath } = getUniqueFilePath(filesDir, sanitizedName, '.docx')

    // JSON Cache Name matches DOCX Name
    const jsonName = fileName.replace('.docx', '.json')
    const jsonPath = join(filesDir, jsonName)

    // Initial Content (Empty Paragraph)
    const initialJson = {
      type: 'doc',
      content: [
        {
          type: 'paragraph'
        }
      ]
    }

    // 1. Write Canonical (DOCX)
    const docxBuffer = await jsonToDocx(initialJson, projectPath)
    writeFileSync(filePath, docxBuffer)

    // 2. Write Cache (JSON) - Write LAST to ensure timestamp is newer
    writeFileSync(jsonPath, JSON.stringify(initialJson), 'utf-8')

    // Update manifest
    const newItem = {
      id: fileId,
      type: 'file',
      name,
      // User-facing name
      filePath: `Documents/${fileName}`,
      // Point to Canonical
      icon: 'file',
      children: []
    }
    manifest.tree[fileId] = newItem

    // Add to parent
    if (manifest.tree[parentId]) {
      if (!manifest.tree[parentId].children) manifest.tree[parentId].children = []
      manifest.tree[parentId].children.push(fileId)
    }
    saveProject(projectPath, manifest)

    // console.log('[FileManager] File created (DOCX):', fileName)
    return {
      success: true,
      item: newItem,
      id: fileId
    }
  } catch (error) {
    console.error('[FileManager] Create file error:', error)
    return {
      success: false,
      error: error.message
    }
  }
}

/**
 * Create a new note with human-readable name (.txt)
 */
export const createNote = (projectPath, manifest, parentId, name, priority = 'low') => {
  try {
    if (hasSiblingWithName(manifest, parentId, name)) {
      return {
        success: false,
        error: `An item named "${name.trim()}" already exists in this folder.`
      }
    }
    const noteId = `note-${generateId()}`
    const sanitizedName = sanitizeFileName(name)
    const notesDir = join(projectPath, 'Notes')
    if (!existsSync(notesDir))
      mkdirSync(notesDir, {
        recursive: true
      })

    // Human-Readable Name
    const { fileName, filePath } = getUniqueFilePath(notesDir, sanitizedName, '.json')

    // Initialize with unified metadata
    const noteData = {
      id: noteId,
      content: '',
      priority,
      created: new Date().toISOString(),
      lastModified: new Date().toISOString()
    }

    // 1. Save JSON (Single Source of Truth)
    writeFileSync(filePath, JSON.stringify(noteData, null, 2), 'utf-8')

    // Update manifest
    const newItem = {
      id: noteId,
      type: 'note',
      name,
      filePath: `Notes/${fileName}`,
      icon: 'sticky-note',
      priority
    }
    manifest.tree[noteId] = newItem

    // Add to parent's children
    if (manifest.tree[parentId]) {
      if (!manifest.tree[parentId].children) {
        manifest.tree[parentId].children = []
      }
      manifest.tree[parentId].children.push(noteId)
    }

    // Save manifest
    saveProject(projectPath, manifest)

    // console.log('[FileManager] Note created:', fileName)
    return {
      success: true,
      item: newItem,
      id: noteId
    }
  } catch (error) {
    console.error('[FileManager] Create note error:', error)
    return {
      success: false,
      error: error.message
    }
  }
}

/**
 * Create a new folder
 */
export const createFolder = (projectPath, manifest, parentId, name, icon = 'folder') => {
  try {
    if (hasSiblingWithName(manifest, parentId, name)) {
      return {
        success: false,
        error: `An item named "${name.trim()}" already exists in this folder.`
      }
    }
    const folderId = `folder-${generateId()}`

    // Update manifest
    const newItem = {
      id: folderId,
      type: 'folder',
      name,
      icon,
      children: []
    }
    manifest.tree[folderId] = newItem

    // Add to parent's children
    if (manifest.tree[parentId]) {
      if (!manifest.tree[parentId].children) {
        manifest.tree[parentId].children = []
      }
      manifest.tree[parentId].children.push(folderId)
    }

    // Save manifest
    saveProject(projectPath, manifest)

    // console.log('[FileManager] Folder created:', name, 'Icon:', icon)
    return {
      success: true,
      item: newItem,
      id: folderId
    }
  } catch (error) {
    console.error('[FileManager] Create folder error:', error)
    return {
      success: false,
      error: error.message
    }
  }
}

/**
 * Read file content - extracts body from HTML files
 */
export const readFile = async (projectPath, item) => {
  try {
    if (!item.filePath)
      return {
        success: false,
        error: 'No file path'
      }
    const fullPath = resolveWithin(projectPath, item.filePath)

    // 1. Legacy Support (.html or .json)
    if (item.filePath.endsWith('.html') || item.filePath.endsWith('.json')) {
      // Fallback to simpler sync read logic (or inline here)
      if (!existsSync(fullPath))
        return {
          success: true,
          content: ''
        }
      const content = readFileSync(fullPath, 'utf-8')
      if (item.filePath.endsWith('.json')) {
        try {
          const parsed = JSON.parse(content)
          // Handle both 'content' (Notes) and 'body' (Legacy) fields
          return {
            success: true,
            content: parsed.content || parsed.body || ''
          }
        } catch {
          return {
            success: false,
            error: 'Invalid JSON'
          }
        }
      }
      if (item.filePath.endsWith('.html')) {
        const match = content.match(/<body[^>]*>([\s\S]*?)<\/body>/i)
        return {
          success: true,
          content: match ? match[1].trim() : content
        }
      }
    }

    // 2. DOCX Canonical Logic
    if (item.filePath.endsWith('.docx')) {
      const jsonPath = fullPath.replace('.docx', '.json')
      const docxExists = existsSync(fullPath)
      const jsonExists = existsSync(jsonPath)
      if (!docxExists && !jsonExists)
        return {
          success: true,
          content: ''
        } // New/Empty

      // Check Cache Freshness
      let useCache = false
      if (jsonExists && docxExists) {
        const docxStat = statSync(fullPath)
        const jsonStat = statSync(jsonPath)
        // If JSON is newer or same age (within margin), use it
        if (jsonStat.mtimeMs >= docxStat.mtimeMs - 1000) {
          useCache = true
        }
      } else if (jsonExists && !docxExists) {
        useCache = true
      }
      if (useCache) {
        // Return Cache (JSON)
        const jsonContent = readFileSync(jsonPath, 'utf-8')
        // Editor expects JSON object or string. We verify validity.
        try {
          const parsed = JSON.parse(jsonContent)
          // Resolve Image Paths for Renderer
          const resolved = resolveImagePaths(parsed, projectPath)
          return {
            success: true,
            content: resolved
          }
        } catch {
          console.warn('Invalid JSON cache, falling back to DOCX')
          useCache = false
        }
      }

      // Fallback: Parse DOCX
      if (docxExists) {
        try {
          const buffer = readFileSync(fullPath)
          const html = await docxToHtml(buffer)
          return {
            success: true,
            content: html
          } // Tiptap hydrates HTML
        } catch (e) {
          console.error('Failed to parse DOCX:', e)
          return {
            success: false,
            error: 'Failed to open DOCX file'
          }
        }
      }
    }

    // Default catch-all
    return {
      success: true,
      content: ''
    }
  } catch (error) {
    console.error('[FileManager] Read file error:', error)
    return {
      success: false,
      error: error.message
    }
  }
}

/**
 * Write file content
 * Now treats DOCX as canonical if applicable, but writes via JSON cache.
 */
export const writeFile = async (projectPath, item, content, options = {}) => {
  try {
    if (!item.filePath) {
      return {
        success: false,
        error: 'Item has no file path'
      }
    }
    const fullPath = resolveWithin(projectPath, item.filePath)

    // 1. Legacy/Note (.html/.json)
    if (!item.filePath.endsWith('.docx')) {
      let contentToWrite = content

      // Notes (.json): RMW (Read-Modify-Write) to preserve metadata
      if (item.filePath.endsWith('.json')) {
        try {
          // Read existing
          let existingData = {}
          if (existsSync(fullPath)) {
            const fileContent = readFileSync(fullPath, 'utf-8')
            try {
              existingData = JSON.parse(fileContent)
            } catch (parseError) {
              console.warn('[FileManager] Failed to parse existing JSON, resetting:', parseError)
            }
          }

          // Update content and modified time
          // If content is just a string (from editor), put it in 'content' field
          let newContent = content
          if (typeof content !== 'string') {
            // If it's an object (Tiptap JSON), extract images
            newContent = extractImages(content, projectPath)
            newContent = JSON.stringify(newContent)
          } else if (content.trim().startsWith('{')) {
            // Try to parse stringified JSON to extract images
            try {
              const parsed = JSON.parse(content)
              const extracted = extractImages(parsed, projectPath)
              newContent = JSON.stringify(extracted)
            } catch {
              // Not JSON or invalid, keep as is
            }
          }
          const newData = {
            ...existingData,
            content: newContent,
            lastModified: new Date().toISOString()
          }
          contentToWrite = JSON.stringify(newData, null, 2)
        } catch (e) {
          console.error('[FileManager] Error preparing JSON write:', e)
          // Fallback for safety
          contentToWrite = JSON.stringify({
            content: typeof content === 'string' ? content : JSON.stringify(content),
            lastModified: new Date().toISOString()
          })
        }
      }
      // HTML or other types
      else {
        contentToWrite = typeof content === 'string' ? content : JSON.stringify(content)
      }
      safeWriteFileSync(fullPath, contentToWrite, 'utf-8')
      return {
        success: true
      }
    }

    // 2. DOCX Canonical Logic
    if (item.filePath.endsWith('.docx')) {
      const jsonPath = fullPath.replace('.docx', '.json')
      let jsonObject, jsonString

      // Handle both Object (new) and String (legacy/serialization) inputs
      if (typeof content === 'string') {
        try {
          jsonObject = JSON.parse(content)
          jsonString = content
        } catch (e) {
          console.error('Invalid JSON string passed to writeFile:', e)
          return {
            success: false,
            error: 'Invalid content format'
          }
        }
      } else {
        jsonObject = content
        jsonString = JSON.stringify(content)
      }

      // Fast path for auto-saves: save JSON cache directly without compiling DOCX binary
      const { jsonOnly, allowEmpty } = options
      if (jsonOnly) {
        // DEFENSE-IN-DEPTH: Guard against blank auto-saves accidentally wiping non-empty files
        if (existsSync(jsonPath) && !allowEmpty) {
          const isIncomingEmpty =
            !jsonObject ||
            !jsonObject.content ||
            jsonObject.content.length === 0 ||
            (jsonObject.content.length === 1 &&
              (!jsonObject.content[0].content || jsonObject.content[0].content.length === 0))
          if (isIncomingEmpty) {
            try {
              const existingJson = readFileSync(jsonPath, 'utf-8')
              if (existingJson && existingJson.length > 200) {
                console.warn(
                  '[FileManager] Blocked blank auto-save from overwriting existing non-empty file:',
                  jsonPath
                )
                return {
                  success: true
                }
              }
            } catch {
              /* Optional operation; failure leaves the current state unchanged. */
            }
          }
        }
        try {
          const processedObject = extractImages(jsonObject, projectPath)
          jsonString = JSON.stringify(processedObject)
        } catch {
          // If image processing fails, proceed with original string
        }
        safeWriteFileSync(jsonPath, jsonString, 'utf-8')
        return {
          success: true
        }
      }

      // --- SNAPSHOT CHECK REMOVED ---
      // We rely on the frontend/renderer to explicitly call createSnapshot() based on its own
      // logic (char count, time elapsed, idle).
      // Auto-triggering here on every save causes duplicate snapshots because "Save File" is frequent.

      // Save Canonical (DOCX) - Write FIRST
      try {
        // Process Images before saving
        const processedObject = extractImages(jsonObject, projectPath)

        // Update jsonObject/jsonString to use the processed version (with relative paths)
        // This keeps the JSON cache lean regardless of DOCX success
        jsonObject = processedObject
        jsonString = JSON.stringify(jsonObject)

        // jsonToDocx needs projectPath to resolve 'assets/foo.png' back to disk
        const buffer = await jsonToDocx(processedObject, projectPath)

        // Retry logic for EBUSY (File Locked) - persistent sync
        let retries = 5
        while (retries > 0) {
          try {
            writeFileSync(fullPath, buffer)
            break // Success
          } catch (writeErr) {
            if (writeErr.code === 'EBUSY' && retries > 1) {
              retries--
              // Wait 500ms * (5-retries)? No, fixed delay is simpler
              await new Promise((resolve) => setTimeout(resolve, 500))
            } else {
              throw writeErr // Re-throw to outer catch
            }
          }
        }
      } catch (docxError) {
        console.error('DOCX Generation failed:', docxError)
        // Even if DOCX fails, we proceed to save the optimized JSON so user work isn't lost
        // and images are still extracted.
      }

      // Save Cache (JSON) - Write LAST to ensure timestamp is newer
      safeWriteFileSync(jsonPath, jsonString, 'utf-8')
      return {
        success: true
      }
    }
  } catch (error) {
    console.error('[FileManager] Write file error:', error)
    return {
      success: false,
      error: error.message
    }
  }
}

// Helper: recursive finder for assets
const extractAssetPaths = (content, assets = new Set()) => {
  if (!content) return assets

  // Array/List
  if (Array.isArray(content)) {
    content.forEach((c) => extractAssetPaths(c, assets))
    return assets
  }

  // Node
  if (content.type === 'image' && content.attrs && content.attrs.src) {
    if (content.attrs.src.startsWith('assets/')) {
      // Normalize to just filename or relative path
      assets.add(content.attrs.src)
    }
    // Also handle media:// for completeness if we store that in memory (though disk should be assets/)
    else if (content.attrs.src.startsWith('media://')) {
      const relative = decodeURIComponent(content.attrs.src.replace(/^media:\/\//, ''))
      if (relative.startsWith('assets/')) {
        assets.add(relative)
      }
    }
  }
  if (content.content) {
    extractAssetPaths(content.content, assets)
  }
  return assets
}

// Helper: Scan entire project for used assets
const getAllUsedAssets = (projectPath, manifest, excludeItemId = null) => {
  const usedAssets = new Set()
  const visitItem = (itemId) => {
    if (itemId === excludeItemId) return
    const item = manifest.tree[itemId]
    if (!item) return

    // Check files (DOCX/JSON) and Notes
    if (item.filePath && (item.filePath.endsWith('.docx') || item.filePath.endsWith('.json'))) {
      try {
        // For DOCX, we read the JSON cache
        let targetPath = resolveWithin(projectPath, item.filePath)
        if (item.filePath.endsWith('.docx')) {
          const jsonPath = targetPath.replace('.docx', '.json')
          if (existsSync(jsonPath)) targetPath = jsonPath
          else return // No cache, maybe strict DOCX parse needed? Skipping for perf
        }
        if (existsSync(targetPath)) {
          const content = readFileSync(targetPath, 'utf-8')
          const json = JSON.parse(content)
          // Handle Note structure { content: ... } or Doc structure
          const docContent = json.content || json // handle different structures
          extractAssetPaths(docContent, usedAssets)
        }
      } catch {
        // Ignore read errors
      }
    }
    if (item.children) {
      item.children.forEach(visitItem)
    }
  }

  // Start scan from root children
  if (manifest && manifest.tree && manifest.tree.root) {
    manifest.tree.root.children.forEach(visitItem)
  }
  return usedAssets
}

/**
 * Delete an item (file, note, or folder)
 */
export const deleteItem = (projectPath, manifest, itemId) => {
  try {
    const item = manifest.tree[itemId]
    if (!item) {
      return {
        success: false,
        error: 'Item not found'
      }
    }

    // --- ASSET CLEANUP LOGIC START ---
    // Before deleting, find out what assets ONLY this file uses
    let assetsToDelete = new Set()
    if (item.type === 'file' || item.type === 'note') {
      try {
        // 1. Find assets in THIS file
        const myAssets = new Set()
        let targetPath = resolveWithin(projectPath, item.filePath)

        // Prefer JSON cache for docx
        if (item.filePath.endsWith('.docx')) {
          const jsonPath = targetPath.replace('.docx', '.json')
          if (existsSync(jsonPath)) targetPath = jsonPath
        }
        if (existsSync(targetPath)) {
          const content = readFileSync(targetPath, 'utf-8')
          let json
          try {
            json = JSON.parse(content)
          } catch {
            /* Optional operation; failure leaves the current state unchanged. */
          }
          if (json) {
            // Extract
            extractAssetPaths(json.content || json, myAssets)
          }
        }

        // 2. If we found assets, we must check if they are orphans
        if (myAssets.size > 0) {
          // Scan ALL other files
          const otherAssets = getAllUsedAssets(projectPath, manifest, itemId)

          // Difference: MyAssets - OtherAssets
          for (const asset of myAssets) {
            if (!otherAssets.has(asset)) {
              assetsToDelete.add(asset)
            }
          }
        }
      } catch (e) {
        console.error('[FileManager] Asset cleanup check failed:', e)
      }
    }
    // --- ASSET CLEANUP LOGIC END ---

    // Delete actual file if exists
    if (item.filePath) {
      const fullPath = resolveWithin(projectPath, item.filePath)

      // 1. Delete Main File
      if (existsSync(fullPath)) {
        try {
          unlinkSync(fullPath)
        } catch (e) {
          console.error('[FileManager] Failed to delete main file:', e)
        }
      }
      const ext = path.extname(fullPath).toLowerCase()

      // 2. Delete JSON Cache (for DOCX)
      if (ext === '.docx') {
        const jsonPath = fullPath.slice(0, -5) + '.json'
        if (existsSync(jsonPath)) {
          try {
            unlinkSync(jsonPath)
          } catch (e) {
            console.error('[FileManager] Failed to delete JSON cache:', e)
          }
        }
      }

      // 4. Delete Version History (Snapshots)
      try {
        snapshotManager.deleteSnapshots(projectPath, itemId)
      } catch (e) {
        console.error('[FileManager] Failed to delete snapshots:', e)
      }
    }

    // --- EXECUTE ASSET DELETION ---
    if (assetsToDelete.size > 0) {
      console.log('[FileManager] Cleaning up orphaned assets:', Array.from(assetsToDelete))
      assetsToDelete.forEach((assetPath) => {
        try {
          // assetPath is 'assets/foo.png'
          const fullAssetPath = join(projectPath, assetPath)
          if (existsSync(fullAssetPath)) {
            unlinkSync(fullAssetPath)
          }
        } catch (e) {
          console.error('Failed to delete asset:', assetPath, e)
        }
      })
    }

    // Recursively delete children
    if (item.children) {
      item.children.forEach((childId) => {
        deleteItem(projectPath, manifest, childId)
      })
    }

    // Remove from parent's children
    Object.values(manifest.tree).forEach((treeItem) => {
      if (treeItem.children && treeItem.children.includes(itemId)) {
        treeItem.children = treeItem.children.filter((id) => id !== itemId)
      }
    })

    // Remove from tree
    delete manifest.tree[itemId]

    // Save manifest
    saveProject(projectPath, manifest)

    // console.log('[FileManager] Item deleted:', itemId)
    return {
      success: true
    }
  } catch (error) {
    console.error('[FileManager] Delete item error:', error)
    return {
      success: false,
      error: error.message
    }
  }
}

/**
 * Rename an item (also renames file on disk)
 */
export const renameItem = (projectPath, manifest, itemId, newName) => {
  try {
    const item = manifest.tree[itemId]
    if (!item) {
      return {
        success: false,
        error: 'Item not found'
      }
    }
    const parentId = getParentId(manifest, itemId)
    if (parentId && hasSiblingWithName(manifest, parentId, newName, itemId)) {
      return {
        success: false,
        error: `An item named "${newName.trim()}" already exists in this folder.`
      }
    }
    item.name = newName

    // Save manifest
    saveProject(projectPath, manifest)

    // console.log('[FileManager] Item renamed (Metadata only):', oldName, '->', newName)
    return {
      success: true
    }
  } catch (error) {
    console.error('[FileManager] Rename item error:', error)
    return {
      success: false,
      error: error.message
    }
  }
}

/**
 * Move an item to a new parent
 */
export const moveItem = (projectPath, manifest, itemId, newParentId, newIndex) => {
  try {
    const item = manifest.tree[itemId]
    const newParent = manifest.tree[newParentId]
    if (!item || !newParent) {
      return {
        success: false,
        error: 'Item or parent not found'
      }
    }

    if (hasSiblingWithName(manifest, newParentId, item.name, itemId)) {
      return {
        success: false,
        error: `An item named "${item.name?.trim()}" already exists in this folder.`
      }
    }

    // Remove from old parent
    Object.values(manifest.tree).forEach((treeItem) => {
      if (treeItem.children && treeItem.children.includes(itemId)) {
        treeItem.children = treeItem.children.filter((id) => id !== itemId)
      }
    })

    // Add to new parent
    if (!newParent.children) {
      newParent.children = []
    }
    if (typeof newIndex === 'number' && newIndex >= 0) {
      newParent.children.splice(newIndex, 0, itemId)
    } else {
      newParent.children.push(itemId)
    }

    // Save manifest
    saveProject(projectPath, manifest)

    // console.log('[FileManager] Item moved:', itemId, '->', newParentId)
    return {
      success: true
    }
  } catch (error) {
    console.error('[FileManager] Move item error:', error)
    return {
      success: false,
      error: error.message
    }
  }
}

/**
 * Update item priority (for notes)
 */
export const updateItemPriority = (projectPath, manifest, itemId, priority) => {
  try {
    try {
      appendFileSync(
        join(projectPath, 'debug_log.txt'),
        `[${new Date().toISOString()}] updateItemPriority CALLED: ${itemId} -> ${priority}\n`
      )
    } catch (e) {
      console.error('Logging failed', e)
    }

    // CRITICAL FIX: Always read fresh manifest from disk to avoid memory staleness
    // The 'manifest' argument passed in might be stale if multiple operations happened quickly
    const manifestPath = join(projectPath, 'manifest.json')
    if (!existsSync(manifestPath)) {
      return {
        success: false,
        error: 'Manifest not found on disk'
      }
    }
    const diskManifestContent = readFileSync(manifestPath, 'utf-8')
    const diskManifest = JSON.parse(diskManifestContent)
    const item = diskManifest.tree[itemId]
    if (!item) {
      console.error('[FileManager] Item not found in disk manifest:', itemId)
      return {
        success: false,
        error: 'Item not found'
      }
    }

    // console.log(`[FileManager] updating priority for ${itemId} from ${item.priority} to ${priority}`)

    // Update Manifest
    item.priority = priority
    diskManifest.lastModified = new Date().toISOString()

    // Save Manifest
    writeFileSync(manifestPath, JSON.stringify(diskManifest, null, 2), 'utf-8')

    // Also update the in-memory manifest reference passed to us, just in case
    if (manifest && manifest.tree && manifest.tree[itemId]) {
      manifest.tree[itemId].priority = priority
    }

    // Verify persistence immediately
    try {
      const savedManifestContent = readFileSync(manifestPath, 'utf-8')
      const savedManifest = JSON.parse(savedManifestContent)
      const savedItem = savedManifest.tree[itemId]
      if (savedItem?.priority !== priority) {
        console.error('[FileManager] CRITICAL: Persistence FAILED. Disk validation failed.')
      } else {
        // console.log('[FileManager] Persistence VERIFIED. Disk matches memory.')
      }

      // Sync to Note JSON file if applicable
      if (item.type === 'note' && item.filePath && item.filePath.endsWith('.json')) {
        const notePath = resolveWithin(projectPath, item.filePath)
        if (existsSync(notePath)) {
          try {
            const content = readFileSync(notePath, 'utf-8')
            const noteData = JSON.parse(content)

            // Only update if different
            if (noteData.priority !== priority) {
              noteData.priority = priority
              noteData.lastModified = new Date().toISOString()
              writeFileSync(notePath, JSON.stringify(noteData, null, 2), 'utf-8')
              // console.log('[FileManager] Synced priority to note file:', itemId)
            }
          } catch (e) {
            console.error('[FileManager] Failed to sync priority to note file:', e)
          }
        }
      }
    } catch (e) {
      console.error('[FileManager] Verification failed:', e)
    }
    return {
      success: true
    }
  } catch (error) {
    console.error('[FileManager] Update priority error:', error)
    return {
      success: false,
      error: error.message
    }
  }
}

/**
 * Handle External File Changes (Watcher)
 */
export const handleExternalChange = (projectPath, manifest, eventType, absoluteFilePath) => {
  try {
    const relativePath = path.relative(projectPath, absoluteFilePath).replace(/\\/g, '/') // Force forward slashes for manifest consistency

    console.log('[FileManager] External change:', eventType, relativePath)
    if (eventType === 'unlink') {
      // Find item
      const item = findItemByPath(manifest.tree, relativePath)
      if (item) {
        // Delete from tree (skip file deletion since it's already gone)
        // We use a modified delete logic: remove from parent, remove from tree.
        deleteItem(projectPath, manifest, item.id)
        return {
          success: true
        }
      }
    } else if (eventType === 'add') {
      const fileName = path.basename(absoluteFilePath)
      if (fileName.startsWith('~$'))
        return {
          success: true,
          noop: true
        }

      // Check for duplicates more aggressively (ignore extension for existence check?)
      // Specific fix for Notes: App uses .json, Watcher sees .txt
      // If we see .txt, check if .json version exists in tree
      const ext = path.extname(absoluteFilePath).toLowerCase()
      if (ext === '.txt') {
        const jsonPath = relativePath.replace(/\.txt$/, '.json')
        const existing = findItemByPath(manifest.tree, jsonPath)
        console.log(
          `[FileManager] Checking for duplicate note: ${jsonPath} -> Found: ${!!existing}`
        )
        if (existing)
          return {
            success: true,
            noop: true
          }
      }

      // Standard check
      if (findItemByPath(manifest.tree, relativePath))
        return {
          success: true,
          noop: true
        }

      // Determine type
      let type = 'file'
      let icon = 'file'
      if (ext === '.txt') {
        type = 'note'
        icon = 'sticky-note'
      }

      // Create Item
      const name = path.basename(absoluteFilePath, ext)
      const id = `${type}-${generateId()}`
      const newItem = {
        id,
        type,
        name,
        filePath: relativePath,
        icon,
        children: []
      }
      if (type === 'note') newItem.priority = 'low'
      manifest.tree[id] = newItem

      // Add to root
      if (manifest.tree.root) {
        manifest.tree.root.children.push(id)
      }
      saveProject(projectPath, manifest)
      return {
        success: true,
        item: newItem
      }
    }
    return {
      success: true,
      noop: true
    }
  } catch (error) {
    console.error('[FileManager] Handle external change error:', error)
    return {
      success: false,
      error: error.message
    }
  }
}

// Helper: Extract plain text from Tiptap JSON
const extractTextFromTiptap = (node) => {
  if (!node) return ''
  if (typeof node === 'string') return node
  let text = ''
  if (node.text) text += node.text
  if (node.content && Array.isArray(node.content)) {
    node.content.forEach((child) => {
      text += ' ' + extractTextFromTiptap(child)
    })
  }
  return text
}

/**
 * Get stats for a list of file IDs (Word Count)
 */
export const getFileStats = async (projectPath, manifest, fileIds) => {
  console.log('[FileManager] getFileStats called')
  console.log('[FileManager] projectPath:', projectPath)
  console.log('[FileManager] fileIds:', fileIds)
  if (!fileIds || !Array.isArray(fileIds) || !manifest?.tree) {
    console.log('[FileManager] Invalid input to getFileStats')
    return []
  }
  const stats = []
  for (const id of fileIds) {
    try {
      const item = manifest.tree[id]
      console.log('[FileManager] Processing item:', id, item)
      if (!item) {
        console.log('[FileManager] Item not found in manifest tree for id:', id)
        stats.push({
          id,
          wordCount: 0
        })
        continue
      }

      // Check if it has filePath
      if (!item.filePath) {
        console.log('[FileManager] No filePath for item:', id, 'type:', item.type)
        stats.push({
          id,
          wordCount: 0
        })
        continue
      }
      const fullPath = resolveWithin(projectPath, item.filePath)
      console.log('[FileManager] fullPath:', fullPath)
      console.log('[FileManager] filePath ends with .docx?', item.filePath.endsWith('.docx'))
      console.log('[FileManager] filePath ends with .json?', item.filePath.endsWith('.json'))
      let content = ''

      // Try JSON cache first for DOCX files
      if (item.filePath.endsWith('.docx')) {
        const jsonPath = fullPath.replace('.docx', '.json')
        console.log('[FileManager] Looking for JSON cache at:', jsonPath)
        console.log('[FileManager] JSON exists?', existsSync(jsonPath))
        if (existsSync(jsonPath)) {
          try {
            const jsonContent = readFileSync(jsonPath, 'utf-8')
            const parsed = JSON.parse(jsonContent)
            content = extractTextFromTiptap(parsed)
            console.log('[FileManager] Extracted content length:', content.length)
          } catch (parseErr) {
            console.warn('[FileManager] Failed to parse JSON for', id, parseErr.message)
          }
        }
      } else if (item.filePath.endsWith('.json')) {
        // Notes or direct JSON files
        console.log('[FileManager] JSON file, checking existence at:', fullPath)
        console.log('[FileManager] JSON exists?', existsSync(fullPath))
        if (existsSync(fullPath)) {
          try {
            const jsonContent = readFileSync(fullPath, 'utf-8')
            const parsed = JSON.parse(jsonContent)
            if (typeof parsed === 'string') {
              content = parsed
            } else if (parsed.content) {
              content =
                typeof parsed.content === 'string'
                  ? parsed.content
                  : extractTextFromTiptap(parsed.content)
            } else if (parsed.type === 'doc') {
              content = extractTextFromTiptap(parsed)
            }
            console.log('[FileManager] Extracted content length:', content.length)
          } catch (parseErr) {
            console.warn('[FileManager] Failed to parse JSON for', id, parseErr.message)
          }
        }
      } else {
        console.log('[FileManager] Unknown file extension for:', item.filePath)
      }
      const wordCount = content
        .trim()
        .split(/\s+/)
        .filter((w) => w.length > 0).length
      console.log('[FileManager] Word count for', id, ':', wordCount)
      stats.push({
        id,
        wordCount
      })
    } catch (e) {
      console.warn(`[FileManager] Error for ${id}:`, e?.message || e)
      stats.push({
        id,
        wordCount: 0
      })
    }
  }
  console.log('[FileManager] Returning stats:', stats)
  return stats
}
export default {
  createProject,
  openProject,
  saveProject,
  createFile,
  createNote,
  createFolder,
  readFile,
  writeFile,
  deleteItem,
  renameItem,
  moveItem,
  updateItemPriority,
  handleExternalChange,
  getFileStats
}
