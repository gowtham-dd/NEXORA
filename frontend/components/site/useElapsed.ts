"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Seconds elapsed since the element scrolled into view (looping when `loop` is set).
 * Pauses while off-screen. Reduced-motion users get the final frame, static.
 * Server render is always t = 0, so there is no hydration mismatch.
 */
export function useElapsed<T extends Element>(loop?: number) {
  const ref = useRef<T>(null);
  const [t, setT] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const id = requestAnimationFrame(() => setT(loop ? loop - 0.01 : 999));
      return () => cancelAnimationFrame(id);
    }
    let raf = 0;
    let visible = false;
    let offset = 0; // time already played before pausing
    let start = 0;
    let last = 0;

    const tick = (now: number) => {
      if (!visible) return;
      if (now - last > 33) {
        last = now;
        // rAF timestamps can precede `start` by a frame; never let time go negative
        const s = Math.max(0, offset + (now - start) / 1000);
        setT(loop ? s % loop : s);
      }
      raf = requestAnimationFrame(tick);
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !visible) {
          visible = true;
          start = performance.now();
          raf = requestAnimationFrame(tick);
        } else if (!entry.isIntersecting && visible) {
          visible = false;
          offset += (performance.now() - start) / 1000;
          cancelAnimationFrame(raf);
        }
      },
      { threshold: 0.15 },
    );
    if (ref.current) io.observe(ref.current);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [loop]);

  return [ref, t] as const;
}

/** 0 before `from`, 1 after `to`, linear in between. */
export function progress(t: number, from: number, to: number) {
  if (t <= from) return 0;
  if (t >= to) return 1;
  return (t - from) / (to - from);
}

/** Text typed out between `from` and `from + duration`. */
export function typed(text: string, t: number, from: number, cps = 40) {
  const n = Math.floor(Math.max(0, t - from) * cps);
  return text.slice(0, n);
}
