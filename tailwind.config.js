/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    './src/renderer/index.html',
    './src/renderer/src/**/*.{js,jsx,ts,tsx}'
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'sans-serif'], // Or your preferred UI font
        serif: ['"EB Garamond"', 'serif'], // Matches your "Zen" aesthetic
      },
    },
  },
  plugins: [
    require('@tailwindcss/typography'), // This enables the 'prose' class
  ],
}