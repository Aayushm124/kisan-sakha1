import { useEffect, useState } from "react";

/** useState that remembers its value in this browser (farmers usually check the same place). */
export function useStoredState(key: string, initial: string) {
  const [value, setValue] = useState(() => {
    try {
      return localStorage.getItem(key) ?? initial;
    } catch {
      return initial;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Storage can be unavailable (private mode, blocked); the value just isn't remembered.
    }
  }, [key, value]);
  return [value, setValue] as const;
}
