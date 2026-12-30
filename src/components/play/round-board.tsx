"use client";

import { useEffect, useEffectEvent, useRef } from "react";

import { BalanceBars } from "@/components/play/balance-bars";
import { Button } from "@/components/ui/button";
import {
  CHOICE_LABEL,
  VERDICT_LABEL,
  choiceDetail,
  explainResult,
  signedPln,
} from "@/lib/domain/round-text";
import {
  RISK_CHARGE_PLN_MWH,
  ROUND_CHOICES,
  type GameRound,
  type RoundChoice,
  type RoundResult,
} from "@/lib/domain/rounds";
import { cn } from "@/lib/utils";

function leadText(minutes: number): string {
  if (minutes < 60) {
    return `${minutes} minutes`;
  }

  const hours = minutes / 60;

  return hours === 1 ? "1 hour" : `${Number(hours.toFixed(2))} hours`;
}

function signedNumber(value: number): string {
  return `${value > 0 ? "+" : ""}${Math.round(value).toLocaleString("en-US")}`;
}

function amountClass(value: number): string {
  return value > 0
    ? "text-[var(--energy-positive)]"
    : value < 0
      ? "text-[var(--energy-negative)]"
      : "text-foreground";
}

function ResultPanel({ result }: { result: RoundResult }) {
  return (
    <div className="flex flex-col gap-4">
      <div role="status" className="flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <p className="text-2xl font-semibold">
            {result.timedOut ? "Out of time" : VERDICT_LABEL[result.verdict]}
          </p>
          <p className={cn("metric-tabular text-2xl font-semibold", amountClass(result.pnlPln))}>
            {signedPln(result.pnlPln)}
          </p>
        </div>
        <p className="max-w-[68ch] text-[0.95rem] leading-relaxed text-muted-foreground">
          {explainResult(result)}
        </p>
      </div>
      <table className="metric-tabular w-full text-sm">
        <caption className="sr-only">Expected and actual result of each choice, in PLN</caption>
        <thead>
          <tr className="border-b border-border text-muted-foreground">
            <th scope="col" className="px-2 py-1.5 text-left font-normal">
              Choice
            </th>
            <th scope="col" className="px-2 py-1.5 text-right font-normal">
              Expected, PLN
            </th>
            <th scope="col" className="px-2 py-1.5 text-right font-normal">
              Result, PLN
            </th>
          </tr>
        </thead>
        <tbody>
          {ROUND_CHOICES.map((choice) => {
            const value = result.values[choice];

            return (
              <tr
                key={choice}
                className={cn(
                  "border-b border-border/60 last:border-0",
                  choice === result.choice && "bg-secondary/60"
                )}
              >
                <th scope="row" className="px-2 py-2 text-left font-medium">
                  {CHOICE_LABEL[choice]}
                  {choice === result.choice ? (
                    <span className="ml-2 font-normal text-muted-foreground">
                      {result.timedOut ? "out of time" : "you"}
                    </span>
                  ) : null}
                  {choice === result.bestChoice ? (
                    <span className="ml-2 font-normal text-[var(--energy-positive)]">
                      best on the outlook
                    </span>
                  ) : null}
                </th>
                <td className="px-2 py-2 text-right">{signedNumber(value.expectedPln)}</td>
                <td className={cn("px-2 py-2 text-right", amountClass(value.actualPln))}>
                  {signedNumber(value.actualPln)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {result.values.double.expectedPln > result.values[result.bestChoice].expectedPln ? (
        <p className="max-w-[68ch] text-sm leading-relaxed text-muted-foreground">
          Doubling was expected to earn a little more, but not the {RISK_CHARGE_PLN_MWH} PLN for
          each extra MWh that would make up for twice the risk.
        </p>
      ) : null}
    </div>
  );
}

export function RoundBoard({
  round,
  result,
  onChoose,
  onNext,
  nextLabel,
  secondaryAction,
  hint,
}: {
  round: GameRound;
  result?: RoundResult;
  onChoose: (choice: RoundChoice) => void;
  onNext: () => void;
  nextLabel: string;
  secondaryAction?: React.ReactNode;
  hint?: string;
}) {
  const nextButton = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const isFirstRender = useRef(true);
  const isRevealed = result !== undefined;

  // The control that had focus is replaced on every step, so focus follows the
  // game: to "next" after a decision, and back to the situation on a new round.
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }

    if (isRevealed) {
      nextButton.current?.focus();
    } else {
      heading.current?.focus({ preventScroll: true });
    }
  }, [isRevealed, round.id]);

  const chooseByKey = useEffectEvent((choice: RoundChoice) => onChoose(choice));

  useEffect(() => {
    if (isRevealed) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      const choice = ROUND_CHOICES[Number(event.key) - 1];

      if (choice && !event.repeat && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        chooseByKey(choice);
      }
    };

    window.addEventListener("keydown", onKeyDown);

    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isRevealed]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h2
          ref={heading}
          tabIndex={-1}
          className="text-xl font-semibold text-balance outline-none sm:text-2xl"
        >
          Delivery at {round.label}. You have{" "}
          {round.openMwh > 0
            ? `${round.openMwh} MWh too much.`
            : `${Math.abs(round.openMwh)} MWh too little.`}
        </h2>
        <p className="metric-tabular text-sm text-muted-foreground">
          Day-ahead price {round.dayAheadPrice} PLN/MWh. System forecast made{" "}
          {leadText(round.outlookLeadMinutes)} before delivery.
        </p>
      </div>

      <BalanceBars
        openMwh={round.openMwh}
        systemMw={isRevealed ? round.systemMw : round.outlookMw}
        isRevealed={isRevealed}
      />

      {result ? (
        <>
          <ResultPanel result={result} />
          <div className="flex flex-wrap gap-3">
            <Button ref={nextButton} className="h-12 min-w-40 px-5 text-base" onClick={onNext}>
              {nextLabel}
            </Button>
            {secondaryAction}
          </div>
        </>
      ) : (
        <>
          {hint ? (
            <p className="max-w-[68ch] border-l-2 border-primary pl-3 leading-relaxed">{hint}</p>
          ) : null}
          <div className="grid gap-2.5 sm:grid-cols-3">
            {ROUND_CHOICES.map((choice, index) => (
              <button
                key={choice}
                type="button"
                onClick={() => onChoose(choice)}
                className="flex min-h-16 items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3 text-left transition-colors hover:border-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:bg-secondary sm:min-h-24 sm:flex-col sm:items-start"
              >
                <span className="flex w-full items-center justify-between gap-2 text-lg font-semibold">
                  {CHOICE_LABEL[choice]}
                  <kbd
                    aria-hidden="true"
                    className="hidden rounded border border-border px-1.5 font-sans text-xs font-normal text-muted-foreground lg:inline"
                  >
                    {index + 1}
                  </kbd>
                </span>
                <span className="metric-tabular shrink-0 text-right text-sm text-muted-foreground sm:text-left">
                  {choiceDetail(round, choice)}
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
