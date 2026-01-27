import { create } from 'zustand';

export const useStore = create((set) => ({
  // UI States
  isBibleOpen: true,
  isPrivacyActive: true,
  
  // Editor States
  wordCount: 4521, // Default from your mockup
  activeFormats: {}, // Bold, Italic, etc status
  isDarkMode: false, // Default to light

  
  // Actions
  toggleBible: () => set((state) => ({ isBibleOpen: !state.isBibleOpen })),
  togglePrivacy: () => set((state) => ({ isPrivacyActive: !state.isPrivacyActive })),
  setWordCount: (count) => set({ wordCount: count }),
  setActiveFormats: (formats) => set({ activeFormats: formats }),
  
}));