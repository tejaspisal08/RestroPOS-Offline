/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: '#E85D26', dark: '#C44A18', soft: '#FDE7DC' },
      },
    },
  },
  plugins: [],
}
