"use client";

import { useState, useSyncExternalStore } from "react";

import { Game } from "@/components/play/game";
import { GameOver, VerdictStrip } from "@/components/play/game-over";
import { Glossary } from "@/components/play/glossary";
import { Button } from "@/components/ui/button";
import {
  DAILY_ROUNDS,
  dailySeed,
  summarizeGame,
  warsawDate,
  type GameState,
  type RoundChoice,
} from "@/lib/domain/rounds";
import { updateRecords, useRecords } from "@/lib/store/records";

type Screen =
  | { name: "lobby" }
  | { name: "playing"; date: string; attempt: number; choices: RoundChoice[] }
  | { name: "over"; date: string; attempt: number; state: GameState };

function saveFirstTry(date: string, state: GameState) {
  updateRecords((current) =>
    state.status === "playing"
      ? {
          ...current,
          dailyInProgress: { date, choices: state.results.map((result) => result.choice) },
        }
      : {
          ...current,
          dailyInProgress: undefined,
          daily: {
            ...current.daily,
            [date]: {
              points: state.points,
              rounds: state.results.length,
              pnlPln: summarizeGame(state).pnlPln,
              verdicts: state.results.map((result) => result.verdict),
            },
          },
        }
  );
}

const subscribeToNothing = () => () => {};

function formatDate(date: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

export function Daily() {
  // The page is prerendered, so the date is only known in the browser.
  const today = useSyncExternalStore(
    subscribeToNothing,
    () => warsawDate(new Date()),
    () => null
  );
  const records = useRecords();
  const [screen, setScreen] = useState<Screen>({ name: "lobby" });

  if (screen.name === "playing") {
    return (
      <>
        <h1 className="sr-only">Daily challenge</h1>
        <Game
          key={screen.attempt}
          seed={dailySeed(screen.date)}
          roundLimit={DAILY_ROUNDS}
          hasClock={false}
          choices={screen.choices}
          onSettled={(state) => {
            // Only the first try of the day counts, so it is saved as it goes.
            if (screen.attempt === 0) {
              saveFirstTry(screen.date, state);
            }
          }}
          onLeave={() => setScreen({ name: "lobby" })}
          onFinish={(state) => setScreen({ ...screen, name: "over", state })}
        />
      </>
    );
  }

  if (screen.name === "over") {
    const { state, date, attempt } = screen;
    const summary = summarizeGame(state);
    const counted = records.daily[date];
    const strip = state.results.map((result) => (result.isGoodDecision ? "■" : "□")).join("");

    return (
      <GameOver
        state={state}
        title={
          state.status === "bust"
            ? `Out of money in round ${state.results.length}`
            : attempt === 0
              ? "Done for today"
              : "Practice finished"
        }
        isNewBest={false}
        bestText={attempt > 0 && counted ? `today ${counted.points}` : undefined}
        onPlayAgain={() => setScreen({ name: "playing", date, attempt: attempt + 1, choices: [] })}
        playAgainLabel="Practise the same rounds"
        shareText={`GridBalance daily ${date}${attempt > 0 ? ", practice" : ""}\n${strip} ${summary.goodDecisions}/${DAILY_ROUNDS} good calls, ${state.points} points`}
      />
    );
  }

  const record = today ? records.daily[today] : undefined;
  const started =
    !record && records.dailyInProgress?.date === today ? records.dailyInProgress : undefined;

  return (
    <div className="flex flex-col gap-8 pt-4">
      <div className="flex flex-col gap-3">
        <h1 className="text-3xl font-semibold sm:text-4xl">Daily challenge</h1>
        <p className="min-h-6 text-lg">{today ? formatDate(today) : ""}</p>
        <p className="max-w-[62ch] leading-relaxed text-muted-foreground">
          {DAILY_ROUNDS} rounds, the same for everyone who plays today. There is no clock, so take
          your time. Your first try is the one that counts. New rounds arrive at midnight in Warsaw.
        </p>
      </div>
      {record ? (
        <section aria-labelledby="today-heading" className="flex flex-col gap-3">
          <h2 id="today-heading" className="metric-tabular text-xl font-semibold">
            Your result today: {record.points} points
          </h2>
          <VerdictStrip verdicts={record.verdicts} />
        </section>
      ) : null}
      <Button
        className="h-12 w-fit px-6 text-base"
        disabled={!today}
        onClick={() =>
          today &&
          setScreen({
            name: "playing",
            date: today,
            attempt: record ? 1 : 0,
            choices: started?.choices ?? [],
          })
        }
      >
        {record
          ? "Practise today's rounds"
          : started
            ? `Go on from round ${started.choices.length + 1}`
            : "Play today's rounds"}
      </Button>
      <Glossary />
    </div>
  );
}
