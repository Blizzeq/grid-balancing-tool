"use client";

import { useMemo, useState } from "react";

import { RoundBoard } from "@/components/play/round-board";
import { Button } from "@/components/ui/button";
import { useCountdown } from "@/components/play/use-countdown";
import { formatPln } from "@/lib/domain/format";
import {
  STARTING_BUDGET_PLN,
  applyResult,
  createGameRound,
  levelForRound,
  resolveRound,
  replayGame,
  type GameState,
  type RoundChoice,
  type RoundResult,
} from "@/lib/domain/rounds";
import { useCountUp } from "@/components/play/use-count-up";
import { cn } from "@/lib/utils";

/** Each shift has its own colour, so a change of pace is felt before it is read. */
const LEVEL_COLOR: Record<string, string> = {
  "Calm shift": "var(--energy-cyan)",
  "Windy shift": "var(--energy-warning)",
  "Storm shift": "var(--energy-storm)",
};

function Hud({
  state,
  roundNumber,
  timeShare,
  seconds,
  isRevealed,
}: {
  state: GameState;
  roundNumber: number;
  timeShare: number;
  seconds: number | null;
  isRevealed: boolean;
}) {
  const budgetShare = Math.max(Math.min(state.budgetPln / STARTING_BUDGET_PLN, 1), 0);

  const level = levelForRound(roundNumber - 1);
  const color = LEVEL_COLOR[level.name];
  const shownBudget = useCountUp(state.budgetPln);
  const shownPoints = useCountUp(state.points);

  return (
    <div className="flex flex-col gap-2.5">
      <dl className="grid grid-cols-[1fr_auto_auto] items-end gap-x-5 text-sm sm:gap-x-10">
        <div>
          <dt className="font-semibold" style={{ color }}>
            {level.name}
          </dt>
          <dd className="metric-tabular text-lg font-semibold">
            Round {roundNumber}
            {state.roundLimit ? ` of ${state.roundLimit}` : ""}
          </dd>
        </div>
        <div className="text-right">
          <dt className="text-muted-foreground">Money</dt>
          <dd
            className={cn(
              "metric-tabular text-lg font-semibold",
              budgetShare < 0.4 && "text-[var(--energy-negative)]"
            )}
          >
            {formatPln(shownBudget)}
          </dd>
        </div>
        <div className="text-right">
          <dt className="text-muted-foreground">
            Points{state.streak > 1 ? `, ${state.streak} in a row` : ""}
          </dt>
          <dd
            key={state.streak}
            className={cn(
              "metric-tabular text-lg font-semibold text-primary",
              state.streak > 1 && "animate-in zoom-in-150 duration-300 motion-reduce:animate-none"
            )}
          >
            {shownPoints.toLocaleString("en-US")}
          </dd>
        </div>
      </dl>
      {seconds === null ? null : (
        <div className={cn("flex items-center gap-3", isRevealed && "invisible")}>
          <div aria-hidden="true" className="h-2 flex-1 overflow-hidden rounded-full bg-secondary">
            <div
              className="h-full origin-left"
              style={{
                transform: `scaleX(${timeShare})`,
                backgroundColor: timeShare < 0.3 ? "var(--energy-negative)" : color,
              }}
            />
          </div>
          <span className="metric-tabular w-8 text-right text-sm text-muted-foreground">
            {Math.ceil(timeShare * seconds)} s
          </span>
        </div>
      )}
    </div>
  );
}

export function Game({
  seed,
  roundLimit,
  hasClock,
  choices = [],
  onSettled,
  onFinish,
  onLeave,
}: {
  seed: number;
  roundLimit: number | null;
  hasClock: boolean;
  /** Decisions made before the page was reloaded. */
  choices?: readonly RoundChoice[];
  onSettled?: (state: GameState) => void;
  onFinish: (state: GameState) => void;
  onLeave: () => void;
}) {
  const [state, setState] = useState(() => replayGame(seed, roundLimit, choices));
  const [result, setResult] = useState<RoundResult>();
  const index = result ? state.results.length - 1 : state.results.length;
  const round = useMemo(() => createGameRound(seed, index), [seed, index]);
  const seconds = hasClock ? levelForRound(index).seconds : null;

  const settle = (choice: RoundChoice, speed: number, timedOut: boolean) => {
    if (result) {
      return;
    }

    const next = resolveRound(round, choice, timedOut);
    const nextState = applyResult(state, next, speed);
    setResult(next);
    setState(nextState);
    onSettled?.(nextState);
  };

  const timeShare = useCountdown(round.id, seconds, !result, () => settle("hold", 0, true));
  const isOver = state.status !== "playing";

  return (
    <div className="flex flex-col gap-6">
      <Hud
        state={state}
        roundNumber={index + 1}
        timeShare={result ? 0 : timeShare}
        seconds={seconds}
        isRevealed={result !== undefined}
      />
      {hasClock && (index === 0 || levelForRound(index).name !== levelForRound(index - 1).name) ? (
        <p className="animate-in fade-in slide-in-from-left-4 text-lg font-semibold duration-500 motion-reduce:animate-none">
          {levelForRound(index).opening}
        </p>
      ) : null}
      <RoundBoard
        round={round}
        result={result}
        onChoose={(choice) => settle(choice, seconds === null ? 0 : timeShare, false)}
        onNext={() => (isOver ? onFinish(state) : setResult(undefined))}
        nextLabel={isOver ? "See how you did" : "Next round"}
        secondaryAction={
          roundLimit === null && !isOver ? (
            <Button
              variant="outline"
              className="h-12 px-5 text-base"
              onClick={() => onFinish({ ...state, status: "finished" })}
            >
              Stop here and keep the score
            </Button>
          ) : undefined
        }
      />
      <Button variant="ghost" className="h-11 self-start px-3" onClick={onLeave}>
        Leave this game
      </Button>
    </div>
  );
}
