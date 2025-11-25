"use client";

import { useEffect, useRef } from "react";
import { useSession } from "next-auth/react";
import {
  useThemeStore,
  applyThemeToDOM,
  type Theme,
} from "@/stores/theme-store";

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { data: session } = useSession();
  const theme = useThemeStore((state) => state.theme);
  const setTheme = useThemeStore((state) => state.setTheme);
  const setResolvedTheme = useThemeStore((state) => state.setResolvedTheme);
  const mediaQueryRef = useRef<MediaQueryList | null>(null);
  const handlerRef = useRef<((e: MediaQueryListEvent) => void) | null>(null);

  // Initialize theme on mount
  useEffect(() => {
    const resolved = applyThemeToDOM(theme);
    setResolvedTheme(resolved);

    // Setup system theme listener if theme is "system"
    if (theme === "system" && typeof window !== "undefined") {
      const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
      mediaQueryRef.current = mediaQuery;

      const handleChange = (e: MediaQueryListEvent) => {
        const resolved = e.matches ? "dark" : "light";
        document.documentElement.classList.toggle("dark", e.matches);
        setResolvedTheme(resolved);
      };

      handlerRef.current = handleChange;
      mediaQuery.addEventListener("change", handleChange);
    }

    return () => {
      if (mediaQueryRef.current && handlerRef.current) {
        mediaQueryRef.current.removeEventListener("change", handlerRef.current);
      }
    };
  }, []); // Only run on mount

  // Update theme when it changes
  useEffect(() => {
    const resolved = applyThemeToDOM(theme);
    setResolvedTheme(resolved);

    // Clean up old listener
    if (mediaQueryRef.current && handlerRef.current) {
      mediaQueryRef.current.removeEventListener("change", handlerRef.current);
      mediaQueryRef.current = null;
      handlerRef.current = null;
    }

    // Setup new listener if theme is "system"
    if (theme === "system" && typeof window !== "undefined") {
      const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
      mediaQueryRef.current = mediaQuery;

      const handleChange = (e: MediaQueryListEvent) => {
        const resolved = e.matches ? "dark" : "light";
        document.documentElement.classList.toggle("dark", e.matches);
        setResolvedTheme(resolved);
      };

      handlerRef.current = handleChange;
      mediaQuery.addEventListener("change", handleChange);
    }

    return () => {
      if (mediaQueryRef.current && handlerRef.current) {
        mediaQueryRef.current.removeEventListener("change", handlerRef.current);
      }
    };
  }, [theme, setResolvedTheme]);

  // Sync theme from database when user session changes
  useEffect(() => {
    if (session?.user) {
      fetch("/api/profile")
        .then((res) => res.json())
        .then((data) => {
          if (data.theme && data.theme !== theme) {
            setTheme(data.theme as Theme);
          }
        })
        .catch(() => {
          // Fallback to persisted theme if API fails
          const resolved = applyThemeToDOM(theme);
          setResolvedTheme(resolved);
        });
    }
  }, [session, theme, setTheme, setResolvedTheme]);

  return <>{children}</>;
}

export function useTheme() {
  const theme = useThemeStore((state) => state.theme);
  const setTheme = useThemeStore((state) => state.setTheme);
  const resolvedTheme = useThemeStore((state) => state.resolvedTheme);
  return { theme, setTheme, resolvedTheme };
}
