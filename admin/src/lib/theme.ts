import { createSignal } from "solid-js";

export type Theme = "light" | "dark";
const KEY = "sumah.theme";

const initial: Theme = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
const [theme, setThemeSignal] = createSignal<Theme>(initial);
export { theme };

export function setTheme(next: Theme): void {
  setThemeSignal(next);
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* storage unavailable */
  }
}

export const toggleTheme = () => setTheme(theme() === "dark" ? "light" : "dark");
