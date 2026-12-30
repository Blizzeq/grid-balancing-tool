import type { Metadata } from "next";

import { Arcade } from "@/components/play/arcade";
import { PlayShell } from "@/components/play/play-shell";

export const metadata: Metadata = {
  title: "Arcade",
  description: "Quick balancing decisions against the clock, or survival until the money runs out.",
};

export default function ArcadePage() {
  return (
    <PlayShell current="/arcade">
      <Arcade />
    </PlayShell>
  );
}
