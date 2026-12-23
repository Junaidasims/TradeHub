"use client";

// ThemeContext.jsx — Manages dark mode and light mode across the entire app.
//
// Works the same way as AuthContext — a "shared box" that any component
// can read to know the current theme and toggle it.
//
// How dark mode works with Tailwind CSS:
//   - Tailwind checks if the <html> element has the "dark" class
//   - If it does, all "dark:..." Tailwind classes become active
//   - So toggling dark mode = adding/removing the "dark" class on <html>

import { createContext, useContext, useEffect, useState } from "react";

// Step 1: Create the context
const ThemeContext = createContext();

// Step 2: Create the Provider component
export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState("light");
  const [mounted, setMounted] = useState(false);

  // -------------------------------------------------------
  // On first load: check localStorage for a saved preference.
  // If nothing is saved, check the operating system preference.
  // -------------------------------------------------------
  useEffect(function () {
    setMounted(true); // The component has mounted in the browser

    const savedTheme = localStorage.getItem("theme");

    if (savedTheme) {
      // User has a saved preference — use it
      setTheme(savedTheme);
      if (savedTheme === "dark") {
        document.documentElement.classList.add("dark");
      }
    } else if (window.matchMedia("(prefers-color-scheme: dark)").matches) {
      // No saved preference, but OS is in dark mode — match it
      setTheme("dark");
      document.documentElement.classList.add("dark");
    }
    // Otherwise default stays "light" (set by useState above)
  }, []);

  // -------------------------------------------------------
  // toggleTheme — switches between light and dark mode
  // Called when the user clicks the sun/moon button in the Navbar
  // -------------------------------------------------------
  function toggleTheme() {
    if (theme === "light") {
      // Switch to dark mode
      setTheme("dark");
      localStorage.setItem("theme", "dark");
      document.documentElement.classList.add("dark");
    } else {
      // Switch to light mode
      setTheme("light");
      localStorage.setItem("theme", "light");
      document.documentElement.classList.remove("dark");
    }
  }

  // We hide the page content until the component has mounted.
  // This prevents a "flash" where the page briefly shows the wrong theme
  // during server-side rendering before the browser applies the saved preference.
  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      <div style={{ visibility: mounted ? 'visible' : 'hidden', display: 'contents' }}>
        {children}
      </div>
    </ThemeContext.Provider>
  );
}

// Step 3: Export a simple hook so components can read the theme.
// Usage: const { theme, toggleTheme } = useTheme();
export function useTheme() {
  return useContext(ThemeContext);
}
