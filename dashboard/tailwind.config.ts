import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        bg: "var(--bg)",
        surface: "var(--surface)",
        "surface-muted": "var(--surface-muted)",
        border: "var(--border)",
        "border-strong": "var(--border-strong)",
        fg: "var(--fg)",
        "fg-muted": "var(--fg-muted)",
        accent: "var(--accent)",
        "accent-hover": "var(--accent-hover)",
        "accent-fg": "var(--accent-fg)",
        "accent-soft": "var(--accent-soft)",
        "accent-soft-fg": "var(--accent-soft-fg)",
        ready: "var(--ready)",
        "ready-soft": "var(--ready-soft)",
        "ready-soft-fg": "var(--ready-soft-fg)",
        building: "var(--building)",
        "building-soft": "var(--building-soft)",
        "building-soft-fg": "var(--building-soft-fg)",
        failed: "var(--failed)",
        "failed-soft": "var(--failed-soft)",
        "failed-soft-fg": "var(--failed-soft-fg)",
        queued: "var(--queued)",
        "queued-soft": "var(--queued-soft)",
        "queued-soft-fg": "var(--queued-soft-fg)",
      },
      fontFamily: {
        sans: ["var(--font-inter)", "Inter", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["var(--font-jetbrains-mono)", "JetBrains Mono", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      borderRadius: {
        sm: "4px",
        DEFAULT: "8px",
        md: "8px",
        lg: "8px",
      },
    },
  },
  plugins: [],
};

export default config;
