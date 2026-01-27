import React from 'react';
import { Users, MapPin, ChevronDown } from 'lucide-react';

const Binder = () => {
  return (
    <aside className="w-64 flex-shrink-0 flex flex-col border-r border-gray-200/40 bg-[#F9F9F9]/50 backdrop-blur-sm pt-8 pb-4 px-6 select-none">
      <h2 className="text-xs font-bold tracking-widest text-gray-400 uppercase mb-8 ml-2">The Binder</h2>
      <div className="space-y-6 flex-1 overflow-y-auto custom-scrollbar">
        <div className="space-y-1">
          <div className="flex items-center group cursor-pointer py-1 text-gray-500 hover:text-gray-900 transition-colors">
            <Users size={14} className="mr-3 opacity-60" />
            <span className="text-sm font-medium">Characters</span>
          </div>
          <div className="flex items-center group cursor-pointer py-1 text-gray-500 hover:text-gray-900 transition-colors">
            <MapPin size={14} className="mr-3 opacity-60" />
            <span className="text-sm font-medium">Locations</span>
          </div>
        </div>
        <div>
          <div className="flex items-center text-gray-400 mb-2 ml-1">
            <ChevronDown size={12} className="mr-2" />
            <span className="text-xs font-semibold uppercase tracking-wider">Manuscript</span>
          </div>
          <ul className="space-y-1 ml-2 border-l border-gray-200 pl-4">
            <li className="py-2 text-sm text-gray-500 hover:text-gray-900 cursor-pointer">Chapter 1: The Arrival</li>
            <li className="relative group cursor-pointer">
              <div className="absolute -left-[17px] top-1/2 -translate-y-1/2 w-0.5 h-4 bg-gray-800 rounded-full"></div>
              <div className="py-2 text-sm font-semibold text-gray-900">Chapter 2: Static Noise</div>
            </li>
            <li className="py-2 text-sm text-gray-400 hover:text-gray-900 cursor-pointer">Chapter 3: (Untitled)</li>
          </ul>
        </div>
      </div>
      <div className="mt-auto pt-4 flex items-center gap-3 text-gray-400 cursor-pointer hover:text-gray-800">
        <div className="w-6 h-6 rounded-full bg-gray-200"></div>
        <span className="text-xs font-medium">Author Profile</span>
      </div>
    </aside>
  );
};

export default Binder;