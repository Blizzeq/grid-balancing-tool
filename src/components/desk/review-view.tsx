"use client";

import { useMemo, useState } from "react";

import { LineFigure, WaterfallFigure } from "@/components/desk/charts";
import { DayResult, ScoreCard } from "@/components/desk/score-card";
import { useDeskMetrics, useScriptTrades } from "@/components/desk/use-desk";
import { Button } from "@/components/ui/button";
import { GATE_CLOSURE_LEAD_PERIODS, SESSION_START_PERIOD } from "@/lib/domain/markets";
import { buildPnlWaterfall } from "@/lib/domain/metrics";
import {
  buildReplayPeriodInsights,
  buildReplayTimeline,
  buildScenarioLessons,
  type ReplayTimelineKind,
} from "@/lib/domain/replay";
import { positionText, signedPln, systemText } from "@/lib/domain/round-text";
import { useSimulationStore } from "@/lib/store/simulation-store";
import { cn } from "@/lib/utils";

const FIRST_PLAYABLE_PERIOD = SESSION_START_PERIOD + GATE_CLOSURE_LEAD_PERIODS + 1;

const FILTERS: Array<{ kind: ReplayTimelineKind | "all"; label: string }> = [
  { kind: "all", label: "Everything" },
  { kind: "manual-decision", label: "Your other trades" },
  { kind: "good-hedge", label: "Trades that paid" },
  { kind: "imbalance-leak", label: "Costly open positions" },
  { kind: "bot-edge", label: "Script did better" },
  { kind: "human-edge", label: "You did better" },
];

function moneyClass(value: number) {
  return value > 0
    ? "text-[var(--energy-positive)]"
    : value < 0
      ? "text-[var(--energy-negative)]"
      : "text-muted-foreground";
}

function runningScores(
  rows: Array<{ label: string; pnlGapToBaseline: number; scriptValue: number }>
) {
  let you = 0;
  let script = 0;

  return rows.map((row) => {
    you += row.pnlGapToBaseline;
    script += row.scriptValue;

    return { label: row.label, you: Math.round(you), script: Math.round(script) };
  });
}

export function ReviewView() {
  const scenario = useSimulationStore((state) => state.scenario);
  const contracts = useSimulationStore((state) => state.contracts);
  const trades = useSimulationStore((state) => state.trades);
  const decisionLog = useSimulationStore((state) => state.decisionLog);
  const currentPeriod = useSimulationStore((state) => state.currentPeriod);
  const isClosed = useSimulationStore((state) => state.isClosed);
  const scriptTrades = useScriptTrades();
  const { realizedSettlement } = useDeskMetrics();
  const [filter, setFilter] = useState<ReplayTimelineKind | "all">("all");
  const { rows, timeline, lessons, scoreSeries } = useMemo(() => {
    const input = {
      scenario,
      contracts,
      manualTrades: trades,
      scriptTrades,
      decisionLog,
      currentPeriod,
    };
    const rows = buildReplayPeriodInsights(input)
      .filter((row) => row.periodIndex >= FIRST_PLAYABLE_PERIOD)
      .map((row) => ({
        ...row,
        systemMw: Math.round(scenario.periods[row.periodIndex].systemImbalanceMw),
        dayAhead: scenario.periods[row.periodIndex].rdnPrice,
        imbalancePrice: scenario.periods[row.periodIndex].imbalancePrice,
        scriptValue: (row.scriptPnl ?? row.baselinePnl) - row.baselinePnl,
      }));
    return {
      rows,
      timeline: buildReplayTimeline(input).filter(
        (event) => event.periodIndex >= FIRST_PLAYABLE_PERIOD
      ),
      lessons: buildScenarioLessons(input, 3).filter(
        (lesson) => lesson.periodIndex >= FIRST_PLAYABLE_PERIOD
      ),
      scoreSeries: runningScores(rows),
    };
  }, [scenario, contracts, trades, scriptTrades, decisionLog, currentPeriod]);
  const shownEvents = timeline.filter((event) => filter === "all" || event.kind === filter);

  if (rows.length === 0) {
    return (
      <section className="rounded-lg border border-dashed border-border p-6">
        <h2 className="text-lg font-semibold">Nothing to review yet</h2>
        <p className="mt-1 max-w-[65ch] leading-relaxed text-muted-foreground">
          Results appear here once the first quarter you could trade has been delivered, at{" "}
          {scenario.periods[FIRST_PLAYABLE_PERIOD].label}. Press Next 15 min to get there.
        </p>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {isClosed ? <DayResult /> : <ScoreCard />}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <LineFigure
          title="Score through the day"
          summary="Money added compared with doing nothing, for you and for the script."
          data={scoreSeries}
          lines={[
            { key: "you", name: "You", color: "var(--energy-positive)" },
            { key: "script", name: "Script", color: "var(--energy-cyan)", isDashed: true },
          ]}
          isMoney
        />
        <WaterfallFigure
          title="Where the day's result comes from"
          summary="Contracts, market trades, imbalance and fees since midnight. Only part of this is your doing."
          entries={buildPnlWaterfall(realizedSettlement)}
        />
      </div>
      {lessons.length > 0 ? (
        <section
          aria-labelledby="lessons-title"
          className="rounded-lg border border-border bg-card p-4"
        >
          <h2 id="lessons-title" className="text-lg font-semibold">
            What to take from it
          </h2>
          <ul className="mt-2 grid gap-x-8 gap-y-4 md:grid-cols-3">
            {lessons.map((lesson) => (
              <li key={lesson.id} className="text-sm leading-relaxed">
                <h3 className="metric-tabular text-base font-semibold">
                  {lesson.title}, {lesson.label}
                </h3>
                <p
                  className={cn(
                    "metric-tabular font-semibold",
                    lesson.tone === "warning"
                      ? "text-[var(--energy-warning)]"
                      : moneyClass(lesson.pnlImpact)
                  )}
                >
                  {signedPln(lesson.pnlImpact)}
                </p>
                <p className="mt-1 text-muted-foreground">{lesson.reason}</p>
                <p className="mt-1">{lesson.recommendation}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section
        aria-labelledby="events-title"
        className="rounded-lg border border-border bg-card p-4"
      >
        <h2 id="events-title" className="text-lg font-semibold">
          Moments that mattered
        </h2>
        <div role="group" aria-label="Filter moments" className="mt-3 flex flex-wrap gap-2">
          {FILTERS.map(({ kind, label }) => (
            <Button
              key={kind}
              variant="outline"
              aria-pressed={filter === kind}
              className="h-9 px-3 aria-pressed:border-primary aria-pressed:text-primary"
              onClick={() => setFilter(kind)}
            >
              {label}
            </Button>
          ))}
        </div>
        {shownEvents.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">None so far.</p>
        ) : (
          <ul
            // Scrollable lists have to be reachable from the keyboard.
            tabIndex={0}
            aria-labelledby="events-title"
            className="mt-3 flex max-h-96 flex-col divide-y divide-border/60 overflow-y-auto focus-visible:outline-2 focus-visible:outline-primary"
          >
            {shownEvents.map((event) => (
              <li
                key={event.id}
                className="grid grid-cols-[3.5rem_minmax(0,1fr)_auto] gap-x-3 py-3 pr-3 text-sm"
              >
                <span className="metric-tabular text-muted-foreground">{event.label}</span>
                <span>
                  <span className="font-semibold">{event.title}</span>
                  <span className="block leading-relaxed text-muted-foreground">
                    {event.description}
                  </span>
                </span>
                <span
                  className={cn(
                    "metric-tabular",
                    event.kind === "bot-edge" ? "text-muted-foreground" : moneyClass(event.pnlImpact)
                  )}
                >
                  {signedPln(event.pnlImpact)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section
        aria-labelledby="audit-title"
        className="rounded-lg border border-border bg-card p-4"
      >
        <h2 id="audit-title" className="text-lg font-semibold">
          Quarter by quarter
        </h2>
        <p className="mt-1 max-w-[70ch] text-sm leading-relaxed text-muted-foreground">
          The last two columns are the gain or loss against doing nothing. Prices are in PLN per
          MWh.
        </p>
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="audit-title"
          className="mt-3 max-h-[28rem] overflow-auto focus-visible:outline-2 focus-visible:outline-primary"
        >
          <table className="metric-tabular w-full text-right text-sm">
            <thead className="sticky top-0 bg-card text-muted-foreground">
              <tr>
                <th scope="col" className="py-2 pr-2 text-left font-normal">
                  Quarter
                </th>
                <th scope="col" className="px-2 py-2 font-normal">
                  Your position
                </th>
                <th scope="col" className="px-2 py-2 font-normal max-md:hidden">
                  System
                </th>
                <th scope="col" className="px-2 py-2 font-normal max-md:hidden">
                  Day-ahead
                </th>
                <th scope="col" className="px-2 py-2 font-normal max-md:hidden">
                  Imbalance price
                </th>
                <th scope="col" className="px-2 py-2 font-normal">
                  You
                </th>
                <th scope="col" className="py-2 pr-3 pl-2 font-normal">
                  Script
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.periodIndex} className="border-t border-border/60">
                  <th scope="row" className="py-2 pr-2 text-left font-normal">
                    {row.label}
                  </th>
                  <td className="px-2 py-2">{positionText(row.manualImbalanceMwh)}</td>
                  <td className="px-2 py-2 max-md:hidden">{systemText(row.systemMw)}</td>
                  <td className="px-2 py-2 max-md:hidden">{row.dayAhead.toFixed(0)}</td>
                  <td className="px-2 py-2 max-md:hidden">{row.imbalancePrice.toFixed(0)}</td>
                  <td className={cn("px-2 py-2", moneyClass(row.pnlGapToBaseline))}>
                    {signedPln(row.pnlGapToBaseline)}
                  </td>
                  <td className={cn("py-2 pr-3 pl-2", moneyClass(row.scriptValue))}>
                    {signedPln(row.scriptValue)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
