/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Text and buttons: 4.5:1 or more on white (DEFAULT 4.84, dark 6.49). The lighter
        // #E85D26 of the logo is only 3.5:1 with white text, so it stays out of text.
        brand: { DEFAULT: '#C44A18', dark: '#A33D13', soft: '#FDE7DC' },
      },
    },
  },
  plugins: [],
}
