"use client";

import { useState } from "react";

import { Game } from "@/components/play/game";
import { GameOver } from "@/components/play/game-over";
import { Glossary } from "@/components/play/glossary";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { SHIFT_ROUNDS, summarizeGame, type GameState } from "@/lib/domain/rounds";
import { updateRecords, useRecords, type GameRecord } from "@/lib/store/records";

type ArcadeMode = "shift" | "survival";

type Screen =
  | { name: "lobby" }
  | { name: "playing"; mode: ArcadeMode; seed: number }
  | { name: "over"; mode: ArcadeMode; state: GameState; isNewBest: boolean; bestText?: string };

const MODES: Array<{ mode: ArcadeMode; name: string; description: string }> = [
  {
    mode: "shift",
    name: "One shift",
    description: `${SHIFT_ROUNDS} rounds. Calm at first, then wind, then a storm.`,
  },
  {
    mode: "survival",
    name: "Survival",
    description: "Rounds keep coming, each with less time and more at stake, until your money runs out or you stop.",
  },
];

function isBetter(mode: ArcadeMode, next: GameRecord, best: GameRecord | undefined): boolean {
  if (!best) {
    return next.points > 0;
  }

  return mode === "survival" && next.rounds !== best.rounds
    ? next.rounds > best.rounds
    : next.points > best.points;
}

function recordText(mode: ArcadeMode, record: GameRecord | undefined): string | undefined {
  if (!record) {
    return undefined;
  }

  return mode === "survival"
    ? `${record.rounds} rounds, ${record.points} points`
    : `${record.points.toLocaleString("en-US")} points`;
}

function randomSeed(): number {
  return 1 + Math.floor(Math.random() * 999_999);
}

export function Arcade() {
  const records = useRecords();
  const [screen, setScreen] = useState<Screen>({ name: "lobby" });
  const [hasClock, setHasClock] = useState(true);

  const start = (mode: ArcadeMode) =>
    setScreen({ name: "playing", mode, seed: randomSeed() });

  if (screen.name === "playing") {
    const { mode, seed } = screen;

    return (
      <>
        <h1 className="sr-only">Arcade</h1>
        <Game
          key={seed}
          seed={seed}
          roundLimit={mode === "shift" ? SHIFT_ROUNDS : null}
          hasClock={hasClock}
          onLeave={() => setScreen({ name: "lobby" })}
          onFinish={(state) => {
            const record = {
              points: state.points,
              rounds: state.results.length,
              pnlPln: summarizeGame(state).pnlPln,
            };
            const isNewBest = isBetter(mode, record, records[mode]);

            if (isNewBest) {
              updateRecords((current) => ({ ...current, [mode]: record }));
            }

            setScreen({
              name: "over",
              mode,
              state,
              isNewBest,
              bestText: recordText(mode, records[mode]),
            });
          }}
        />
      </>
    );
  }

  if (screen.name === "over") {
    const { state, mode } = screen;
    const summary = summarizeGame(state);
    const title =
      state.status === "bust"
        ? `Out of money in round ${state.results.length}`
        : mode === "shift"
          ? "Shift finished"
          : `You stopped after round ${state.results.length}`;

    return (
      <GameOver
        state={state}
        title={title}
        isNewBest={screen.isNewBest}
        bestText={screen.bestText}
        onPlayAgain={() => start(mode)}
        playAgainLabel="Play again"
        onLeave={() => setScreen({ name: "lobby" })}
        leaveLabel="All arcade games"
        shareText={`GridBalance ${mode === "shift" ? "shift" : "survival"}: ${state.points} points, ${summary.goodDecisions} good calls in ${summary.rounds} rounds.`}
      />
    );
  }

  return (
    <div className="flex flex-col gap-8 pt-4">
      <div className="flex flex-col gap-3">
        <h1 className="text-3xl font-semibold sm:text-4xl">Arcade</h1>
        <p className="max-w-[62ch] leading-relaxed text-muted-foreground">
          Each round is one quarter of an hour. Compare your position with the system forecast, then
          close it, leave it open or double it. Good calls earn points. Bad outcomes cost money, and
          you start with 5,000 PLN.
        </p>
      </div>

      <ul className="divide-y divide-border border-y border-border">
        {MODES.map(({ mode, name, description }) => (
          <li key={mode} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-5">
            <div className="min-w-0 basis-64 grow">
              <h2 className="text-xl font-semibold">{name}</h2>
              <p className="text-muted-foreground">{description}</p>
              {records[mode] ? (
                <p className="metric-tabular mt-1 text-sm text-primary">
                  Your best: {recordText(mode, records[mode])}
                </p>
              ) : null}
            </div>
            <Button className="h-12 px-6 text-base max-sm:w-full" onClick={() => start(mode)}>
              Start {name.toLowerCase()}
            </Button>
          </li>
        ))}
      </ul>

      <label className="flex min-h-11 w-fit cursor-pointer items-center gap-3">
        <Switch checked={hasClock} onCheckedChange={setHasClock} />
        <span>
          Play against the clock
          <span className="block text-sm text-muted-foreground">
            15 seconds a round at first, 8 by the end of a shift. Fast calls earn up to 50 extra points.
          </span>
        </span>
      </label>

      <Glossary />
    </div>
  );
}
