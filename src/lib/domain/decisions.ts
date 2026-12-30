import { openingBook } from "./contracts";
import {
  GATE_CLOSURE_LEAD_PERIODS,
  POSITION_LIMIT_MWH,
  buildKnownPeriodView,
  consumedLiquidityMwh,
  executeOrder,
} from "./markets";
import { settlePeriod } from "./settlement";
import type {
  Contract,
  MarketTrade,
  OrderDraft,
  PeriodSettlement,
  PeriodSnapshot,
  Scenario,
  TradeSide,
} from "./types";

/** Positions smaller than this are not worth a trade. */
const DECISION_BUFFER_MWH = 0.5;
const DECISION_LIQUIDITY_USAGE = 0.75;

export interface OrderImpactPreview {
  accepted: boolean;
  reason: string;
  periodIndex: number;
  label: string;
  side: TradeSide;
  volumeMwh: number;
  limitPrice: number;
  beforeImbalanceMwh: number;
  afterImbalanceMwh: number;
  beforePeriodPnl: number;
  afterPeriodPnl: number;
  pnlImpact: number;
  imbalanceReductionMwh: number;
  executionPrice?: number;
  vwapSlippagePlnMwh: number;
  spreadCostPln: number;
  transactionFeePln: number;
  totalExecutionCostPln: number;
  trade?: MarketTrade;
}

export interface DecisionLogEntry {
  id: string;
  periodIndex: number;
  label: string;
  side: TradeSide;
  volumeMwh: number;
  limitPrice: number;
  accepted: boolean;
  title: string;
  summary: string;
  reason: string;
  /** Average fill price, for accepted orders. */
  executionPrice?: number;
  pnlImpact: number;
  imbalanceReductionMwh: number;
  beforeImbalanceMwh: number;
  afterImbalanceMwh: number;
  priceQuality: "good" | "fair" | "poor" | "rejected";
  exposureChange: "reduced" | "increased" | "unchanged";
  tone: "positive" | "warning" | "negative" | "neutral";
  createdAtLabel: string;
}

export interface StrategyDuelInsight {
  id: string;
  periodIndex: number;
  label: string;
  category: "missed-trade" | "extra-trade" | "wrong-side" | "too-little-volume" | "too-much-volume";
  title: string;
  description: string;
  manualPnl: number;
  scriptPnl: number;
  opportunityPln: number;
}

export interface ScenarioDecisionReport {
  acceptedDecisionCount: number;
  rejectedDecisionCount: number;
  totalDecisionPnlImpact: number;
  totalRiskCutMwh: number;
  avoidableImbalanceCost: number;
  totalPnlGapToScript: number;
  missedOpportunityCount: number;
  bestDecision?: DecisionLogEntry;
  worstDecision?: DecisionLogEntry;
}

export interface DecisionCandidate {
  periodIndex: number;
  label: string;
  expectedNetMwh: number;
  expectedImbalancePnl: number;
  /** Expected system imbalance in MW, negative when the system is short. */
  systemOutlookMw: number;
  rdbBid: number;
  rdbAsk: number;
  liquidityMwh: number;
  recommendation: TradeSide | "hold";
  recommendedVolumeMwh: number;
  recommendedLimitPrice: number;
  expectedPnlImpact: number;
  expectedImbalanceReductionMwh: number;
  rationale: string;
  tone: "positive" | "warning" | "neutral";
  orderDraft?: OrderDraft;
}

function round(value: number, precision = 2): number {
  return Number(value.toFixed(precision));
}

function expectedPriceOverride(scenario: Scenario, currentPeriod: number, periodIndex: number) {
  const knownPeriod = buildKnownPeriodView(scenario, currentPeriod, periodIndex);

  return {
    imbalancePrice: knownPeriod.actualImbalancePrice ?? knownPeriod.expectedImbalancePrice,
  };
}

function buildExpectedSettlement(
  scenario: Scenario,
  contracts: Contract[],
  trades: MarketTrade[],
  currentPeriod: number,
  periodIndex: number
): PeriodSettlement {
  const period = scenario.periods[periodIndex];

  return settlePeriod(
    period,
    contracts,
    trades,
    period.index <= currentPeriod ? "actual" : "forecast",
    expectedPriceOverride(scenario, currentPeriod, periodIndex)
  );
}

export function buildOrderImpactPreview(
  scenario: Scenario,
  contracts: Contract[],
  trades: MarketTrade[],
  currentPeriod: number,
  draft: OrderDraft
): OrderImpactPreview {
  const period = scenario.periods[draft.periodIndex] ?? scenario.periods[currentPeriod];
  const before = buildExpectedSettlement(
    scenario,
    contracts,
    trades,
    currentPeriod,
    period.index
  );
  const execution = executeOrder(
    draft,
    period,
    currentPeriod,
    "manual",
    trades.length,
    consumedLiquidityMwh(trades, draft.periodIndex)
  );

  const after = execution.trade
    ? buildExpectedSettlement(
        scenario,
        contracts,
        [...trades, execution.trade],
        currentPeriod,
        period.index
      )
    : before;
  const breachesLimit =
    Math.abs(after.imbalanceMwh) > POSITION_LIMIT_MWH &&
    Math.abs(after.imbalanceMwh) > Math.abs(before.imbalanceMwh);

  if (!execution.trade || breachesLimit) {
    return {
      accepted: false,
      reason: breachesLimit
        ? `This would leave ${Math.abs(after.imbalanceMwh).toFixed(1)} MWh open. The desk limit is ${POSITION_LIMIT_MWH} MWh per period.`
        : execution.reason,
      periodIndex: period.index,
      label: period.label,
      side: draft.side,
      volumeMwh: draft.volumeMwh,
      limitPrice: draft.limitPrice,
      beforeImbalanceMwh: before.imbalanceMwh,
      afterImbalanceMwh: before.imbalanceMwh,
      beforePeriodPnl: before.periodPnl,
      afterPeriodPnl: before.periodPnl,
      pnlImpact: 0,
      imbalanceReductionMwh: 0,
      vwapSlippagePlnMwh: execution.quote?.vwapSlippagePlnMwh ?? 0,
      spreadCostPln: execution.quote?.spreadCostPln ?? 0,
      transactionFeePln: execution.quote?.transactionFeePln ?? 0,
      totalExecutionCostPln: execution.quote?.totalExecutionCostPln ?? 0,
    };
  }

  return {
    accepted: true,
    reason: execution.reason,
    periodIndex: period.index,
    label: period.label,
    side: draft.side,
    volumeMwh: execution.trade.volumeMwh,
    limitPrice: draft.limitPrice,
    beforeImbalanceMwh: before.imbalanceMwh,
    afterImbalanceMwh: after.imbalanceMwh,
    beforePeriodPnl: before.periodPnl,
    afterPeriodPnl: after.periodPnl,
    pnlImpact: round(after.periodPnl - before.periodPnl),
    imbalanceReductionMwh: round(Math.abs(before.imbalanceMwh) - Math.abs(after.imbalanceMwh)),
    executionPrice: execution.trade.pricePlnMwh,
    vwapSlippagePlnMwh: execution.quote?.vwapSlippagePlnMwh ?? 0,
    spreadCostPln: execution.quote?.spreadCostPln ?? 0,
    transactionFeePln: execution.quote?.transactionFeePln ?? 0,
    totalExecutionCostPln: execution.quote?.totalExecutionCostPln ?? 0,
    trade: execution.trade,
  };
}

function titleForDecision(preview: OrderImpactPreview): string {
  if (!preview.accepted) {
    return "Order rejected";
  }

  if (preview.pnlImpact > 0 && preview.imbalanceReductionMwh > 0) {
    return "Good hedge";
  }

  if (preview.imbalanceReductionMwh > 0) {
    return "Safer, at a price";
  }

  if (preview.imbalanceReductionMwh < 0) {
    return preview.pnlImpact > 0 ? "Took a position" : "Added risk for no expected gain";
  }

  return "Neutral execution";
}

function priceQualityFor(preview: OrderImpactPreview): DecisionLogEntry["priceQuality"] {
  if (!preview.accepted) {
    return "rejected";
  }

  if (preview.pnlImpact > 0 && preview.imbalanceReductionMwh > 0) {
    return "good";
  }

  if (preview.imbalanceReductionMwh > 0) {
    return "fair";
  }

  return "poor";
}

function toneForDecision(preview: OrderImpactPreview): DecisionLogEntry["tone"] {
  if (!preview.accepted) {
    return "negative";
  }

  if (preview.pnlImpact > 0 && preview.imbalanceReductionMwh > 0) {
    return "positive";
  }

  if (preview.imbalanceReductionMwh > 0) {
    return "warning";
  }

  return preview.pnlImpact > 0 ? "neutral" : "negative";
}

export function buildDecisionLogEntry(
  preview: OrderImpactPreview,
  submittedAtLabel: string,
  count: number
): DecisionLogEntry {
  const exposureChange =
    preview.imbalanceReductionMwh > 0
      ? "reduced"
      : preview.imbalanceReductionMwh < 0
        ? "increased"
        : "unchanged";

  return {
    id: `decision-${count + 1}`,
    periodIndex: preview.periodIndex,
    label: preview.label,
    side: preview.side,
    volumeMwh: round(preview.volumeMwh, 1),
    limitPrice: round(preview.limitPrice),
    accepted: preview.accepted,
    title: titleForDecision(preview),
    summary: preview.accepted
      ? `${preview.side === "buy" ? "Bought" : "Sold"} ${round(preview.volumeMwh, 1)} MWh. Your expected open position went from ${round(
          preview.beforeImbalanceMwh,
          1
        )} to ${round(preview.afterImbalanceMwh, 1)} MWh.`
      : preview.reason,
    reason: preview.reason,
    executionPrice: preview.executionPrice,
    pnlImpact: preview.pnlImpact,
    imbalanceReductionMwh: preview.imbalanceReductionMwh,
    beforeImbalanceMwh: preview.beforeImbalanceMwh,
    afterImbalanceMwh: preview.afterImbalanceMwh,
    priceQuality: priceQualityFor(preview),
    exposureChange,
    tone: toneForDecision(preview),
    createdAtLabel: submittedAtLabel,
  };
}

/**
 * An order that closes the open position in a delivery period, as far as the
 * intraday book allows. A flat period gets a 1 MWh buy as a neutral start.
 */
export function buildClosingOrderDraft(
  scenario: Scenario,
  contracts: Contract[],
  trades: MarketTrade[],
  currentPeriod: number,
  periodIndex: number
): OrderDraft {
  const period = scenario.periods[periodIndex];
  const { imbalanceMwh } = buildExpectedSettlement(
    scenario,
    contracts,
    trades,
    currentPeriod,
    periodIndex
  );
  const side: TradeSide = imbalanceMwh > 0 ? "sell" : "buy";
  const openMwh = round(Math.abs(imbalanceMwh), 1);
  const availableMwh = round(
    Math.max(period.liquidityMwh - consumedLiquidityMwh(trades, periodIndex), 0.1),
    1
  );

  return {
    side,
    market: "RDB",
    periodIndex,
    volumeMwh: Math.min(openMwh === 0 ? 1 : openMwh, availableMwh),
    limitPrice: marketableLimitPrice(period, side),
  };
}

/** A limit far enough through the best price to reach the whole book. */
export function marketableLimitPrice(
  period: Pick<PeriodSnapshot, "intradayAsk" | "intradayBid">,
  side: TradeSide
): number {
  const reach = Math.max(8, Math.ceil((period.intradayAsk - period.intradayBid) * 0.4));

  return side === "buy"
    ? Math.ceil(period.intradayAsk + reach)
    : Math.floor(period.intradayBid - reach);
}

function buildRecommendedDraft(
  scenario: Scenario,
  currentPeriod: number,
  settlement: PeriodSettlement
): OrderDraft | undefined {
  const period = scenario.periods[settlement.periodIndex];
  const expectedNetMwh = settlement.imbalanceMwh;

  if (Math.abs(expectedNetMwh) <= DECISION_BUFFER_MWH) {
    return undefined;
  }

  const side: TradeSide = expectedNetMwh > 0 ? "sell" : "buy";
  const volumeMwh = round(
    Math.min(
      Math.abs(expectedNetMwh),
      period.liquidityMwh * DECISION_LIQUIDITY_USAGE
    ),
    1
  );

  if (volumeMwh <= 0.2 || period.index <= currentPeriod) {
    return undefined;
  }

  return {
    side,
    market: "RDB",
    periodIndex: period.index,
    volumeMwh,
    limitPrice: marketableLimitPrice(period, side),
  };
}

function rationaleFor(
  settlement: PeriodSettlement,
  systemOutlookMw: number,
  impact: OrderImpactPreview | undefined
) {
  if (!impact) {
    return "The open position is too small to be worth a trade.";
  }

  if (!impact.accepted) {
    return impact.reason;
  }

  const system =
    systemOutlookMw === 0 ? "balanced" : systemOutlookMw < 0 ? "short of energy" : "in surplus";
  const position = settlement.imbalanceMwh > 0 ? "surplus" : "shortfall";

  if (impact.pnlImpact <= 0) {
    const helpsSystem = settlement.imbalanceMwh * systemOutlookMw < 0;

    return helpsSystem
      ? `The system is expected to be ${system}, so your ${position} should earn more at the imbalance price than in the market.`
      : `The spread and fee cost more than the imbalance price is expected to take from your ${position}.`;
  }

  return `The system is expected to be ${system}, so your ${position} would settle at a worse price than the market offers now.`;
}

export function buildDecisionCandidates(
  scenario: Scenario,
  contracts: Contract[],
  trades: MarketTrade[],
  currentPeriod: number,
  horizonPeriods = 12
): DecisionCandidate[] {
  // Start past the gate: a candidate for a delivery that can no longer be
  // traded is advice the player cannot act on.
  const firstOpenPeriod = currentPeriod + GATE_CLOSURE_LEAD_PERIODS + 1;
  const horizonEnd = Math.min(
    firstOpenPeriod + horizonPeriods - 1,
    scenario.periods.length - 1
  );
  const candidates: DecisionCandidate[] = [];

  for (
    let periodIndex = firstOpenPeriod;
    periodIndex <= horizonEnd;
    periodIndex += 1
  ) {
    const period = scenario.periods[periodIndex];
    const settlement = buildExpectedSettlement(
      scenario,
      contracts,
      trades,
      currentPeriod,
      periodIndex
    );
    const closingDraft = buildRecommendedDraft(scenario, currentPeriod, settlement);
    const closingImpact = closingDraft
      ? buildOrderImpactPreview(scenario, contracts, trades, currentPeriod, closingDraft)
      : undefined;
    // Closing is only advice when it is expected to pay after the spread and
    // the fee. Otherwise the better call is to leave the position open.
    const isWorthClosing = (closingImpact?.pnlImpact ?? 0) > 0;
    const orderDraft = isWorthClosing ? closingDraft : undefined;
    const impact = isWorthClosing ? closingImpact : undefined;
    const { systemOutlookMw } = buildKnownPeriodView(scenario, currentPeriod, periodIndex);
    const recommendation = orderDraft?.side ?? "hold";
    const expectedPnlImpact = impact?.pnlImpact ?? 0;
    const expectedImbalanceReductionMwh = impact?.imbalanceReductionMwh ?? 0;

    candidates.push({
      periodIndex,
      label: period.label,
      expectedNetMwh: settlement.imbalanceMwh,
      expectedImbalancePnl: settlement.imbalancePnl,
      rdbBid: period.intradayBid,
      rdbAsk: period.intradayAsk,
      liquidityMwh: period.liquidityMwh,
      recommendation,
      recommendedVolumeMwh: orderDraft?.volumeMwh ?? 0,
      recommendedLimitPrice: orderDraft?.limitPrice ?? 0,
      expectedPnlImpact,
      expectedImbalanceReductionMwh,
      systemOutlookMw,
      rationale: rationaleFor(settlement, systemOutlookMw, closingImpact),
      tone:
        expectedPnlImpact > 0 && expectedImbalanceReductionMwh > 0
          ? "positive"
          : Math.abs(settlement.imbalanceMwh) > 8
            ? "warning"
            : "neutral",
      orderDraft,
    });
  }

  return candidates;
}

/** The most valuable trade on offer, or the nearest period when none pays. */
export function pickBestDecisionCandidate(candidates: DecisionCandidate[]) {
  return (
    candidates
      .filter((candidate) => candidate.orderDraft)
      .sort((left, right) => right.expectedPnlImpact - left.expectedPnlImpact)[0] ??
    candidates[0]
  );
}

interface AggregatedPeriodTrades {
  periodIndex: number;
  volumeMwh: number;
  averagePrice: number;
  side?: TradeSide;
  submittedAtPeriod?: number;
}

function aggregateRdbTradesByPeriod(trades: MarketTrade[]) {
  return trades
    .filter((trade) => trade.market === "RDB" && trade.accepted)
    .reduce<Map<number, AggregatedPeriodTrades>>((map, trade) => {
      const existing = map.get(trade.periodIndex);
      const existingVolume = existing?.volumeMwh ?? 0;
      const volumeMwh = existingVolume + trade.volumeMwh;
      const weightedPrice =
        ((existing?.averagePrice ?? 0) * existingVolume +
          trade.pricePlnMwh * trade.volumeMwh) /
        volumeMwh;

      map.set(trade.periodIndex, {
        periodIndex: trade.periodIndex,
        volumeMwh,
        averagePrice: round(weightedPrice),
        side: existing?.side && existing.side !== trade.side ? undefined : trade.side,
        submittedAtPeriod:
          existing?.submittedAtPeriod === undefined
            ? trade.submittedAtPeriod
            : Math.min(existing.submittedAtPeriod, trade.submittedAtPeriod),
      });

      return map;
    }, new Map());
}

function insightCategory(
  manual?: AggregatedPeriodTrades,
  script?: AggregatedPeriodTrades
): StrategyDuelInsight["category"] {
  if (!manual) {
    return "missed-trade";
  }

  if (!script) {
    return "extra-trade";
  }

  if (manual.side !== script.side) {
    return "wrong-side";
  }

  return manual.volumeMwh > script.volumeMwh ? "too-much-volume" : "too-little-volume";
}

function insightCopy(
  category: StrategyDuelInsight["category"],
  manual?: AggregatedPeriodTrades,
  script?: AggregatedPeriodTrades
) {
  const manualVolume = `${round(manual?.volumeMwh ?? 0, 1)} MWh`;
  const scriptVolume = `${round(script?.volumeMwh ?? 0, 1)} MWh`;
  const scriptVerb = script?.side === "buy" ? "bought" : "sold";

  switch (category) {
    case "missed-trade":
      return {
        title: "Missed trade",
        description: `The script ${scriptVerb} ${scriptVolume}. You left the position open.`,
      };
    case "extra-trade":
      return {
        title: "Trade that did not pay",
        description: `You traded ${manualVolume}. The script left the position open.`,
      };
    case "wrong-side":
      return {
        title: "Opposite side",
        description: `The script ${scriptVerb} ${scriptVolume} while you went the other way.`,
      };
    case "too-much-volume":
      return {
        title: "Too much volume",
        description: `You traded ${manualVolume}, the script ${scriptVolume}.`,
      };
    case "too-little-volume":
      return {
        title: "Too little volume",
        description: `You traded ${manualVolume}, the script ${scriptVolume}.`,
      };
  }
}

export function buildStrategyDuelInsights(
  scenario: Scenario,
  contracts: Contract[],
  manualTrades: MarketTrade[],
  scriptTrades: MarketTrade[],
  currentPeriod: number,
  limit = 8
): StrategyDuelInsight[] {
  const setupTrades = manualTrades.filter(
    (trade) => trade.actor === "scenario" && trade.market === "RDN"
  );
  const manualByPeriod = aggregateRdbTradesByPeriod(
    manualTrades.filter((trade) => trade.actor === "manual")
  );
  const scriptByPeriod = aggregateRdbTradesByPeriod(scriptTrades);
  // Only periods the player has actually reached can be judged. Without this
  // the panel reported "missed" trades for deliveries still fourteen hours
  // away — at 05:15 it would tell you what you should have done about 20:45.
  const candidatePeriods = new Set<number>(
    [...Array.from(manualByPeriod.keys()), ...Array.from(scriptByPeriod.keys())].filter(
      (periodIndex) => periodIndex <= currentPeriod
    )
  );

  return Array.from(candidatePeriods)
    .map((periodIndex) => {
      const manualPeriodTrades = manualTrades.filter(
        (trade) =>
          trade.periodIndex === periodIndex && trade.market === "RDB" && trade.actor === "manual"
      );
      const scriptPeriodTrades = scriptTrades.filter(
        (trade) => trade.periodIndex === periodIndex && trade.market === "RDB"
      );
      const manualSettlement = buildExpectedSettlement(
        scenario,
        openingBook(contracts),
        [...setupTrades, ...manualPeriodTrades],
        currentPeriod,
        periodIndex
      );
      const scriptSettlement = buildExpectedSettlement(
        scenario,
        openingBook(contracts),
        [...setupTrades, ...scriptPeriodTrades],
        currentPeriod,
        periodIndex
      );
      const opportunityPln = round(scriptSettlement.periodPnl - manualSettlement.periodPnl);
      const manual = manualByPeriod.get(periodIndex);
      const script = scriptByPeriod.get(periodIndex);
      const category = insightCategory(manual, script);
      const copy = insightCopy(category, manual, script);

      return {
        id: `duel-${periodIndex}`,
        periodIndex,
        label: scenario.periods[periodIndex]?.label ?? `${periodIndex + 1}`,
        category,
        title: copy.title,
        description: copy.description,
        manualPnl: manualSettlement.periodPnl,
        scriptPnl: scriptSettlement.periodPnl,
        opportunityPln,
      };
    })
    .filter((insight) => insight.opportunityPln > 50)
    .sort((left, right) => right.opportunityPln - left.opportunityPln)
    .slice(0, limit);
}

export function buildScenarioDecisionReport(
  decisionLog: DecisionLogEntry[],
  insights: StrategyDuelInsight[],
  manualSettlement: { totalPnl: number; imbalancePnl: number },
  scriptSettlement?: { totalPnl: number; imbalancePnl: number }
): ScenarioDecisionReport {
  const accepted = decisionLog.filter((entry) => entry.accepted);
  const rejected = decisionLog.filter((entry) => !entry.accepted);
  const sortedByImpact = [...accepted].sort((left, right) => left.pnlImpact - right.pnlImpact);

  return {
    acceptedDecisionCount: accepted.length,
    rejectedDecisionCount: rejected.length,
    totalDecisionPnlImpact: round(
      accepted.reduce((sum, entry) => sum + entry.pnlImpact, 0)
    ),
    totalRiskCutMwh: round(
      accepted.reduce((sum, entry) => sum + Math.max(entry.imbalanceReductionMwh, 0), 0)
    ),
    // Signed, not clamped at zero. Summing only the periods where the script
    // did better is a max-over-noise statistic: it comes out positive even
    // against a coin-flip opponent, so the panel was unwinnable by
    // construction and never showed the periods the player won.
    avoidableImbalanceCost: scriptSettlement
      ? round(scriptSettlement.imbalancePnl - manualSettlement.imbalancePnl)
      : 0,
    totalPnlGapToScript: scriptSettlement
      ? round(scriptSettlement.totalPnl - manualSettlement.totalPnl)
      : 0,
    missedOpportunityCount: insights.length,
    bestDecision: sortedByImpact.at(-1),
    worstDecision: sortedByImpact[0],
  };
}
