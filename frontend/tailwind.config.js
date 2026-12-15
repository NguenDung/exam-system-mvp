/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Be Vietnam Pro"', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      colors: {
        cmc: {
          50: '#F0F8FF',
          100: '#DFF0FF',
          200: '#B9E0FF',
          300: '#7CC9FF',
          400: '#36B3FF',
          500: '#009FE3', // CMC Signature Tech Cyan-Blue
          600: '#0072CE', // CMC Digital Blue
          700: '#0055B8', // CMC Official Corporate Royal Blue
          800: '#004291',
          900: '#002B5C', // CMC University Deep Navy
          950: '#001A3A',
        },
      },
    },
  },
  plugins: [],
}
