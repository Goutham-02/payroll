export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        google: {
          blue: '#1A73E8',
          blueHover: '#1557B0',
          blueSoft: '#E8F0FE',
          blueText: '#1967D2',
          surface: '#FFFFFF',
          canvas: '#F8F9FA',
          surfaceAlt: '#F1F3F4',
          border: '#DADCE0',
          text: '#202124',
          textMuted: '#5F6368',
          green: '#188038',
          greenSoft: '#E6F4EA',
          amber: '#B06000',
          amberSoft: '#FEF7E0',
          red: '#D93025',
          redSoft: '#FCE8E6',
        },
      },
      fontFamily: {
        sans: ['Inter', 'Roboto', 'system-ui', '-apple-system', 'sans-serif'],
      },
      boxShadow: {
        card: '0 1px 2px 0 rgba(60, 64, 67, 0.12), 0 1px 3px 1px rgba(60, 64, 67, 0.08)',
        elevated: '0 4px 12px rgba(60, 64, 67, 0.16)',
      },
    },
  },
  plugins: [],
};
