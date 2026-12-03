/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        ktn: {
          crimson: "#CB3D30",
          crimsonDark: "#991B1B",
          crimsonDeep: "#7F1D1D",
          amber: "#D97706",
          amberSoft: "#FFFBEB",
          paper: "#FDFBF7",
          canvas: "#FAF8F5",
          ink: "#1F2937",
          muted: "#52525B",
        },
      },
      fontFamily: {
        sans: ['"Be Vietnam Pro"', '"Segoe UI"', "system-ui", "sans-serif"],
        hanzi: ['"Noto Serif SC"', '"Kaiti SC"', '"STKaiti"', '"KaiTi"', "serif"],
      },
    },
  },
  plugins: [],
};
