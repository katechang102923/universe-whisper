import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}"
  ],
  theme: {
    extend: {
      colors: {
        midnight: "#0a1028",
        nebula: "#6d4df2",
        moon: "#f7f1df",
        lavender: "#cbb8ff",
        aurora: "#8ef0dd",
        gold: "#d8bd70"
      },
      boxShadow: {
        glow: "0 14px 36px rgba(3, 5, 16, 0.38)"
      }
    }
  },
  plugins: []
};

export default config;
