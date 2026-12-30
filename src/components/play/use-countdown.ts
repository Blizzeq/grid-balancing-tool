"use client";

import { useEffect, useEffectEvent, useState } from "react";

/** Longest step the clock takes at once, so a background tab does not eat the round. */
const MAX_FRAME_MS = 100;

/**
 * Counts a round down and returns the share of time left, from 1 to 0.
 *
 * @param roundKey starts a fresh countdown whenever it changes.
 * @param seconds length of the round, or null for a round without a clock.
 */
export function useCountdown(
  roundKey: string,
  seconds: number | null,
  isActive: boolean,
  onExpire: () => void
): number {
  const [progress, setProgress] = useState({ roundKey, share: 1 });
  const expire = useEffectEvent(onExpire);

  useEffect(() => {
    if (seconds === null || !isActive) {
      return;
    }

    let frame = 0;
    let elapsedMs = 0;
    let previous = performance.now();

    const tick = (now: number) => {
      elapsedMs += Math.min(now - previous, MAX_FRAME_MS);
      previous = now;

      const share = Math.max(1 - elapsedMs / (seconds * 1000), 0);
      setProgress({ roundKey, share });

      if (share === 0) {
        expire();
        return;
      }

      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(frame);
  }, [roundKey, seconds, isActive]);

  return progress.roundKey === roundKey ? progress.share : 1;
}
