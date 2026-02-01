import React, { useEffect, useRef, useCallback } from 'react';
import { FileText } from 'lucide-react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import Typography from '@tiptap/extension-typography';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import Link from '@tiptap/extension-link';
import { TextStyle } from '@tiptap/extension-text-style';
import { FontFamily } from '@tiptap/extension-font-family';
import FontSize from '../../extensions/FontSize';
import FocusContext from '../../extensions/FocusContext';
import ResizableImage from '../../extensions/ResizableImage';
import { Table } from '@tiptap/extension-table';
import { TableRow } from '@tiptap/extension-table-row';
import { TableCell } from '@tiptap/extension-table-cell';

import { TableHeader } from '@tiptap/extension-table-header';
import { useStore } from '../../store/store';
import SnapshotDiffView from './SnapshotDiffView';
import ConfirmationModal from '../ui/ConfirmationModal';

const EditorPane = ({ fileId, isActive = true, onEditorReady }) => {
  const { 
    items, 
    updateItemContent, 
    fontFamily, 
    fontSize,
    isTypewriterMode,
    isFocusMode,
    setWordCount,
    activeSnapshot,
    closeSnapshotView
  } = useStore();

  const lastSavedContent = useRef('');
  const saveTimeoutRef = useRef(null);
  const editorContainerRef = useRef(null);

  // Create editor instance
  const editor = useEditor({
    extensions: [
      StarterKit,
      Typography,
      Underline,
      ResizableImage.configure({ inline: true, allowBase64: true }),
      TextStyle,
      FontFamily,
      FontSize,
      FocusContext,
      Link.configure({
        openOnClick: false,
        autolink: true,
        HTMLAttributes: { class: 'text-blue-600 dark:text-blue-400 underline cursor-pointer' },
      }),
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Placeholder.configure({ placeholder: 'Start writing your story...' }),
      Table.configure({
        resizable: true,
      }),
      TableRow,
      TableHeader,
      TableCell,
    ],
    content: '',
    editorProps: {
      attributes: {
        class: 'prose prose-lg prose-slate dark:prose-invert focus:outline-none max-w-none min-h-[50vh] prose-img:rounded-xl prose-headings:font-medium prose-p:leading-relaxed prose-a:no-underline hover:prose-a:underline',
        style: `font-family: "${fontFamily}", sans-serif; font-size: ${fontSize}px;`,
      },
    },
  });

  // Notify parent when editor is ready
  useEffect(() => {
    if (editor && onEditorReady) {
      onEditorReady(editor);
    }
  }, [editor, onEditorReady]);

  // Update editor styles when font settings change
  useEffect(() => {
    if (editor) {
      editor.setOptions({
        editorProps: {
          attributes: {
            class: 'prose prose-lg prose-stone dark:prose-invert focus:outline-none max-w-none min-h-[70vh] prose-img:rounded-xl prose-headings:font-serif',
            style: `font-family: "${fontFamily}", serif; font-size: ${fontSize}px; line-height: 1.8;`,
          },
        },
      });
    }
  }, [editor, fontFamily, fontSize]);

  // Handle external updates (e.g. Restore)
  useEffect(() => {
     if (!editor || !fileId || !items[fileId]) return;
     // If store content is different from editor content (and it wasn't just saved by us)
     // To avoid overwriting user typing, we need a way to distinguish 'external update' vs 'local debounce'
     // Simplest way: if diff is large? Or if we check a timestamp?
     // Actually, if we just restored, the store content CHANGED drastically.
     
     const storeContent = items[fileId].content;
     if (storeContent && JSON.stringify(storeContent) !== JSON.stringify(lastSavedContent.current)) {
         // This is an external change (e.g. restore), OR a desync.
         // Risk: Overwriting user typing if store update lags? 
         // But store update only happens via `updateItemContent` which we call.
         // So if store content != lastSaved, it means SOMEONE ELSE called updateItemContent.
         // (Like the Sidebar).
         
         // Let's protect user: only update if editor is not focused? 
         // No, User expects Restore to happen NOW.
         
         // We'll trust that if store content != lastSaved (which we set on save), it's a restore.
         console.log('[Editor] External content update detected');
         editor.commands.setContent(storeContent);
         lastSavedContent.current = storeContent;
     }
  }, [items, fileId, editor]); 
  // Note: 'items' dependency might be heavy if items object is new ref every time? 
  // Zustand usually stable unless changed.
  // Better: select specific item in hook? 
  // const item = items[fileId]; -> in component body.
  
  // Load content when fileId changes - now via IPC

  // Load content when fileId changes - now via IPC
  useEffect(() => {
    if (!editor || !fileId) return;
    
    const loadContent = async () => {
      try {
        const result = await window.api.file.read(fileId);
        if (result?.success) {
          const content = result.content || '';
          // Only update if content is different (avoid cursor jump)
          if (lastSavedContent.current !== content) {
            editor.commands.setContent(content);
            lastSavedContent.current = content;
            // PREVENT INITIAL LOAD SNAPSHOT: sync the ref to loaded content length
            // We use JSON length approx or assume 0 diff if we want to be safe, 
            // but setting it to current length is best.
            lastSnapshotRef.current = { time: Date.now(), charCount: editor.getText().length };
          }
        } else {
          // Fallback to local state if IPC fails
          const item = items[fileId];
          const content = item?.content || '';
          if (lastSavedContent.current !== content) {
            editor.commands.setContent(content);
            lastSavedContent.current = content;
          }
        }
      } catch (error) {
        console.error('Failed to load file content:', error);
        // Fallback to local state
        const item = items[fileId];
        const content = item?.content || '';
        if (lastSavedContent.current !== content) {
          editor.commands.setContent(content);
          lastSavedContent.current = content;
        }
      }
    };
    
    loadContent();
  }, [editor, fileId]);

  // Debounced save function
  const saveContent = useCallback(() => {
    if (!fileId || !editor) return;
    
    // Clear pending save
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }
    
    // Debounce: save after 1000ms of no typing (increased for better perf)
    saveTimeoutRef.current = setTimeout(() => {
      const content = editor.getJSON();
      // Simple equality check might fail for objects, but that's okay, we'll save.
      // Ideally should check distinctness but JSON generation is the heavy part we moved here.
      if (content) {
        updateItemContent(fileId, content);
        lastSavedContent.current = content;
      }
    }, 1000);
  }, [fileId, editor, updateItemContent]);
  
  // Debounced Word Count
  const updateWordCount = useCallback(() => {
    if (!editor) return;
    const text = editor.getText();
    const words = text.trim().split(/\s+/).filter(w => w.length > 0).length;
    setWordCount(words);
  }, [editor, setWordCount]);
  
  // Debounce ref for word count
  const wordCountTimeoutRef = useRef(null);
  
  const debouncedUpdateWordCount = useCallback(() => {
     if (wordCountTimeoutRef.current) clearTimeout(wordCountTimeoutRef.current);
     wordCountTimeoutRef.current = setTimeout(updateWordCount, 1000);
  }, [updateWordCount]);

  const lastSnapshotRef = useRef({ time: Date.now(), charCount: 0 });
  const idleTimeoutRef = useRef(null);

  // Debounced diff save (2-3s)
  const diffSaveTimeoutRef = useRef(null);
  
  const saveDiff = useCallback((content) => {
      // Trigger incremental diff save
      window.api.snapshot.saveDiff(fileId, content).catch(e => console.error(e));
  }, [fileId]);

  const handleContentChange = useCallback((editor) => {
      if (!fileId) return;
      const content = editor.getJSON();
      const text = editor.getText();
      const charCount = text.length;
      
      // 1. Update Core Content (Debounced via saveContent existing logic)
      saveContent(); 
      debouncedUpdateWordCount();

      // 2. Incremental Diff Save (Debounce 3s)
      if (diffSaveTimeoutRef.current) clearTimeout(diffSaveTimeoutRef.current);
      diffSaveTimeoutRef.current = setTimeout(() => {
          saveDiff(content);
      }, 3000);

      // 3. Snapshot Triggers
      const now = Date.now();
      const timeSinceSnap = now - lastSnapshotRef.current.time;
      const charDiff = Math.abs(charCount - lastSnapshotRef.current.charCount);
      
      // a) Char Count Trigger (> 500 chars)
      if (charDiff > 500) {
          console.log('[Editor] Snapshot trigger: Char threshold');
          createSnapshotWrapper(content, text);
          return;
      }

      // b) Time Trigger (> 5 mins)
      if (timeSinceSnap > 300000) { // 5 mins
          console.log('[Editor] Snapshot trigger: Time threshold');
          createSnapshotWrapper(content, text);
          return;
      }
      
      // c) Idle Trigger (15s)
      if (idleTimeoutRef.current) clearTimeout(idleTimeoutRef.current);
      idleTimeoutRef.current = setTimeout(() => {
          // Re-calculate diff against CURRENT ref state (which might have updated via manual/char trigger)
          const currentText = editor.getText();
          const currentCharCount = currentText.length;
          const currentCharDiff = Math.abs(currentCharCount - lastSnapshotRef.current.charCount);
          
          if (currentCharDiff > 50) { // Only if some minimal change occurred
             console.log('[Editor] Snapshot trigger: Idle');
             createSnapshotWrapper(editor.getJSON(), currentText);
          }
      }, 15000);

  }, [fileId, saveContent, debouncedUpdateWordCount, saveDiff]);

  const isCreatingSnapshot = useRef(false);

  const createSnapshotWrapper = async (content, textContent = '') => {
      // Prevent double-saves (race condition)
      if (isCreatingSnapshot.current) return;
      
      // Skip empty docs
      const isEmpty = textContent.trim().length === 0 && (!content?.content || content.content.length === 0 || (content.content.length === 1 && !content.content[0].content));
      if (isEmpty) {
         console.log('[Editor] Skipped snapshot for empty doc');
         return;
      }

      isCreatingSnapshot.current = true;
      try {
          await window.api.snapshot.create(fileId, content, null, false); // Auto-save, isManual=false
          lastSnapshotRef.current = { time: Date.now(), charCount: JSON.stringify(content).length }; 
      } catch (e) { 
          console.error('[Editor] Snapshot creation failed:', e); 
      } finally {
          isCreatingSnapshot.current = false;
      }
  };

  // Listen for editor updates
  useEffect(() => {
    if (!editor) return;
    
    const handleUpdate = () => {
       handleContentChange(editor);
    };

    editor.on('update', handleUpdate);
    return () => {
      editor.off('update', handleUpdate);
      if (diffSaveTimeoutRef.current) clearTimeout(diffSaveTimeoutRef.current);
      if (idleTimeoutRef.current) clearTimeout(idleTimeoutRef.current);
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    };
  }, [editor, handleContentChange]);

  // Typewriter mode scroll effect
  // Typewriter mode scroll effect - Optimized with rAF
  useEffect(() => {
    if (!editor || !isTypewriterMode || !editorContainerRef.current) return;

    let rafId;

    const handleSelectionUpdate = () => {
      if (rafId) cancelAnimationFrame(rafId);
      
      rafId = requestAnimationFrame(() => {
        const { view } = editor;
        const { from } = view.state.selection;
        
        // Safety check if view is still valid
        if (!view || !view.dom) return;

        const coords = view.coordsAtPos(from);
        const container = editorContainerRef.current;
        
        if (container && coords) {
          const containerRect = container.getBoundingClientRect();
          const targetY = containerRect.height / 2;
          const currentY = coords.top - containerRect.top;
          const scrollDiff = currentY - targetY;
          
          if (Math.abs(scrollDiff) > 5) { // Threshold to prevent micro-jitters
             container.scrollBy({ top: scrollDiff, behavior: 'smooth' });
          }
        }
      });
    };

    // editor.on('selectionUpdate', handleSelectionUpdate);
    // return () => {
    //     editor.off('selectionUpdate', handleSelectionUpdate);
    //     if (rafId) cancelAnimationFrame(rafId);
    // };
  }, [editor, isTypewriterMode]);

  // Snapshot View Mode Logic
  // ... (ref checks removed)

  // State for Confirmation & Success
  const [confirmRestore, setConfirmRestore] = React.useState(false);
  const [showSuccess, setShowSuccess] = React.useState(false);

  // Snapshot View Mode
  if (activeSnapshot && activeSnapshot.content && fileId) {
      // Logic for Restore Trigger
      const requestRestore = () => {
         setConfirmRestore(true);
      };

      const handleConfirmedRestore = async () => {
         setConfirmRestore(false);
         try {
           // 1. Write to disk
           await window.api.file.write(fileId, activeSnapshot.content, { isRestore: true });
           
           // 2. Update Local Store
           updateItemContent(fileId, activeSnapshot.content);
           
           // 3. Force Editor Update
           if (editor) {
               editor.commands.setContent(activeSnapshot.content);
           }
           
           closeSnapshotView();
           setShowSuccess(true);
         } catch(e) { console.error('Restore failed:', e); }
      };

      return (
        <div className="flex-1 flex flex-col h-full bg-gray-50 dark:bg-neutral-900/50">
            <SnapshotDiffView 
               snapshotContent={activeSnapshot.content}
               currentContent={items[fileId]?.content}
               onClose={closeSnapshotView}
               onRestore={requestRestore}
            />
            {/* Confirmation Modal */}
            <ConfirmationModal 
               isOpen={confirmRestore}
               title="Restore Version"
               message="Are you sure you want to restore this version? The current document state will be saved as a backup snapshot before restoring."
               confirmText="Restore"
               onConfirm={handleConfirmedRestore}
               onCancel={() => setConfirmRestore(false)}
            />
        </div>
      );
  }

  // Render Success Modal at top level if needed (outside if block logic issue?)
  // Wait, if activeSnapshot is cleared (closeSnapshotView called), this whole block unmounts?
  // Yes. closeSnapshotView() sets activeSnapshot to null.
  // So we need to render the Success Modal OUTSIDE this block.
  // We need to move the Success Modal rendering to the main return or use a Portal.
  // Or, simply, EditorPane renders it.
  
  // Refactor: Move logic up.
  // But wait, if activeSnapshot is null, we return earlier?
  // lines 267: if (!editor) return null;
  // lines 270: if (!fileId...) return ...
  
  // The structure of EditorPane forces early returns.
  // We can place the Success Modal in the main return, but we need to ensure state persists.
  // Since 'EditorPane' stays mounted, `showSuccess` state will persist even if `activeSnapshot` becomes null.
  
  // So we just need to add the modal to the main JSX return of EditorPane.
  
  // Let's Undo this Replace Block request and do it properly in two steps:
  // 1. Add state and logic here.
  // 2. Add Modal to main return.


  // Empty State logic...
  if (!editor) return null;

  // Empty State
  if (!fileId || !items[fileId]) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-8 text-stone-300 dark:text-neutral-600 select-none">
        <FileText size={64} strokeWidth={1} className="mb-4 opacity-50" />
        <p className="text-lg font-serif italic">Open a file to start writing</p>
      </div>
    );
  }

  return (
    <div 
      ref={editorContainerRef}
      className={`
        flex-1 overflow-y-auto px-6 py-12 md:px-10
        ${isFocusMode ? 'focus-mode-active' : ''}
        ${!isActive ? 'opacity-80' : ''}
      `}
      onClick={() => editor.commands.focus()}
    >
      <div className={`max-w-[90%] mx-auto ${isFocusMode ? 'focus-mode-editor' : ''}`}>
        <EditorContent editor={editor} />
      </div>
      
      {/* Focus Mode Styles */}
      <style>{`
        .focus-mode-editor .ProseMirror > *:not(.focus-visible) {
          opacity: 0.3;
          transition: opacity 0.3s ease;
        }

        .focus-mode-editor .ProseMirror > .focus-visible {
          opacity: 1;
          transition: opacity 0.3s ease;
        }

        /* Also target nested content in blockquotes and lists */
        .focus-mode-editor .ProseMirror > blockquote:not(.focus-visible),
        .focus-mode-editor .ProseMirror > ul:not(.focus-visible),
        .focus-mode-editor .ProseMirror > ol:not(.focus-visible) {
          opacity: 0.3;
        }

        .focus-mode-editor .ProseMirror > blockquote.focus-visible,
        .focus-mode-editor .ProseMirror > ul.focus-visible,
        .focus-mode-editor .ProseMirror > ol.focus-visible {
          opacity: 1;
        }

        .focus-mode-editor .ProseMirror {
          cursor: text;
        }

        .focus-mode-editor .ProseMirror .is-editor-empty,
        .focus-mode-editor .ProseMirror *:has(.ProseMirror-selectednode),
        .focus-mode-editor .ProseMirror *.has-focus {
          opacity: 1 !important;
        }
      `}</style>
      
      {/* Success Modal */}
      <ConfirmationModal 
         isOpen={showSuccess}
         title="Snapshot Restored"
         message="The document has been successfully restored to the selected version."
         confirmText="OK"
         confirmStyle="primary" // Blue button
         showCancel={false}
         onConfirm={() => setShowSuccess(false)}
         onCancel={() => setShowSuccess(false)}
      />
    </div>
  );
};

export default EditorPane;
