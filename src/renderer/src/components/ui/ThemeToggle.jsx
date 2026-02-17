import React from 'react'
import { Palette } from 'lucide-react'
import { useStore } from '../../store/store'

const ThemeToggle = () => {
  const openThemeModal = useStore((s) => s.openThemeModal)

  return (
    <button
      onClick={openThemeModal}
      className="p-2 rounded-lg cursor-pointer text-gray-600 dark:text-neutral-400 hover:text-gray-900 dark:hover:text-gray-100 hover:bg-gray-100 dark:hover:bg-neutral-700 transition-all duration-150"
      title="Change Theme"
    >
      <Palette size={18} strokeWidth={1.8} />
    </button>
  )
}

export default ThemeToggle
