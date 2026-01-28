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
import { useStore } from '../../store/store';

const EditorPane = ({ fileId, isActive = true, onEditorReady }) => {
  const { 
    items, 
    updateItemContent, 
    fontFamily, 
    fontSize,
    isTypewriterMode,
    isFocusMode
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
    ],
    content: '',
    editorProps: {
      attributes: {
        class: 'prose prose-lg prose-stone dark:prose-invert focus:outline-none max-w-none min-h-[70vh] prose-img:rounded-xl prose-headings:font-serif',
        style: `font-family: "${fontFamily}", serif; font-size: ${fontSize}px; line-height: 1.8;`,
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
  }, [editor, fileId, items]);

  // Debounced save function
  const saveContent = useCallback((content) => {
    if (!fileId) return;
    
    // Clear pending save
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }
    
    // Debounce: save after 500ms of no typing
    saveTimeoutRef.current = setTimeout(() => {
      if (content !== lastSavedContent.current) {
        updateItemContent(fileId, content);
        lastSavedContent.current = content;
      }
    }, 500);
  }, [fileId, updateItemContent]);

  // Listen for editor updates
  useEffect(() => {
    if (!editor) return;
    
    const handleUpdate = () => {
      const content = editor.getHTML();
      saveContent(content);
    };

    editor.on('update', handleUpdate);
    return () => {
      editor.off('update', handleUpdate);
      // Clear timeout on cleanup
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }
    };
  }, [editor, saveContent]);

  // Typewriter mode scroll effect
  useEffect(() => {
    if (!editor || !isTypewriterMode || !editorContainerRef.current) return;

    const handleSelectionUpdate = () => {
      const { view } = editor;
      const { from } = view.state.selection;
      const coords = view.coordsAtPos(from);
      const container = editorContainerRef.current;
      
      if (container && coords) {
        const containerRect = container.getBoundingClientRect();
        const targetY = containerRect.height / 2;
        const currentY = coords.top - containerRect.top;
        const scrollDiff = currentY - targetY;
        
        container.scrollBy({ top: scrollDiff, behavior: 'smooth' });
      }
    };

    editor.on('selectionUpdate', handleSelectionUpdate);
    return () => editor.off('selectionUpdate', handleSelectionUpdate);
  }, [editor, isTypewriterMode]);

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
    </div>
  );
};

export default EditorPane;
