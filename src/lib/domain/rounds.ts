import {
  GATE_CLOSURE_LEAD_PERIODS,
  buildKnownPeriodView,
  quoteRdbOrder,
} from "./markets";
import { createDefaultScenarioConfig, createRng, createScenario } from "./scenarios";
import type { PeriodSnapshot, ScenarioId } from "./types";

/**
 * The quick game: one delivery quarter, one open position, one decision.
 *
 * Rounds are cut from the same generated trading days as the full desk, with
 * the same order book, system outlook and imbalance price. Money is counted
 * against the day-ahead price, so only the decision shows up in the result.
 */

export type RoundChoice = "close" | "hold" | "double";
export const ROUND_CHOICES: readonly RoundChoice[] = ["close", "hold", "double"];

export interface GameRound {
  id: string;
  scenarioName: string;
  /** Delivery quarter, for example "17:45". */
  label: string;
  /** Your open position in MWh. Positive is a surplus, negative a shortfall. */
  openMwh: number;
  dayAheadPrice: number;
  bid: number;
  ask: number;
  /** How long before delivery the system outlook was made. */
  outlookLeadMinutes: number;
  /** Expected system imbalance in MW, negative when the system is short. */
  outlookMw: number;
  expectedImbalancePrice: number;
  /** Outturn, shown only after the decision. */
  systemMw: number;
  imbalancePrice: number;
  /** Average price of closing or doubling, after walking the order book. */
  closePrice: number;
  doublePrice: number;
  feePlnMwh: number;
}

export interface ChoiceValue {
  choice: RoundChoice;
  /** Result in PLN against the day-ahead price, at the expected imbalance price. */
  expectedPln: number;
  /** The same, less a charge for energy added to the position. Decisions are judged on it. */
  riskAdjustedPln: number;
  /** Result in PLN at the imbalance price that came out. */
  actualPln: number;
  /** Position left open after the choice. */
  finalMwh: number;
}

export type RoundVerdict = "good-read" | "bad-luck" | "lucky" | "misread";

export interface RoundResult {
  round: GameRound;
  choice: RoundChoice;
  timedOut: boolean;
  bestChoice: RoundChoice;
  values: Record<RoundChoice, ChoiceValue>;
  pnlPln: number;
  /** The decision was the best one, or as good as it, on what was known. */
  isGoodDecision: boolean;
  verdict: RoundVerdict;
}

/**
 * What doubling has to be expected to earn for each extra MWh before it counts
 * as the better decision, because a miss then costs twice as much. Closing and
 * waiting are compared on expected money alone, as the advice on the desk does.
 */
export const RISK_CHARGE_PLN_MWH = 30;

/** Decisions this close to the best one count as equally good. */
const TIE_TOLERANCE_PLN_MWH = 3;

function round(value: number, precision = 0): number {
  return Number(value.toFixed(precision));
}

function tradeMwh(openMwh: number, choice: RoundChoice): number {
  return choice === "close" ? -openMwh : choice === "double" ? openMwh : 0;
}

function valueAt(gameRound: GameRound, choice: RoundChoice, imbalancePrice: number): number {
  const trade = tradeMwh(gameRound.openMwh, choice);
  const price = choice === "close" ? gameRound.closePrice : gameRound.doublePrice;
  const settled = (gameRound.openMwh + trade) * (imbalancePrice - gameRound.dayAheadPrice);
  const traded = -trade * (price - gameRound.dayAheadPrice);
  const fee = Math.abs(trade) * gameRound.feePlnMwh;

  return settled + traded - fee;
}

export function evaluateChoices(gameRound: GameRound): Record<RoundChoice, ChoiceValue> {
  const evaluate = (choice: RoundChoice): ChoiceValue => {
    const finalMwh = gameRound.openMwh + tradeMwh(gameRound.openMwh, choice);
    const addedMwh = Math.max(Math.abs(finalMwh) - Math.abs(gameRound.openMwh), 0);
    const expectedPln = valueAt(gameRound, choice, gameRound.expectedImbalancePrice);

    return {
      choice,
      expectedPln: round(expectedPln),
      riskAdjustedPln: round(expectedPln - addedMwh * RISK_CHARGE_PLN_MWH),
      actualPln: round(valueAt(gameRound, choice, gameRound.imbalancePrice)),
      finalMwh,
    };
  };

  return { close: evaluate("close"), hold: evaluate("hold"), double: evaluate("double") };
}

export function resolveRound(
  gameRound: GameRound,
  choice: RoundChoice,
  timedOut = false
): RoundResult {
  const values = evaluateChoices(gameRound);
  const bestChoice = ROUND_CHOICES.reduce((best, candidate) =>
    values[candidate].riskAdjustedPln > values[best].riskAdjustedPln ? candidate : best
  );
  // Running out of time is not a decision, even when waiting was right.
  const isGoodDecision =
    !timedOut &&
    values[bestChoice].riskAdjustedPln - values[choice].riskAdjustedPln <=
    Math.abs(gameRound.openMwh) * TIE_TOLERANCE_PLN_MWH;
  // Closing is measured against leaving the position open, and staying open
  // against closing it.
  const alternative = choice === "close" ? values.hold : values.close;
  const paidOff = values[choice].actualPln >= alternative.actualPln;
  const verdict: RoundVerdict = isGoodDecision
    ? paidOff
      ? "good-read"
      : "bad-luck"
    : paidOff
      ? "lucky"
      : "misread";

  return {
    round: gameRound,
    choice,
    timedOut,
    bestChoice,
    values,
    pnlPln: values[choice].actualPln,
    isGoodDecision,
    verdict,
  };
}

/** The desk script's rule: close when that is expected to pay, otherwise wait. */
export function scriptChoice(gameRound: GameRound): RoundChoice {
  const values = evaluateChoices(gameRound);

  return values.close.expectedPln > values.hold.expectedPln ? "close" : "hold";
}

export interface RoundLevel {
  name: string;
  /** Said when the level begins. */
  opening: string;
  scenarioIds: ScenarioId[];
  minMwh: number;
  maxMwh: number;
  /** Range of periods between the outlook and gate closure. */
  minLead: number;
  maxLead: number;
  seconds: number;
}

/** Each level lasts four rounds. Survival stays on the last one, with less time and more energy at stake each step. */
export const ROUND_LEVELS: readonly RoundLevel[] = [
  {
    name: "Calm shift",
    opening: "Small positions and fresh forecasts. Take your time.",
    scenarioIds: ["sunny-negative", "pv-oversupply"],
    minMwh: 3,
    maxMwh: 6,
    minLead: 0,
    maxLead: 2,
    seconds: 15,
  },
  {
    name: "Windy shift",
    opening: "The wind picks up. Bigger positions, older forecasts.",
    scenarioIds: ["wind-drop", "unit-outage"],
    minMwh: 5,
    maxMwh: 8,
    minLead: 2,
    maxLead: 8,
    seconds: 11,
  },
  {
    name: "Storm shift",
    opening: "Storm. The forecasts are hours old and mistakes are expensive.",
    scenarioIds: ["winter-peak", "chaos-hard-mode"],
    minMwh: 6,
    maxMwh: 10,
    minLead: 4,
    maxLead: 14,
    seconds: 8,
  },
];

const ROUNDS_PER_LEVEL = 4;
const MIN_ROUND_LIQUIDITY_MWH = 12;
/** Never more than the smallest order book a round is dealt from. */
const MAX_ROUND_MWH = MIN_ROUND_LIQUIDITY_MWH;
const SHORTEST_ROUND_SECONDS = 3;

export function levelForRound(index: number): RoundLevel {
  const step = Math.floor(index / ROUNDS_PER_LEVEL);
  const last = ROUND_LEVELS.length - 1;

  if (step <= last) {
    return ROUND_LEVELS[step];
  }

  return {
    ...ROUND_LEVELS[last],
    minMwh: Math.min(ROUND_LEVELS[last].minMwh + step - last, MAX_ROUND_MWH),
    maxMwh: Math.min(ROUND_LEVELS[last].maxMwh + step - last, MAX_ROUND_MWH),
    seconds: Math.max(ROUND_LEVELS[last].seconds - (step - last), SHORTEST_ROUND_SECONDS),
  };
}

function toGameRound(
  period: PeriodSnapshot,
  openMwh: number,
  details: Pick<
    GameRound,
    "id" | "scenarioName" | "outlookLeadMinutes" | "outlookMw" | "expectedImbalancePrice"
  >
): GameRound {
  const quote = (side: "buy" | "sell") =>
    quoteRdbOrder(
      {
        side,
        market: "RDB",
        periodIndex: period.index,
        volumeMwh: Math.abs(openMwh),
        limitPrice: side === "buy" ? 3000 : -500,
      },
      period
    );
  const closeQuote = quote(openMwh > 0 ? "sell" : "buy");
  const doubleQuote = quote(openMwh > 0 ? "buy" : "sell");

  return {
    ...details,
    label: period.label,
    openMwh,
    dayAheadPrice: round(period.rdnPrice),
    bid: round(period.intradayBid),
    ask: round(period.intradayAsk),
    systemMw: round(period.systemImbalanceMw),
    imbalancePrice: round(period.imbalancePrice),
    closePrice: closeQuote.averagePricePlnMwh,
    doublePrice: doubleQuote.averagePricePlnMwh,
    feePlnMwh: closeQuote.transactionFeePln / closeQuote.filledVolumeMwh,
  };
}

/** Round `index` of the game with this seed. The same pair always gives the same round. */
export function createGameRound(gameSeed: number, index: number): GameRound {
  const rng = createRng(gameSeed * 131 + index * 7919 + 17);
  // The generator's first draws are close together for neighbouring seeds.
  rng();
  rng();

  const level = levelForRound(index);
  const pick = (min: number, max: number) => min + Math.floor(rng() * (max - min + 1));
  const scenarioId = level.scenarioIds[pick(0, level.scenarioIds.length - 1)];
  const scenario = createScenario(scenarioId, {
    ...createDefaultScenarioConfig(scenarioId),
    seed: pick(1, 999999),
  });
  const lead = pick(level.minLead, level.maxLead);
  const candidates = scenario.periods.filter(
    (period) =>
      period.index > lead + GATE_CLOSURE_LEAD_PERIODS + 24 &&
      period.liquidityMwh >= MIN_ROUND_LIQUIDITY_MWH
  );
  const period = candidates[pick(0, candidates.length - 1)];
  const known = buildKnownPeriodView(
    scenario,
    period.index - GATE_CLOSURE_LEAD_PERIODS - 1 - lead,
    period.index
  );
  const openMwh = pick(level.minMwh, level.maxMwh) * (rng() < 0.5 ? -1 : 1);

  return toGameRound(period, openMwh, {
    id: `${gameSeed}-${index}`,
    scenarioName: scenario.definition.name,
    outlookLeadMinutes: (lead + GATE_CLOSURE_LEAD_PERIODS + 1) * 15,
    outlookMw: known.systemOutlookMw,
    expectedImbalancePrice: round(known.expectedImbalancePrice),
  });
}

export const STARTING_BUDGET_PLN = 5000;
export const SHIFT_ROUNDS = 12;
export const DAILY_ROUNDS = 8;

const POINTS_PER_GOOD_DECISION = 100;
const POINTS_PER_STREAK_STEP = 10;
const MAX_STREAK_BONUS = 50;
const MAX_SPEED_BONUS = 50;

export interface GameState {
  seed: number;
  /** Number of rounds, or null for a game that lasts until the money runs out. */
  roundLimit: number | null;
  results: RoundResult[];
  budgetPln: number;
  points: number;
  streak: number;
  bestStreak: number;
  status: "playing" | "finished" | "bust";
}

export function startGame(seed: number, roundLimit: number | null): GameState {
  return {
    seed,
    roundLimit,
    results: [],
    budgetPln: STARTING_BUDGET_PLN,
    points: 0,
    streak: 0,
    bestStreak: 0,
    status: "playing",
  };
}

/**
 * Money and points measure different things. Money moves with the outcome, so
 * luck is part of it. Points are given only for good decisions.
 *
 * @param speed share of the time still left, from 0 to 1.
 */
export function applyResult(state: GameState, result: RoundResult, speed: number): GameState {
  if (state.status !== "playing") {
    return state;
  }

  const streak = result.isGoodDecision ? state.streak + 1 : 0;
  const earned =
    result.isGoodDecision
      ? POINTS_PER_GOOD_DECISION +
        Math.min((streak - 1) * POINTS_PER_STREAK_STEP, MAX_STREAK_BONUS) +
        Math.round(Math.min(Math.max(speed, 0), 1) * MAX_SPEED_BONUS)
      : 0;
  const results = [...state.results, result];
  const budgetPln = state.budgetPln + result.pnlPln;

  return {
    ...state,
    results,
    budgetPln,
    points: state.points + earned,
    streak,
    bestStreak: Math.max(state.bestStreak, streak),
    status:
      budgetPln <= 0
        ? "bust"
        : state.roundLimit !== null && results.length >= state.roundLimit
          ? "finished"
          : "playing",
  };
}

/** The game after these choices, played without a clock. */
export function replayGame(
  seed: number,
  roundLimit: number | null,
  choices: readonly RoundChoice[]
): GameState {
  return choices.reduce(
    (state, choice, index) =>
      applyResult(state, resolveRound(createGameRound(seed, index), choice), 0),
    startGame(seed, roundLimit)
  );
}

export interface GameSummary {
  goodDecisions: number;
  rounds: number;
  pnlPln: number;
  scriptPnlPln: number;
  alwaysClosePnlPln: number;
  verdicts: Record<RoundVerdict, number>;
  rank: string;
}

function rankFor(share: number): string {
  if (share >= 0.9) return "Head of desk";
  if (share >= 0.7) return "Senior trader";
  if (share >= 0.5) return "Trader";
  return "Trainee";
}

export function summarizeGame(state: GameState): GameSummary {
  const verdicts: Record<RoundVerdict, number> = {
    "good-read": 0,
    "bad-luck": 0,
    lucky: 0,
    misread: 0,
  };
  let scriptPnlPln = 0;
  let alwaysClosePnlPln = 0;

  for (const result of state.results) {
    verdicts[result.verdict] += 1;
    scriptPnlPln += result.values[scriptChoice(result.round)].actualPln;
    alwaysClosePnlPln += result.values.close.actualPln;
  }

  const rounds = state.results.length;
  const goodDecisions = verdicts["good-read"] + verdicts["bad-luck"];

  return {
    goodDecisions,
    rounds,
    pnlPln: state.budgetPln - STARTING_BUDGET_PLN,
    scriptPnlPln,
    alwaysClosePnlPln,
    verdicts,
    rank: rankFor(rounds === 0 ? 0 : goodDecisions / rounds),
  };
}

/** Calendar date in Warsaw, as YYYY-MM-DD, so the daily game changes at local midnight. */
export function warsawDate(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Warsaw",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function dailySeed(date: string): number {
  return Number(date.replaceAll("-", "")) % 1_000_003;
}
