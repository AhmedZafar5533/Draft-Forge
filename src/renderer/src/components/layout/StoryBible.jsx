import React from 'react';
import { ChevronRight, MoreHorizontal, FileText } from 'lucide-react';
import { useStore } from '../../store/store';

const StoryBible = () => {
  const { isBibleOpen, toggleBible } = useStore();

  return (
    <>
      <aside 
        className={`
          transition-all duration-300 ease-in-out 
          border-l border-stone-200/60 
          bg-stone-50 
          pt-8 px-6 flex flex-col 
          shadow-[inset_6px_0px_15px_-8px_rgba(0,0,0,0.03)] 
          ${isBibleOpen ? 'w-80' : 'w-0 opacity-0 overflow-hidden'}
        `}
      >
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <h2 className="text-xs font-bold tracking-widest text-stone-400 uppercase">Story Bible</h2>
          <button onClick={toggleBible} className="text-stone-400 hover:text-stone-600 transition-colors">
            <ChevronRight size={16} />
          </button>
        </div>

        {/* Character Card */}
        <div className="bg-white p-5 rounded-xl shadow-sm border border-stone-100 mb-6 hover:shadow-md transition-shadow duration-200">
            <div className="flex items-start justify-between mb-3">
                <div className="w-12 h-12 rounded-full bg-stone-100 flex items-center justify-center text-xl font-serif text-stone-600">
                    E
                </div>
                <button className="text-stone-300 hover:text-stone-500">
                    <MoreHorizontal size={16} />
                </button>
            </div>
            <h3 className="font-serif text-lg font-medium text-stone-800">Elias Thorne</h3>
            <p className="text-xs text-stone-400 uppercase tracking-wider font-semibold mb-3">Protagonist • Age 42</p>
            <p className="text-sm text-stone-600 leading-relaxed">
                A former audio engineer obsessed with signal processing. Reclusive, anxious, but possesses a brilliant mind for patterns.
            </p>
            <div className="mt-4 flex gap-2">
                <span className="px-2.5 py-1 bg-stone-100 text-stone-500 text-[10px] font-medium rounded-md border border-stone-200/50">Intelligent</span>
                <span className="px-2.5 py-1 bg-stone-100 text-stone-500 text-[10px] font-medium rounded-md border border-stone-200/50">Paranoid</span>
            </div>
        </div>

        {/* Scene Notes */}
        <div>
           <h3 className="text-xs font-bold tracking-widest text-stone-400 uppercase mb-3">Scene Notes</h3>
           <div className="p-4 bg-yellow-50/50 rounded-lg border border-yellow-100/50">
             <div className="text-sm text-stone-600 italic leading-relaxed font-serif">
                "Need to emphasize the contrast between the warmth of the radio and the coldness of the apartment."
             </div>
           </div>
        </div>
      </aside>

      {/* Toggle Button (Visible when closed) */}
      {!isBibleOpen && (
        <button 
            onClick={toggleBible}
            className="absolute right-0 top-1/2 -translate-y-1/2 bg-white border border-stone-200 p-2.5 rounded-l-xl shadow-sm text-stone-400 hover:text-stone-600 hover:pl-3.5 transition-all z-10"
        >
            <FileText size={18} />
        </button>
      )}
    </>
  );
};

export default StoryBible;