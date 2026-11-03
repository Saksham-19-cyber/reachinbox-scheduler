import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#EEF8EF",
          100: "#D9F0DC",
          500: "#4CA85A",
          600: "#3E9A4C",
          700: "#337F3F",
        },
        ink: {
          900: "#111111",
          700: "#3F3F46",
          500: "#71717A",
          400: "#A1A1AA",
          200: "#E4E4E7",
          100: "#F4F4F5",
          50: "#FAFAFA",
        },
      },
      fontFamily: { sans: ["var(--font-inter)", "system-ui", "sans-serif"] },
    },
  },
  plugins: [],
};

export default config;
