"use client";

import { useEffect, useRef, useState } from "react";

const DURATION_MS = 700;

/** Runs a number up or down to its new value, so a win or a loss is seen. */
export function useCountUp(value: number): number {
  const [shown, setShown] = useState(value);
  const from = useRef(value);

  useEffect(() => {
    const start = from.current;
    const isStill = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let startedAt: number | undefined;
    let frame = 0;

    const tick = (now: number) => {
      startedAt ??= now;
      const share = isStill ? 1 : Math.min((now - startedAt) / DURATION_MS, 1);
      const next = Math.round(start + (value - start) * (1 - (1 - share) ** 3));

      from.current = next;
      setShown(next);

      if (share < 1) {
        frame = requestAnimationFrame(tick);
      }
    };

    frame = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(frame);
  }, [value]);

  return shown;
}
