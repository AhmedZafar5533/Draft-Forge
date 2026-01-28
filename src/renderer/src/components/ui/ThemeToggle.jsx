import React, { useEffect, useState } from 'react';
import { Sun, Moon } from 'lucide-react';
import { useStore } from '../../store/store';

const ThemeToggle = () => {
  const { theme, setTheme } = useStore();
  const [isDark, setIsDark] = useState(false);

  // Determine effective theme (accounting for system preference)
  useEffect(() => {
    const checkDark = () => {
      if (theme === 'system') {
        return window.matchMedia('(prefers-color-scheme: dark)').matches;
      }
      return theme === 'dark';
    };

    setIsDark(checkDark());

    if (theme === 'system') {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      const handler = () => setIsDark(mediaQuery.matches);
      mediaQuery.addEventListener('change', handler);
      return () => mediaQuery.removeEventListener('change', handler);
    }
  }, [theme]);

  const toggleTheme = () => {
    // Simple toggle between light and dark
    setTheme(isDark ? 'light' : 'dark');
  };

  return (
    <button
      onClick={toggleTheme}
      className="p-2 rounded-lg cursor-pointer text-gray-600 dark:text-neutral-400 hover:text-gray-900 dark:hover:text-gray-100 hover:bg-gray-100 dark:hover:bg-neutral-700 transition-all duration-150"
      title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
    >
      {isDark ? <Sun size={18} strokeWidth={1.8} /> : <Moon size={18} strokeWidth={1.8} />}
    </button>
  );
};

export default ThemeToggle;
