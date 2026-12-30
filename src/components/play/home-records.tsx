"use client";

import { useRecords } from "@/lib/store/records";

/** The player's own best next to a mode on the home page. Empty until there is one. */
export function HomeRecord({ mode }: { mode: "learn" | "arcade" | "daily" | "desk" }) {
  const records = useRecords();
  const latestDaily = Object.keys(records.daily).sort().at(-1);
  const text = {
    learn: records.hasFinishedLessons ? "Finished" : null,
    arcade: records.shift ? `Best shift ${records.shift.points} points` : null,
    daily: latestDaily ? `${records.daily[latestDaily].points} points on ${latestDaily}` : null,
    desk: null,
  }[mode];

  return text ? <p className="metric-tabular text-sm text-primary">{text}</p> : null;
}
