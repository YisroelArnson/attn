import { useCallback, useEffect, useState } from "react";

/** Motion durations in ms; keep in sync with the motion tokens in styles.css. */
export const MOTION = {
  fast: 120,
  spring: 350,
  sheet: 400,
  exit: 180,
} as const;

/**
 * Keeps the last non-null value rendered for `exitMs` after `value` goes null, so the element can
 * play its exit animation before it unmounts.
 */
export function usePresence<T>(value: T | null, exitMs: number = MOTION.exit): { rendered: T | null; closing: boolean } {
  const [last, setLast] = useState<T | null>(value);
  if (value !== null && value !== last) {
    setLast(value);
  }

  useEffect(() => {
    if (value !== null || last === null) return;
    const timer = window.setTimeout(() => setLast(null), exitMs);
    return () => window.clearTimeout(timer);
  }, [value, last, exitMs]);

  return { rendered: value ?? last, closing: value === null && last !== null };
}

export type Density = "comfortable" | "compact";

const DENSITY_KEY = "attn.density";

function readDensity(): Density {
  try {
    return localStorage.getItem(DENSITY_KEY) === "compact" ? "compact" : "comfortable";
  } catch {
    return "comfortable";
  }
}

/**
 * Keeps the first row visible at the top of the viewport at the same screen position while row
 * heights animate after a density switch.
 */
function anchorScrollDuring(ms: number): void {
  if (typeof document === "undefined") return;
  const rows = Array.from(document.querySelectorAll<HTMLElement>("[data-row-id]"));
  const anchor = rows.find((row) => row.getBoundingClientRect().bottom > 0);
  if (!anchor) return;
  const startTop = anchor.getBoundingClientRect().top;
  const until = performance.now() + ms;
  const step = () => {
    if (!anchor.isConnected) return;
    const delta = anchor.getBoundingClientRect().top - startTop;
    if (Math.abs(delta) >= 0.5) window.scrollBy(0, delta);
    if (performance.now() < until) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export function useDensity(): [Density, (next: Density) => void] {
  const [density, setDensityState] = useState<Density>(readDensity);

  const setDensity = useCallback((next: Density) => {
    try {
      localStorage.setItem(DENSITY_KEY, next);
    } catch {
      // storage unavailable (private mode etc.): keep the in-memory value
    }
    anchorScrollDuring(MOTION.spring + 80);
    setDensityState(next);
  }, []);

  return [density, setDensity];
}
