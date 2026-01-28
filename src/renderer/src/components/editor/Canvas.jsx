import React, { useRef, useEffect, useCallback } from 'react';
import { EditorContent } from '@tiptap/react';
import { useStore } from '../../store/store';

const Canvas = ({ editor }) => {
  const { isTypewriterMode, isFocusMode, setWordCount, isBinderOpen, isBibleOpen } = useStore();
  const containerRef = useRef(null);
  const idleTimeoutRef = useRef(null);
  const isActivelyTypingRef = useRef(false);

  const isManualScrollRef = useRef(false);
  const typingTimeoutRef = useRef(null);
  const isProgrammaticScrollRef = useRef(false);

  // Typewriter Logic V3: Strict Center on Type, Disengage on Idle/Scroll
  const performTypewriterScroll = useCallback(() => {
    if (!editor || !containerRef.current || !isTypewriterMode) return;
    
    // 1. Strict Rule: If manual scroll happened or user selected text, DO NOT SCROLL.
    // Unless we are actively typing (handled by reset below)
    if (isManualScrollRef.current) return;
    if (!editor.isFocused) return;
    
    const { from } = editor.state.selection;
    const coords = editor.view.coordsAtPos(from);
    if (!coords) return;

    const container = containerRef.current;
    const containerRect = container.getBoundingClientRect();
    
    // Target: Strict Center (0.5)
    // We want the cursor to be exactly at 50% of the viewport height
    const targetY = containerRect.height * 0.5;
    
    // Current absolute cursor Y relative to viewport
    const cursorYInViewport = coords.top;
    const containerYInViewport = containerRect.top;
    const cursorRelativeY = cursorYInViewport - containerYInViewport;
    
    // Calculate offset needed to align cursorRelativeY to targetY
    const offset = cursorRelativeY - targetY;
    
    // Threshold: Minimal (1px) to keep it locked tight
    if (Math.abs(offset) > 1) {
      // Mark as programmatic to avoid manual scroll detection
      isProgrammaticScrollRef.current = true;
      
      // Use 'auto' behavior for instant response during typing
      // Use direct scrollTop assignment for best performance
      container.scrollTop += offset;
      
      // Fallback reset for programmatic flag in case scroll event doesn't fire (rare)
      setTimeout(() => { isProgrammaticScrollRef.current = false; }, 50);
    }
  }, [editor, isTypewriterMode]);

  // Handle User Interaction & Typing
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Interaction Listener: Detect Manual v. Programmatic Scroll
    const handleScroll = () => {
      if (isProgrammaticScrollRef.current) {
        isProgrammaticScrollRef.current = false;
        return;
      }
      // If not programmatic, it's manual interaction
      isManualScrollRef.current = true;
    };
    
    container.addEventListener('scroll', handleScroll);

    // Typing / Selection Update
    const handleUpdate = () => {
      // If typing happens, we RE-ENGAGE Typewriter Mode
      isManualScrollRef.current = false;
      
      if (isTypewriterMode) {
        // 1. Trigger Strict Centering immediately
        performTypewriterScroll();
        
        // 2. Reset Idle Timer
        if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
        
        // 3. Set Idle Timeout (10s) -> Enters "Idle State"
        // In Idle State, we simply STOP enforcing scroll (by not calling performTypewriterScroll)
        // This effectively "releases" the document to its original state/position as user requested.
        typingTimeoutRef.current = setTimeout(() => {
           // Do nothing. Just stop centering.
           // This means next time user types, it re-engages.
           // While idle, user can read/scroll freely (manual scroll flag will set if they scroll).
        }, 10000);
      }
    };

    if (editor) {
      editor.on('selectionUpdate', handleUpdate);
      editor.on('update', handleUpdate);
    }
    
    return () => {
      container.removeEventListener('scroll', handleScroll);
      if (editor) {
        editor.off('selectionUpdate', handleUpdate);
        editor.off('update', handleUpdate);
      }
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    };
  }, [editor, performTypewriterScroll, isTypewriterMode]);

  // Initial alignment
  useEffect(() => {
    if (isTypewriterMode && editor) {
      // For initial align, force a check
      performTypewriterScroll();
    }
  }, [isTypewriterMode, editor, performTypewriterScroll]);

  // Legacy function adapter if needed (though we replaced logic inline above)
  const handleTypingActivity = useCallback(() => {
    performTypewriterScroll();
  }, [performTypewriterScroll]);

  // Listen to editor updates
  useEffect(() => {
    if (!editor) return;

    const handleUpdate = () => {
      handleTypingActivity();
      
      // Update word count
      const text = editor.getText();
      const words = text.trim().split(/\s+/).filter(w => w.length > 0);
      setWordCount(words.length);
    };

    editor.on('update', handleUpdate);
    // Note: We handled selectionUpdate in the interaction effect above for simpler logic
    
    return () => {
      editor.off('update', handleUpdate);
    };
  }, [editor, handleTypingActivity, setWordCount]);

  // Initial alignment when mode enabled
  // Initial alignment when mode enabled
  useEffect(() => {
    if (isTypewriterMode && editor) {
      setTimeout(() => performTypewriterScroll('typing'), 100);
    }
  }, [isTypewriterMode, editor, performTypewriterScroll]);

  // Calculate writing area width based on sidebars and focus mode
  // Use percentage-based widths for responsive expansion
  const getMaxWidthStyle = () => {
    if (isFocusMode) return { maxWidth: '90%' }; // Widest in focus mode
    if (!isBinderOpen && !isBibleOpen) return { maxWidth: '85%' }; // Wide when both closed
    if (!isBinderOpen || !isBibleOpen) return { maxWidth: '80%' }; // Medium when one closed
    return { maxWidth: '75%' }; // When both sidebars open
  };

  return (
    <div 
      ref={containerRef}
      className={`
        flex-1 overflow-y-auto flex justify-center custom-scrollbar
        transition-all duration-300 ease-out
        ${isTypewriterMode ? 'scroll-smooth' : ''}
      `}
      style={{
        // Add extra padding for typewriter mode centering
        // 50vh ensures the cursor can always reach the exact center of the viewport
        paddingTop: isTypewriterMode ? '50vh' : '2rem',
        paddingBottom: isTypewriterMode ? '50vh' : '30vh', // Increased base padding to prevent clipping
      }}
    >
      <article 
        className={`
          w-full transition-all duration-300 ease-out
          px-4 sm:px-8 md:px-12
          ${isFocusMode ? 'focus-mode-active' : ''}
        `}
        style={getMaxWidthStyle()}
      >
        <EditorContent 
          editor={editor} 
          className={`
            outline-none
            ${isFocusMode ? 'focus-mode-editor' : ''}
          `}
        />
      </article>

      {/* Focus Mode CSS - fades non-focused paragraphs */}
      <style>{`
        .focus-mode-editor .ProseMirror > *:not(.focus-visible) {
          opacity: 0.3;
          transition: opacity 0.5s ease; /* Slower fade for smoother context shift */
          filter: blur(0.5px); /* Subtle blur for non-focused items */
        }
        .focus-mode-editor .ProseMirror > .focus-visible {
          opacity: 1;
          filter: blur(0);
          transition: opacity 0.2s ease; /* Fast highlight */
        }
        .focus-mode-editor .ProseMirror {
          caret-color: currentColor;
        }
        /* Target the paragraph/block containing the cursor */
        .focus-mode-editor .ProseMirror .is-editor-empty,
        .focus-mode-editor .ProseMirror *:has(.ProseMirror-selectednode),
        .focus-mode-editor .ProseMirror *.has-focus {
          opacity: 1 !important;
        }
      `}</style>
    </div>
  );
};

export default Canvas;