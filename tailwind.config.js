
/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        comarco: {
          blue: '#174A7E',
          red: '#C62828',
          gray: '#737B86',
          light: '#F4F6F8',
          dark: '#17212F',
        },
      },
    },
  },
  plugins: [],
}
