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
  renameSync,
  readdirSync,
  statSync,
  rmSync,
  appendFileSync
} from 'fs'
import { jsonToDocx, docxToHtml } from './docxService.js'
import snapshotManager from './snapshotManager.js'
import { webContents } from 'electron'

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

// Create proper HTML document structure (Word can open HTML files)
const createHtmlDocument = (bodyContent, title = 'Document') => {
  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8">
  <title>${title}</title>
  <style>
    body {
      font-family: 'Times New Roman', serif;
      font-size: 12pt;
      line-height: 1.5;
      margin: 1in;
    }
    p { margin: 0 0 1em 0; }
    h1 { font-size: 24pt; font-weight: bold; margin: 0 0 12pt 0; }
    h2 { font-size: 18pt; font-weight: bold; margin: 0 0 10pt 0; }
    h3 { font-size: 14pt; font-weight: bold; margin: 0 0 8pt 0; }
  </style>
</head>
<body>
${bodyContent}
</body>
</html>`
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

  return { fileName, filePath }
}

// Default manifest structure - uses project name as root, no default folders
const createDefaultManifest = (name, projectPath) => ({
  name,
  version: '1.0',
  projectPath, // Store project path for reference
  created: new Date().toISOString(),
  lastModified: new Date().toISOString(),
  tree: {
    root: {
      id: 'root',
      type: 'project-root', // Special type for project root (non-draggable)
      name, // Use project name as root folder name (like VS Code)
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
    // Create project directory
    if (!existsSync(projectPath)) {
      mkdirSync(projectPath, { recursive: true })
    }

    // Create subdirectories for files and notes
    const filesDir = join(projectPath, 'Documents')
    const notesDir = join(projectPath, 'Notes')

    if (!existsSync(filesDir)) mkdirSync(filesDir)
    if (!existsSync(notesDir)) mkdirSync(notesDir)

    // Create manifest.json
    const manifest = createDefaultManifest(name, projectPath)
    const manifestPath = join(projectPath, 'manifest.json')
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf-8')

    console.log('[FileManager] Project created:', projectPath)
    return { success: true, manifest, path: projectPath }
  } catch (error) {
    console.error('[FileManager] Create project error:', error)
    return { success: false, error: error.message }
  }
}

/**
 * Open an existing project
 */
export const openProject = (projectPath) => {
  try {
    const manifestPath = join(projectPath, 'manifest.json')

    if (!existsSync(manifestPath)) {
      return { success: false, error: 'Invalid project: manifest.json not found' }
    }

    const manifestContent = readFileSync(manifestPath, 'utf-8')
    const manifest = JSON.parse(manifestContent)

    // Update project path in manifest (in case folder was moved)
    manifest.projectPath = projectPath

    // Update root folder name to match project name
    if (manifest.tree.root) {
      manifest.tree.root.name = manifest.name
      // Ensure root has children array
      if (!manifest.tree.root.children) manifest.tree.root.children = []
    }

    // HYDRATION STEP: Sync Manifest with Note Files (Source of Truth)
    let manifestDirty = false
    const notesDir = join(projectPath, 'Notes')

    if (existsSync(notesDir)) {
      Object.values(manifest.tree).forEach(item => {
        if (item.type === 'note' && item.filePath && item.filePath.endsWith('.json')) {
           try {
             const fullPath = join(projectPath, item.filePath)
             if (existsSync(fullPath)) {
               const content = readFileSync(fullPath, 'utf-8')
               try {
                 const noteData = JSON.parse(content)
                 // Sync Priority
                 if (noteData.priority && noteData.priority !== item.priority) {
                   console.log(`[FileManager] Syncing priority for ${item.name}: ${item.priority} -> ${noteData.priority}`)
                   item.priority = noteData.priority
                   manifestDirty = true
                 }
                 // Sync Name (optional, but good for consistency)
                 if (noteData.name && noteData.name !== item.name) {
                    // item.name = noteData.name 
                    // Don't auto-renaming manifest names based on file content for now as it might be confusing
                 }
               } catch (e) {
                 console.warn(`[FileManager] Failed to parse note JSON for hydration: ${item.filePath}`, e)
               }
             }
           } catch (e) {
             console.warn(`[FileManager] Error reading note file during hydration: ${item.filePath}`, e)
           }
        }
      })
    }

    // Update last modified
    manifest.lastModified = new Date().toISOString()
    
    // Save valid manifest back to disk if we made corrections
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf-8')

    console.log('[FileManager] Project opened:', projectPath)
    return { success: true, manifest, path: projectPath }
  } catch (error) {
    console.error('[FileManager] Open project error:', error)
    return { success: false, error: error.message }
  }
}

/**
 * Save project manifest
 */
export const saveProject = (projectPath, manifest) => {
  try {
    const manifestPath = join(projectPath, 'manifest.json')
    manifest.lastModified = new Date().toISOString()
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf-8')
    return { success: true }
  } catch (error) {
    console.error('[FileManager] Save project error:', error)
    return { success: false, error: error.message }
  }
}

// ============================================
// FILE OPERATIONS
// ============================================

/**
 * Create a new file with human-readable name (.html - opens in Word correctly)
 */
export const createFile = async (projectPath, manifest, parentId, name) => {
  try {
    const fileId = `file-${generateId()}`
    const sanitizedName = sanitizeFileName(name)

    const filesDir = join(projectPath, 'Documents')
    if (!existsSync(filesDir)) mkdirSync(filesDir, { recursive: true })

    // Use Human-Readable Name (Immutable from this point on)
    const { fileName, filePath } = getUniqueFilePath(filesDir, sanitizedName, '.docx')

    // JSON Cache Name matches DOCX Name
    const jsonName = fileName.replace('.docx', '.json')
    const jsonPath = join(filesDir, jsonName)

    // Initial Content (Empty Paragraph)
    const initialJson = {
      type: 'doc',
      content: [{ type: 'paragraph' }]
    }

    // 1. Write Canonical (DOCX)
    const docxBuffer = await jsonToDocx(initialJson)
    writeFileSync(filePath, docxBuffer)

    // 2. Write Cache (JSON) - Write LAST to ensure timestamp is newer
    writeFileSync(jsonPath, JSON.stringify(initialJson), 'utf-8')

    // Update manifest
    const newItem = {
      id: fileId,
      type: 'file',
      name, // User-facing name
      filePath: `Documents/${fileName}`, // Point to Canonical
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

    console.log('[FileManager] File created (DOCX):', fileName)
    return { success: true, item: newItem, id: fileId }
  } catch (error) {
    console.error('[FileManager] Create file error:', error)
    return { success: false, error: error.message }
  }
}

/**
 * Create a new note with human-readable name (.txt)
 */
export const createNote = (projectPath, manifest, parentId, name, priority = 'low') => {
  try {
    const noteId = `note-${generateId()}`
    const sanitizedName = sanitizeFileName(name)

    const notesDir = join(projectPath, 'Notes')
    if (!existsSync(notesDir)) mkdirSync(notesDir, { recursive: true })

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

    console.log('[FileManager] Note created:', fileName)
    return { success: true, item: newItem, id: noteId }
  } catch (error) {
    console.error('[FileManager] Create note error:', error)
    return { success: false, error: error.message }
  }
}

/**
 * Create a new folder
 */
export const createFolder = (projectPath, manifest, parentId, name, icon = 'folder') => {
  try {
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

    console.log('[FileManager] Folder created:', name, 'Icon:', icon)
    return { success: true, item: newItem, id: folderId }
  } catch (error) {
    console.error('[FileManager] Create folder error:', error)
    return { success: false, error: error.message }
  }
}

/**
 * Read file content - extracts body from HTML files
 */
export const readFile = async (projectPath, item) => {
  try {
    if (!item.filePath) return { success: false, error: 'No file path' }
    const fullPath = join(projectPath, item.filePath)

    // 1. Legacy Support (.html or .json)
    if (item.filePath.endsWith('.html') || item.filePath.endsWith('.json')) {
      // Fallback to simpler sync read logic (or inline here)
      if (!existsSync(fullPath)) return { success: true, content: '' }
      const content = readFileSync(fullPath, 'utf-8')
      if (item.filePath.endsWith('.json')) {
        try {
          const parsed = JSON.parse(content)
          // Handle both 'content' (Notes) and 'body' (Legacy) fields
          return { success: true, content: parsed.content || parsed.body || '' }
        } catch (e) {
          return { success: false, error: 'Invalid JSON' }
        }
      }
      if (item.filePath.endsWith('.html')) {
        const match = content.match(/<body[^>]*>([\s\S]*?)<\/body>/i)
        return { success: true, content: match ? match[1].trim() : content }
      }
    }

    // 2. DOCX Canonical Logic
    if (item.filePath.endsWith('.docx')) {
      const jsonPath = fullPath.replace('.docx', '.json')

      const docxExists = existsSync(fullPath)
      const jsonExists = existsSync(jsonPath)

      if (!docxExists && !jsonExists) return { success: true, content: '' } // New/Empty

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
          return { success: true, content: parsed }
        } catch (e) {
          console.warn('Invalid JSON cache, falling back to DOCX')
          useCache = false
        }
      }

      // Fallback: Parse DOCX
      if (docxExists) {
        try {
          const buffer = readFileSync(fullPath)
          const html = await docxToHtml(buffer)
          return { success: true, content: html } // Tiptap hydrates HTML
        } catch (e) {
          console.error('Failed to parse DOCX:', e)
          return { success: false, error: 'Failed to open DOCX file' }
        }
      }
    }

    // Default catch-all
    return { success: true, content: '' }
  } catch (error) {
    console.error('[FileManager] Read file error:', error)
    return { success: false, error: error.message }
  }
}

/**
 * Write file content
 * Now treats DOCX as canonical if applicable, but writes via JSON cache.
 */
export const writeFile = async (projectPath, item, content, options = {}) => {
  try {
    if (!item.filePath) {
      return { success: false, error: 'Item has no file path' }
    }
    const fullPath = join(projectPath, item.filePath)
    const { isRestore } = options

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
          const newContent = typeof content === 'string' ? content : JSON.stringify(content)
          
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

      writeFileSync(fullPath, contentToWrite, 'utf-8')
      return { success: true }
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
          return { success: false, error: 'Invalid content format' }
        }
      } else {
        jsonObject = content
        jsonString = JSON.stringify(content)
      }

      // --- SNAPSHOT CHECK REMOVED ---
      // We rely on the frontend/renderer to explicitly call createSnapshot() based on its own
      // logic (char count, time elapsed, idle).
      // Auto-triggering here on every save causes duplicate snapshots because "Save File" is frequent.

      // Save Canonical (DOCX) - Write FIRST
      try {
        const buffer = await jsonToDocx(jsonObject)
        writeFileSync(fullPath, buffer)
      } catch (docxError) {
        console.error('DOCX Generation failed:', docxError)
      }

      // Save Cache (JSON) - Write LAST to ensure timestamp is newer
      writeFileSync(jsonPath, jsonString, 'utf-8')

      return { success: true }
    }
  } catch (error) {
    console.error('[FileManager] Write file error:', error)
    return { success: false, error: error.message }
  }
}

/**
 * Delete an item (file, note, or folder)
 */
export const deleteItem = (projectPath, manifest, itemId) => {
  try {
    const item = manifest.tree[itemId]
    if (!item) {
      return { success: false, error: 'Item not found' }
    }

    // Delete actual file if exists
    if (item.filePath) {
      const fullPath = join(projectPath, item.filePath)
      console.log('[FileManager] Deleting item path:', fullPath)

      // 1. Delete Main File
      if (existsSync(fullPath)) {
        try {
          unlinkSync(fullPath)
          console.log('[FileManager] Deleted main file')
        } catch (e) {
          console.error('[FileManager] Failed to delete main file:', e)
        }
      } else {
        console.log('[FileManager] Main file not found on disk, skipping unlink')
      }

      const ext = path.extname(fullPath).toLowerCase()
      console.log('[FileManager] Item extension:', ext)

      // 2. Delete JSON Cache (for DOCX)
      if (ext === '.docx') {
        const jsonPath = fullPath.slice(0, -5) + '.json'
        console.log('[FileManager] Attempting to delete JSON cache:', jsonPath)

        if (existsSync(jsonPath)) {
          try {
            unlinkSync(jsonPath)
            console.log('[FileManager] Deleted JSON cache')
          } catch (e) {
            console.error('[FileManager] Failed to delete JSON cache:', e)
          }
        } else {
          console.log('[FileManager] JSON cache file not found:', jsonPath)
        }
      }



      // 4. Delete Version History (Snapshots)
      try {
        snapshotManager.deleteSnapshots(projectPath, itemId)
      } catch (e) {
        console.error('[FileManager] Failed to delete snapshots:', e)
      }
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

    console.log('[FileManager] Item deleted:', itemId)
    return { success: true }
  } catch (error) {
    console.error('[FileManager] Delete item error:', error)
    return { success: false, error: error.message }
  }
}

/**
 * Rename an item (also renames file on disk)
 */
export const renameItem = (projectPath, manifest, itemId, newName) => {
  try {
    const item = manifest.tree[itemId]
    if (!item) {
      return { success: false, error: 'Item not found' }
    }

    const oldName = item.name
    // ONLY update metadata name. Never touch disk files.
    item.name = newName

    // Save manifest
    saveProject(projectPath, manifest)

    console.log('[FileManager] Item renamed (Metadata only):', oldName, '->', newName)
    return { success: true }
  } catch (error) {
    console.error('[FileManager] Rename item error:', error)
    return { success: false, error: error.message }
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
      return { success: false, error: 'Item or parent not found' }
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

    console.log('[FileManager] Item moved:', itemId, '->', newParentId)
    return { success: true }
  } catch (error) {
    console.error('[FileManager] Move item error:', error)
    return { success: false, error: error.message }
  }
}

/**
 * Update item priority (for notes)
 */
export const updateItemPriority = (projectPath, manifest, itemId, priority) => {
  try {
    try {
      appendFileSync(join(projectPath, 'debug_log.txt'), `[${new Date().toISOString()}] updateItemPriority CALLED: ${itemId} -> ${priority}\n`)
    } catch (e) {
      console.error('Logging failed', e)
    }

    // CRITICAL FIX: Always read fresh manifest from disk to avoid memory staleness
    // The 'manifest' argument passed in might be stale if multiple operations happened quickly
    const manifestPath = join(projectPath, 'manifest.json')
    if (!existsSync(manifestPath)) {
        return { success: false, error: 'Manifest not found on disk' }
    }

    const diskManifestContent = readFileSync(manifestPath, 'utf-8')
    const diskManifest = JSON.parse(diskManifestContent)
    
    const item = diskManifest.tree[itemId]
    if (!item) {
      console.error('[FileManager] Item not found in disk manifest:', itemId)
      return { success: false, error: 'Item not found' }
    }

    console.log(`[FileManager] updating priority for ${itemId} from ${item.priority} to ${priority}`)
    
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
        console.log('[FileManager] Persistence VERIFIED. Disk matches memory.')
      }

      // Sync to Note JSON file if applicable
      if (item.type === 'note' && item.filePath && item.filePath.endsWith('.json')) {
          const notePath = join(projectPath, item.filePath)
          if (existsSync(notePath)) {
              try {
                  const content = readFileSync(notePath, 'utf-8')
                  const noteData = JSON.parse(content)
                  
                  // Only update if different
                  if (noteData.priority !== priority) {
                      noteData.priority = priority
                      noteData.lastModified = new Date().toISOString()
                      writeFileSync(notePath, JSON.stringify(noteData, null, 2), 'utf-8')
                      console.log('[FileManager] Synced priority to note file:', itemId)
                  }
              } catch (e) {
                  console.error('[FileManager] Failed to sync priority to note file:', e)
              }
          }
      }
    } catch (e) {
      console.error('[FileManager] Verification failed:', e)
    }

    return { success: true }
  } catch (error) {
    console.error('[FileManager] Update priority error:', error)
    return { success: false, error: error.message }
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
        return { success: true }
      }
    } else if (eventType === 'add') {
      const fileName = path.basename(absoluteFilePath)
      if (fileName.startsWith('~$')) return { success: true, noop: true }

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
        if (existing) return { success: true, noop: true }
      }

      // Standard check
      if (findItemByPath(manifest.tree, relativePath)) return { success: true, noop: true }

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
      return { success: true, item: newItem }
    }

    return { success: true, noop: true }
  } catch (error) {
    console.error('[FileManager] Handle external change error:', error)
    return { success: false, error: error.message }
  }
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
  handleExternalChange
}
