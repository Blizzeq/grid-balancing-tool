"use client";

import { useMemo } from "react";

import { openingBook } from "@/lib/domain/contracts";
import { buildDashboardMetrics, buildDayScore } from "@/lib/domain/metrics";
import { getScenarioSetupTrades } from "@/lib/domain/markets";
import { runAutopilot } from "@/lib/domain/strategy";
import { useSimulationStore } from "@/lib/store/simulation-store";

/**
 * The script's orders up to now. It trades the opening book and signs nothing. Its later orders depend on forecasts the
 * player has not seen yet, so they stay hidden until their time comes.
 */
export function useScriptTrades() {
  const scenario = useSimulationStore((state) => state.scenario);
  const contracts = useSimulationStore((state) => state.contracts);
  const trades = useSimulationStore((state) => state.trades);
  const currentPeriod = useSimulationStore((state) => state.currentPeriod);
  const setupTrades = useMemo(() => getScenarioSetupTrades(trades), [trades]);
  const wholeDay = useMemo(
    () => runAutopilot(scenario, openingBook(contracts), undefined, setupTrades).trades,
    [scenario, contracts, setupTrades]
  );

  return useMemo(
    () => wholeDay.filter((trade) => trade.submittedAtPeriod <= currentPeriod),
    [wholeDay, currentPeriod]
  );
}

export function useDeskMetrics() {
  const scenario = useSimulationStore((state) => state.scenario);
  const contracts = useSimulationStore((state) => state.contracts);
  const trades = useSimulationStore((state) => state.trades);
  const currentPeriod = useSimulationStore((state) => state.currentPeriod);

  return useMemo(
    () => buildDashboardMetrics(scenario, contracts, trades, currentPeriod),
    [scenario, contracts, trades, currentPeriod]
  );
}

/** What the player and the script have added so far, from the same opening book. */
export function useScores() {
  const scenario = useSimulationStore((state) => state.scenario);
  const contracts = useSimulationStore((state) => state.contracts);
  const trades = useSimulationStore((state) => state.trades);
  const currentPeriod = useSimulationStore((state) => state.currentPeriod);
  const scriptTrades = useScriptTrades();

  return useMemo(
    () => ({
      you: buildDayScore(scenario, contracts, trades, currentPeriod),
      script: buildDayScore(
        scenario,
        openingBook(contracts),
        [...getScenarioSetupTrades(trades), ...scriptTrades],
        currentPeriod
      ),
      yourTradeCount: trades.filter((trade) => trade.actor === "manual").length,
      scriptTradeCount: scriptTrades.length,
    }),
    [scenario, contracts, trades, currentPeriod, scriptTrades]
  );
}
