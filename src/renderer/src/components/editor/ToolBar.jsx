import React, { useState } from 'react';
import { 
  Bold, Italic, Underline, Strikethrough, Highlighter, 
  AlignLeft, AlignCenter, AlignRight, AlignJustify,
  List, ListOrdered, Quote, Code, Link, Image, Minus,
  Undo, Redo, Heading1, Heading2, Heading3, Type, ChevronDown
} from 'lucide-react';
import { useStore } from '../../store/store';
import LinkModal from '../ui/LinkModal';

// Sub-components for buttons (kept local for simplicity)
const ToolbarButton = ({ icon: Icon, command, value, tooltip, isActive, onClick }) => (
  <button 
    onClick={onClick || (() => document.execCommand(command, false, value))}
    onMouseDown={(e) => e.preventDefault()} // Critical: Prevents focus loss
    className={`p-2 rounded-lg transition-all duration-150 relative group ${isActive ? 'bg-gray-900 text-white' : 'text-gray-500 hover:bg-gray-100 hover:text-gray-700'}`}
    title={tooltip}
  >
    <Icon size={16} strokeWidth={2} />
  </button>
);

const Toolbar = ({ editorRef }) => {
  const activeFormats = useStore((state) => state.activeFormats);
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [savedSelection, setSavedSelection] = useState(null);

  const insertImage = () => {
    const url = prompt('Enter image URL:');
    if (url) { document.execCommand('insertImage', false, url); editorRef.current?.focus(); }
  };

  const handleLinkClick = () => {
    const selection = window.getSelection();
    if (selection.rangeCount > 0) {
      setSavedSelection(selection.getRangeAt(0).cloneRange());
      setShowLinkModal(true);
    }
  };

  const submitLink = (url, text) => {
    if (savedSelection) {
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(savedSelection);
      if (text && !selection.toString()) {
        document.execCommand('insertHTML', false, `<a href="${url}" target="_blank" class="text-blue-600 underline">${text}</a>`);
      } else {
        document.execCommand('createLink', false, url);
      }
    }
    setShowLinkModal(false);
    setSavedSelection(null);
  };

  return (
    <>
      <div className="sticky top-0 z-10 bg-[#F9F9F9]/95 backdrop-blur-sm border-b border-gray-100 px-8 py-3 mt-16">
        <div className="max-w-4xl mx-auto">
          <div className="flex items-center gap-1 flex-wrap">
            <ToolbarButton icon={Undo} command="undo" tooltip="Undo" />
            <ToolbarButton icon={Redo} command="redo" tooltip="Redo" />
            <div className="w-px h-6 bg-gray-200 mx-1" />
            
            <button onMouseDown={(e) => e.preventDefault()} onClick={() => document.execCommand('formatBlock', false, 'p')} className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-gray-600 hover:bg-gray-100">
               <Type size={14} /><span className="font-medium">Normal</span><ChevronDown size={12} />
            </button>
            <div className="w-px h-6 bg-gray-200 mx-1" />

            <ToolbarButton icon={Heading1} command="formatBlock" value="h1" tooltip="Heading 1" />
            <ToolbarButton icon={Heading2} command="formatBlock" value="h2" tooltip="Heading 2" />
            <div className="w-px h-6 bg-gray-200 mx-1" />

            <ToolbarButton icon={Bold} command="bold" isActive={activeFormats.bold} tooltip="Bold" />
            <ToolbarButton icon={Italic} command="italic" isActive={activeFormats.italic} tooltip="Italic" />
            <ToolbarButton icon={Underline} command="underline" isActive={activeFormats.underline} tooltip="Underline" />
            <ToolbarButton icon={Highlighter} command="hiliteColor" value="#fef08a" tooltip="Highlight" />
            <div className="w-px h-6 bg-gray-200 mx-1" />

            <ToolbarButton icon={AlignLeft} command="justifyLeft" isActive={activeFormats.justifyLeft} tooltip="Left" />
            <ToolbarButton icon={AlignCenter} command="justifyCenter" isActive={activeFormats.justifyCenter} tooltip="Center" />
            <div className="w-px h-6 bg-gray-200 mx-1" />

            <ToolbarButton icon={List} command="insertUnorderedList" isActive={activeFormats.insertUnorderedList} tooltip="Bullet List" />
            <ToolbarButton icon={Quote} command="formatBlock" value="blockquote" tooltip="Quote" />
            <ToolbarButton icon={Minus} command="insertHorizontalRule" tooltip="Divider" />
            <div className="w-px h-6 bg-gray-200 mx-1" />

            <ToolbarButton icon={Link} onClick={handleLinkClick} tooltip="Link" />
            <ToolbarButton icon={Image} onClick={insertImage} tooltip="Image" />
          </div>
        </div>
      </div>
      <LinkModal isOpen={showLinkModal} onClose={() => setShowLinkModal(false)} onSubmit={submitLink} />
    </>
  );
};

export default Toolbar;