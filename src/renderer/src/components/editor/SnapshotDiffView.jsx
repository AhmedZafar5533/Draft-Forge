import React, { useMemo, useState } from 'react';
import * as Diff from 'diff';
import { ArrowLeft, RotateCcw, Eye, FileDiff } from 'lucide-react';

const SnapshotDiffView = ({ snapshotContent, currentContent, onClose, onRestore }) => {
  const [showDiff, setShowDiff] = useState(true);

  // Helper to extract text
  const extractTextWithNewlines = (node) => {
    if (!node) return '';
    if (typeof node === 'string') return node;
    
    switch (node.type) {
        case 'text': return node.text || '';
        case 'hardBreak': return '\n';
        case 'horizontalRule': return '\n___\n';
        case 'image': return ' [IMAGE] ';
        case 'paragraph': 
        case 'heading':
        case 'bulletList':
        case 'orderedList':
        case 'listItem':
        case 'blockquote':
        case 'codeBlock':
            if (node.content) {
                const text = node.content.map(extractTextWithNewlines).join('');
                return `\n${text}\n`;
            }
            return '\n';
        default:
            if (node.content) return node.content.map(extractTextWithNewlines).join('');
            return '';
    }
  };

  const snapshotText = useMemo(() => extractTextWithNewlines(snapshotContent).trim(), [snapshotContent]);
  const currentText = useMemo(() => extractTextWithNewlines(currentContent).trim(), [currentContent]);

  const diffElements = useMemo(() => {
    // If not showing diff, just show the raw snapshot text safely
    if (!showDiff) return <span className="whitespace-pre-wrap break-words">{snapshotText}</span>;

    const d = Diff.diffWords(currentText, snapshotText); 
    // Diff(Current, Snapshot) logic:
    // To turn Current -> Snapshot:
    // part.added = We added "Old Content" (which exists in Snapshot but not Current).
    // part.removed = We removed "New Content" (which exists in Current but not Snapshot).

    return d.map((part, i) => {
        // CONTENT IN CURRENT BUT NOT ID SNAPSHOT (New Content)
        if (part.removed) {
            return (
                <span key={i} className="bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-100 px-0.5 mx-0.5 rounded border-b-2 border-green-200 dark:border-green-800" title="Added in current version">
                    {part.value}
                </span>
            );
        }
        
        // CONTENT IN SNAPSHOT BUT NOT IN CURRENT (Deleted Content)
        if (part.added) {
            return (
                <span key={i} className="bg-red-100 dark:bg-red-900/30 text-red-800 dark:text-red-100 px-0.5 mx-0.5 rounded border-b-2 border-red-200 dark:border-red-800" title="Removed in current version">
                    {part.value}
                </span>
            );
        }
        
        // COMMON CONTENT
        return <span key={i}>{part.value}</span>;
    });
  }, [snapshotText, currentText, showDiff]);

  return (
    <div className="flex-1 flex flex-col h-full bg-gray-100 dark:bg-black/90 font-sans z-30 absolute inset-0 overflow-hidden">
      {/* Header */}
      <div className="bg-white/80 dark:bg-neutral-900/80 backdrop-blur-md border-b border-gray-200 dark:border-neutral-800 px-6 py-4 flex items-center justify-between shadow-sm z-50 shrink-0">
        <div className="flex items-center gap-4">
          <button 
             onClick={onClose}
             className="p-2 -ml-2 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-full transition-colors"
          >
             <ArrowLeft size={20} className="text-gray-600 dark:text-gray-300" />
          </button>
          <div>
            <h3 className="font-bold text-gray-800 dark:text-gray-100">Snapshot Diff</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400">
               <span className="text-green-600 font-bold">Green: New</span> | <span className="text-red-500 font-bold">Red: Old</span>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
           <div className="flex bg-gray-100 dark:bg-neutral-800 p-1 rounded-lg mr-4">
              <button
                 onClick={() => setShowDiff(false)}
                 className={`px-3 py-1 text-xs font-medium rounded-md transition-all flex items-center gap-1.5
                    ${!showDiff ? 'bg-white dark:bg-neutral-700 shadow-sm text-gray-900 dark:text-gray-100' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700'}
                 `}
              >
                 <Eye size={14} />
                 Clean
              </button>
              <button
                 onClick={() => setShowDiff(true)}
                 className={`px-3 py-1 text-xs font-medium rounded-md transition-all flex items-center gap-1.5
                    ${showDiff ? 'bg-white dark:bg-neutral-700 shadow-sm text-orange-600 dark:text-orange-400' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700'}
                 `}
              >
                 <FileDiff size={14} />
                 Diff
              </button>
           </div>
           
           <button 
             onClick={onRestore}
             className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-semibold shadow-sm transition-all flex items-center gap-2"
           >
             <RotateCcw size={16} />
             Restore Version
           </button>
        </div>
      </div>

      {/* Content Paper */}
      {/* Content Paper */}
      <div className="flex-1 overflow-y-auto w-full relative">
        <div className="min-h-full flex justify-center items-start p-8 lg:p-12">
           <div className="w-full max-w-3xl bg-white dark:bg-neutral-900 shadow-xl min-h-[20vh] h-fit p-12 rounded-xl ring-1 ring-gray-900/5 dark:ring-white/10 mb-8 transition-all">
              <div className="prose dark:prose-invert max-w-none font-serif text-lg leading-relaxed whitespace-pre-wrap break-words">
                  {diffElements}
              </div>
           </div>
        </div>
      </div>
    </div>
  );
};

export default SnapshotDiffView;
