import React, { useRef, useEffect } from 'react';
import { useStore } from '../../store/store';

const Canvas = ({ editorRef }) => {
  const { setWordCount, setActiveFormats } = useStore();

  const handleInput = () => {
    if (editorRef.current) {
      const text = editorRef.current.innerText || '';
      const words = text.trim().split(/\s+/).filter(w => w.length > 0);
      setWordCount(words.length);
    }
  };

  const checkFormats = () => {
    setActiveFormats({
      bold: document.queryCommandState('bold'),
      italic: document.queryCommandState('italic'),
      underline: document.queryCommandState('underline'),
      justifyLeft: document.queryCommandState('justifyLeft'),
      justifyCenter: document.queryCommandState('justifyCenter'),
      insertUnorderedList: document.queryCommandState('insertUnorderedList'),
    });
  };

  useEffect(() => {
    document.addEventListener('selectionchange', checkFormats);
    return () => document.removeEventListener('selectionchange', checkFormats);
  }, []);

  return (
    <div className="flex-1 overflow-y-auto flex justify-center pt-8 pb-24 px-12 custom-scrollbar">
      <article className="max-w-2xl w-full">
        <h1 className="font-serif text-4xl font-medium text-gray-900 mb-12 tracking-tight outline-none" contentEditable suppressContentEditableWarning>
          Chapter 2: Static Noise
        </h1>
        
        <div 
          ref={editorRef}
          onInput={handleInput}
          className="font-serif text-xl leading-relaxed text-gray-800 space-y-6 outline-none min-h-[400px] prose prose-lg max-w-none
           [&>h1]:text-4xl [&>h1]:font-bold [&>h1]:mt-8 [&>h1]:mb-4
           [&>h2]:text-3xl [&>h2]:font-bold [&>h2]:mt-6 [&>h2]:mb-3
           [&>blockquote]:border-l-4 [&>blockquote]:border-gray-300 [&>blockquote]:pl-4 [&>blockquote]:italic
           [&_a]:text-blue-600 [&_a]:underline"
          contentEditable
          suppressContentEditableWarning
          onKeyDown={(e) => {
            if (e.key === 'Tab') {
              e.preventDefault();
              document.execCommand('insertText', false, '\t');
            }
          }}
        >
          <p>The radio sat on the kitchen table...</p>
        </div>
      </article>
    </div>
  );
};

export default Canvas;