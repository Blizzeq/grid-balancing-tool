"use client";

import { create } from "zustand";

import { CONTRACT_TEMPLATES, createDefaultContracts, offerContract } from "../domain/contracts";
import {
  buildClosingOrderDraft,
  buildDecisionLogEntry,
  buildOrderImpactPreview,
  marketableLimitPrice,
  type DecisionLogEntry,
} from "../domain/decisions";
import {
  GATE_CLOSURE_LEAD_PERIODS,
  buildDayAheadAuctionTrades,
  SESSION_START_PERIOD,
} from "../domain/markets";
import { formatCurrency } from "../domain/format";
import { getTradablePeriods } from "../domain/metrics";
import { getPortfolioDefinition, parsePortfolioId } from "../domain/portfolios";
import { createDefaultScenarioConfig, createScenario } from "../domain/scenarios";
import {
  scenarioConfigSchema,
  type Contract,
  type MarketTrade,
  type OrderDraft,
  type PortfolioDefinition,
  type PortfolioId,
  type Scenario,
  type ScenarioConfig,
  type ScenarioId,
  type SimulationClockState,
} from "../domain/types";

export type AppView = "trade" | "contracts" | "scenario" | "review";

/** What should be different about the next day. Empty means the same day again. */
export interface NewDayRequest {
  scenarioId?: ScenarioId;
  portfolioId?: string;
  settings?: "draft" | "default";
}

interface SimulationStore {
  activeView: AppView;
  isHelpOpen: boolean;
  isAlertsOpen: boolean;
  /** A new day the player asked for while the current one is still open. */
  pendingNewDay?: NewDayRequest;
  portfolioId: PortfolioId;
  portfolio: PortfolioDefinition;
  scenarioId: ScenarioId;
  scenario: Scenario;
  scenarioConfig: ScenarioConfig;
  scenarioConfigDraft: ScenarioConfig;
  /** Whether the desk shows what it would do next. */
  isAdviceOn: boolean;
  currentPeriod: number;
  isRunning: boolean;
  speed: number;
  isClosed: boolean;
  selectedPeriod: number;
  contracts: Contract[];
  trades: MarketTrade[];
  decisionLog: DecisionLogEntry[];
  orderDraft: OrderDraft;
  statusMessage: string;
  setView: (view: AppView) => void;
  setHelpOpen: (open: boolean) => void;
  setAlertsOpen: (open: boolean) => void;
  /** Starts a new day, after asking first when trades would be lost. */
  requestNewDay: (request: NewDayRequest) => void;
  confirmNewDay: () => void;
  cancelNewDay: () => void;
  setPortfolio: (portfolioId: string) => void;
  setScenario: (scenarioId: ScenarioId) => void;
  setAdviceOn: (on: boolean) => void;
  setSelectedPeriod: (periodIndex: number) => void;
  updateScenarioConfigDraft: (draft: Partial<ScenarioConfig>) => void;
  applyScenarioConfig: () => void;
  resetScenarioConfig: () => void;
  updateOrderDraft: (draft: Partial<OrderDraft>) => void;
  play: () => void;
  pause: () => void;
  toggleRun: () => void;
  setSpeed: (speed: number) => void;
  placeOrder: () => void;
  signContract: (templateId: string) => void;
  step: () => void;
  runToEnd: () => void;
  resetScenario: () => void;
}

function buildInitialClock(): SimulationClockState {
  return {
    currentPeriod: SESSION_START_PERIOD,
    isRunning: false,
    speed: 1,
    isClosed: false,
  };
}

function buildInitialState(
  scenarioId: ScenarioId = "sunny-negative",
  scenarioConfig?: ScenarioConfig,
  portfolioId: PortfolioId = "alpha-power"
) {
  const scenario = createScenario(scenarioId, scenarioConfig);
  const portfolio = getPortfolioDefinition(portfolioId);
  const resolvedScenarioConfig = scenario.metadata.config;
  const clock = buildInitialClock();
  const tradablePeriod = getTradablePeriods(scenario, clock.currentPeriod)[0] ?? scenario.periods.at(-1);
  const selectedPeriod = tradablePeriod?.index ?? clock.currentPeriod;
  const contracts = createDefaultContracts(portfolio.defaultContractTemplateIds);
  const trades = buildDayAheadAuctionTrades(scenario, contracts);

  return {
    portfolioId: portfolio.id,
    portfolio,
    scenarioId,
    scenario,
    scenarioConfig: resolvedScenarioConfig,
    scenarioConfigDraft: resolvedScenarioConfig,
    ...clock,
    selectedPeriod,
    contracts,
    trades,
    decisionLog: [],
    orderDraft: buildClosingOrderDraft(
      scenario,
      contracts,
      trades,
      clock.currentPeriod,
      selectedPeriod
    ),
    statusMessage: "The day-ahead position is fixed. You can now trade the rest of the day.",
  };
}

export const useSimulationStore = create<SimulationStore>((set, get) => ({
  activeView: "trade",
  isHelpOpen: false,
  isAlertsOpen: false,
  isAdviceOn: true,
  ...buildInitialState(),
  setView: (view) => set({ activeView: view }),
  setHelpOpen: (open) => set({ isHelpOpen: open }),
  setAlertsOpen: (open) => set({ isAlertsOpen: open }),
  requestNewDay: (request) => {
    const { isClosed, trades, contracts } = get();
    const hasDecisions =
      trades.some((trade) => trade.actor === "manual") ||
      contracts.some((contract) => contract.signedAtPeriod >= 0);

    set({ pendingNewDay: request, isRunning: false });

    if (isClosed || !hasDecisions) {
      get().confirmNewDay();
    }
  },
  confirmNewDay: () => {
    const state = get();
    const request = state.pendingNewDay;

    if (!request) {
      return;
    }

    if (request.scenarioId) {
      state.setScenario(request.scenarioId);
    } else if (request.portfolioId) {
      state.setPortfolio(request.portfolioId);
    } else if (request.settings === "draft") {
      state.applyScenarioConfig();
    } else if (request.settings === "default") {
      state.resetScenarioConfig();
    } else {
      state.resetScenario();
    }

    set({ pendingNewDay: undefined, activeView: "trade" });
  },
  cancelNewDay: () => set({ pendingNewDay: undefined }),
  setPortfolio: (portfolioId) => {
    const state = get();
    const parsedPortfolioId = parsePortfolioId(portfolioId);

    if (!parsedPortfolioId) {
      set({ statusMessage: `Unknown portfolio id: ${portfolioId}. Portfolio was not changed.` });
      return;
    }

    const activeView = state.activeView;
    const initialState = buildInitialState(
      state.scenarioId,
      state.scenarioConfig,
      parsedPortfolioId
    );

    set({
      ...initialState,
      scenarioConfigDraft: state.scenarioConfigDraft,
      activeView,
      statusMessage: `Portfolio switched to ${initialState.portfolio.name}. A new day has started.`,
    });
  },
  setScenario: (scenarioId) => {
    const state = get();
    const activeView = state.activeView;
    const initialState = buildInitialState(scenarioId, undefined, state.portfolioId);

    set({
      ...initialState,
      activeView,
      statusMessage: `Scenario switched to ${initialState.scenario.definition.name}.`,
    });
  },
  setAdviceOn: (on) => set({ isAdviceOn: on }),
  setSelectedPeriod: (periodIndex) =>
    set((state) => ({
      selectedPeriod: periodIndex,
      orderDraft: buildClosingOrderDraft(
        state.scenario,
        state.contracts,
        state.trades,
        state.currentPeriod,
        periodIndex
      ),
    })),
  updateScenarioConfigDraft: (draft) =>
    set((state) => {
      const parsed = scenarioConfigSchema.safeParse({
        ...state.scenarioConfigDraft,
        ...draft,
      });

      if (!parsed.success) {
        return {
          statusMessage: "That value is outside the supported range.",
        };
      }

      return {
        scenarioConfigDraft: parsed.data,
        statusMessage: "Settings changed. They apply when you start the new day.",
      };
    }),
  applyScenarioConfig: () => {
    const state = get();
    const activeView = state.activeView;
    const initialState = buildInitialState(
      state.scenarioId,
      state.scenarioConfigDraft,
      state.portfolioId
    );

    set({
      ...initialState,
      activeView,
      statusMessage: `New day built from seed ${initialState.scenario.metadata.seed}.`,
    });
  },
  resetScenarioConfig: () => {
    const state = get();
    const activeView = state.activeView;
    const defaultConfig = createDefaultScenarioConfig(state.scenarioId);
    const initialState = buildInitialState(state.scenarioId, defaultConfig, state.portfolioId);

    set({
      ...initialState,
      activeView,
      statusMessage: `Settings are back to the defaults for ${initialState.scenario.definition.name}.`,
    });
  },
  updateOrderDraft: (draft) =>
    set((state) => {
      const orderDraft = { ...state.orderDraft, ...draft };
      const period = state.scenario.periods[orderDraft.periodIndex];
      // Switching sides moves the limit to the other side of the book, so the
      // old limit does not silently block the order.
      const isSideSwitch =
        draft.side !== undefined &&
        draft.side !== state.orderDraft.side &&
        draft.limitPrice === undefined;

      return {
        orderDraft:
          isSideSwitch && period
            ? { ...orderDraft, limitPrice: marketableLimitPrice(period, orderDraft.side) }
            : orderDraft,
      };
    }),
  play: () =>
    set((state) => ({
      isRunning: !state.isClosed,
      statusMessage: state.isClosed
        ? "The day is over. Start a new day to trade again."
        : "The clock is running.",
    })),
  pause: () =>
    set({
      isRunning: false,
      statusMessage: "The clock is paused.",
    }),
  toggleRun: () => {
    const state = get();

    if (state.isRunning) {
      state.pause();
      return;
    }

    state.play();
  },
  setSpeed: (speed) =>
    set({
      speed: Math.min(Math.max(speed, 0.5), 8),
      statusMessage: `Clock speed set to ${speed}x.`,
    }),
  placeOrder: () => {
    const state = get();
    const period = state.scenario.periods[state.orderDraft.periodIndex];

    if (state.isClosed) {
      set({ statusMessage: "The day is over. Start a new day to trade again." });
      return;
    }

    if (!period) {
      set({ statusMessage: "Selected delivery period is not available." });
      return;
    }

    const preview = buildOrderImpactPreview(
      state.scenario,
      state.contracts,
      state.trades,
      state.currentPeriod,
      state.orderDraft
    );
    const decisionLogEntry = buildDecisionLogEntry(
      preview,
      state.scenario.periods[state.currentPeriod]?.label ?? "00:00",
      state.decisionLog.length
    );

    if (!preview.trade) {
      set({
        decisionLog: [decisionLogEntry, ...state.decisionLog],
        statusMessage: preview.reason,
      });
      return;
    }

    const trades = [...state.trades, preview.trade];
    const { currency } = state.scenario.metadata;

    set({
      trades,
      decisionLog: [decisionLogEntry, ...state.decisionLog],
      orderDraft: buildClosingOrderDraft(
        state.scenario,
        state.contracts,
        trades,
        state.currentPeriod,
        preview.trade.periodIndex
      ),
      statusMessage: `${preview.trade.side === "buy" ? "Bought" : "Sold"} ${preview.trade.volumeMwh.toFixed(
        1
      )} MWh for ${period.label} at ${preview.trade.pricePlnMwh.toFixed(
        0
      )} ${currency}/MWh. Expected ${
        preview.pnlImpact < 0 ? "loss" : "gain"
      } ${formatCurrency(Math.abs(preview.pnlImpact), currency)}.`,
      });
  },
  signContract: (templateId) => {
    const state = get();
    const alreadySigned = state.contracts.some((contract) => contract.templateId === templateId);
    const template = CONTRACT_TEMPLATES.find((candidate) => candidate.templateId === templateId);

    if (!template) {
      set({ statusMessage: "Unknown contract template." });
      return;
    }

    if (alreadySigned) {
      set({ statusMessage: `${template.name} is already in the book.` });
      return;
    }

    if (state.isClosed) {
      set({ statusMessage: "The day is over. Start a new day to sign contracts." });
      return;
    }

    const contract = offerContract(
      templateId,
      `manual-${state.contracts.length + 1}`,
      state.scenario,
      state.currentPeriod
    );

    if (!contract) {
      set({ statusMessage: `${template.name} has nothing left to deliver today.` });
      return;
    }

    const contracts = [...state.contracts, contract];

    set({
      contracts,
      orderDraft: buildClosingOrderDraft(
        state.scenario,
        contracts,
        state.trades,
        state.currentPeriod,
        state.orderDraft.periodIndex
      ),
      statusMessage: `${template.name} signed. It delivers from ${
        state.scenario.periods[contract.deliveryStart].label
      } and changes your open position from then on.`,
      });
  },
  step: () =>
    set((state) => {
      if (state.isClosed) {
        return {
          isRunning: false,
          statusMessage: "The day is already over.",
        };
      }

      const nextPeriod = Math.min(state.currentPeriod + 1, state.scenario.periods.length - 1);
      const isClosed = nextPeriod >= state.scenario.periods.length - 1;
      const nextTradablePeriod =
        getTradablePeriods(state.scenario, nextPeriod)[0] ?? state.scenario.periods[nextPeriod];
      const gateClosedThrough = nextPeriod + GATE_CLOSURE_LEAD_PERIODS;
      const shouldMoveOrderDraft = state.orderDraft.periodIndex <= gateClosedThrough;

      return {
        currentPeriod: nextPeriod,
        isClosed,
        isRunning: isClosed ? false : state.isRunning,
        activeView: isClosed ? "review" : state.activeView,
        selectedPeriod:
          state.selectedPeriod > gateClosedThrough
            ? state.selectedPeriod
            : nextTradablePeriod.index,
        orderDraft:
          shouldMoveOrderDraft && !isClosed
            ? buildClosingOrderDraft(
                state.scenario,
                state.contracts,
                state.trades,
                nextPeriod,
                nextTradablePeriod.index
              )
            : state.orderDraft,
        statusMessage: isClosed
          ? "The day is over and every period is settled."
          : `${state.scenario.periods[nextPeriod].label} is settled. Next open delivery is ${nextTradablePeriod.label}.`,
      };
    }),
  runToEnd: () =>
    set((state) => ({
      currentPeriod: state.scenario.periods.length - 1,
      isRunning: false,
      isClosed: true,
      activeView: "review",
      selectedPeriod: state.scenario.periods.length - 1,
      statusMessage: "The day is over and every period is settled.",
    })),
  resetScenario: () =>
    set((state) => {
      const initialState = buildInitialState(
        state.scenarioId,
        state.scenarioConfig,
        state.portfolioId
      );

      return {
        ...initialState,
        scenarioConfigDraft: state.scenarioConfigDraft,
        activeView: "trade",
      };
    }),
}));
