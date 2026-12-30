"use client";

import { useScores } from "@/components/desk/use-desk";
import { Button } from "@/components/ui/button";
import { SESSION_START_PERIOD } from "@/lib/domain/markets";
import { formatPln } from "@/lib/domain/format";
import { signedPln } from "@/lib/domain/round-text";
import { SCENARIOS } from "@/lib/domain/scenarios";
import { useSimulationStore } from "@/lib/store/simulation-store";
import { cn } from "@/lib/utils";

function amountClass(value: number) {
  return value > 0
    ? "text-[var(--energy-positive)]"
    : value < 0
      ? "text-[var(--energy-negative)]"
      : "";
}

/** Shown before the first move of a day: what happens today and what to do. */
export function Briefing() {
  const scenario = useSimulationStore((state) => state.scenario);
  const currentPeriod = useSimulationStore((state) => state.currentPeriod);
  const hasTraded = useSimulationStore((state) =>
    state.trades.some((trade) => trade.actor === "manual")
  );
  const setHelpOpen = useSimulationStore((state) => state.setHelpOpen);

  if (hasTraded || currentPeriod !== SESSION_START_PERIOD) {
    return null;
  }

  return (
    <section
      aria-labelledby="briefing-title"
      className="rounded-lg border border-primary/40 bg-primary/8 p-4"
    >
      <h2 id="briefing-title" className="text-lg font-semibold">
        {scenario.definition.name}
      </h2>
      <div className="mt-1 flex max-w-[75ch] flex-col gap-2 leading-relaxed text-muted-foreground">
        <p>{scenario.definition.description}</p>
        <p className="text-foreground">
          Beat a desk that does nothing. For each quarter of an hour, compare your open position
          with the system forecast. Close it when you are on the same side, or leave it open when
          you are on opposite sides. Then press Next 15 min.
        </p>
      </div>
      <Button variant="outline" className="mt-3 h-10 px-4" onClick={() => setHelpOpen(true)}>
        How the desk works
      </Button>
    </section>
  );
}

export function ScoreCard() {
  const { you, script, yourTradeCount, scriptTradeCount } = useScores();
  const label = useSimulationStore((state) => state.scenario.periods[state.currentPeriod].label);

  return (
    <section
      aria-labelledby="score-title"
      className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-lg border border-border bg-card p-4 sm:grid-cols-3"
    >
      <div>
        <h2 id="score-title" className="text-sm text-muted-foreground">
          Your score
        </h2>
        <p
          data-testid="your-score"
          className={cn("metric-tabular text-2xl font-semibold", amountClass(you.valueAddedPln))}
        >
          {signedPln(you.valueAddedPln)}
        </p>
        <p className="text-xs text-muted-foreground">
          {yourTradeCount} {yourTradeCount === 1 ? "trade" : "trades"}
        </p>
      </div>
      <div>
        <h2 className="text-sm text-muted-foreground">Script&apos;s score</h2>
        <p
          className={cn("metric-tabular text-2xl font-semibold", amountClass(script.valueAddedPln))}
        >
          {signedPln(script.valueAddedPln)}
        </p>
        <p className="text-xs text-muted-foreground">
          {scriptTradeCount} {scriptTradeCount === 1 ? "trade" : "trades"}
        </p>
      </div>
      <p className="col-span-2 self-center text-sm leading-relaxed text-muted-foreground sm:col-span-1">
        Money added compared with doing nothing, settled up to {label}. The day so far is worth{" "}
        <span className="metric-tabular text-foreground">{signedPln(you.resultPln)}</span>.
      </p>
    </section>
  );
}

/** The end of a day: the score in one sentence and where to go next. */
export function DayResult() {
  const { you, script, yourTradeCount } = useScores();
  const isClosed = useSimulationStore((state) => state.isClosed);
  const scenarioId = useSimulationStore((state) => state.scenarioId);
  const requestNewDay = useSimulationStore((state) => state.requestNewDay);

  if (!isClosed) {
    return null;
  }

  const next =
    SCENARIOS[
      (SCENARIOS.findIndex((scenario) => scenario.id === scenarioId) + 1) % SCENARIOS.length
    ];
  const lead = you.valueAddedPln - script.valueAddedPln;
  const title =
    yourTradeCount === 0 && you.valueAddedPln === 0
      ? "You made no trades"
      : you.valueAddedPln > 0
        ? `You added ${formatPln(you.valueAddedPln)}`
        : `Your decisions cost ${formatPln(-you.valueAddedPln)}`;

  return (
    <section
      aria-labelledby="result-title"
      className="flex flex-col gap-4 rounded-lg border border-border bg-card p-5"
      data-testid="day-result"
    >
      <div>
        <h2
          id="result-title"
          ref={(element) => element?.focus({ preventScroll: true })}
          tabIndex={-1}
          className="text-3xl font-semibold text-balance outline-none"
        >
          {title}
        </h2>
        <p className="mt-2 max-w-[68ch] leading-relaxed text-muted-foreground">
          {yourTradeCount === 0 && you.valueAddedPln === 0
            ? "The day ended exactly where doing nothing would have left it."
            : "That is the difference between your day and leaving the same book alone."}{" "}
          The script {script.valueAddedPln < 0 ? "lost" : "added"}{" "}
          {formatPln(Math.abs(script.valueAddedPln))}, so you finished{" "}
          {formatPln(Math.abs(lead))} {lead >= 0 ? "ahead of" : "behind"} it. The
          whole day was worth {signedPln(you.resultPln)}, most of it decided by the weather and the
          contracts you started with.
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button className="h-11 px-5" onClick={() => requestNewDay({})}>
          Play this day again
        </Button>
        <Button
          variant="outline"
          className="h-11 px-5"
          onClick={() => requestNewDay({ scenarioId: next.id })}
        >
          Next: {next.name}
        </Button>
      </div>
    </section>
  );
}
