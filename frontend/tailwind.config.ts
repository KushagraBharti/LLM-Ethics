import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        "eth-deep": "#070b14",
        "eth-base": "#0b1121",
        "eth-surface": "#111b2e",
        "eth-card": "#162033",
        "eth-elevated": "#1c2a42",
        "eth-hover": "#223351",
        "eth-accent": "#00d4aa",
        "eth-accent-light": "#33e6c4",
        "eth-amber": "#f5a623",
        "eth-red": "#ef4444",
        "eth-green": "#22c55e",
        "eth-purple": "#8b5cf6",
        "eth-text": "#e2e8f0",
        "eth-text-secondary": "#8494a7",
        "eth-text-muted": "#4f6178",
      },
      fontFamily: {
        display: ['"Bodoni Moda"', "Georgia", "serif"],
        body: ['"Manrope"', "system-ui", "sans-serif"],
        mono: ['"JetBrains Mono"', '"Fira Code"', "monospace"],
      },
      boxShadow: {
        glow: "0 0 20px rgba(0, 212, 170, 0.2)",
        "glow-lg": "0 0 40px rgba(0, 212, 170, 0.3)",
        deep: "0 16px 48px rgba(0, 0, 0, 0.5)",
      },
    },
  },
  plugins: [],
} satisfies Config;
