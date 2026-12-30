"use client";

import { useMemo, useRef, useState } from "react";

import { NumberField } from "@/components/desk/number-field";
import { selectClass } from "@/components/desk/styles";
import { BalanceBars } from "@/components/play/balance-bars";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  buildClosingOrderDraft,
  buildDecisionCandidates,
  buildOrderImpactPreview,
  type DecisionCandidate,
} from "@/lib/domain/decisions";
import { formatMwh, formatPln } from "@/lib/domain/format";
import {
  POSITION_LIMIT_MWH,
  buildKnownPeriodView,
  buildRdbDepth,
  consumedLiquidityMwh,
} from "@/lib/domain/markets";
import { getTradablePeriods } from "@/lib/domain/metrics";
import { positionText } from "@/lib/domain/round-text";
import { useSimulationStore } from "@/lib/store/simulation-store";
import { cn } from "@/lib/utils";

const VOLUMES = [1, 2, 5, 10];

function Advice({ candidate, onUse }: { candidate: DecisionCandidate; onUse: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-l-2 border-primary pl-3 text-sm">
      <p className="min-w-0 basis-52 grow leading-relaxed" data-testid="advice">
        <span className="font-semibold">
          {candidate.recommendation === "hold"
            ? Math.abs(candidate.expectedNetMwh) < 0.5
              ? "Nothing to do."
              : "Leave it open."
            : `${candidate.recommendation === "buy" ? "Buy" : "Sell"} ${formatMwh(candidate.recommendedVolumeMwh)}.`}
        </span>{" "}
        <span className="text-muted-foreground">{candidate.rationale}</span>
      </p>
      {candidate.orderDraft ? (
        <Button variant="outline" className="h-9 px-3" onClick={onUse}>
          Fill in
        </Button>
      ) : null}
    </div>
  );
}

export function OrderTicket() {
  const scenario = useSimulationStore((state) => state.scenario);
  const contracts = useSimulationStore((state) => state.contracts);
  const trades = useSimulationStore((state) => state.trades);
  const currentPeriod = useSimulationStore((state) => state.currentPeriod);
  const selectedPeriod = useSimulationStore((state) => state.selectedPeriod);
  const setSelectedPeriod = useSimulationStore((state) => state.setSelectedPeriod);
  const orderDraft = useSimulationStore((state) => state.orderDraft);
  const updateOrderDraft = useSimulationStore((state) => state.updateOrderDraft);
  const placeOrder = useSimulationStore((state) => state.placeOrder);
  const isAdviceOn = useSimulationStore((state) => state.isAdviceOn);
  const setAdviceOn = useSimulationStore((state) => state.setAdviceOn);
  const isClosed = useSimulationStore((state) => state.isClosed);
  const heading = useRef<HTMLHeadingElement>(null);
  const [placed, setPlaced] = useState({ message: "", currentPeriod: -1, selectedPeriod: -1 });
  // The confirmation belongs to one quarter at one moment, so it goes away when
  // either the clock or the selected quarter moves.
  const lastOrder =
    placed.currentPeriod === currentPeriod && placed.selectedPeriod === selectedPeriod
      ? placed.message
      : "";
  const openPeriods = getTradablePeriods(scenario, currentPeriod);
  const canTrade = !isClosed && openPeriods.length > 0;
  const period = scenario.periods[selectedPeriod];
  const nextPeriod = openPeriods.find((option) => option.index === selectedPeriod + 1);
  const known = buildKnownPeriodView(scenario, currentPeriod, selectedPeriod);
  const impact = useMemo(
    () => buildOrderImpactPreview(scenario, contracts, trades, currentPeriod, orderDraft),
    [scenario, contracts, trades, currentPeriod, orderDraft]
  );
  const depth = useMemo(
    () => buildRdbDepth(period, consumedLiquidityMwh(trades, period.index)),
    [period, trades]
  );
  const advice = useMemo(
    () =>
      buildDecisionCandidates(scenario, contracts, trades, currentPeriod, 96).find(
        (candidate) => candidate.periodIndex === selectedPeriod
      ),
    [scenario, contracts, trades, currentPeriod, selectedPeriod]
  );

  if (!canTrade) {
    return (
      <section
        aria-labelledby="ticket-title"
        className="rounded-lg border border-border bg-card p-4"
        id="order-ticket"
      >
        <h2 id="ticket-title" className="text-lg font-semibold">
          Order
        </h2>
        <p className="mt-2 leading-relaxed text-muted-foreground">
          {isClosed
            ? "The day is over. Start a new day to trade again."
            : "Trading for today has closed. Step to the end of the day to settle the rest."}
        </p>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="ticket-title"
      className="flex scroll-mt-4 flex-col gap-4 rounded-lg border border-border bg-card p-4"
      id="order-ticket"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2
          ref={heading}
          id="ticket-title"
          tabIndex={-1}
          className="text-lg font-semibold outline-none"
        >
          Order for {period.label}
        </h2>
        <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm text-muted-foreground">
          <Switch checked={isAdviceOn} onCheckedChange={setAdviceOn} />
          Show advice
        </label>
      </div>

      <label className="text-sm text-muted-foreground">
        Delivery
        <select
          className={`${selectClass} metric-tabular mt-1`}
          value={selectedPeriod}
          onChange={(event) => {
            setSelectedPeriod(Number(event.target.value));
          }}
        >
          {openPeriods.map((option) => (
            <option key={option.index} value={option.index}>
              {option.label} to {scenario.periods[option.index + 1]?.label ?? "24:00"}
            </option>
          ))}
        </select>
      </label>

      <BalanceBars
        openMwh={impact.beforeImbalanceMwh}
        systemMw={known.systemOutlookMw}
        isRevealed={false}
      />

      {isAdviceOn && advice ? (
        <Advice
          candidate={advice}
          onUse={() => advice.orderDraft && updateOrderDraft(advice.orderDraft)}
        />
      ) : null}

      <div role="group" aria-label="Side" className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1">
        {(["buy", "sell"] as const).map((side) => (
          <button
            key={side}
            type="button"
            aria-pressed={orderDraft.side === side}
            onClick={() => updateOrderDraft({ side })}
            className="h-10 rounded-md font-semibold text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary aria-pressed:bg-foreground aria-pressed:text-background"
          >
            {side === "buy" ? "Buy" : "Sell"}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm text-muted-foreground">
          Volume, MWh
          <NumberField
            className="metric-tabular mt-1 h-10 text-foreground"
            inputMode="decimal"
            value={orderDraft.volumeMwh}
            onValueChange={(volumeMwh) => updateOrderDraft({ volumeMwh })}
          />
        </label>
        <label className="text-sm text-muted-foreground">
          {orderDraft.side === "buy" ? "Highest price" : "Lowest price"}, PLN
          <NumberField
            className="metric-tabular mt-1 h-10 text-foreground"
            value={orderDraft.limitPrice}
            onValueChange={(limitPrice) => updateOrderDraft({ limitPrice })}
          />
        </label>
        <div className="col-span-2 grid grid-cols-5 gap-2 sm:grid-cols-6">
          <Button
            variant="outline"
            className="col-span-2 h-10 px-2"
            title="Volume that brings this period to zero"
            onClick={() =>
              updateOrderDraft(
                buildClosingOrderDraft(scenario, contracts, trades, currentPeriod, selectedPeriod)
              )
            }
          >
            Close all
          </Button>
          {VOLUMES.map((volume, index) => (
            <Button
              key={volume}
              variant="outline"
              aria-label={`${volume} MWh`}
              className={cn("metric-tabular h-10 px-2", index === 3 && "max-sm:hidden")}
              onClick={() => updateOrderDraft({ volumeMwh: volume })}
            >
              {volume}
            </Button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <Button
          className="h-12 text-base"
          variant={lastOrder && nextPeriod ? "outline" : "default"}
          disabled={!impact.accepted}
          aria-describedby="order-preview"
          onClick={() => {
            placeOrder();
            setPlaced({
              message: useSimulationStore.getState().statusMessage,
              currentPeriod,
              selectedPeriod,
            });
          }}
        >
          {orderDraft.side === "buy" ? "Buy" : "Sell"}
          {impact.accepted ? ` ${formatMwh(impact.volumeMwh)}` : ""}
        </Button>
        <p id="order-preview" className="text-sm leading-relaxed text-muted-foreground">
          {impact.accepted ? (
            <>
              Average price {impact.executionPrice?.toFixed(0)} PLN, expected{" "}
              {impact.pnlImpact < 0 ? "loss" : "gain"}{" "}
              <span className="metric-tabular text-foreground">
                {formatPln(Math.abs(impact.pnlImpact))}
              </span>
              .
              You would be {positionText(impact.afterImbalanceMwh)}.
            </>
          ) : (
            impact.reason
          )}
        </p>
        <p role="status" className="text-sm leading-relaxed text-primary empty:hidden">
          {lastOrder}
        </p>
        {lastOrder && nextPeriod ? (
          <Button
            className="h-12 text-base"
            onClick={() => {
              setSelectedPeriod(nextPeriod.index);
              heading.current?.focus({ preventScroll: true });
            }}
          >
            Go on to {nextPeriod.label}
          </Button>
        ) : null}
      </div>

      <details className="border-t border-border pt-3 text-sm">
        <summary className="cursor-pointer py-1 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary">
          Order book and costs
        </summary>
        <table className="metric-tabular mt-2 w-full text-right">
          <caption className="sr-only">Volume on offer at each price level</caption>
          <thead className="text-muted-foreground">
            <tr>
              <th scope="col" className="py-1 text-left font-normal">
                Volume
              </th>
              <th scope="col" className="py-1 font-normal">
                You sell at
              </th>
              <th scope="col" className="py-1 font-normal">
                You buy at
              </th>
            </tr>
          </thead>
          <tbody>
            {depth.map((level) => (
              <tr key={level.level} className="border-t border-border/60">
                <td className="py-1 text-left">{formatMwh(level.volumeMwh)}</td>
                <td className="py-1">{level.bidPrice.toFixed(0)}</td>
                <td className="py-1">{level.askPrice.toFixed(0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 leading-relaxed text-muted-foreground">
          This order costs {formatPln(impact.spreadCostPln)} in spread and{" "}
          {formatPln(impact.transactionFeePln)} in fees. The imbalance price is expected near{" "}
          {known.expectedImbalancePrice.toFixed(0)} PLN/MWh. You can hold up to {POSITION_LIMIT_MWH}{" "}
          MWh open per period.
        </p>
      </details>
    </section>
  );
}
