import {
  buildStrategyDuelInsights,
  type DecisionLogEntry,
  type StrategyDuelInsight,
} from "./decisions";
import {
  buildKnownPeriodView,
  getScenarioSetupTrades,
  getTransactionFeePlnMwh,
} from "./markets";
import { openingBook } from "./contracts";
import { formatCurrency } from "./format";
import { settlePeriod } from "./settlement";
import type { Contract, CurrencyCode, MarketTrade, PeriodSettlement, Scenario } from "./types";

export type ReplayTimelineKind =
  | "manual-decision"
  | "bot-edge"
  | "imbalance-leak"
  | "good-hedge"
  | "human-edge"
  | "signed-contract";

export type ReplayTone = "positive" | "warning" | "negative" | "neutral";

export interface ReplayAnalysisInput {
  scenario: Scenario;
  contracts: Contract[];
  manualTrades: MarketTrade[];
  scriptTrades: MarketTrade[];
  decisionLog: DecisionLogEntry[];
  currentPeriod: number;
}

export interface ReplayTimelineEvent {
  id: string;
  periodIndex: number;
  label: string;
  kind: ReplayTimelineKind;
  title: string;
  description: string;
  pnlImpact: number;
  riskImpactMwh: number;
  tone: ReplayTone;
  /** The price jumped in a way no forecast showed, so the result was luck. */
  isPriceJump?: boolean;
}

export interface ReplayPeriodInsight {
  periodIndex: number;
  label: string;
  manualPnl: number;
  scriptPnl?: number;
  baselinePnl: number;
  manualImbalanceMwh: number;
  scriptImbalanceMwh?: number;
  baselineImbalanceMwh: number;
  manualMarketPosition: number;
  scriptMarketPosition?: number;
  baselineMarketPosition: number;
  /** Script minus player, on trades alone. Signed contracts are left out. */
  pnlGapToScript?: number;
  pnlGapToBaseline: number;
  /** What contracts signed during the day added in this period. */
  signedContractPnl: number;
  /** Open position the player's trades would leave on the opening book. */
  tradedImbalanceMwh: number;
  /** What the open position earned (or lost) against the day-ahead price. */
  imbalanceResult: number;
  manualTradeCount: number;
  scriptTradeCount: number;
  recommendation: string;
}

export interface ScenarioLesson {
  id: string;
  title: string;
  reason: string;
  periodIndex: number;
  label: string;
  pnlImpact: number;
  tone: ReplayTone;
  recommendation: string;
}

function round(value: number, precision = 2): number {
  return Number(value.toFixed(precision));
}

function clampCurrentPeriod(scenario: Scenario, currentPeriod: number): number {
  return Math.min(Math.max(currentPeriod, 0), scenario.periods.length - 1);
}

function expectedPriceOverride(
  scenario: Scenario,
  currentPeriod: number,
  periodIndex: number
) {
  const knownPeriod = buildKnownPeriodView(scenario, currentPeriod, periodIndex);

  return {
    imbalancePrice: knownPeriod.actualImbalancePrice ?? knownPeriod.expectedImbalancePrice,
  };
}

function replaySettlementForPeriod(
  scenario: Scenario,
  contracts: Contract[],
  trades: MarketTrade[],
  currentPeriod: number,
  periodIndex: number
): PeriodSettlement {
  const period = scenario.periods[periodIndex];
  const basis = period.index <= currentPeriod ? "actual" : "forecast";

  return settlePeriod(
    period,
    contracts,
    trades,
    basis,
    expectedPriceOverride(scenario, currentPeriod, periodIndex)
  );
}

function tradesForPeriod(
  trades: MarketTrade[],
  periodIndex: number,
  actor?: MarketTrade["actor"]
): MarketTrade[] {
  return trades.filter(
    (trade) =>
      trade.accepted &&
      trade.market === "RDB" &&
      trade.periodIndex === periodIndex &&
      (!actor || trade.actor === actor)
  );
}

function recommendationForInsight(insight: {
  pnlGapToScript?: number;
  tradedImbalanceMwh: number;
  scriptImbalanceMwh?: number;
  pnlGapToBaseline: number;
}): string {
  if ((insight.pnlGapToScript ?? 0) > 100) {
    const scriptRisk = Math.abs(insight.scriptImbalanceMwh ?? insight.tradedImbalanceMwh);
    const manualRisk = Math.abs(insight.tradedImbalanceMwh);

    if (scriptRisk < manualRisk) {
      return "The script closed more of this position. The system outlook was against your side.";
    }

    return "The script stayed more open here. The system outlook was on its side.";
  }

  if (insight.pnlGapToBaseline > 100) {
    return "Your trade paid better than leaving the opening book alone.";
  }

  if (insight.pnlGapToBaseline < -100) {
    return "Leaving the position alone would have paid better this time.";
  }

  return "Nothing much was at stake in this period.";
}

export function buildReplayPeriodInsights({
  scenario,
  contracts,
  manualTrades,
  scriptTrades,
  currentPeriod,
}: ReplayAnalysisInput): ReplayPeriodInsight[] {
  const visibleCurrentPeriod = clampCurrentPeriod(scenario, currentPeriod);
  const setupTrades = getScenarioSetupTrades(manualTrades);
  const scriptTape = [...setupTrades, ...scriptTrades];
  const hasScript = scriptTrades.length > 0;
  // Contracts signed during the day are the player's doing, so they are not
  // part of "doing nothing". The day score draws the line in the same place.
  const openingContracts = openingBook(contracts);

  return scenario.periods.slice(0, visibleCurrentPeriod + 1).map((period) => {
    const manual = replaySettlementForPeriod(
      scenario,
      contracts,
      manualTrades,
      visibleCurrentPeriod,
      period.index
    );
    const tradesOnly = replaySettlementForPeriod(
      scenario,
      openingContracts,
      manualTrades,
      visibleCurrentPeriod,
      period.index
    );
    const baseline = replaySettlementForPeriod(
      scenario,
      openingContracts,
      setupTrades,
      visibleCurrentPeriod,
      period.index
    );
    const script = hasScript
      ? replaySettlementForPeriod(
          scenario,
          openingContracts,
          scriptTape,
          visibleCurrentPeriod,
          period.index
        )
      : undefined;
    const pnlGapToScript = script ? round(script.periodPnl - tradesOnly.periodPnl) : undefined;
    const insight = {
      periodIndex: period.index,
      label: period.label,
      manualPnl: manual.periodPnl,
      scriptPnl: script?.periodPnl,
      baselinePnl: baseline.periodPnl,
      manualImbalanceMwh: manual.imbalanceMwh,
      scriptImbalanceMwh: script?.imbalanceMwh,
      baselineImbalanceMwh: baseline.imbalanceMwh,
      manualMarketPosition: manual.marketPosition,
      scriptMarketPosition: script?.marketPosition,
      baselineMarketPosition: baseline.marketPosition,
      pnlGapToScript,
      pnlGapToBaseline: round(manual.periodPnl - baseline.periodPnl),
      signedContractPnl: round(manual.periodPnl - tradesOnly.periodPnl),
      tradedImbalanceMwh: tradesOnly.imbalanceMwh,
      imbalanceResult: round(
        manual.imbalanceMwh * (manual.imbalancePrice - period.rdnPrice)
      ),
      manualTradeCount: tradesForPeriod(manualTrades, period.index, "manual").length,
      scriptTradeCount: tradesForPeriod(scriptTrades, period.index).length,
      recommendation: "",
    };

    return {
      ...insight,
      recommendation: recommendationForInsight(insight),
    };
  });
}

/**
 * What an executed order was worth in the end: the same volume left open would
 * have settled at the imbalance price.
 */
export function realizedDecisionPnl(entry: DecisionLogEntry, scenario: Scenario): number {
  if (!entry.accepted || entry.executionPrice === undefined) {
    return 0;
  }

  const { imbalancePrice } = scenario.periods[entry.periodIndex];
  const margin =
    entry.side === "buy"
      ? imbalancePrice - entry.executionPrice
      : entry.executionPrice - imbalancePrice;

  return round(entry.volumeMwh * (margin - getTransactionFeePlnMwh()));
}

/** Separates the quality of the decision from the luck of the outcome. */
function decisionTitle(entry: DecisionLogEntry, realizedPnl: number): string {
  if (!entry.accepted) {
    return "Order rejected";
  }

  if (entry.pnlImpact > 0) {
    return realizedPnl >= 0 ? "Good call" : "Good call, bad luck";
  }

  return realizedPnl >= 0 ? "Lucky trade" : "Costly trade";
}

function decisionEvents(
  decisionLog: DecisionLogEntry[],
  currentPeriod: number,
  scenario: Scenario
): ReplayTimelineEvent[] {
  return decisionLog
    .filter((entry) => entry.periodIndex <= currentPeriod)
    .map((entry) => {
      const realizedPnl = realizedDecisionPnl(entry, scenario);

      return {
        id: `decision-${entry.id}`,
        periodIndex: entry.periodIndex,
        label: entry.label,
        kind: entry.accepted && realizedPnl > 0 ? "good-hedge" : "manual-decision",
        title: decisionTitle(entry, realizedPnl),
        description: entry.summary,
        pnlImpact: realizedPnl,
        riskImpactMwh: entry.imbalanceReductionMwh,
        tone: !entry.accepted || realizedPnl < 0 ? "negative" : "positive",
      };
    });
}

function botEdgeEvents(
  insights: ReplayPeriodInsight[],
  duelInsights: StrategyDuelInsight[]
): ReplayTimelineEvent[] {
  const duelByPeriod = new Map(
    duelInsights.map((insight) => [insight.periodIndex, insight])
  );

  return insights
    .filter((insight) => (insight.pnlGapToScript ?? 0) > 100)
    .sort((left, right) => (right.pnlGapToScript ?? 0) - (left.pnlGapToScript ?? 0))
    .slice(0, 5)
    .map((insight) => {
      const duelInsight = duelByPeriod.get(insight.periodIndex);

      return {
        id: `bot-edge-${insight.periodIndex}`,
        periodIndex: insight.periodIndex,
        label: insight.label,
        kind: "bot-edge",
        title: duelInsight?.title ?? "Script did better",
        description: duelInsight?.description ?? insight.recommendation,
        pnlImpact: insight.pnlGapToScript ?? 0,
        riskImpactMwh: round(
          Math.abs(insight.tradedImbalanceMwh) -
            Math.abs(insight.scriptImbalanceMwh ?? insight.tradedImbalanceMwh)
        ),
        tone: "warning",
      };
    });
}

/**
 * Periods where the player beat the script.
 *
 * The timeline only ever surfaced the script's wins, and the headline number
 * summed only those, clamped at zero. That is a max-over-noise statistic — it
 * stays positive even against a coin-flip opponent — so the panel could not be
 * won and the player never saw the calls they got right.
 */
function humanEdgeEvents(insights: ReplayPeriodInsight[]): ReplayTimelineEvent[] {
  return insights
    .filter((insight) => (insight.pnlGapToScript ?? 0) < -100)
    .sort((left, right) => (left.pnlGapToScript ?? 0) - (right.pnlGapToScript ?? 0))
    .slice(0, 5)
    .map((insight) => ({
      id: `human-edge-${insight.periodIndex}`,
      periodIndex: insight.periodIndex,
      label: insight.label,
      kind: "human-edge",
      title: "You beat the script",
      description: `Your ${round(Math.abs(insight.tradedImbalanceMwh), 1)} MWh open position beat the script's ${round(
        Math.abs(insight.scriptImbalanceMwh ?? 0),
        1
      )} MWh.`,
      pnlImpact: Math.abs(insight.pnlGapToScript ?? 0),
      riskImpactMwh: 0,
      tone: "positive",
    }));
}

/** One line for everything the player signed, at the quarter it mattered most. */
function signedContractEvents(
  insights: ReplayPeriodInsight[],
  currency: CurrencyCode
): ReplayTimelineEvent[] {
  const total = round(insights.reduce((sum, insight) => sum + insight.signedContractPnl, 0));
  const largest = insights.reduce<ReplayPeriodInsight | undefined>(
    (best, insight) =>
      Math.abs(insight.signedContractPnl) > Math.abs(best?.signedContractPnl ?? 0)
        ? insight
        : best,
    undefined
  );

  if (!largest) {
    return [];
  }

  return [
    {
      id: "signed-contract",
      periodIndex: largest.periodIndex,
      label: largest.label,
      kind: "signed-contract",
      title: "Contracts you signed",
      description: `They ${total < 0 ? "cost" : "earned"} ${formatCurrency(Math.abs(total), currency)} in all. This quarter alone ${
        largest.signedContractPnl < 0 ? "cost" : "earned"
      } ${formatCurrency(Math.abs(largest.signedContractPnl), currency)}.`,
      pnlImpact: total,
      riskImpactMwh: 0,
      tone: total < 0 ? "negative" : "positive",
    },
  ];
}

function imbalanceLeakEvents(
  insights: ReplayPeriodInsight[],
  currency: CurrencyCode
): ReplayTimelineEvent[] {
  return insights
    .filter((insight) => insight.imbalanceResult < -100)
    .sort((left, right) => left.imbalanceResult - right.imbalanceResult)
    .slice(0, 5)
    .map((insight) => ({
      id: `imbalance-leak-${insight.periodIndex}`,
      periodIndex: insight.periodIndex,
      label: insight.label,
      kind: "imbalance-leak",
      title: "Open position went wrong",
      description: `${round(Math.abs(insight.manualImbalanceMwh), 1)} MWh ${
        insight.manualImbalanceMwh > 0 ? "too much" : "short"
      } settled ${formatCurrency(Math.abs(insight.imbalanceResult), currency)} worse than at the day-ahead price.`,
      pnlImpact: insight.imbalanceResult,
      riskImpactMwh: -Math.abs(insight.manualImbalanceMwh),
      tone: "negative",
    }));
}

export function buildReplayTimeline(input: ReplayAnalysisInput): ReplayTimelineEvent[] {
  const visibleCurrentPeriod = clampCurrentPeriod(input.scenario, input.currentPeriod);
  const insights = buildReplayPeriodInsights({
    ...input,
    currentPeriod: visibleCurrentPeriod,
  });
  const duelInsights = buildStrategyDuelInsights(
    input.scenario,
    input.contracts,
    input.manualTrades,
    input.scriptTrades,
    visibleCurrentPeriod
  );

  return [
    ...decisionEvents(input.decisionLog, visibleCurrentPeriod, input.scenario),
    ...botEdgeEvents(insights, duelInsights),
    ...humanEdgeEvents(insights),
    ...signedContractEvents(insights, input.scenario.metadata.currency),
    ...imbalanceLeakEvents(insights, input.scenario.metadata.currency),
  ]
    .sort((left, right) => {
      if (left.periodIndex !== right.periodIndex) {
        return left.periodIndex - right.periodIndex;
      }

      return left.kind.localeCompare(right.kind);
    })
    .map((event, index) => {
      const period = input.scenario.periods[event.periodIndex];
      const { isPriceJump } = period;

      return {
        ...event,
        id: `${event.id}-${index}`,
        isPriceJump,
        description: isPriceJump
          ? `${event.description} The imbalance price jumped to ${formatCurrency(period.imbalancePrice, input.scenario.metadata.currency)}, which no forecast showed.`
          : event.description,
      };
    });
}

function lessonFromEvent(event: ReplayTimelineEvent): ScenarioLesson {
  const lesson = lessonForKind(event);

  return event.isPriceJump
    ? {
        ...lesson,
        recommendation: "Luck, good or bad. Jumps like this come at random, so do not trade for them.",
      }
    : lesson;
}

function lessonForKind(event: ReplayTimelineEvent): ScenarioLesson {
  if (event.kind === "good-hedge") {
    return {
      id: `lesson-${event.id}`,
      title: "Best trade",
      reason: event.description,
      periodIndex: event.periodIndex,
      label: event.label,
      pnlImpact: event.pnlImpact,
      tone: "positive",
      recommendation: "Do the same next time. Trade when the market price beats the expected imbalance price.",
    };
  }

  if (event.kind === "bot-edge") {
    return {
      id: `lesson-${event.id}`,
      title: "Biggest missed trade",
      reason: event.description,
      periodIndex: event.periodIndex,
      label: event.label,
      pnlImpact: event.pnlImpact,
      tone: "warning",
      recommendation: "Compare the market price with the expected imbalance price before you leave a position open.",
    };
  }

  if (event.kind === "signed-contract") {
    return {
      id: `lesson-${event.id}`,
      title: event.title,
      reason: event.description,
      periodIndex: event.periodIndex,
      label: event.label,
      pnlImpact: event.pnlImpact,
      tone: event.tone,
      recommendation: "A contract changes every quarter it covers, so plan the trades around it first.",
    };
  }

  if (event.kind === "imbalance-leak") {
    return {
      id: `lesson-${event.id}`,
      title: "Costliest open position",
      reason: event.description,
      periodIndex: event.periodIndex,
      label: event.label,
      pnlImpact: event.pnlImpact,
      tone: "negative",
      recommendation: "When the system leans the same way as you, close the position before trading ends.",
    };
  }

  return {
    id: `lesson-${event.id}`,
    title: event.title,
    reason: event.description,
    periodIndex: event.periodIndex,
    label: event.label,
    pnlImpact: event.pnlImpact,
    tone: event.tone,
    recommendation: "Check whether the outlook supported the trade, or whether the result was luck.",
  };
}

function rankLessonsByImpact(events: ReplayTimelineEvent[]): ReplayTimelineEvent[] {
  return [
    ...events.filter((event) => event.kind === "signed-contract"),
    ...events
      .filter((event) => event.kind === "imbalance-leak")
      .sort((left, right) => left.pnlImpact - right.pnlImpact)
      .slice(0, 2),
    ...events
      .filter((event) => event.kind === "bot-edge")
      .sort((left, right) => right.pnlImpact - left.pnlImpact)
      .slice(0, 2),
    ...events
      .filter((event) => event.kind === "good-hedge")
      .sort((left, right) => right.pnlImpact - left.pnlImpact)
      .slice(0, 1),
    ...events
      .filter((event) => event.kind === "manual-decision")
      .sort((left, right) => Math.abs(right.pnlImpact) - Math.abs(left.pnlImpact))
      .slice(0, 1),
    ...events,
  ];
}

export function buildScenarioLessons(
  input: ReplayAnalysisInput,
  limit = 5
): ScenarioLesson[] {
  const timeline = buildReplayTimeline(input);
  const selected = rankLessonsByImpact(timeline);
  const lessons = new Map<string, ScenarioLesson>();

  for (const event of selected) {
    if (lessons.size >= limit) {
      break;
    }

    lessons.set(`${event.kind}-${event.periodIndex}`, lessonFromEvent(event));
  }

  return Array.from(lessons.values());
}
