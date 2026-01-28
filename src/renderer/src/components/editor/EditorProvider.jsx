import React, { createContext, useContext } from 'react';
import { useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import Typography from '@tiptap/extension-typography';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import Image from '@tiptap/extension-image';
import Link from '@tiptap/extension-link';
import { TextStyle } from '@tiptap/extension-text-style';
import { FontFamily } from '@tiptap/extension-font-family';
import { useStore } from '../../store/store';

// Create Editor Context
const EditorContext = createContext(null);

// Custom hook to use editor
export const useEditorContext = () => {
  const context = useContext(EditorContext);
  if (!context) {
    throw new Error('useEditorContext must be used within EditorProvider');
  }
  return context;
};

// Editor Provider Component
export const EditorProvider = ({ children }) => {
  const { fontFamily } = useStore();

  const editor = useEditor({
    extensions: [
      StarterKit,
      Typography,
      Underline,
      Image.configure({
        inline: true,
        allowBase64: true,
      }),
      TextStyle,
      FontFamily,
      Link.configure({
        openOnClick: false,
        autolink: true,
        HTMLAttributes: {
          class: 'text-blue-600 dark:text-blue-400 underline cursor-pointer',
        },
      }),
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
      Placeholder.configure({
        placeholder: 'Start writing your story...',
      }),
    ],
    content: `
      <h1>Chapter 1: The Signal</h1>
      <p>The radio sat on the kitchen table, a heavy Bakelite box that hummed with a warmth contrasting the chill in the room. Its dial glowed amber in the dim light, casting long shadows across the worn linoleum floor.</p>
      <blockquote>"It's just noise," he whispered to the empty room.</blockquote>
      <p>But he knew better. Somewhere in that static, between the crackle and hiss, there was a pattern. A message. Something meant only for him.</p>
    `,
    editorProps: {
      attributes: {
        class: `prose prose-lg prose-stone dark:prose-invert focus:outline-none max-w-none mx-auto py-10 px-8 min-h-[500px] prose-img:rounded-xl prose-img:shadow-lg prose-headings:font-serif`,
        style: `font-family: "${fontFamily}", serif`,
      },
    },
  });

  return (
    <EditorContext.Provider value={editor}>
      {children}
    </EditorContext.Provider>
  );
};

export default EditorProvider;
