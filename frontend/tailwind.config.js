export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        google: {
          blue: 'var(--g-blue)',
          blueHover: 'var(--g-blue-hover)',
          onBlue: 'var(--g-on-blue)',
          blueSoft: 'var(--g-blue-soft)',
          blueText: 'var(--g-blue-text)',
          surface: 'var(--g-surface)',
          canvas: 'var(--g-canvas)',
          surfaceAlt: 'var(--g-surface-alt)',
          border: 'var(--g-border)',
          text: 'var(--g-text)',
          textMuted: 'var(--g-text-muted)',
          green: 'var(--g-green)',
          greenSoft: 'var(--g-green-soft)',
          amber: 'var(--g-amber)',
          amberSoft: 'var(--g-amber-soft)',
          red: 'var(--g-red)',
          redSoft: 'var(--g-red-soft)',
        },
      },
      fontFamily: {
        sans: ['Inter', 'Roboto', 'system-ui', '-apple-system', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px 0 rgba(0, 0, 0, 0.16), 0 1px 3px 1px rgba(0, 0, 0, 0.1)',
        elevated: '0 6px 18px rgba(0, 0, 0, 0.28)',
      },
    },
  },
  plugins: [],
};
