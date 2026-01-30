import React, { useState, useCallback, useRef, useEffect } from 'react';
import { ChevronRight, ChevronDown, MoreHorizontal, FileText, PanelRightClose, X, Trash2, StickyNote } from 'lucide-react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import { useStore } from '../../store/store';
import SearchableDropdown from '../ui/SearchableDropdown';

// Mini editor component for a single note - Optimized Selector
const NoteEditor = React.memo(({ noteId }) => {
  const content = useStore(useCallback(state => state.items[noteId]?.content || '', [noteId]));
  const updateItemContent = useStore(state => state.updateItemContent);
  
  const saveTimeoutRef = useRef(null);
  const lastSavedContent = useRef('');
  
  const editor = useEditor({
    extensions: [
      StarterKit,
      Placeholder.configure({ placeholder: 'Write your note...' }),
    ],
    content: content,
    editable: true,
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: 'prose prose-sm prose-stone dark:prose-invert focus:outline-none min-h-[60px] max-h-[200px] overflow-y-auto text-sm cursor-text',
      },
    },
  });
  
  // Load content when note changes
  useEffect(() => {
    if (!editor) return;
    if (lastSavedContent.current !== content && editor.getHTML() !== content) {
      editor.commands.setContent(content);
      lastSavedContent.current = content;
    }
  }, [editor, content]);
  
  // Save on edit with debounce
  useEffect(() => {
    if (!editor) return;
    
    const handleUpdate = () => {
      const content = editor.getHTML();
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
      
      saveTimeoutRef.current = setTimeout(() => {
        if (content !== lastSavedContent.current) {
          updateItemContent(noteId, content);
          lastSavedContent.current = content;
        }
      }, 500);
    };
    
    editor.on('update', handleUpdate);
    return () => {
      editor.off('update', handleUpdate);
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    };
  }, [editor, noteId, updateItemContent]);
  

  
  return <EditorContent editor={editor} />;
});

// Priority Definitions
// Priority Definitions
const PRIORITIES = {
  low: { label: 'Low', color: 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300 border-green-200 dark:border-green-800' },
  medium: { label: 'Medium', color: 'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800' },
  high: { label: 'High', color: 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800' },
  critical: { label: 'Critical', color: 'bg-purple-100 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800' },
};

// Note card component - Optimized Selector
const NoteCard = React.memo(({ noteId }) => {
  const note = useStore(useCallback(state => state.items[noteId], [noteId]));
  const closeNote = useStore(state => state.closeNote);
  const deleteItem = useStore(state => state.deleteItem);
  const updateItemPriority = useStore(state => state.updateItemPriority);
  
  const [isExpanded, setIsExpanded] = useState(true);
  
  if (!note) return null;

  const priority = note.priority || 'low';
  const priorityStyle = PRIORITIES[priority];
  
  return (
    <div className={`rounded-lg border mb-3 ${priorityStyle.color} bg-opacity-50 dark:bg-opacity-20`}>
      {/* Header */}
      <div className={`flex items-center justify-between px-3 py-2 border-b rounded-t-lg ${priorityStyle.color} bg-opacity-30 dark:bg-opacity-30`}>
        <div className="flex items-center gap-2">
          <button 
            onClick={() => setIsExpanded(!isExpanded)}
            className={`cursor-pointer hover:opacity-75`}
          >
            {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </button>
          <StickyNote size={14} />
          <span className="text-sm font-medium truncate max-w-[120px]">
            {note.name}
          </span>
        </div>
        
        <div className="flex items-center gap-2">
          {/* Priority Selector */}
          <SearchableDropdown
            value={priority}
            options={Object.entries(PRIORITIES).map(([key, config]) => ({ value: key, label: config.label }))}
            onChange={(val) => updateItemPriority(noteId, val)}
            width="w-24"
            renderValue={(opt) => (
              <span className={`px-1.5 py-0.5 rounded text-xs font-medium ${PRIORITIES[opt.value]?.color.split(' ')[0]} ${PRIORITIES[opt.value]?.color.split(' ')[1]}`}>
                {opt.label}
              </span>
            )}
            placeholder="Priority"
          />

          <div className="flex items-center gap-1">
          <button 
            onClick={() => deleteItem(noteId)}
            className="cursor-pointer p-1 text-stone-400 dark:text-neutral-500 hover:text-red-500 dark:hover:text-red-400 transition-colors"
            title="Delete Note"
          >
            <Trash2 size={12} />
          </button>
          <button 
            onClick={() => closeNote(noteId)}
            className="cursor-pointer p-1 text-stone-400 dark:text-neutral-500 hover:text-stone-600 dark:hover:text-neutral-300 transition-colors"
            title="Close Note"
          >
            <X size={12} />
          </button>
        </div>
      </div>
      
      </div>
      
      {/* Editor */}
      {isExpanded && (
        <div className="p-3 bg-white/50 dark:bg-black/10 rounded-b-lg">
          <NoteEditor noteId={noteId} />
        </div>
      )}
    </div>
  );
});


const StoryBible = () => {
  const { 
    isBibleOpen, toggleBible, bibleWidth, setBibleWidth, windowWidth, isSplitView,
    openNotes, items, activeTabId, updateItemPriority
  } = useStore();
  
  const isCompactView = windowWidth < 900;
  const isOverlayMode = isCompactView || isSplitView;
  const [isResizing, setIsResizing] = useState(false);
  const sidebarRef = useRef(null);

  const startResizing = useCallback((e) => {
    e.preventDefault();
    setIsResizing(true);
  }, []);

  const stopResizing = useCallback(() => {
    setIsResizing(false);
  }, []);

  const resize = useCallback((e) => {
    if (isResizing && sidebarRef.current) {
      const containerRight = window.innerWidth;
      const newWidth = containerRight - e.clientX;
      if (newWidth >= 200 && newWidth <= 500) {
        setBibleWidth(newWidth);
      }
    }
  }, [isResizing, setBibleWidth]);

  React.useEffect(() => {
    if (isResizing) {
      window.addEventListener('mousemove', resize);
      window.addEventListener('mouseup', stopResizing);
    }
    return () => {
      window.removeEventListener('mousemove', resize);
      window.removeEventListener('mouseup', stopResizing);
    };
  }, [isResizing, resize, stopResizing]);

  // Get active file name for header
  const activeFile = items[activeTabId];

  // Sort notes by priority
  const PRIORITY_ORDER = { critical: 0, high: 1, medium: 2, low: 3 };
  const sortedNotes = [...(openNotes || [])].sort((aId, bId) => {
    const a = items[aId];
    const b = items[bId];
    if (!a || !b) return 0;
    
    const pA = PRIORITIES[a.priority]?.order ?? PRIORITY_ORDER[a.priority] ?? 3;
    const pB = PRIORITIES[b.priority]?.order ?? PRIORITY_ORDER[b.priority] ?? 3;
    
    return pA - pB;
  });

  // Compact/mobile/split overlay styles
  const overlayStyles = isOverlayMode ? {
    position: 'fixed',
    right: 0,
    top: 0,
    height: '100vh',
    zIndex: 40,
  } : {};

  return (
    <>
      {/* Toggle Button (Visible when closed) */}
      {!isBibleOpen && (
        <button 
          onClick={toggleBible}
          className={`
            ${isCompactView ? 'fixed' : 'absolute'} right-0 top-1/2 -translate-y-1/2 z-50 
            bg-white dark:bg-[#1C1C1C] border border-[var(--color-notion-border)] dark:border-[var(--color-notion-dark-border)]
            p-2.5 rounded-l-md shadow-sm 
            text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 
            hover:pl-3.5 transition-all duration-200
          `}
          aria-label="Open Story Bible"
        >
          <FileText size={18} />
        </button>
      )}

      {/* Sidebar */}
      <aside
        ref={sidebarRef}
        style={{ 
          width: isBibleOpen ? (isCompactView ? 280 : bibleWidth) : 0,
          ...overlayStyles
        }}
        className={`
          flex-shrink-0 flex flex-col relative
          border-l border-stone-200/60 dark:border-neutral-700/60 
          bg-stone-50 dark:bg-neutral-900 
          pt-8 px-4
          shadow-[inset_6px_0px_15px_-8px_rgba(0,0,0,0.03)] dark:shadow-[inset_6px_0px_15px_-8px_rgba(0,0,0,0.2)]
          transition-all duration-300 ease-out
          ${!isBibleOpen ? 'opacity-0 overflow-hidden px-0' : ''}
          ${isCompactView ? 'shadow-2xl' : ''}
        `}
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-4 px-1">
          <div className="flex items-center gap-2">
             <FileText size={14} className="text-gray-400" />
             <h2 className="text-[12px] font-semibold text-[var(--color-notion-text-dim)] uppercase tracking-wide">Story Bible</h2>
          </div>
          <button onClick={toggleBible} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors p-1 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-[3px]">
            <PanelRightClose size={16} />
          </button>
        </div>

        {/* Active File Context */}
        {activeFile && (
          <div className="mb-4 text-[12px] text-gray-500 dark:text-gray-400 px-1">
             Context: <span className="font-medium text-gray-800 dark:text-gray-200">{activeFile.name}</span>
          </div>
        )}

        {/* Scene Notes Section */}
        <div className="flex-1 overflow-y-auto custom-scrollbar">
          {openNotes.length === 0 ? (
            <div className="p-8 flex flex-col items-center justify-center text-center opacity-40">
              <StickyNote size={32} className="mb-2" />
              <div className="text-sm">No notes connected</div>
            </div>
          ) : (
            sortedNotes.map(noteId => (
              <NoteCard key={noteId} noteId={noteId} />
            ))
          )}
        </div>

        {/* Resize Handle (desktop only, not in compact view) */}
        {!isCompactView && (
          <div
            onMouseDown={startResizing}
            className={`
              absolute top-0 left-0 w-1 h-full cursor-col-resize
              hover:bg-blue-500/50 transition-colors
              ${isResizing ? 'bg-blue-500' : 'bg-transparent'}
            `}
          />
        )}
      </aside>
    </>
  );
};

export default StoryBible;