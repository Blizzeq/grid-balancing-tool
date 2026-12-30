import { settleContractsForPeriod } from "./contracts";
import {
  orderDraftSchema,
  type Contract,
  type KnownPeriodView,
  type MarketTrade,
  type OrderDraft,
  type PeriodSnapshot,
  type Scenario,
  type ScenarioCalibrationReport,
  type TradeSide,
} from "./types";

const TRANSACTION_FEE_PLN_MWH = 0.75;
const DAY_AHEAD_HEDGE_RATIO = 0.78;
const MIN_EXECUTABLE_RDB_MWH = 0.1;
const RDB_DEPTH_VOLUME_SHARES = [0.35, 0.35, 0.3] as const;
/**
 * Whole periods between the current one and the first that can still be
 * traded. Intraday trading for delivery in Poland closes 60 minutes ahead, so
 * at 10:45 the first open delivery is 11:45.
 */
export const GATE_CLOSURE_LEAD_PERIODS = 3;

/**
 * Period at which the trading day opens for the player: 10:45, after the
 * day-ahead position is fixed. The script starts here too, so both of them
 * manage the same deliveries.
 */
export const SESSION_START_PERIOD = 43;

/** Largest open position the desk may hold in one delivery period. */
export const POSITION_LIMIT_MWH = 20;

export interface OrderExecution {
  accepted: boolean;
  trade?: MarketTrade;
  reason: string;
  quote?: RdbExecutionQuote;
}

export interface RdbBookLevel {
  level: number;
  bidPrice: number;
  askPrice: number;
  volumeMwh: number;
  cumulativeVolumeMwh: number;
}

export interface RdbFillLevel {
  level: number;
  pricePlnMwh: number;
  volumeMwh: number;
}

export interface RdbExecutionQuote {
  side: TradeSide;
  requestedVolumeMwh: number;
  filledVolumeMwh: number;
  averagePricePlnMwh: number;
  bestPricePlnMwh: number;
  midpointPricePlnMwh: number;
  vwapSlippagePlnMwh: number;
  spreadCostPln: number;
  transactionFeePln: number;
  totalExecutionCostPln: number;
  partialFill: boolean;
  fills: RdbFillLevel[];
}

function round(value: number, precision = 2): number {
  return Number(value.toFixed(precision));
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function clampPeriodIndex(index: number, scenario: Scenario): number {
  return Math.min(Math.max(index, 0), scenario.periods.length - 1);
}

/** Periods of lead time over which the system outlook sharpens. */
const OUTLOOK_HORIZON_PERIODS = 16;

/**
 * PLN/MWh by which the imbalance price moves away from the day-ahead price for
 * each MW of system imbalance. Regressed over 200 seeds of every scenario,
 * where it stays between 0.43 and 0.46.
 */
const IMBALANCE_PRICE_SLOPE = 0.43;

/** Expected system imbalance for a delivery, seen from the current period. */
function systemOutlookMw(period: PeriodSnapshot, currentPeriod: number): number {
  const lead = period.index - currentPeriod - GATE_CLOSURE_LEAD_PERIODS - 1;
  const earliness = clamp(lead / OUTLOOK_HORIZON_PERIODS, 0, 1);

  return round(
    period.systemOutlookLateMw +
      (period.systemOutlookEarlyMw - period.systemOutlookLateMw) * earliness,
    0
  );
}

/**
 * Ex-ante estimate of the imbalance price: the day-ahead price, moved in the
 * direction the system is expected to lean. A short system pushes it up, a
 * long one pushes it down.
 */
function expectedImbalancePrice(period: PeriodSnapshot, outlookMw: number): number {
  return round(period.rdnPrice - outlookMw * IMBALANCE_PRICE_SLOPE);
}

/**
 * Volume already executed against a delivery period's intraday book.
 *
 * Depth is finite: what has been taken is gone until the next period. Without
 * this the same liquidity could be lifted repeatedly and size never cost
 * anything.
 */
export function consumedLiquidityMwh(trades: MarketTrade[], periodIndex: number): number {
  return round(
    trades
      .filter(
        (trade) =>
          trade.accepted && trade.market === "RDB" && trade.periodIndex === periodIndex
      )
      .reduce((sum, trade) => sum + trade.volumeMwh, 0),
    1
  );
}

export function createTradeId(actor: MarketTrade["actor"], periodIndex: number, count: number) {
  return `${actor}-${periodIndex}-${count + 1}`;
}

export function buildKnownPeriodView(
  scenario: Scenario,
  currentPeriod: number,
  targetPeriod: number
): KnownPeriodView {
  const safeTargetPeriod = clampPeriodIndex(targetPeriod, scenario);
  const safeCurrentPeriod = clampPeriodIndex(currentPeriod, scenario);
  const period = scenario.periods[safeTargetPeriod];
  const isSettled = safeTargetPeriod <= safeCurrentPeriod;
  const outlookMw = systemOutlookMw(period, safeCurrentPeriod);

  return {
    periodIndex: period.index,
    label: period.label,
    hour: period.hour,
    forecastGeneration: period.forecastGeneration,
    forecastLoad: period.forecastLoad,
    actualGeneration: isSettled ? period.actualGeneration : null,
    actualLoad: isSettled ? period.actualLoad : null,
    rdnPrice: period.rdnPrice,
    intradayBid: period.intradayBid,
    intradayAsk: period.intradayAsk,
    liquidityMwh: period.liquidityMwh,
    systemOutlookMw: outlookMw,
    expectedImbalancePrice: expectedImbalancePrice(period, outlookMw),
    actualImbalancePrice: isSettled ? period.imbalancePrice : null,
    actualSystemImbalanceMw: isSettled ? period.systemImbalanceMw : null,
    isSettled,
    weather: period.weather,
  };
}

export function buildKnownMarketTape(
  scenario: Scenario,
  currentPeriod: number
): KnownPeriodView[] {
  return scenario.periods.map((period) =>
    buildKnownPeriodView(scenario, currentPeriod, period.index)
  );
}

export function buildDayAheadAuctionTrades(
  scenario: Scenario,
  contracts: Contract[]
): MarketTrade[] {
  return scenario.periods.flatMap((period) => {
    const contractSettlement = settleContractsForPeriod(period, contracts, "forecast");
    const forecastNetMwh = contractSettlement.boughtMwh - contractSettlement.soldMwh;

    if (Math.abs(forecastNetMwh) < 0.05) {
      return [];
    }

    return [
      {
        id: `scenario-rdn-${period.index}`,
        actor: "scenario",
        side: forecastNetMwh > 0 ? "sell" : "buy",
        market: "RDN",
        periodIndex: period.index,
        volumeMwh: round(Math.abs(forecastNetMwh) * DAY_AHEAD_HEDGE_RATIO),
        pricePlnMwh: period.rdnPrice,
        submittedAtPeriod: -1,
        accepted: true,
        reason: "Locked D-1 RDN auction setup.",
      },
    ];
  });
}

export function getScenarioSetupTrades(trades: MarketTrade[]): MarketTrade[] {
  return trades.filter((trade) => trade.actor === "scenario" && trade.market === "RDN");
}

export function buildScenarioCalibrationReport(
  scenario: Scenario
): ScenarioCalibrationReport {
  const prices = scenario.periods.map((period) => period.rdnPrice);
  const spreads = scenario.periods.map((period) => period.intradayAsk - period.intradayBid);
  const averageRdnPrice = prices.reduce((sum, price) => sum + price, 0) / prices.length;
  const variance =
    prices.reduce((sum, price) => sum + (price - averageRdnPrice) ** 2, 0) / prices.length;
  const rdnPriceStdDev = Math.sqrt(variance);
  const averageLiquidityMwh =
    scenario.periods.reduce((sum, period) => sum + period.liquidityMwh, 0) /
    scenario.periods.length;

  return {
    scenarioId: scenario.definition.id,
    averageRdnPrice: round(averageRdnPrice),
    rdnPriceStdDev: round(rdnPriceStdDev),
    minRdnPrice: round(Math.min(...prices)),
    maxRdnPrice: round(Math.max(...prices)),
    negativeRdnPeriods: prices.filter((price) => price < 0).length,
    minBidAskSpread: round(Math.min(...spreads)),
    maxBidAskSpread: round(Math.max(...spreads)),
    averageLiquidityMwh: round(averageLiquidityMwh, 1),
    priceSpikeThreshold: round(Math.max(650, averageRdnPrice + rdnPriceStdDev * 1.5)),
  };
}

/**
 * @param consumedMwh volume already executed in this delivery period. It is
 *   taken off the best level first, so splitting an order into small pieces
 *   costs the same as sending it whole.
 */
export function buildRdbDepth(period: PeriodSnapshot, consumedMwh = 0): RdbBookLevel[] {
  const spread = Math.max(period.intradayAsk - period.intradayBid, 1);
  const priceStep = Math.max(2, spread * 0.2);
  let unallocated = period.liquidityMwh;
  let consumed = consumedMwh;
  let cumulative = 0;

  return RDB_DEPTH_VOLUME_SHARES.map((share, index) => {
    const isLastLevel = index === RDB_DEPTH_VOLUME_SHARES.length - 1;
    const fullVolume = isLastLevel ? unallocated : round(period.liquidityMwh * share, 1);
    const taken = Math.min(consumed, fullVolume);
    const volumeMwh = round(fullVolume - taken, 1);

    unallocated = round(unallocated - fullVolume, 1);
    consumed = round(consumed - taken, 1);
    cumulative = round(cumulative + volumeMwh, 1);

    return {
      level: index + 1,
      bidPrice: round(period.intradayBid - priceStep * index),
      askPrice: round(period.intradayAsk + priceStep * index),
      volumeMwh,
      cumulativeVolumeMwh: cumulative,
    };
  });
}

export function quoteRdbOrder(
  draft: OrderDraft,
  period: PeriodSnapshot,
  consumedMwh = 0
): RdbExecutionQuote {
  const depth = buildRdbDepth(period, consumedMwh);
  const midpointPricePlnMwh = (period.intradayBid + period.intradayAsk) / 2;
  const bestPricePlnMwh = draft.side === "buy" ? depth[0]?.askPrice ?? 0 : depth[0]?.bidPrice ?? 0;
  const fills: RdbFillLevel[] = [];
  let remainingVolumeMwh = draft.volumeMwh;

  for (const level of depth) {
    const pricePlnMwh = draft.side === "buy" ? level.askPrice : level.bidPrice;
    const insideLimit =
      draft.side === "buy" ? pricePlnMwh <= draft.limitPrice : pricePlnMwh >= draft.limitPrice;

    if (!insideLimit || remainingVolumeMwh <= 0) {
      break;
    }

    const volumeMwh = Math.min(remainingVolumeMwh, level.volumeMwh);

    if (volumeMwh > 0) {
      fills.push({
        level: level.level,
        pricePlnMwh,
        volumeMwh: round(volumeMwh, 1),
      });
    }

    remainingVolumeMwh = round(remainingVolumeMwh - volumeMwh, 1);
  }

  const filledVolumeMwh = round(
    fills.reduce((sum, fill) => sum + fill.volumeMwh, 0),
    1
  );
  const weightedPrice = fills.reduce(
    (sum, fill) => sum + fill.volumeMwh * fill.pricePlnMwh,
    0
  );
  const averagePricePlnMwh =
    filledVolumeMwh > 0 ? round(weightedPrice / filledVolumeMwh) : 0;
  const vwapSlippagePlnMwh =
    filledVolumeMwh > 0
      ? round(
          draft.side === "buy"
            ? averagePricePlnMwh - bestPricePlnMwh
            : bestPricePlnMwh - averagePricePlnMwh
        )
      : 0;
  const spreadCostPln =
    filledVolumeMwh > 0
      ? round(
          filledVolumeMwh *
            (draft.side === "buy"
              ? averagePricePlnMwh - midpointPricePlnMwh
              : midpointPricePlnMwh - averagePricePlnMwh)
        )
      : 0;
  const transactionFeePln = round(filledVolumeMwh * TRANSACTION_FEE_PLN_MWH);

  return {
    side: draft.side,
    requestedVolumeMwh: round(draft.volumeMwh, 1),
    filledVolumeMwh,
    averagePricePlnMwh,
    bestPricePlnMwh,
    midpointPricePlnMwh: round(midpointPricePlnMwh),
    vwapSlippagePlnMwh,
    spreadCostPln,
    transactionFeePln,
    totalExecutionCostPln: round(spreadCostPln + transactionFeePln),
    partialFill: filledVolumeMwh < draft.volumeMwh,
    fills,
  };
}

export function executeOrder(
  draft: OrderDraft,
  period: PeriodSnapshot,
  submittedAtPeriod: number,
  actor: MarketTrade["actor"],
  tradeCount: number,
  consumedMwh = 0
): OrderExecution {
  const parsed = orderDraftSchema.safeParse(draft);

  if (!parsed.success) {
    return {
      accepted: false,
      reason: parsed.error.issues[0]?.message ?? "Invalid order.",
    };
  }

  if (draft.market !== "RDB") {
    return {
      accepted: false,
      reason: "The day-ahead auction is over. Only the intraday market is open.",
    };
  }

  if (draft.periodIndex <= submittedAtPeriod + GATE_CLOSURE_LEAD_PERIODS) {
    return {
      accepted: false,
      reason: "Trading for this quarter has closed. It ends an hour before delivery.",
    };
  }

  const quote = quoteRdbOrder(draft, period, consumedMwh);

  if (quote.filledVolumeMwh < MIN_EXECUTABLE_RDB_MWH) {
    const best = buildRdbDepth(period, consumedMwh).find(
      (level) => level.volumeMwh >= MIN_EXECUTABLE_RDB_MWH
    );

    return {
      accepted: false,
      reason:
        !best
          ? "Nothing is left on offer for this quarter."
          : draft.side === "buy"
            ? `The cheapest offer is ${best.askPrice.toFixed(0)} PLN. Raise your highest price to buy.`
            : `The best bid is ${best.bidPrice.toFixed(0)} PLN. Lower your lowest price to sell.`,
      quote,
    };
  }

  return {
    accepted: true,
    reason:
      quote.partialFill
        ? `Partial fill: ${quote.filledVolumeMwh.toFixed(1)} of ${quote.requestedVolumeMwh.toFixed(
            1
          )} MWh matched across ${quote.fills.length} RDB depth levels.`
        : `Filled at ${quote.fills.length} price ${quote.fills.length === 1 ? "level" : "levels"}.`,
    quote,
    trade: {
      id: createTradeId(actor, draft.periodIndex, tradeCount),
      actor,
      side: draft.side,
      market: draft.market,
      periodIndex: draft.periodIndex,
      volumeMwh: quote.filledVolumeMwh,
      pricePlnMwh: quote.averagePricePlnMwh,
      submittedAtPeriod,
      accepted: true,
    },
  };
}

export function getTransactionFeePlnMwh(): number {
  return TRANSACTION_FEE_PLN_MWH;
}
