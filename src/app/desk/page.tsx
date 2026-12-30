import type { Metadata } from "next";

import { DeskEntry } from "@/components/desk/desk-entry";
import { PlayShell } from "@/components/play/play-shell";

export const metadata: Metadata = {
  title: "Trading desk",
  description: "Run a power portfolio through one trading day on a simulated Polish market.",
};

export default function DeskPage() {
  return (
    <PlayShell current="/desk" isWide>
      <h1 className="sr-only">Trading desk</h1>
      <DeskEntry />
    </PlayShell>
  );
}
