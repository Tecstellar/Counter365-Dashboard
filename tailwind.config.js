/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          orange: '#0A0A0A',
          hover: '#262626',
          highlight: '#404040',
          tint: '#F4F4F5',
          cream: '#FAFAFA',
          dark: '#0A0A0A',
          charcoal: '#171717',
        },
        primary: {
          DEFAULT: '#0A0A0A',
          hover: '#262626',
          light: '#F4F4F5',
        },
        surface: '#FFFFFF',
        ground: '#FAFAFA',
        page: '#F7F7F8',
        ink: '#121214',
        line: '#E4E4E7',
        muted: '#71717A',
        card: '#FFFFFF',
        divider: '#E5E5E5',
        heat: {
          0: '#FFFFFF',
          1: '#F4F4F5',
          2: '#D4D4D8',
          3: '#52525B',
          4: '#09090B',
        },
        semantic: {
          success: '#0A0A0A',
          warning: '#525252',
          danger: '#262626',
          info: '#404040',
        },
      },
      fontFamily: {
        sans: ['"Google Sans"', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'sans-serif'],
        heading: ['"Google Sans"', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'sans-serif'],
        mono: ['"Google Sans"', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'sans-serif'],
      },
      boxShadow: {
        '2xs': '0 1px 2px rgba(0, 0, 0, 0.04)',
        'xs': '0 1px 3px rgba(0, 0, 0, 0.06)',
      },
    },
  },
  plugins: [],
};
