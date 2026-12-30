import type { Metadata } from "next";

import { Daily } from "@/components/play/daily";
import { PlayShell } from "@/components/play/play-shell";

export const metadata: Metadata = {
  title: "Daily challenge",
  description: "Eight balancing rounds a day, the same for everyone.",
};

export default function DailyPage() {
  return (
    <PlayShell current="/daily">
      <Daily />
    </PlayShell>
  );
}
