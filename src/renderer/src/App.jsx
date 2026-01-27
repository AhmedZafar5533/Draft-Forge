import React from 'react';
import { useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import Typography from '@tiptap/extension-typography';
import Underline from '@tiptap/extension-underline';
import TextAlign from '@tiptap/extension-text-align';
import Image from '@tiptap/extension-image';
import Link from '@tiptap/extension-link';
import {TextStyle} from '@tiptap/extension-text-style'; // <--- New
import {FontFamily} from '@tiptap/extension-font-family'; // <--- New

import Binder from './components/layout/Binder';
import StoryBible from './components/layout/StoryBible';
import Header from './components/layout/Header';
import StatusBar from './components/layout/StatusBar';
import Toolbar from './components/editor/Toolbar';
import Canvas from './components/editor/Canvas';

const App = () => {
  const editor = useEditor({
    extensions: [
      StarterKit, 
      Typography,
      Underline,
      Image,
      TextStyle, 
      FontFamily, // Enables font switching
      Link.configure({
        openOnClick: false, 
        autolink: true,
      }),
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
      Placeholder.configure({
        placeholder: 'Type / to see commands...',
      }),
    ],
    content: `
      <h1>Chapter 1: The Signal</h1>
      <p>The radio sat on the kitchen table, a heavy Bakelite box that hummed with a warmth contrasting the chill in the room.</p>
      <blockquote>"It's just noise," he whispered to the empty room.</blockquote>
    `,
    editorProps: {
      attributes: {
        // Added 'prose-blockquote:not-italic' and specific styling for images
        class: 'prose prose-lg prose-stone focus:outline-none max-w-none mx-auto py-10 px-8 min-h-[500px] prose-img:rounded-xl prose-img:shadow-lg',
      },
    },
  });

  return (
    <div className="flex h-screen w-full bg-[#FAFAFA] text-gray-800 font-sans overflow-hidden">
      <Binder />
      <main className="flex-1 flex flex-col gap-y-5 relative min-w-0 bg-white shadow-xl shadow-gray-200/50 z-10  border border-gray-100 overflow-hidden">
        <Header />
        
        {/* Editor Area */}
        <div className="flex-1 flex flex-col overflow-hidden relative">
             <Toolbar editor={editor} />
             <div className="flex-1 overflow-y-auto custom-scrollbar bg-white">
                <Canvas editor={editor} />
             </div>
        </div>
        
        <StatusBar />
      </main>
      <StoryBible />
    </div>
  );
};

export default App;