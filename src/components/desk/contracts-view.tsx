"use client";

import { useMemo } from "react";

import { useDeskMetrics } from "@/components/desk/use-desk";
import { Button } from "@/components/ui/button";
import {
  CONTRACT_TEMPLATES,
  evaluateContractPrice,
  evaluateContractVolume,
  offerContract,
} from "@/lib/domain/contracts";
import { formatMwh, formatPln, formatPrice } from "@/lib/domain/format";
import { buildDashboardMetrics, getTradablePeriods } from "@/lib/domain/metrics";
import { signedPln } from "@/lib/domain/round-text";
import type { Contract, MarketTrade, Scenario } from "@/lib/domain/types";
import { useSimulationStore } from "@/lib/store/simulation-store";

/** The rest of the day with this book: average open position and expected result. */
function outlookFor(
  scenario: Scenario,
  contracts: Contract[],
  trades: MarketTrade[],
  currentPeriod: number
) {
  const open = getTradablePeriods(scenario, currentPeriod);
  const { periods, totalPnl } = buildDashboardMetrics(
    scenario,
    contracts,
    trades,
    currentPeriod
  ).projectedSettlement;

  return {
    averageOpenMwh:
      open.reduce((sum, period) => sum + Math.abs(periods[period.index].imbalanceMwh), 0) /
      Math.max(open.length, 1),
    resultPln: totalPnl,
  };
}

function Fact({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground">{name}</dt>
      <dd className="metric-tabular mt-0.5">{children}</dd>
    </div>
  );
}

export function ContractsView() {
  const { signedContracts } = useDeskMetrics();
  const scenario = useSimulationStore((state) => state.scenario);
  const contracts = useSimulationStore((state) => state.contracts);
  const trades = useSimulationStore((state) => state.trades);
  const currentPeriod = useSimulationStore((state) => state.currentPeriod);
  const isClosed = useSimulationStore((state) => state.isClosed);
  const signContract = useSimulationStore((state) => state.signContract);
  const offers = useMemo(() => {
    const before = outlookFor(scenario, contracts, trades, currentPeriod);

    return CONTRACT_TEMPLATES.filter(
      (template) => !contracts.some((contract) => contract.templateId === template.templateId)
    ).map((template) => {
      const offer = isClosed
        ? null
        : offerContract(template.templateId, "offer", scenario, currentPeriod);

      if (!offer) {
        return { template };
      }

      const delivered = scenario.periods.map((period) => ({
        volume: evaluateContractVolume(offer, period, "forecast"),
        price: evaluateContractPrice(offer, period),
      }));
      const volumeMwh = delivered.reduce((sum, period) => sum + period.volume, 0);

      return {
        template,
        terms: {
          from: scenario.periods[offer.deliveryStart].label,
          to: scenario.periods[offer.deliveryEnd + 1]?.label ?? "24:00",
          volumeMwh,
          price:
            delivered.reduce((sum, period) => sum + period.volume * period.price, 0) / volumeMwh,
          before,
          after: outlookFor(scenario, [...contracts, offer], trades, currentPeriod),
        },
      };
    });
  }, [scenario, contracts, trades, currentPeriod, isClosed]);

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <section
        aria-labelledby="book-title"
        className="rounded-lg border border-border bg-card p-4"
      >
        <h2 id="book-title" className="text-lg font-semibold">
          Contracts in your book
        </h2>
        <p className="mt-1 max-w-[65ch] text-sm leading-relaxed text-muted-foreground">
          They decide how much energy you owe or receive in every quarter. Your trades cover the
          rest.
        </p>
        <ul className="mt-3 flex flex-col divide-y divide-border">
          {signedContracts.map((contract) => {
            const source = contracts.find((candidate) => candidate.id === contract.id);

            return (
              <li key={contract.id} className="py-4 first:pt-2 last:pb-0" data-testid="book-contract">
                <h3 className="font-semibold">{source?.name}</h3>
                <p className="text-sm text-muted-foreground">
                  {source?.side === "buy" ? "You buy from" : "You sell to"} {contract.counterparty}
                </p>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                  <Fact name="Delivery">{contract.deliveryPeriod.replace("-", " to ")}</Fact>
                  <Fact name="Volume">{formatMwh(contract.volumeMwh)}</Fact>
                  <Fact name="Average price">{formatPrice(contract.pricePlnMwh)}</Fact>
                  <Fact name="Against day-ahead">{signedPln(contract.mtmPln)}</Fact>
                </dl>
              </li>
            );
          })}
        </ul>
      </section>
      <section
        aria-labelledby="offers-title"
        className="rounded-lg border border-border bg-card p-4"
      >
        <h2 id="offers-title" className="text-lg font-semibold">
          Contracts on offer
        </h2>
        <p className="mt-1 max-w-[65ch] text-sm leading-relaxed text-muted-foreground">
          Signing takes effect from the first open quarter and lasts until the end of the contract.
          You cannot undo it today.
        </p>
        <ul className="mt-3 flex flex-col divide-y divide-border">
          {offers.map(({ template, terms }) => (
            <li
              key={template.templateId}
              className="py-4 first:pt-2 last:pb-0"
              data-testid={`offer-${template.templateId}`}
            >
              <h3 className="font-semibold">{template.name}</h3>
              <p className="mt-1 max-w-[65ch] text-sm leading-relaxed text-muted-foreground">
                {template.rationale} {template.risk}
              </p>
              {terms ? (
                <>
                  <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                    <Fact name="Delivery">
                      {terms.from} to {terms.to}
                    </Fact>
                    <Fact name={template.side === "buy" ? "You buy" : "You sell"}>
                      {formatMwh(terms.volumeMwh)}
                    </Fact>
                    <Fact name="Average price">{formatPrice(terms.price)}</Fact>
                    <Fact name="Average open position">
                      {terms.before.averageOpenMwh.toFixed(1)} to {terms.after.averageOpenMwh.toFixed(1)} MWh
                    </Fact>
                  </dl>
                  <p className="mt-3 text-sm">
                    On today&apos;s forecasts signing it{" "}
                    {terms.after.resultPln < terms.before.resultPln ? "costs" : "earns"} about{" "}
                    <span className="metric-tabular font-semibold">
                      {formatPln(Math.abs(terms.after.resultPln - terms.before.resultPln))}
                    </span>{" "}
                    if you do not trade around it.
                  </p>
                  <Button
                    variant="outline"
                    className="mt-3 h-10 px-4"
                    aria-label={`Sign ${template.name}`}
                    onClick={() => signContract(template.templateId)}
                  >
                    Sign contract
                  </Button>
                </>
              ) : (
                <p className="mt-2 text-sm">Nothing left to deliver today.</p>
              )}
            </li>
          ))}
        </ul>
        {offers.length === 0 ? (
          <p className="mt-3 text-sm">You have signed everything there is.</p>
        ) : null}
      </section>
    </div>
  );
}
