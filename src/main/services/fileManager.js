/**
 * File Manager Service - Handles project and file operations
 * Manages project folders, manifest.json, and file I/O
 */
import { join, basename, dirname } from 'path';
import { 
  existsSync, 
  mkdirSync, 
  readFileSync, 
  writeFileSync, 
  unlinkSync, 
  renameSync,
  readdirSync,
  statSync,
  rmSync
} from 'fs';

// Generate unique ID
const generateId = () => Math.random().toString(36).substr(2, 9);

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
</html>`;
};

// Sanitize filename (remove invalid characters)
const sanitizeFileName = (name) => {
  return name
    .replace(/[<>:"/\\|?*]/g, '') // Remove invalid Windows filename chars
    .replace(/\s+/g, ' ')          // Collapse multiple spaces
    .trim();
};

// Get unique filename (append number if exists)
const getUniqueFilePath = (dir, baseName, extension) => {
  let fileName = `${baseName}${extension}`;
  let filePath = join(dir, fileName);
  let counter = 1;
  
  while (existsSync(filePath)) {
    fileName = `${baseName} (${counter})${extension}`;
    filePath = join(dir, fileName);
    counter++;
  }
  
  return { fileName, filePath };
};

// Default manifest structure - uses project name as root, no default folders
const createDefaultManifest = (name, projectPath) => ({
  name,
  version: '1.0',
  projectPath, // Store project path for reference
  created: new Date().toISOString(),
  lastModified: new Date().toISOString(),
  tree: {
    'root': {
      id: 'root',
      type: 'project-root', // Special type for project root (non-draggable)
      name, // Use project name as root folder name (like VS Code)
      icon: 'folder-open',
      children: [] // Start with no default folders - clean slate
    }
  }
});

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
      mkdirSync(projectPath, { recursive: true });
    }

    // Create subdirectories for files and notes
    const filesDir = join(projectPath, 'Documents');
    const notesDir = join(projectPath, 'Notes');
    
    if (!existsSync(filesDir)) mkdirSync(filesDir);
    if (!existsSync(notesDir)) mkdirSync(notesDir);

    // Create manifest.json
    const manifest = createDefaultManifest(name, projectPath);
    const manifestPath = join(projectPath, 'manifest.json');
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf-8');

    console.log('[FileManager] Project created:', projectPath);
    return { success: true, manifest, path: projectPath };
  } catch (error) {
    console.error('[FileManager] Create project error:', error);
    return { success: false, error: error.message };
  }
};

/**
 * Open an existing project
 */
export const openProject = (projectPath) => {
  try {
    const manifestPath = join(projectPath, 'manifest.json');
    
    if (!existsSync(manifestPath)) {
      return { success: false, error: 'Invalid project: manifest.json not found' };
    }

    const manifestContent = readFileSync(manifestPath, 'utf-8');
    const manifest = JSON.parse(manifestContent);

    // Update project path in manifest (in case folder was moved)
    manifest.projectPath = projectPath;
    
    // Update root folder name to match project name
    if (manifest.tree.root) {
      manifest.tree.root.name = manifest.name;
    }

    // Update last modified
    manifest.lastModified = new Date().toISOString();
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf-8');

    console.log('[FileManager] Project opened:', projectPath);
    return { success: true, manifest, path: projectPath };
  } catch (error) {
    console.error('[FileManager] Open project error:', error);
    return { success: false, error: error.message };
  }
};

/**
 * Save project manifest
 */
export const saveProject = (projectPath, manifest) => {
  try {
    const manifestPath = join(projectPath, 'manifest.json');
    manifest.lastModified = new Date().toISOString();
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf-8');
    return { success: true };
  } catch (error) {
    console.error('[FileManager] Save project error:', error);
    return { success: false, error: error.message };
  }
};

// ============================================
// FILE OPERATIONS
// ============================================

/**
 * Create a new file with human-readable name (.html - opens in Word correctly)
 */
export const createFile = (projectPath, manifest, parentId, name) => {
  try {
    const fileId = `file-${generateId()}`;
    const sanitizedName = sanitizeFileName(name);
    const filesDir = join(projectPath, 'Documents');
    
    // Ensure Documents folder exists
    if (!existsSync(filesDir)) {
      mkdirSync(filesDir, { recursive: true });
    }
    
    // Get unique filename (.html is readable by Word)
    const { fileName, filePath } = getUniqueFilePath(filesDir, sanitizedName, '.html');

    // Create empty HTML file with proper structure
    const initialContent = createHtmlDocument('', name);
    writeFileSync(filePath, initialContent, 'utf-8');

    // Update manifest
    const newItem = {
      id: fileId,
      type: 'file',
      name,
      filePath: `Documents/${fileName}`,
      icon: 'file',
      children: []
    };

    manifest.tree[fileId] = newItem;
    
    // Add to parent's children
    if (manifest.tree[parentId]) {
      if (!manifest.tree[parentId].children) {
        manifest.tree[parentId].children = [];
      }
      manifest.tree[parentId].children.push(fileId);
    }

    // Save manifest
    saveProject(projectPath, manifest);

    console.log('[FileManager] File created:', fileName);
    return { success: true, item: newItem, id: fileId };
  } catch (error) {
    console.error('[FileManager] Create file error:', error);
    return { success: false, error: error.message };
  }
};

/**
 * Create a new note with human-readable name (.txt)
 */
export const createNote = (projectPath, manifest, parentId, name, priority = 'low') => {
  try {
    const noteId = `note-${generateId()}`;
    const sanitizedName = sanitizeFileName(name);
    const notesDir = join(projectPath, 'Notes');
    
    // Get unique filename
    const { fileName, filePath } = getUniqueFilePath(notesDir, sanitizedName, '.txt');

    // Create empty note file
    writeFileSync(filePath, '', 'utf-8');

    // Update manifest
    const newItem = {
      id: noteId,
      type: 'note',
      name,
      filePath: `Notes/${fileName}`,
      icon: 'sticky-note',
      priority
    };

    manifest.tree[noteId] = newItem;
    
    // Add to parent's children
    if (manifest.tree[parentId]) {
      if (!manifest.tree[parentId].children) {
        manifest.tree[parentId].children = [];
      }
      manifest.tree[parentId].children.push(noteId);
    }

    // Save manifest
    saveProject(projectPath, manifest);

    console.log('[FileManager] Note created:', fileName);
    return { success: true, item: newItem, id: noteId };
  } catch (error) {
    console.error('[FileManager] Create note error:', error);
    return { success: false, error: error.message };
  }
};

/**
 * Create a new folder
 */
export const createFolder = (projectPath, manifest, parentId, name) => {
  try {
    const folderId = `folder-${generateId()}`;

    // Update manifest
    const newItem = {
      id: folderId,
      type: 'folder',
      name,
      icon: 'folder',
      children: []
    };

    manifest.tree[folderId] = newItem;
    
    // Add to parent's children
    if (manifest.tree[parentId]) {
      if (!manifest.tree[parentId].children) {
        manifest.tree[parentId].children = [];
      }
      manifest.tree[parentId].children.push(folderId);
    }

    // Save manifest
    saveProject(projectPath, manifest);

    console.log('[FileManager] Folder created:', folderId);
    return { success: true, item: newItem, id: folderId };
  } catch (error) {
    console.error('[FileManager] Create folder error:', error);
    return { success: false, error: error.message };
  }
};

/**
 * Read file content - extracts body from HTML files
 */
export const readFile = (projectPath, item) => {
  try {
    if (!item.filePath) {
      return { success: false, error: 'No file path for this item' };
    }

    const fullPath = join(projectPath, item.filePath);
    
    if (!existsSync(fullPath)) {
      return { success: true, content: '' };
    }

    let content = readFileSync(fullPath, 'utf-8');
    
    // For HTML files, extract just the body content
    if (item.filePath.endsWith('.html') && content.includes('<body>')) {
      const bodyMatch = content.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
      if (bodyMatch) {
        content = bodyMatch[1].trim();
      }
    }
    
    return { success: true, content };
  } catch (error) {
    console.error('[FileManager] Read file error:', error);
    return { success: false, error: error.message };
  }
};

/**
 * Write file content - wraps in HTML for Word compatibility
 */
export const writeFile = (projectPath, item, content) => {
  try {
    if (!item.filePath) {
      return { success: false, error: 'No file path for this item' };
    }

    const fullPath = join(projectPath, item.filePath);
    
    // For .html files, wrap content in proper HTML document
    let fileContent = content;
    if (item.filePath.endsWith('.html') && !content.includes('<!DOCTYPE html>')) {
      fileContent = createHtmlDocument(content, item.name);
    }
    
    writeFileSync(fullPath, fileContent, 'utf-8');
    
    return { success: true };
  } catch (error) {
    console.error('[FileManager] Write file error:', error);
    return { success: false, error: error.message };
  }
};

/**
 * Delete an item (file, note, or folder)
 */
export const deleteItem = (projectPath, manifest, itemId) => {
  try {
    const item = manifest.tree[itemId];
    if (!item) {
      return { success: false, error: 'Item not found' };
    }

    // Delete actual file if exists
    if (item.filePath) {
      const fullPath = join(projectPath, item.filePath);
      if (existsSync(fullPath)) {
        unlinkSync(fullPath);
      }
    }

    // Recursively delete children
    if (item.children) {
      item.children.forEach(childId => {
        deleteItem(projectPath, manifest, childId);
      });
    }

    // Remove from parent's children
    Object.values(manifest.tree).forEach(treeItem => {
      if (treeItem.children && treeItem.children.includes(itemId)) {
        treeItem.children = treeItem.children.filter(id => id !== itemId);
      }
    });

    // Remove from tree
    delete manifest.tree[itemId];

    // Save manifest
    saveProject(projectPath, manifest);

    console.log('[FileManager] Item deleted:', itemId);
    return { success: true };
  } catch (error) {
    console.error('[FileManager] Delete item error:', error);
    return { success: false, error: error.message };
  }
};

/**
 * Rename an item (also renames file on disk)
 */
export const renameItem = (projectPath, manifest, itemId, newName) => {
  try {
    const item = manifest.tree[itemId];
    if (!item) {
      return { success: false, error: 'Item not found' };
    }

    const oldName = item.name;
    item.name = newName;
    
    // If it's a file or note, rename the actual file on disk
    if (item.filePath) {
      const oldPath = join(projectPath, item.filePath);
      const dir = dirname(oldPath);
      const extension = item.type === 'note' ? '.txt' : '.html';
      const sanitizedName = sanitizeFileName(newName);
      
      const { fileName, filePath: newPath } = getUniqueFilePath(dir, sanitizedName, extension);
      
      if (existsSync(oldPath)) {
        renameSync(oldPath, newPath);
        // Update manifest with new file path
        const relativeDir = item.filePath.split('/')[0]; // 'Documents' or 'Notes'
        item.filePath = `${relativeDir}/${fileName}`;
      }
    }
    
    // Save manifest
    saveProject(projectPath, manifest);

    console.log('[FileManager] Item renamed:', oldName, '->', newName);
    return { success: true };
  } catch (error) {
    console.error('[FileManager] Rename item error:', error);
    return { success: false, error: error.message };
  }
};

/**
 * Move an item to a new parent
 */
export const moveItem = (projectPath, manifest, itemId, newParentId, newIndex) => {
  try {
    const item = manifest.tree[itemId];
    const newParent = manifest.tree[newParentId];
    
    if (!item || !newParent) {
      return { success: false, error: 'Item or parent not found' };
    }

    // Remove from old parent
    Object.values(manifest.tree).forEach(treeItem => {
      if (treeItem.children && treeItem.children.includes(itemId)) {
        treeItem.children = treeItem.children.filter(id => id !== itemId);
      }
    });

    // Add to new parent
    if (!newParent.children) {
      newParent.children = [];
    }
    
    if (typeof newIndex === 'number' && newIndex >= 0) {
      newParent.children.splice(newIndex, 0, itemId);
    } else {
      newParent.children.push(itemId);
    }

    // Save manifest
    saveProject(projectPath, manifest);

    console.log('[FileManager] Item moved:', itemId, '->', newParentId);
    return { success: true };
  } catch (error) {
    console.error('[FileManager] Move item error:', error);
    return { success: false, error: error.message };
  }
};

/**
 * Update item priority (for notes)
 */
export const updateItemPriority = (projectPath, manifest, itemId, priority) => {
  try {
    const item = manifest.tree[itemId];
    if (!item) {
      return { success: false, error: 'Item not found' };
    }

    item.priority = priority;
    
    // Save manifest
    saveProject(projectPath, manifest);

    console.log('[FileManager] Item priority updated:', itemId, '->', priority);
    return { success: true };
  } catch (error) {
    console.error('[FileManager] Update priority error:', error);
    return { success: false, error: error.message };
  }
};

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
  updateItemPriority
};
