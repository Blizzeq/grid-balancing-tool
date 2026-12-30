"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { RoundBoard } from "@/components/play/round-board";
import { buttonVariants } from "@/components/ui/button";
import { LESSONS } from "@/lib/domain/lessons";
import { resolveRound, type RoundResult } from "@/lib/domain/rounds";
import { cn } from "@/lib/utils";

/** A real round on the home page, so the first thing a visitor does is play. */
export function FirstRound() {
  const router = useRouter();
  const [result, setResult] = useState<RoundResult>();
  const { round } = LESSONS[3];

  return (
    <RoundBoard
      round={round}
      result={result}
      onChoose={(choice) => setResult(resolveRound(round, choice))}
      onNext={() => router.push("/learn")}
      nextLabel="Learn the rest"
      secondaryAction={
        <Link
          href="/arcade"
          className={cn(buttonVariants({ variant: "outline" }), "h-12 px-5 text-base")}
        >
          Go straight to Arcade
        </Link>
      }
      hint="You still need energy and the system has too much of it. What would you do?"
    />
  );
}
