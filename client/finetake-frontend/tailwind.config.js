/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{html,ts}'],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: '#0D1326', 2: '#161E38', 3: '#222C4D' },
        gold: { DEFAULT: '#F2A71B', dark: '#C98300', soft: '#FFF4DC' },
        paper: '#F1F3F8',
        mist: '#8A93AD',
      },
      fontFamily: {
        display: ['"Bricolage Grotesque Variable"', 'system-ui', 'sans-serif'],
        sans: ['"Instrument Sans Variable"', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
