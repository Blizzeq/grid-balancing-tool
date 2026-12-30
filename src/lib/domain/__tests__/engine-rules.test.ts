import { beforeEach, describe, expect, it } from "vitest";

import { createDefaultContracts, evaluateContractVolume, offerContract } from "../contracts";
import {
  buildDecisionCandidates,
  buildDecisionLogEntry,
  buildOrderImpactPreview,
} from "../decisions";
import {
  GATE_CLOSURE_LEAD_PERIODS,
  POSITION_LIMIT_MWH,
  SESSION_START_PERIOD,
  buildDayAheadAuctionTrades,
  quoteRdbOrder,
  buildKnownPeriodView,
} from "../markets";
import { buildDashboardMetrics, buildDayScore, buildPnlWaterfall, getTradablePeriods } from "../metrics";
import { PORTFOLIOS } from "../portfolios";
import {
  buildReplayPeriodInsights,
  buildReplayTimeline,
  buildScenarioLessons,
  realizedDecisionPnl,
} from "../replay";
import { SCENARIOS, createDefaultScenarioConfig, createScenario, imbalancePriceFor } from "../scenarios";
import { settlePeriod, settlePortfolio } from "../settlement";
import { runAutopilot } from "../strategy";
import type { MarketTrade, OrderDraft, ScenarioId } from "../types";
import { useSimulationStore } from "../../store/simulation-store";

function openDay(scenarioId: ScenarioId, seed?: number) {
  const scenario = createScenario(
    scenarioId,
    seed ? { ...createDefaultScenarioConfig(scenarioId), seed } : undefined
  );
  const contracts = createDefaultContracts();

  return { scenario, contracts, trades: buildDayAheadAuctionTrades(scenario, contracts) };
}

function correlation(left: number[], right: number[]): number {
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const [meanLeft, meanRight] = [mean(left), mean(right)];
  const covariance = mean(left.map((value, i) => (value - meanLeft) * (right[i] - meanRight)));
  const deviation = (values: number[], average: number) =>
    Math.sqrt(mean(values.map((value) => (value - average) ** 2)));

  return covariance / (deviation(left, meanLeft) * deviation(right, meanRight));
}

describe("system outlook", () => {
  it("tracks the outturn, and does so better close to delivery", () => {
    const outturn: number[] = [];
    const early: number[] = [];
    const late: number[] = [];

    for (const { id } of SCENARIOS) {
      for (let seed = 1; seed <= 10; seed += 1) {
        for (const period of openDay(id, seed * 4999).scenario.periods) {
          outturn.push(period.systemImbalanceMw);
          early.push(period.systemOutlookEarlyMw);
          late.push(period.systemOutlookLateMw);
        }
      }
    }

    expect(correlation(early, outturn)).toBeGreaterThan(0.35);
    expect(correlation(early, outturn)).toBeLessThan(0.55);
    expect(correlation(late, outturn)).toBeGreaterThan(0.7);
    expect(correlation(late, outturn)).toBeLessThan(0.9);
  });

  it("puts the expected imbalance price above day-ahead when the system looks short", () => {
    const { scenario } = openDay("wind-drop");

    for (const period of scenario.periods.slice(SESSION_START_PERIOD + 2)) {
      const known = buildKnownPeriodView(scenario, SESSION_START_PERIOD, period.index);
      const premium = known.expectedImbalancePrice - known.rdnPrice;

      expect(Math.sign(premium)).toBe(-Math.sign(known.systemOutlookMw) || 0);
    }
  });
});

describe("desk script", () => {
  it("starts when the player does", () => {
    const { scenario, contracts } = openDay("wind-drop");
    const { trades } = runAutopilot(scenario, contracts);

    expect(trades.length).toBeGreaterThan(0);
    expect(
      Math.min(...trades.map((trade) => trade.submittedAtPeriod))
    ).toBeGreaterThanOrEqual(SESSION_START_PERIOD);
  });

  // Forecast errors last for hours, so single days go either way. What has to
  // hold is that trading on the outlook pays over many days.
  it("earns money over many days in every scenario", () => {
    for (const { id } of SCENARIOS) {
      let valueAdded = 0;

      for (let seed = 1; seed <= 40; seed += 1) {
        const { scenario, contracts, trades } = openDay(id, seed * 4999);

        valueAdded +=
          runAutopilot(scenario, contracts).settlement.totalPnl -
          settlePortfolio(scenario.periods, contracts, trades).totalPnl;
      }

      expect(valueAdded, id).toBeGreaterThan(0);
    }
  });
});

describe("contracts signed during the day", () => {
  it("deliver nothing in periods whose gate has closed", () => {
    const { scenario } = openDay("sunny-negative");
    const contract = offerContract("peak-shaped-sell", "test", scenario, 60)!;

    expect(contract.deliveryStart).toBe(60 + GATE_CLOSURE_LEAD_PERIODS + 1);
    expect(
      scenario.periods
        .slice(0, contract.deliveryStart)
        .every((period) => evaluateContractVolume(contract, period, "actual") === 0)
    ).toBe(true);
  });

  it("are priced around the market, so signing is not free money", () => {
    for (const { id } of SCENARIOS) {
      const { scenario } = openDay(id);

      for (const templateId of ["peak-shaped-sell", "base-forward-buy", "swing-flex-buy"]) {
        const contract = offerContract(templateId, "test", scenario, SESSION_START_PERIOD)!;
        const metrics = buildDashboardMetrics(scenario, [contract], [], SESSION_START_PERIOD);
        const [{ mtmPln, volumeMwh }] = metrics.signedContracts;

        expect(mtmPln / volumeMwh, `${id} ${templateId}`).toBeLessThan(0);
        expect(mtmPln / volumeMwh, `${id} ${templateId}`).toBeGreaterThan(-8);
      }
    }
  });

  it("cannot be signed once there is nothing left to deliver", () => {
    const { scenario } = openDay("sunny-negative");

    expect(offerContract("peak-shaped-sell", "test", scenario, 86)).toBeNull();
    expect(offerContract("base-forward-buy", "test", scenario, 95)).toBeNull();
  });
});

describe("profit and loss", () => {
  it("adds up: the waterfall components equal the total", () => {
    for (const { id } of SCENARIOS) {
      for (const portfolio of PORTFOLIOS) {
        const scenario = createScenario(id);
        const contracts = createDefaultContracts(portfolio.defaultContractTemplateIds);
        const settlement = runAutopilot(scenario, contracts).settlement;
        const bars = buildPnlWaterfall(settlement);
        const components = bars
          .filter((bar) => bar.kind === "component")
          .reduce((sum, bar) => sum + bar.value, 0);

        expect(components).toBeCloseTo(settlement.totalPnl, 0);
      }
    }
  });

  it("adds up to the same score in the review, also after signing a contract", () => {
    const { scenario, contracts, trades } = openDay("wind-drop");
    const signed = offerContract("peak-shaped-sell", "x", scenario, SESSION_START_PERIOD);
    const book = signed ? [...contracts, signed] : contracts;
    const rows = buildReplayPeriodInsights({
      scenario,
      contracts: book,
      manualTrades: trades,
      scriptTrades: [],
      decisionLog: [],
      currentPeriod: 95,
    });

    expect(signed).not.toBeNull();
    expect(rows.reduce((sum, row) => sum + row.pnlGapToBaseline, 0)).toBeCloseTo(
      buildDayScore(scenario, book, trades, 95).valueAddedPln,
      0
    );
  });

  it("tells a random jump from a large ordinary system error", () => {
    let jumps = 0;
    let largeErrors = 0;

    for (let seed = 1; seed <= 30; seed += 1) {
      for (const period of openDay("chaos-hard-mode", seed * 977).scenario.periods) {
        const move = Math.abs(period.imbalancePrice - period.rdnPrice);

        jumps += period.isPriceJump ? 1 : 0;
        largeErrors += !period.isPriceJump && move > 500 ? 1 : 0;
      }
    }

    // One draw in 33 is a jump, and about half of them point against the system.
    expect(jumps / (30 * 96)).toBeGreaterThan(0.008);
    expect(jumps / (30 * 96)).toBeLessThan(0.025);
    expect(largeErrors).toBeGreaterThan(0);
  });

  it("keeps a contract the player signs out of the script's result", () => {
    const { scenario, contracts, trades } = openDay("wind-drop");
    const signed = offerContract("peak-shaped-sell", "x", scenario, SESSION_START_PERIOD);
    const scriptTrades = runAutopilot(scenario, contracts, undefined, trades).trades;
    const rowsFor = (book: typeof contracts) =>
      buildReplayPeriodInsights({
        scenario,
        contracts: book,
        manualTrades: trades,
        scriptTrades,
        decisionLog: [],
        currentPeriod: 95,
      }).map((row) => row.scriptPnl);

    expect(signed).not.toBeNull();
    expect(rowsFor(signed ? [...contracts, signed] : [])).toEqual(rowsFor(contracts));

    const timelineFor = (book: typeof contracts) =>
      buildReplayTimeline({
        scenario,
        contracts: book,
        manualTrades: trades,
        scriptTrades,
        decisionLog: [],
        currentPeriod: 95,
      });
    const edges = (book: typeof contracts) =>
      timelineFor(book)
        .filter(({ kind }) => kind === "bot-edge" || kind === "human-edge")
        .map(({ periodIndex, pnlImpact, description }) => [periodIndex, pnlImpact, description]);
    const book = signed ? [...contracts, signed] : [];

    // The contract has a line of its own and is not mixed into the trades.
    expect(edges(book)).toEqual(edges(contracts));
    expect(timelineFor(contracts).some(({ kind }) => kind === "signed-contract")).toBe(false);
    expect(timelineFor(book).find(({ kind }) => kind === "signed-contract")?.pnlImpact).toBeCloseTo(
      buildDayScore(scenario, book, trades, 95).valueAddedPln,
      0
    );
  });

  it("calls an unannounced price jump luck in the review", () => {
    const { scenario, contracts, trades } = openDay("sunny-negative");
    const lessons = buildScenarioLessons(
      { scenario, contracts, manualTrades: trades, scriptTrades: [], decisionLog: [], currentPeriod: 95 },
      20
    );
    const isJump = (index: number) => scenario.periods[index].isPriceJump;

    expect(lessons.some((lesson) => isJump(lesson.periodIndex))).toBe(true);

    for (const lesson of lessons) {
      expect(lesson.recommendation.startsWith("Luck")).toBe(isJump(lesson.periodIndex));
    }
  });

  it("scores the player against the opening book", () => {
    const { scenario, contracts, trades } = openDay("wind-drop");

    expect(buildDayScore(scenario, contracts, trades, 95).valueAddedPln).toBe(0);

    const extra: MarketTrade = {
      id: "manual",
      actor: "manual",
      side: "sell",
      market: "RDB",
      periodIndex: 60,
      volumeMwh: 2,
      pricePlnMwh: scenario.periods[60].imbalancePrice + 100,
      submittedAtPeriod: 50,
      accepted: true,
    };

    expect(buildDayScore(scenario, contracts, [...trades, extra], 59).valueAddedPln).toBe(0);
    // 2 MWh sold 100 PLN above the price it would have settled at, less the fee.
    expect(buildDayScore(scenario, contracts, [...trades, extra], 60).valueAddedPln).toBeCloseTo(
      198.5,
      1
    );
  });
});

describe("orders", () => {
  it("rejects an order that would take the open position past the limit", () => {
    const { scenario, contracts, trades } = openDay("sunny-negative");
    const period = scenario.periods.find(
      (candidate) => candidate.index > 50 && candidate.liquidityMwh > POSITION_LIMIT_MWH + 5
    )!;
    const draft: OrderDraft = {
      side: "buy",
      market: "RDB",
      periodIndex: period.index,
      volumeMwh: period.liquidityMwh,
      limitPrice: 3000,
    };
    const openBook = [
      ...trades,
      {
        id: "manual",
        actor: "manual" as const,
        side: "buy" as const,
        market: "RDN" as const,
        periodIndex: period.index,
        volumeMwh: POSITION_LIMIT_MWH,
        pricePlnMwh: 400,
        submittedAtPeriod: 43,
        accepted: true,
      },
    ];
    const preview = buildOrderImpactPreview(scenario, contracts, openBook, 43, draft);

    expect(preview.accepted).toBe(false);
    expect(preview.trade).toBeUndefined();
    expect(preview.reason).toContain("desk limit is 20 MWh");
  });

  it("explains invalid numbers in plain words", () => {
    const { scenario, contracts, trades } = openDay("wind-drop");
    const preview = buildOrderImpactPreview(scenario, contracts, trades, 43, {
      side: "buy",
      market: "RDB",
      periodIndex: 50,
      volumeMwh: Number.NaN,
      limitPrice: 500,
    });

    expect(preview.reason).toBe("Enter a volume in MWh.");
  });

  it("only advises trades that are expected to pay", () => {
    let holds = 0;

    for (const { id } of SCENARIOS) {
      const { scenario, contracts, trades } = openDay(id);

      for (const candidate of buildDecisionCandidates(scenario, contracts, trades, 43, 40)) {
        if (candidate.orderDraft) {
          expect(candidate.expectedPnlImpact).toBeGreaterThan(0);
        } else {
          expect(candidate.recommendation).toBe("hold");
          holds += 1;
        }
      }
    }

    expect(holds).toBeGreaterThan(0);
  });

  it("values an executed order by what the open position would have settled at", () => {
    const { scenario, contracts, trades } = openDay("wind-drop");
    const candidate = buildDecisionCandidates(scenario, contracts, trades, 43, 40).find(
      (entry) => entry.orderDraft
    )!;
    const preview = buildOrderImpactPreview(scenario, contracts, trades, 43, candidate.orderDraft!);
    const entry = buildDecisionLogEntry(preview, "10:45", 0);
    const period = scenario.periods[candidate.periodIndex];
    const before = settlePeriod(period, contracts, trades).periodPnl;
    const after = settlePeriod(period, contracts, [...trades, preview.trade!]).periodPnl;

    expect(realizedDecisionPnl(entry, scenario)).toBeCloseTo(after - before, 0);
  });
});

describe("trading desk store", () => {
  beforeEach(() => {
    useSimulationStore.getState().setScenario("sunny-negative");
  });

  it("opens the ticket with an order that closes the selected period", () => {
    const state = useSimulationStore.getState();
    const { orderDraft } = state;
    const preview = buildOrderImpactPreview(
      state.scenario,
      state.contracts,
      state.trades,
      state.currentPeriod,
      orderDraft
    );

    expect(orderDraft.periodIndex).toBe(state.selectedPeriod);
    expect(preview.accepted).toBe(true);
    expect(Math.abs(preview.afterImbalanceMwh)).toBeLessThan(0.1);
  });

  it("moves the limit to the other side of the book when the side changes", () => {
    const { orderDraft, scenario } = useSimulationStore.getState();
    const side = orderDraft.side === "buy" ? "sell" : "buy";

    useSimulationStore.getState().updateOrderDraft({ side });

    const next = useSimulationStore.getState().orderDraft;
    const period = scenario.periods[next.periodIndex];

    expect(side === "buy" ? next.limitPrice >= period.intradayAsk : next.limitPrice <= period.intradayBid).toBe(true);
  });

  it("asks before a new day throws away trades", () => {
    const store = useSimulationStore.getState();
    store.requestNewDay({ scenarioId: "wind-drop" });
    expect(useSimulationStore.getState().scenarioId).toBe("wind-drop");

    useSimulationStore.getState().placeOrder();
    store.requestNewDay({ scenarioId: "winter-peak" });
    expect(useSimulationStore.getState().scenarioId).toBe("wind-drop");

    store.cancelNewDay();
    expect(
      useSimulationStore.getState().trades.some((trade) => trade.actor === "manual")
    ).toBe(true);

    store.requestNewDay({ scenarioId: "winter-peak" });
    store.confirmNewDay();
    expect(useSimulationStore.getState().scenarioId).toBe("winter-peak");
  });

  it("does not sign contracts after the day has ended", () => {
    const before = useSimulationStore.getState().contracts.length;

    useSimulationStore.getState().runToEnd();
    useSimulationStore.getState().signContract("peak-shaped-sell");

    expect(useSimulationStore.getState().contracts).toHaveLength(before);
    expect(useSimulationStore.getState().statusMessage).toContain("day is over");
  });
});

describe("scenarios do what they say", () => {
  const averageSystemMw = (id: ScenarioId, from: number, to: number) => {
    let total = 0;
    let count = 0;

    for (let seed = 1; seed <= 30; seed += 1) {
      for (const period of openDay(id, seed * 4999).scenario.periods.slice(from, to + 1)) {
        total += period.systemImbalanceMw;
        count += 1;
      }
    }

    return total / count;
  };

  it("runs the system short when the wind fades and when a unit trips", () => {
    expect(averageSystemMw("wind-drop", 56, 75)).toBeLessThan(-120);
    expect(Math.abs(averageSystemMw("wind-drop", 0, 55))).toBeLessThan(40);
    expect(averageSystemMw("unit-outage", 48, 66)).toBeLessThan(-140);
  });

  it("runs the system long at noon in the solar oversupply day", () => {
    expect(averageSystemMw("pv-oversupply", 40, 60)).toBeGreaterThan(90);
  });
});

describe("order book", () => {
  it("costs the same whether an order is sent whole or in pieces", () => {
    const { scenario } = openDay("sunny-negative");
    const period = scenario.periods[50];
    const order = (volumeMwh: number): OrderDraft => ({
      side: "buy",
      market: "RDB",
      periodIndex: 50,
      volumeMwh,
      limitPrice: 3000,
    });
    const whole = quoteRdbOrder(order(20), period);
    let consumed = 0;
    let paid = 0;

    for (let piece = 0; piece < 20; piece += 1) {
      const quote = quoteRdbOrder(order(1), period, consumed);
      consumed += quote.filledVolumeMwh;
      paid += quote.filledVolumeMwh * quote.averagePricePlnMwh;
    }

    expect(paid / consumed).toBeCloseTo(whole.averagePricePlnMwh, 0);
    expect(whole.averagePricePlnMwh).toBeGreaterThan(period.intradayAsk);
  });

  it("charts only the volumes this book owns", () => {
    const scenario = createScenario("sunny-negative");
    const industrial = PORTFOLIOS.find((portfolio) => portfolio.id === "industrial-supply")!;
    const contracts = createDefaultContracts(industrial.defaultContractTemplateIds);
    const metrics = buildDashboardMetrics(scenario, contracts, [], 43);

    expect(metrics.generationSeries.every((point) => point.forecast === 0)).toBe(true);
    expect(metrics.loadSeries[50].forecast).toBeCloseTo(
      scenario.periods[50].forecastLoad * 0.85,
      1
    );
  });
});

describe("Polish market rules", () => {
  it("prices imbalance by the direction of the system, with both special cases", () => {
    expect(imbalancePriceFor(300, 400, 100)).toBe(300);
    expect(imbalancePriceFor(500, 400, 100)).toBe(400);
    expect(imbalancePriceFor(300, 400, -100)).toBe(400);
    expect(imbalancePriceFor(500, 400, -100)).toBe(500);
    expect(imbalancePriceFor(500, 400, 0)).toBe(500);
    expect(imbalancePriceFor(20, 0, 100)).toBe(-0.01);
    expect(imbalancePriceFor(-20, 0, -100)).toBe(0.01);
  });

  it("closes the intraday gate an hour before delivery", () => {
    const { scenario } = openDay("sunny-negative");

    expect(scenario.periods[43].label).toBe("10:45");
    expect(getTradablePeriods(scenario, 43)[0].label).toBe("11:45");
  });

  it("lets the system balance drift instead of jumping between quarters", () => {
    let product = 0;
    let square = 0;

    for (let seed = 1; seed <= 40; seed += 1) {
      const values = openDay("sunny-negative", seed * 4999).scenario.periods.map(
        (period) => period.systemImbalanceMw
      );

      for (let index = 1; index < values.length; index += 1) {
        product += values[index] * values[index - 1];
        square += values[index] ** 2;
      }
    }

    expect(product / square).toBeGreaterThan(0.8);
  });
});
