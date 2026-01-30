import chokidar from 'chokidar';
import { join, basename, extname } from 'path';
import { webContents } from 'electron'; 
// Note: We can't easily import 'mainWindow' directly if it's not exported. 
// We'll rely on sending to all windows or passing the window/sender provided in setup.

let watcher = null;

export const startWatcher = (projectPath, onUpdate) => {
  if (watcher) {
    watcher.close();
  }

  console.log('[Watcher] Starting at:', projectPath);

  // Watch Documents and Notes folders
  const watchPaths = [
    join(projectPath, 'Documents'),
    join(projectPath, 'Notes')
  ];

  watcher = chokidar.watch(watchPaths, {
    ignored: /(^|[\/\\])\../, // ignore dotfiles
    persistent: true,
    ignoreInitial: true, // Don't trigger on existing files at startup
    depth: 1 // Only watch immediate children (since we have flat structure on disk mostly)
  });

  watcher
    .on('add', path => {
        // Debounce or process
        console.log(`[Watcher] File added: ${path}`);
        handleFileChange('add', path, projectPath, onUpdate);
    })
    .on('unlink', path => {
        console.log(`[Watcher] File removed: ${path}`);
        handleFileChange('unlink', path, projectPath, onUpdate);
    });
};

export const stopWatcher = () => {
  if (watcher) {
    watcher.close();
    watcher = null;
    console.log('[Watcher] Stopped');
  }
};

const handleFileChange = (event, filePath, projectPath, onUpdate) => {
    // Filter relevant files
    const fileName = basename(filePath);
    if (fileName.startsWith('~$')) return;

    const ext = extname(filePath).toLowerCase();

    if (ext === '.docx' || ext === '.txt') {
        onUpdate({ type: event, filePath, projectPath });
    }
    
    // What if they delete the JSON note? 
    // Users probably won't touch the JSON files in Notes/ but might touch .txt
    // Let's stick to user-facing files for now.
    
    // Also support deleting standard files
};

export default {
    startWatcher,
    stopWatcher
};
