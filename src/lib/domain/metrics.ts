import {
  evaluateContractPrice,
  evaluateContractVolume,
  settleContractsForPeriod,
  openingBook,
} from "./contracts";
import {
  GATE_CLOSURE_LEAD_PERIODS,
  POSITION_LIMIT_MWH,
  buildKnownPeriodView,
  buildScenarioCalibrationReport,
} from "./markets";
import { aggregateSettlements, settlePeriod, settlePortfolio } from "./settlement";
import type {
  Contract,
  DashboardMetrics,
  DashboardSeriesPoint,
  MarketTrade,
  PeriodSettlement,
  PnlWaterfallEntry,
  RiskAlert,
  Scenario,
  SignedContractMetric,
} from "./types";

function clampPeriodIndex(index: number, scenario: Scenario): number {
  return Math.min(Math.max(index, 0), scenario.periods.length - 1);
}

function round(value: number, precision = 2): number {
  return Number(value.toFixed(precision));
}

function buildProjectedSettlement(
  scenario: Scenario,
  contracts: Contract[],
  trades: MarketTrade[],
  currentPeriod: number
) {
  const safeCurrentPeriod = clampPeriodIndex(currentPeriod, scenario);
  const projectedPeriods = scenario.periods.map((period) => {
    const knownPeriod = buildKnownPeriodView(scenario, safeCurrentPeriod, period.index);
    const isSettled = period.index <= safeCurrentPeriod;

    return settlePeriod(
      period,
      contracts,
      trades,
      isSettled ? "actual" : "forecast",
      {
        imbalancePrice:
          knownPeriod.actualImbalancePrice ?? knownPeriod.expectedImbalancePrice,
      }
    );
  });

  return aggregateSettlements(projectedPeriods);
}

function productLabel(contract: Contract): string {
  if (contract.type === "forward-otc") {
    return contract.volumeFormula.kind === "fixed" && contract.volumeFormula.peakOnly
      ? "PEAK"
      : "BASE";
  }

  if (contract.type === "ppa-pay-as-produced") {
    return "PPA";
  }

  if (contract.type === "retail-load") {
    return "LOAD";
  }

  if (contract.type === "flexible-swing") {
    return "SWING";
  }

  return "SHAPED";
}

function buildSignedContracts(
  scenario: Scenario,
  contracts: Contract[],
  currentPeriod: number
): SignedContractMetric[] {
  const safeCurrentPeriod = clampPeriodIndex(currentPeriod, scenario);

  return contracts.map((contract) => {
    const activePeriods = scenario.periods.filter(
      (period) => period.index >= contract.deliveryStart && period.index <= contract.deliveryEnd
    );
    const volumeMwh = activePeriods.reduce(
      (total, period) => total + evaluateContractVolume(contract, period, "forecast"),
      0
    );
    const weightedPrice = activePeriods.reduce((total, period) => {
      const volume = evaluateContractVolume(contract, period, "forecast");
      return total + volume * evaluateContractPrice(contract, period);
    }, 0);
    const averagePrice = volumeMwh > 0 ? weightedPrice / volumeMwh : 0;
    const mtmSign = contract.side === "buy" ? 1 : -1;
    // Each quarter is marked against its own day-ahead price. Marking the whole
    // day at one quarter's price made the value swing with the clock.
    const mtmPln = activePeriods.reduce((total, period) => {
      const volume = evaluateContractVolume(contract, period, "forecast");
      return (
        total +
        volume * (period.rdnPrice - evaluateContractPrice(contract, period)) * mtmSign
      );
    }, 0);

    return {
      id: contract.id,
      counterparty: contract.counterparty,
      product: productLabel(contract),
      deliveryPeriod: `${scenario.periods[contract.deliveryStart]?.label ?? "00:00"}-${
        scenario.periods[contract.deliveryEnd + 1]?.label ?? "24:00"
      }`,
      volumeMwh: round(volumeMwh, 1),
      pricePlnMwh: round(averagePrice, 2),
      status: safeCurrentPeriod <= contract.deliveryEnd ? "Active" : "Expired",
      mtmPln: round(mtmPln),
    };
  });
}

export function buildPnlWaterfall(settlement: {
  contractPnl: number;
  marketPnl: number;
  imbalancePnl: number;
  transactionFees: number;
  totalPnl: number;
}): PnlWaterfallEntry[] {
  // Service fees are what customers pay this company, so they stay with the
  // contracts. The market result already includes the trading fee, which is
  // taken back out here to be shown once, in its own bar.
  return [
    {
      name: "Contracts",
      value: round(settlement.contractPnl),
      kind: "component",
    },
    {
      name: "Market",
      value: round(settlement.marketPnl + settlement.transactionFees),
      kind: "component",
    },
    { name: "Imbalance", value: settlement.imbalancePnl, kind: "component" },
    {
      name: "Fees",
      value: round(-settlement.transactionFees),
      kind: "component",
    },
    { name: "Total", value: settlement.totalPnl, kind: "total" },
  ];
}

export function buildRiskAlerts(
  metrics: Pick<
    DashboardMetrics,
    "currentPositionMwh" | "projectedSettlement" | "maxPositionLimitMwh"
  >,
  scenario: Scenario,
  currentPeriod: number
): RiskAlert[] {
  const safeCurrentPeriod = clampPeriodIndex(currentPeriod, scenario);
  const now = scenario.periods[safeCurrentPeriod]?.label ?? "00:00";
  const calibration = buildScenarioCalibrationReport(scenario);
  const priceUnit = `${scenario.metadata.currency}/MWh`;
  const horizon = metrics.projectedSettlement.periods.slice(
    safeCurrentPeriod,
    Math.min(safeCurrentPeriod + 12, scenario.periods.length)
  );
  const riskPeriod = horizon.reduce<PeriodSettlement | undefined>(
    (candidate, period) =>
      !candidate || Math.abs(period.imbalanceMwh) > Math.abs(candidate.imbalanceMwh)
        ? period
        : candidate,
    undefined
  );
  const priceSpike = horizon.find(
    (period) =>
      period.imbalancePrice > calibration.priceSpikeThreshold ||
      scenario.periods[period.periodIndex].intradayAsk > calibration.priceSpikeThreshold
  );
  const current = metrics.projectedSettlement.periods[safeCurrentPeriod];
  const missPercent = (actual: number, forecast: number) =>
    forecast > 0 ? ((actual - forecast) / forecast) * 100 : 0;
  const loadDeviation = missPercent(current.actualLoad, current.forecastLoad);
  const generationDeviation = missPercent(current.actualGeneration, current.forecastGeneration);
  const positionUtilization =
    Math.abs(metrics.currentPositionMwh) / metrics.maxPositionLimitMwh;

  return [
    {
      id: "imbalance-risk",
      title: "Open position",
      description: riskPeriod
        ? `Largest in the next 3 hours is ${riskPeriod.imbalanceMwh.toFixed(1)} MWh, at ${riskPeriod.label}.`
        : "Nothing open in the next 3 hours.",
      timeLabel: now,
      tone:
        riskPeriod && Math.abs(riskPeriod.imbalanceMwh) > 18
          ? "danger"
          : riskPeriod && Math.abs(riskPeriod.imbalanceMwh) > 8
            ? "warning"
            : "info",
    },
    {
      id: "position-limit",
      title: "Position limit",
      description: `This quarter uses ${(positionUtilization * 100).toFixed(0)}% of the ${metrics.maxPositionLimitMwh} MWh limit.`,
      timeLabel: now,
      tone:
        positionUtilization > 0.9 ? "danger" : positionUtilization > 0.75 ? "warning" : "info",
    },
    {
      id: "gate-closure",
      title: "Gate closure",
      description:
        safeCurrentPeriod >= scenario.periods.length - 1
          ? "The day is over."
          : `Trading closes an hour before delivery. First open delivery is ${
              getTradablePeriods(scenario, safeCurrentPeriod)[0]?.label ?? "tomorrow"
            }.`,
      timeLabel: now,
      tone: safeCurrentPeriod >= scenario.periods.length - 2 ? "warning" : "info",
    },
    {
      id: "price-spike",
      title: "Price spike",
      description: priceSpike
        ? `Imbalance price near ${priceSpike.imbalancePrice.toFixed(0)} ${priceUnit} expected at ${priceSpike.label}.`
        : `Nothing above ${calibration.priceSpikeThreshold.toFixed(0)} ${priceUnit} expected in the next 3 hours.`,
      timeLabel: now,
      tone: priceSpike ? "warning" : "info",
    },
    {
      id: "forecast-deviation",
      title: "Forecast miss",
      description: `Demand is ${loadDeviation.toFixed(1)}% and generation ${generationDeviation.toFixed(1)}% off the forecast.`,
      timeLabel: now,
      tone:
        Math.max(Math.abs(loadDeviation), Math.abs(generationDeviation)) > 12
          ? "danger"
          : Math.max(Math.abs(loadDeviation), Math.abs(generationDeviation)) > 6
            ? "warning"
            : "info",
    },
  ];
}

/** Forecast and metered volumes of this book, not of the whole scenario. */
function buildBookSeries(
  scenario: Scenario,
  contracts: Contract[],
  currentPeriod: number,
  key: "loadMwh" | "generationMwh"
): DashboardSeriesPoint[] {
  return scenario.periods.map((period) => ({
    label: period.label,
    forecast: round(settleContractsForPeriod(period, contracts, "forecast")[key]),
    actual:
      period.index <= currentPeriod
        ? round(settleContractsForPeriod(period, contracts, "actual")[key])
        : null,
  }));
}

export function getTradablePeriods(scenario: Scenario, currentPeriod: number) {
  return scenario.periods.slice(
    Math.min(
      clampPeriodIndex(currentPeriod, scenario) + GATE_CLOSURE_LEAD_PERIODS + 1,
      scenario.periods.length
    ),
    scenario.periods.length
  );
}

export function buildDashboardMetrics(
  scenario: Scenario,
  contracts: Contract[],
  trades: MarketTrade[],
  currentPeriod: number
): DashboardMetrics {
  const safeCurrentPeriod = clampPeriodIndex(currentPeriod, scenario);
  const realizedPeriods = scenario.periods.slice(0, safeCurrentPeriod + 1);
  const realizedSettlement = settlePortfolio(realizedPeriods, contracts, trades);
  const projectedSettlement = buildProjectedSettlement(
    scenario,
    contracts,
    trades,
    safeCurrentPeriod
  );
  const fullActualSettlement = settlePortfolio(scenario.periods, contracts, trades);
  const currentSettlement =
    projectedSettlement.periods[safeCurrentPeriod] ?? projectedSettlement.periods.at(-1);
  const signedContracts = buildSignedContracts(scenario, contracts, safeCurrentPeriod);
  const baseMetrics = {
    maxPositionLimitMwh: POSITION_LIMIT_MWH,
    currentPositionMwh: currentSettlement?.imbalanceMwh ?? 0,
    currentContractedMwh: currentSettlement?.contractedPosition ?? 0,
    currentMarketMwh: currentSettlement?.marketPosition ?? 0,
    currentImbalanceMwh: currentSettlement?.imbalanceMwh ?? 0,
    realizedSettlement,
    projectedSettlement,
    fullActualSettlement,
    balanceSeries: projectedSettlement.periods.map((period) => ({
      label: period.label,
      portfolio: period.periodIndex <= safeCurrentPeriod ? period.imbalanceMwh : null,
      projected: period.periodIndex >= safeCurrentPeriod ? period.imbalanceMwh : null,
      upper: POSITION_LIMIT_MWH,
      lower: -POSITION_LIMIT_MWH,
    })),
    loadSeries: buildBookSeries(scenario, contracts, safeCurrentPeriod, "loadMwh"),
    generationSeries: buildBookSeries(scenario, contracts, safeCurrentPeriod, "generationMwh"),
    pnlWaterfall: buildPnlWaterfall(projectedSettlement),
    riskAlerts: [] as RiskAlert[],
    signedContracts,
  };

  return {
    ...baseMetrics,
    riskAlerts: buildRiskAlerts(baseMetrics, scenario, safeCurrentPeriod),
  };
}

export interface DayScore {
  /** Result with the player's trades and contracts. */
  resultPln: number;
  /** Result of leaving the opening book alone. */
  baselinePln: number;
  /** What the player's decisions added on top of the baseline. */
  valueAddedPln: number;
}

/**
 * The day's total depends mostly on the weather and the opening book, which the
 * player does not control. The score is the part they do: the result compared
 * with leaving the same book alone, over the periods settled so far.
 */
export function buildDayScore(
  scenario: Scenario,
  contracts: Contract[],
  trades: MarketTrade[],
  currentPeriod: number
): DayScore {
  const settledPeriods = scenario.periods.slice(0, clampPeriodIndex(currentPeriod, scenario) + 1);
  const resultPln = settlePortfolio(settledPeriods, contracts, trades).totalPnl;
  const baselinePln = settlePortfolio(
    settledPeriods,
    openingBook(contracts),
    trades.filter((trade) => trade.actor === "scenario")
  ).totalPnl;

  return { resultPln, baselinePln, valueAddedPln: round(resultPln - baselinePln) };
}
