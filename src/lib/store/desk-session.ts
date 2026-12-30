"use client";

import { z } from "zod";

import { buildClosingOrderDraft } from "../domain/decisions";
import { getPortfolioDefinition } from "../domain/portfolios";
import { createScenario } from "../domain/scenarios";
import { scenarioConfigSchema } from "../domain/types";
import { useSimulationStore } from "./simulation-store";

// Change the version when the shape of what is saved changes.
const STORAGE_KEY = "gridbalance-desk-v1";

type DeskState = ReturnType<typeof useSimulationStore.getState>;

const periodIndexSchema = z.number().int().min(0).max(95);

/**
 * Checks everything the desk computes with, so a damaged or outdated day starts
 * over instead of breaking the page until the tab is closed.
 */
const savedDaySchema = z.object({
  activeView: z.enum(["trade", "contracts", "scenario", "review"]),
  portfolioId: z.string(),
  scenarioId: z.string(),
  scenarioConfig: scenarioConfigSchema,
  scenarioConfigDraft: scenarioConfigSchema,
  isAdviceOn: z.boolean(),
  currentPeriod: periodIndexSchema,
  speed: z.number().min(0.5).max(8),
  isClosed: z.boolean(),
  selectedPeriod: periodIndexSchema,
  contracts: z.array(
    z.looseObject({
      id: z.string(),
      templateId: z.string(),
      name: z.string(),
      side: z.enum(["buy", "sell"]),
      signedAtPeriod: z.number(),
      deliveryStart: periodIndexSchema,
      deliveryEnd: periodIndexSchema,
    })
  ),
  trades: z.array(
    z.looseObject({
      id: z.string(),
      actor: z.enum(["manual", "script", "scenario"]),
      side: z.enum(["buy", "sell"]),
      market: z.enum(["RDN", "RDB"]),
      periodIndex: periodIndexSchema,
      volumeMwh: z.number(),
      pricePlnMwh: z.number(),
      submittedAtPeriod: z.number(),
      accepted: z.boolean(),
    })
  ),
  decisionLog: z.array(
    z.looseObject({
      id: z.string(),
      periodIndex: periodIndexSchema,
      label: z.string(),
      accepted: z.boolean(),
      summary: z.string(),
      pnlImpact: z.number(),
      imbalanceReductionMwh: z.number(),
    })
  ),
  statusMessage: z.string(),
});

/** What a day consists of. The scenario itself is rebuilt from its settings. */
function daySnapshot(state: DeskState) {
  return {
    activeView: state.activeView,
    portfolioId: state.portfolioId,
    scenarioId: state.scenarioId,
    scenarioConfig: state.scenarioConfig,
    scenarioConfigDraft: state.scenarioConfigDraft,
    isAdviceOn: state.isAdviceOn,
    currentPeriod: state.currentPeriod,
    speed: state.speed,
    isClosed: state.isClosed,
    selectedPeriod: state.selectedPeriod,
    contracts: state.contracts,
    trades: state.trades,
    decisionLog: state.decisionLog,
    statusMessage: state.statusMessage,
  };
}

/** Keeps the open day through a reload of the tab. Runs once, in the browser. */
export function keepDayInSession(): void {
  try {
    const stored = window.sessionStorage.getItem(STORAGE_KEY);

    if (stored) {
      const day = savedDaySchema.parse(JSON.parse(stored)) as unknown as ReturnType<
        typeof daySnapshot
      >;

      const scenario = createScenario(day.scenarioId, day.scenarioConfig);

      useSimulationStore.setState({
        ...day,
        scenario,
        // A half-typed order is not worth restoring, and an empty field does not
        // survive JSON.
        orderDraft: buildClosingOrderDraft(
          scenario,
          day.contracts,
          day.trades,
          day.currentPeriod,
          day.selectedPeriod
        ),
        portfolio: getPortfolioDefinition(day.portfolioId),
      });
    }
  } catch {
    // Blocked or unreadable storage means a new day, as on a first visit.
  }

  useSimulationStore.subscribe((state) => {
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(daySnapshot(state)));
    } catch {
      // The day still works, it just does not survive a reload.
    }
  });
}
