"use client";

import Link from "next/link";
import { useState } from "react";

import { Glossary } from "@/components/play/glossary";
import { RoundBoard } from "@/components/play/round-board";
import { Button, buttonVariants } from "@/components/ui/button";
import { LESSONS } from "@/lib/domain/lessons";
import { resolveRound, type RoundChoice, type RoundResult } from "@/lib/domain/rounds";
import { updateRecords } from "@/lib/store/records";
import { cn } from "@/lib/utils";

export function Learn() {
  const [index, setIndex] = useState(0);
  const [result, setResult] = useState<RoundResult>();
  const lesson = LESSONS[index];

  const choose = (choice: RoundChoice) => setResult(resolveRound(lesson.round, choice));

  const next = () => {
    if (index === LESSONS.length - 1) {
      updateRecords((records) => ({ ...records, hasFinishedLessons: true }));
    }

    setResult(undefined);
    setIndex(index + 1);
  };

  if (!lesson) {
    return (
      <div className="flex flex-col gap-6 pt-6">
        <h1 className="text-3xl font-semibold text-balance">That is the whole game</h1>
        <div className="flex max-w-[62ch] flex-col gap-3 leading-relaxed text-muted-foreground">
          <p>
            Look at two bars. If you and the system are on the same side, close. If you are on
            opposite sides, leave it open, and double when the signal is strong. When the system bar
            is very short, a trade costs more than it saves, so leave it.
          </p>
          <p>Arcade gives you the same decision twelve times, with a clock and less certainty.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/arcade"
            className={cn(buttonVariants(), "h-12 px-5 text-base")}
          >
            Play Arcade
          </Link>
          <Button
            variant="outline"
            className="h-12 px-5 text-base"
            onClick={() => setIndex(0)}
          >
            Repeat the lessons
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <p className="metric-tabular shrink-0 text-sm text-muted-foreground">
            Lesson {index + 1} of {LESSONS.length}
          </p>
          <progress
            className="h-1.5 w-full appearance-none overflow-hidden rounded-full bg-secondary [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-secondary [&::-webkit-progress-value]:bg-primary"
            max={LESSONS.length}
            value={index + (result ? 1 : 0)}
            aria-label="Lessons finished"
          />
        </div>
        <h1 className="text-3xl font-semibold text-balance">{lesson.title}</h1>
        {result ? (
          <p className="max-w-[62ch] text-lg leading-relaxed">{lesson.takeaway}</p>
        ) : (
          <p className="max-w-[62ch] leading-relaxed text-muted-foreground">{lesson.intro}</p>
        )}
      </div>
      <RoundBoard
        round={lesson.round}
        result={result}
        onChoose={choose}
        onNext={next}
        nextLabel={index === LESSONS.length - 1 ? "Finish" : "Next lesson"}
        hint={lesson.hint}
        secondaryAction={
          result && !result.isGoodDecision ? (
            <Button
              variant="outline"
              className="h-12 px-5 text-base"
              onClick={() => setResult(undefined)}
            >
              Try it again
            </Button>
          ) : undefined
        }
      />
      <Glossary />
    </div>
  );
}
