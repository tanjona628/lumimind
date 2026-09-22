/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{html,ts}'],
  theme: {
    extend: {
      colors: {
        ink: '#242222',
        paper: '#f5f4f0',
        mint: '#91e7b1',
        mintSoft: '#e4f8eb',
        line: '#d9d8d3',
        muted: '#777676',
      },
      boxShadow: {
        panel: '0 12px 24px rgba(36, 34, 34, 0.08)',
      },
    },
  },
  plugins: [],
}

