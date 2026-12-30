"use client";

import { useMemo, useState } from "react";

import { LineFigure } from "@/components/desk/charts";
import { OrderTicket } from "@/components/desk/order-ticket";
import { Briefing, ScoreCard } from "@/components/desk/score-card";
import { useDeskMetrics } from "@/components/desk/use-desk";
import { Button } from "@/components/ui/button";
import { buildDecisionCandidates } from "@/lib/domain/decisions";
import { POSITION_LIMIT_MWH, buildKnownPeriodView } from "@/lib/domain/markets";
import { positionText, systemText } from "@/lib/domain/round-text";
import { useSimulationStore } from "@/lib/store/simulation-store";
import { cn } from "@/lib/utils";

const ROWS_SHOWN_FIRST = 8;
const DAY_PERIODS = 96;

function showTicketOnPhone() {
  if (!window.matchMedia("(min-width: 1024px)").matches) {
    document.getElementById("order-ticket")?.scrollIntoView();
  }
}

/** Every quarter that can still be traded, with what is known about it now. */
function PeriodBoard() {
  const scenario = useSimulationStore((state) => state.scenario);
  const contracts = useSimulationStore((state) => state.contracts);
  const trades = useSimulationStore((state) => state.trades);
  const currentPeriod = useSimulationStore((state) => state.currentPeriod);
  const selectedPeriod = useSimulationStore((state) => state.selectedPeriod);
  const setSelectedPeriod = useSimulationStore((state) => state.setSelectedPeriod);
  const isAdviceOn = useSimulationStore((state) => state.isAdviceOn);
  const [isWholeDay, setIsWholeDay] = useState(false);
  const candidates = useMemo(
    () => buildDecisionCandidates(scenario, contracts, trades, currentPeriod, DAY_PERIODS),
    [scenario, contracts, trades, currentPeriod]
  );
  const shown = isWholeDay ? candidates : candidates.slice(0, ROWS_SHOWN_FIRST);

  if (candidates.length === 0) {
    return null;
  }

  return (
    <section aria-labelledby="board-title" className="rounded-lg border border-border bg-card p-4">
      <h2 id="board-title" className="text-lg font-semibold">
        Open quarters
      </h2>
      <p className="mt-1 max-w-[70ch] text-sm leading-relaxed text-muted-foreground">
        Pick a time to load it into the order. Prices are in PLN per MWh.
      </p>
      <table className="metric-tabular mt-3 w-full text-sm">
        <thead className="text-left text-muted-foreground">
          <tr className="border-b border-border">
            <th scope="col" className="py-2 pr-2 font-normal">
              Delivery
            </th>
            <th scope="col" className="px-2 py-2 font-normal">
              You
            </th>
            <th scope="col" className="px-2 py-2 font-normal">
              System forecast
            </th>
            <th scope="col" className="px-2 py-2 text-right font-normal max-md:hidden">
              Sell at
            </th>
            <th scope="col" className="px-2 py-2 text-right font-normal max-md:hidden">
              Buy at
            </th>
            <th scope="col" className="px-2 py-2 text-right font-normal max-md:hidden">
              Imbalance price, expected
            </th>
            {isAdviceOn ? (
              <th scope="col" className="py-2 pl-2 text-right font-normal">
                Advice
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {shown.map((row) => {
            const known = buildKnownPeriodView(scenario, currentPeriod, row.periodIndex);
            const isSelected = row.periodIndex === selectedPeriod;

            return (
              <tr
                key={row.periodIndex}
                className={cn("border-b border-border/60", isSelected && "bg-primary/10")}
              >
                <td className="py-1 pr-2">
                  <Button
                    variant="outline"
                    aria-label={`Load ${row.label} into the order`}
                    aria-pressed={isSelected}
                    className="h-9 px-2.5 aria-pressed:border-primary aria-pressed:text-primary"
                    onClick={() => {
                      setSelectedPeriod(row.periodIndex);
                      showTicketOnPhone();
                    }}
                  >
                    {row.label}
                  </Button>
                </td>
                <td className="px-2 py-1">{positionText(row.expectedNetMwh)}</td>
                <td className="px-2 py-1">{systemText(row.systemOutlookMw)}</td>
                <td className="px-2 py-1 text-right max-md:hidden">{row.rdbBid.toFixed(0)}</td>
                <td className="px-2 py-1 text-right max-md:hidden">{row.rdbAsk.toFixed(0)}</td>
                <td className="px-2 py-1 text-right max-md:hidden">
                  {known.expectedImbalancePrice.toFixed(0)}
                </td>
                {isAdviceOn ? (
                  <td
                    className={cn(
                      "py-1 pl-2 text-right",
                      row.recommendation === "hold" ? "text-muted-foreground" : "font-semibold"
                    )}
                  >
                    {row.recommendation === "hold"
                      ? Math.abs(row.expectedNetMwh) < 0.5
                        ? "Nothing"
                        : "Leave open"
                      : `${row.recommendation === "buy" ? "Buy" : "Sell"} ${row.recommendedVolumeMwh.toFixed(1)}`}
                  </td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
      {candidates.length > ROWS_SHOWN_FIRST ? (
        <Button
          variant="outline"
          className="mt-3 h-10 px-4"
          aria-expanded={isWholeDay}
          onClick={() => setIsWholeDay(!isWholeDay)}
        >
          {isWholeDay ? "Show the next two hours" : `Show all ${candidates.length} quarters`}
        </Button>
      ) : null}
    </section>
  );
}

function BalanceChart() {
  const { balanceSeries } = useDeskMetrics();
  const now = useSimulationStore((state) => state.scenario.periods[state.currentPeriod].label);

  return (
    <LineFigure
      title="Your open position"
      summary={`Above zero you have too much energy, below zero you are short. The dotted lines mark the desk limit of ${POSITION_LIMIT_MWH} MWh.`}
      data={balanceSeries.map(({ label, portfolio, projected }) => ({
        label,
        portfolio: portfolio ?? null,
        projected: projected ?? null,
      }))}
      lines={[
        { key: "portfolio", name: "Settled", color: "var(--energy-positive)" },
        { key: "projected", name: "Expected", color: "var(--energy-cyan)", isDashed: true },
      ]}
      now={now}
      limit={POSITION_LIMIT_MWH}
    />
  );
}

export function TradeView() {
  return (
    <div className="flex flex-col gap-4">
      <Briefing />
      <ScoreCard />
      <div className="grid items-start gap-4 lg:grid-cols-[23rem_minmax(0,1fr)]">
        <OrderTicket />
        <div className="flex min-w-0 flex-col gap-4">
          <PeriodBoard />
          <BalanceChart />
        </div>
      </div>
    </div>
  );
}
