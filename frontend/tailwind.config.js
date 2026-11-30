/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{html,ts}'],
  theme: {
    extend: {
      colors: {
        ink: '#1E1E1E',
        paper: '#F6F8F7',
        mint: '#AFECC8',
        mintSoft: 'rgba(175, 236, 200, 0.35)',
        mintHover: '#9FE3BE',
        line: 'rgba(30, 30, 30, 0.09)',
        lineStrong: 'rgba(30, 30, 30, 0.16)',
        muted: 'rgba(30, 30, 30, 0.55)',
        faint: 'rgba(30, 30, 30, 0.38)',
        surface: '#FFFFFF',
        surface2: 'rgba(30, 30, 30, 0.035)',
        surface3: 'rgba(30, 30, 30, 0.06)',
      },
      boxShadow: {
        panel: '0 4px 12px -2px rgba(30, 30, 30, 0.08), 0 2px 6px -2px rgba(30, 30, 30, 0.05)',
        sm2: '0 1px 2px rgba(30, 30, 30, 0.04), 0 1px 1px rgba(30, 30, 30, 0.03)',
        lg2: '0 18px 40px -12px rgba(30, 30, 30, 0.18)',
      },
      borderRadius: {
        card: '14px',
        cardSm: '10px',
        cardXs: '8px',
      },
      fontFamily: {
        sans: ['Poppins', 'sans-serif'],
        mono: [
          'SFMono-Regular',
          'Menlo',
          'Monaco',
          'Consolas',
          'Liberation Mono',
          'monospace',
        ],
      },
      fontSize: {
        'role-hero': ['3rem', { lineHeight: '1.2', fontWeight: '600' }],
        'role-h1': ['2rem', { lineHeight: '1.2', fontWeight: '600' }],
        'role-h2': ['1.5rem', { lineHeight: '1.3', fontWeight: '600' }],
        'role-h3': ['1.25rem', { lineHeight: '1.3', fontWeight: '600' }],
        'role-h4': ['1.125rem', { lineHeight: '1.4', fontWeight: '500' }],
        'role-body': ['1rem', { lineHeight: '1.6', fontWeight: '400' }],
        'role-body-sm': ['0.875rem', { lineHeight: '1.5', fontWeight: '400' }],
        'role-caption': ['0.75rem', { lineHeight: '1.4', fontWeight: '400' }],
      },
    },
  },
  plugins: [],
}