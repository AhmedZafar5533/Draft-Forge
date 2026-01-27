import React from 'react';
import { Search, Settings, Upload, Lock, ShieldCheck } from 'lucide-react';
import { useStore } from '../../store/store';

const Header = () => {
  const { isPrivacyActive, togglePrivacy } = useStore();

  return (
    <header className="absolute top-0 right-0 w-full p-4 flex justify-end items-center z-20 pointer-events-none">
      <div className="pointer-events-auto flex items-center gap-6 bg-[#F9F9F9]/80 backdrop-blur-md px-6 py-3 rounded-2xl shadow-sm border border-white/50">
        <div className="flex items-center gap-5 text-gray-400">
          <button className="hover:text-gray-900 transition-colors"><Search size={18} strokeWidth={2} /></button>
          <button className="hover:text-gray-900 transition-colors"><Settings size={18} strokeWidth={2} /></button>
          <button className="hover:text-gray-900 transition-colors"><Upload size={18} strokeWidth={2} /></button>
        </div>
        <div className="h-4 w-px bg-gray-200"></div>
        <div onClick={togglePrivacy} className="flex items-center gap-3 cursor-pointer group">
          <div className={`relative w-10 h-6 rounded-full transition-colors ${isPrivacyActive ? 'bg-stone-800' : 'bg-stone-200'}`}>
            <div className={`absolute top-1 left-1 w-4 h-4 bg-white rounded-full shadow-sm flex items-center justify-center transition-transform ${isPrivacyActive ? 'translate-x-4' : ''}`}>
              {isPrivacyActive ? <ShieldCheck size={10} className="text-green-600" /> : <Lock size={10} className="text-stone-600" />}
            </div>
          </div>
          <span className="text-xs font-semibold text-stone-500 tracking-tight group-hover:text-stone-700">Human-Only</span>
        </div>
      </div>
    </header>
  );
};

export default Header;