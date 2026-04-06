"use client";

import React, { createContext, useContext, useState, useEffect } from "react";

export interface ThemePreview {
  bg: string;
  text: string;
  primary: string;
  secondary: string;
  accent: string;
}

export interface Theme {
  name: string;
  label: string;
  preview: ThemePreview;
  cssVars: Record<string, string>;
}

export const themes: Theme[] = [
  {
    name: "light",
    label: "Light (Default)",
    preview: {
      bg: "#ffffff",
      text: "#111827",
      primary: "#3b82f6",
      secondary: "#8b5cf6",
      accent: "#10b981",
    },
    cssVars: {
      "--bg-primary": "255 255 255",
      "--bg-secondary": "249 250 251",
      "--text-primary": "17 24 39",
      "--text-secondary": "107 114 128",
      "--color-primary": "59 130 246",
      "--color-secondary": "139 92 246",
      "--color-accent": "16 185 129",
    },
  },
  {
    name: "dark",
    label: "Dark",
    preview: {
      bg: "#111827",
      text: "#f9fafb",
      primary: "#60a5fa",
      secondary: "#a78bfa",
      accent: "#34d399",
    },
    cssVars: {
      "--bg-primary": "17 24 39",
      "--bg-secondary": "31 41 55",
      "--text-primary": "249 250 251",
      "--text-secondary": "156 163 175",
      "--color-primary": "96 165 250",
      "--color-secondary": "167 139 250",
      "--color-accent": "52 211 153",
    },
  },
  {
    name: "ocean",
    label: "Ocean Blue",
    preview: {
      bg: "#0c4a6e",
      text: "#f0f9ff",
      primary: "#38bdf8",
      secondary: "#0ea5e9",
      accent: "#06b6d4",
    },
    cssVars: {
      "--bg-primary": "12 74 110",
      "--bg-secondary": "7 89 133",
      "--text-primary": "240 249 255",
      "--text-secondary": "186 230 253",
      "--color-primary": "56 189 248",
      "--color-secondary": "14 165 233",
      "--color-accent": "6 182 212",
    },
  },
  {
    name: "forest",
    label: "Forest Green",
    preview: {
      bg: "#14532d",
      text: "#f0fdf4",
      primary: "#22c55e",
      secondary: "#16a34a",
      accent: "#84cc16",
    },
    cssVars: {
      "--bg-primary": "20 83 45",
      "--bg-secondary": "21 128 61",
      "--text-primary": "240 253 244",
      "--text-secondary": "187 247 208",
      "--color-primary": "34 197 94",
      "--color-secondary": "22 163 74",
      "--color-accent": "132 204 22",
    },
  },
  {
    name: "sunset",
    label: "Sunset",
    preview: {
      bg: "#7c2d12",
      text: "#fff7ed",
      primary: "#f97316",
      secondary: "#ea580c",
      accent: "#fb923c",
    },
    cssVars: {
      "--bg-primary": "124 45 18",
      "--bg-secondary": "154 52 18",
      "--text-primary": "255 247 237",
      "--text-secondary": "254 215 170",
      "--color-primary": "249 115 22",
      "--color-secondary": "234 88 12",
      "--color-accent": "251 146 60",
    },
  },
  {
    name: "purple",
    label: "Royal Purple",
    preview: {
      bg: "#581c87",
      text: "#faf5ff",
      primary: "#a855f7",
      secondary: "#9333ea",
      accent: "#c084fc",
    },
    cssVars: {
      "--bg-primary": "88 28 135",
      "--bg-secondary": "107 33 168",
      "--text-primary": "250 245 255",
      "--text-secondary": "233 213 255",
      "--color-primary": "168 85 247",
      "--color-secondary": "147 51 234",
      "--color-accent": "192 132 252",
    },
  },
  {
    name: "rose",
    label: "Rose Garden",
    preview: {
      bg: "#881337",
      text: "#fff1f2",
      primary: "#fb7185",
      secondary: "#f43f5e",
      accent: "#fda4af",
    },
    cssVars: {
      "--bg-primary": "136 19 55",
      "--bg-secondary": "159 18 57",
      "--text-primary": "255 241 242",
      "--text-secondary": "254 205 211",
      "--color-primary": "251 113 133",
      "--color-secondary": "244 63 94",
      "--color-accent": "253 164 175",
    },
  },
  {
    name: "slate",
    label: "Slate Gray",
    preview: {
      bg: "#1e293b",
      text: "#f1f5f9",
      primary: "#64748b",
      secondary: "#475569",
      accent: "#94a3b8",
    },
    cssVars: {
      "--bg-primary": "30 41 59",
      "--bg-secondary": "51 65 85",
      "--text-primary": "241 245 249",
      "--text-secondary": "203 213 225",
      "--color-primary": "100 116 139",
      "--color-secondary": "71 85 105",
      "--color-accent": "148 163 184",
    },
  },
];

interface ThemeContextType {
  theme: string;
  setTheme: (theme: string) => void;
  themes: Theme[];
}

const ThemeContext = createContext<ThemeContextType>({
  theme: "light",
  setTheme: () => {},
  themes,
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("app-theme") || "light";
    }
    return "light";
  });

  useEffect(() => {
    // Apply theme on mount and when it changes
    applyTheme(theme);
  }, [theme]);

  const setTheme = (newTheme: string) => {
    setThemeState(newTheme);
    localStorage.setItem("app-theme", newTheme);
  };

  const applyTheme = (themeName: string) => {
    const themeConfig = themes.find((t) => t.name === themeName);
    if (!themeConfig) return;

    const root = document.documentElement;
    
    // Apply CSS variables
    Object.entries(themeConfig.cssVars).forEach(([key, value]) => {
      root.style.setProperty(key, value);
    });

    // Set dark mode class (for all themes except light)
    if (themeName !== "light") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    
    // Also set data attribute for debugging
    root.setAttribute("data-theme", themeName);
  };

  return (
    <ThemeContext.Provider value={{ theme, setTheme, themes }}>
      {children}
    </ThemeContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);
