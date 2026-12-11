/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{js,ts,jsx,tsx,mdx}", "./app/globals.css"],
  theme: {
    extend: {
      colors: {
        ink: "#202b30",
        muted: "#788487",
        green: {
          DEFAULT: "#2e7461",
          dark: "#235d4f"
        }
      },
      fontFamily: {
        sans: ["Avenir Next", "Avenir", "system-ui", "sans-serif"],
        display: ["Avenir Next", "Avenir", "system-ui", "sans-serif"]
      }
    }
  },
  plugins: []
};
