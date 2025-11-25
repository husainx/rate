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
  // Use a ref to track the last user ID we fetched for to prevent unnecessary fetches
  const lastFetchedUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    const userId = session?.user?.id;

    // Only fetch if we have a user and haven't fetched for this user yet
    if (userId && userId !== lastFetchedUserIdRef.current) {
      lastFetchedUserIdRef.current = userId;

      fetch("/api/profile")
        .then((res) => res.json())
        .then((data) => {
          // Get current theme from store to compare
          const currentTheme = useThemeStore.getState().theme;
          // Only update theme if it's different from current theme
          // This prevents loops where setting theme triggers a refetch
          if (data.theme && data.theme !== currentTheme) {
            setTheme(data.theme as Theme);
          }
        })
        .catch(() => {
          // Fallback to persisted theme if API fails
          const currentTheme = useThemeStore.getState().theme;
          const resolved = applyThemeToDOM(currentTheme);
          setResolvedTheme(resolved);
        });
    }

    // Reset ref when user logs out
    if (!userId) {
      lastFetchedUserIdRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user?.id]); // Only depend on user ID, not theme or setter functions

  return <>{children}</>;
}

export function useTheme() {
  const theme = useThemeStore((state) => state.theme);
  const setTheme = useThemeStore((state) => state.setTheme);
  const resolvedTheme = useThemeStore((state) => state.resolvedTheme);
  return { theme, setTheme, resolvedTheme };
}
