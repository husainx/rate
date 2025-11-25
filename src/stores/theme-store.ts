import { create } from "zustand";
import { persist } from "zustand/middleware";

export type Theme = "light" | "dark" | "system";

interface ThemeState {
  theme: Theme;
  resolvedTheme: "light" | "dark";
  setTheme: (theme: Theme) => Promise<void>;
  setResolvedTheme: (theme: "light" | "dark") => void;
}

const getSystemTheme = (): "light" | "dark" => {
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
};

export const applyThemeToDOM = (theme: Theme): "light" | "dark" => {
  if (typeof window === "undefined") return "light";

  const root = document.documentElement;
  let resolved: "light" | "dark";

  if (theme === "system") {
    resolved = getSystemTheme();
    root.classList.toggle("dark", resolved === "dark");
  } else {
    resolved = theme;
    root.classList.toggle("dark", theme === "dark");
  }

  return resolved;
};

export const useThemeStore = create<ThemeState>()(
  persist(
    (set) => ({
      theme: "system",
      resolvedTheme: "light",

      setResolvedTheme: (resolved) => {
        set({ resolvedTheme: resolved });
      },

      setTheme: async (newTheme: Theme) => {
        const resolved = applyThemeToDOM(newTheme);
        set({ theme: newTheme, resolvedTheme: resolved });

        // Update theme in database if user is logged in
        try {
          const response = await fetch("/api/profile", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ theme: newTheme }),
          });

          if (!response.ok) {
            console.error("Failed to update theme in database");
          }
        } catch (error) {
          console.error("Failed to update theme:", error);
        }
      },
    }),
    {
      name: "theme-storage",
    }
  )
);
