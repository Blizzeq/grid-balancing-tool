import type { Metadata } from "next";

import { Learn } from "@/components/play/learn";
import { PlayShell } from "@/components/play/play-shell";

export const metadata: Metadata = {
  title: "Learn",
  description: "Learn how grid balancing works in six short situations.",
};

export default function LearnPage() {
  return (
    <PlayShell current="/learn">
      <Learn />
    </PlayShell>
  );
}
