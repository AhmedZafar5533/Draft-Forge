import React from 'react';
import { CheckCircle } from 'lucide-react';
import { useStore } from '../../store/store';

const StatusBar = () => {
  const wordCount = useStore((state) => state.wordCount);

  return (
    <footer className="h-10 border-t border-gray-100 flex items-center justify-between px-8 text-xs text-gray-400 bg-[#F9F9F9]">
      <div className="font-mono tracking-wide">
        <span className="text-gray-600 font-semibold">{wordCount.toLocaleString()}</span> words
      </div>
      <div className="flex items-center gap-2">
        <span>Synced to Google Drive</span>
        <CheckCircle size={12} className="text-emerald-500" />
      </div>
    </footer>
  );
};

export default StatusBar;