"use client";

import Link from "next/link";
import { useState } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { VERDICT_LABEL, signedPln } from "@/lib/domain/round-text";
import {
  summarizeGame,
  type GameState,
  type RoundVerdict,
} from "@/lib/domain/rounds";
import { cn } from "@/lib/utils";

const VERDICT_CLASS: Record<RoundVerdict, string> = {
  "good-read": "bg-[var(--energy-positive)] text-primary-foreground",
  "bad-luck":
    "bg-[var(--energy-positive)]/20 text-[var(--energy-positive)] ring-1 ring-inset ring-[var(--energy-positive)]",
  lucky:
    "bg-[var(--energy-negative)]/15 text-[var(--energy-negative)] ring-1 ring-inset ring-[var(--energy-negative)]",
  misread: "bg-[var(--energy-negative)] text-primary-foreground",
};

export function VerdictStrip({ verdicts }: { verdicts: RoundVerdict[] }) {
  return (
    <ol className="flex flex-wrap gap-1.5" aria-label="Rounds">
      {verdicts.map((verdict, index) => (
        <li
          key={index}
          className={cn(
            "metric-tabular flex size-8 items-center justify-center rounded-sm text-sm font-semibold",
            VERDICT_CLASS[verdict]
          )}
        >
          <span aria-hidden="true">{index + 1}</span>
          <span className="sr-only">
            Round {index + 1}: {VERDICT_LABEL[verdict]}
          </span>
        </li>
      ))}
    </ol>
  );
}

function VerdictKey() {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-muted-foreground" aria-hidden="true">
      {(Object.keys(VERDICT_LABEL) as RoundVerdict[]).map((verdict) => (
        <li key={verdict} className="flex items-center gap-2">
          <span className={cn("size-3 rounded-[2px]", VERDICT_CLASS[verdict])} />
          {VERDICT_LABEL[verdict]}
        </li>
      ))}
    </ul>
  );
}

function MoneyComparison({ rows }: { rows: Array<{ name: string; value: number }> }) {
  const largest = Math.max(...rows.map((row) => Math.abs(row.value)), 1);

  return (
    <dl className="flex flex-col gap-2.5">
      {rows.map((row) => (
        <div key={row.name} className="grid grid-cols-[7.5rem_1fr_6.5rem] items-center gap-3">
          <dt className="text-sm text-muted-foreground">{row.name}</dt>
          <div aria-hidden="true" className="relative h-5 rounded-sm bg-[var(--energy-surface)]">
            <div
              className={cn(
                "absolute inset-y-0",
                row.value >= 0
                  ? "left-1/2 rounded-r-sm bg-[var(--energy-positive)]"
                  : "right-1/2 rounded-l-sm bg-[var(--energy-negative)]"
              )}
              style={{ width: `${(Math.abs(row.value) / largest) * 50}%` }}
            />
            <div className="absolute inset-y-0 left-1/2 w-px bg-foreground/60" />
          </div>
          <dd className="metric-tabular text-right text-sm font-semibold">
            {signedPln(row.value)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** One sentence on what to do differently, taken from the mistakes in this game. */
function advice(state: GameState): string {
  const mistakes = state.results.filter((result) => !result.isGoodDecision);
  const count = (test: (result: (typeof mistakes)[number]) => boolean) =>
    mistakes.filter(test).length;
  const options = [
    {
      count: count((result) => result.timedOut),
      text: "Most of your misses were the clock. Try a game without it, then turn it back on.",
    },
    {
      count: count((result) => !result.timedOut && result.bestChoice === "close"),
      text: "You left positions open when the system was on the same side as you. Close those first.",
    },
    {
      count: count(
        (result) =>
          !result.timedOut && result.choice === "close" && result.values.hold.expectedPln > 0
      ),
      text: "You closed positions that could have earned money. When the bars are on opposite sides, you can leave it open.",
    },
    {
      count: count(
        (result) =>
          !result.timedOut && result.choice === "close" && result.values.hold.expectedPln <= 0
      ),
      text: "You paid to close when the system bar was short. A weak signal is not worth the cost of a trade.",
    },
    {
      count: count((result) => !result.timedOut && result.choice === "hold" && result.bestChoice === "double"),
      text: "You found the right side but stayed small. A long system bar on the other side is the moment to double.",
    },
    {
      count: count((result) => result.choice === "double" && result.bestChoice === "hold"),
      text: "You doubled on weak signals. Keep doubling for the long bars.",
    },
  ].sort((left, right) => right.count - left.count);

  return options[0].count === 0
    ? "Every decision matched the outlook. Any money you lost was luck."
    : options[0].text;
}

export function GameOver({
  state,
  title,
  isNewBest,
  bestText,
  onPlayAgain,
  playAgainLabel,
  onLeave,
  leaveLabel,
  shareText,
}: {
  state: GameState;
  title: string;
  isNewBest: boolean;
  bestText?: string;
  onPlayAgain: () => void;
  playAgainLabel: string;
  onLeave?: () => void;
  leaveLabel?: string;
  shareText: string;
}) {
  const summary = summarizeGame(state);
  const [copyStatus, setCopyStatus] = useState("Copy result");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${shareText}\n${window.location.href}`);
      setCopyStatus("Copied");
    } catch {
      setCopyStatus("Copying is blocked here");
    }
  };

  return (
    <div className="flex flex-col gap-8 pt-4">
      <div className="flex flex-col gap-2">
        <h1
          ref={(element) => element?.focus({ preventScroll: true })}
          tabIndex={-1}
          className="text-3xl font-semibold text-balance outline-none"
        >
          {title}
        </h1>
        <p className="max-w-[62ch] leading-relaxed text-muted-foreground">{advice(state)}</p>
      </div>

      <div className="flex flex-wrap items-end gap-x-10 gap-y-4">
        <p>
          <span className="metric-tabular block text-5xl font-semibold text-primary">
            {state.points.toLocaleString("en-US")}
          </span>
          <span className="text-sm text-muted-foreground">
            {isNewBest ? "points, your best so far" : `points${bestText ? `, best ${bestText}` : ""}`}
          </span>
        </p>
        <p>
          <span className="block text-2xl font-semibold">{summary.rank}</span>
          <span className="metric-tabular text-sm text-muted-foreground">
            {summary.goodDecisions} good {summary.goodDecisions === 1 ? "call" : "calls"} in {summary.rounds}{" "}
            {summary.rounds === 1 ? "round" : "rounds"}, longest run {state.bestStreak}
          </span>
        </p>
      </div>

      <section aria-labelledby="decisions-heading" className="flex flex-col gap-3">
        <h2 id="decisions-heading" className="text-lg font-semibold">
          Your decisions
        </h2>
        <VerdictStrip verdicts={state.results.map((result) => result.verdict)} />
        <VerdictKey />
      </section>

      <section aria-labelledby="money-heading" className="flex flex-col gap-3">
        <h2 id="money-heading" className="text-lg font-semibold">
          Money on the same rounds
        </h2>
        <MoneyComparison
          rows={[
            { name: "You", value: summary.pnlPln },
            { name: "Desk script", value: summary.scriptPnlPln },
            { name: "Always closing", value: summary.alwaysClosePnlPln },
          ]}
        />
      </section>

      <div className="flex flex-wrap gap-3">
        <Button className="h-12 px-5 text-base" onClick={onPlayAgain}>
          {playAgainLabel}
        </Button>
        <Button variant="outline" className="h-12 px-5 text-base" onClick={copy}>
          <span aria-live="polite">{copyStatus}</span>
        </Button>
        {onLeave ? (
          <Button variant="outline" className="h-12 px-5 text-base" onClick={onLeave}>
            {leaveLabel}
          </Button>
        ) : null}
        <Link
          href="/desk"
          className={cn(buttonVariants({ variant: "ghost" }), "h-12 px-5 text-base")}
        >
          Run a whole day
        </Link>
      </div>
    </div>
  );
}
