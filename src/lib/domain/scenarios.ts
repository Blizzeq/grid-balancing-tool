import {
  scenarioConfigSchema,
  type PeriodSnapshot,
  type Scenario,
  type ScenarioConfig,
  type ScenarioDefinition,
  type ScenarioId,
} from "./types";

const PERIODS_PER_DAY = 96;

/**
 * How closely the system outlook tracks the outturn: the correlation hours
 * ahead of delivery, and just before gate closure.
 */
const OUTLOOK_SKILL_EARLY = 0.45;
const OUTLOOK_SKILL_LATE = 0.8;

export const SCENARIOS: ScenarioDefinition[] = [
  {
    id: "sunny-negative",
    name: "Sunny negative-price day",
    shortName: "Sunny negative",
    description:
      "Strong solar output pushes midday prices below zero, while the evening still needs cover.",
    seed: 43535,
    deliveryDate: "2026-05-12",
    difficulty: "training",
  },
  {
    id: "wind-drop",
    name: "Sudden wind drop",
    shortName: "Wind drop",
    description:
      "A weather front fades faster than forecast. Your wind output misses and the whole system runs short from 14:00 to 19:00.",
    seed: 71763,
    deliveryDate: "2025-10-22",
    difficulty: "standard",
  },
  {
    id: "winter-peak",
    name: "Winter peak demand",
    shortName: "Winter peak",
    description:
      "Cold weather and evening demand make energy expensive, and there is little to buy or sell.",
    seed: 86867,
    deliveryDate: "2026-01-14",
    difficulty: "standard",
  },
  {
    id: "unit-outage",
    name: "Conventional unit outage",
    shortName: "Unit outage",
    description:
      "A large unit trips at noon. The system is short until late afternoon and imbalance prices climb.",
    seed: 1320,
    deliveryDate: "2026-09-09",
    difficulty: "hard",
  },
  {
    id: "pv-oversupply",
    name: "PV oversupply stress",
    shortName: "PV oversupply",
    description:
      "The whole system has too much solar around noon, so a surplus of your own is costly to leave open.",
    seed: 8707,
    deliveryDate: "2026-06-16",
    difficulty: "standard",
  },
  {
    id: "chaos-hard-mode",
    name: "Chaotic weather hard mode",
    shortName: "Chaos hard",
    description:
      "Fast clouds, large load errors, a fading wind and an evening outage, all on one day.",
    seed: 27771,
    deliveryDate: "2025-11-18",
    difficulty: "hard",
  },
];

interface ScenarioTuning {
  pvScale: number;
  windScale: number;
  loadScale: number;
  volatility: number;
  priceVolatility: number;
  liquidityStress: number;
  priceShift: number;
  middayPriceDip: number;
  eveningScarcity: number;
  windDropAfter?: number;
  outageWindow?: [number, number];
  /** Extra scale on wind forecast errors, from the scenario editor. */
  windVolatility?: number;
}

const SCENARIO_TUNING: Record<ScenarioId, ScenarioTuning> = {
  "sunny-negative": {
    pvScale: 1.62,
    windScale: 0.9,
    loadScale: 0.92,
    volatility: 0.7,
    priceVolatility: 1,
    liquidityStress: 0,
    priceShift: -70,
    middayPriceDip: 350,
    eveningScarcity: 75,
  },
  "wind-drop": {
    pvScale: 0.95,
    windScale: 1.35,
    loadScale: 1.0,
    volatility: 1.1,
    priceVolatility: 1,
    liquidityStress: 0,
    priceShift: 10,
    middayPriceDip: 60,
    eveningScarcity: 115,
    windDropAfter: 54,
  },
  "winter-peak": {
    pvScale: 0.35,
    windScale: 0.9,
    loadScale: 1.3,
    volatility: 1.0,
    priceVolatility: 1,
    liquidityStress: 0.25,
    priceShift: 95,
    middayPriceDip: 20,
    eveningScarcity: 230,
  },
  "unit-outage": {
    pvScale: 0.85,
    windScale: 0.85,
    loadScale: 1.05,
    volatility: 1.25,
    priceVolatility: 1,
    liquidityStress: 0,
    priceShift: 70,
    middayPriceDip: 25,
    eveningScarcity: 180,
    outageWindow: [48, 66],
  },
  "pv-oversupply": {
    pvScale: 1.75,
    windScale: 0.75,
    loadScale: 0.88,
    volatility: 0.85,
    priceVolatility: 1,
    liquidityStress: 0,
    priceShift: -60,
    middayPriceDip: 280,
    eveningScarcity: 70,
  },
  "chaos-hard-mode": {
    pvScale: 1.1,
    windScale: 1.05,
    loadScale: 1.12,
    volatility: 1.75,
    priceVolatility: 1,
    liquidityStress: 0,
    priceShift: 35,
    middayPriceDip: 120,
    eveningScarcity: 210,
    windDropAfter: 42,
    outageWindow: [68, 76],
  },
};

export function createRng(seed: number): () => number {
  let state = seed >>> 0;

  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function wave(index: number, phase = 0): number {
  return Math.sin(((index + phase) / PERIODS_PER_DAY) * Math.PI * 2);
}

function daylightShape(hour: number): number {
  return clamp(Math.sin(((hour - 5.8) / 13.4) * Math.PI), 0, 1);
}

function isEveningPeak(index: number): boolean {
  return index >= 68 && index <= 84;
}

function formatPeriodLabel(index: number): string {
  const minutes = index * 15;
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  return `${hour.toString().padStart(2, "0")}:${minute
    .toString()
    .padStart(2, "0")}`;
}

function round(value: number, precision = 2): number {
  return Number(value.toFixed(precision));
}

export function createDefaultScenarioConfig(id: ScenarioId): ScenarioConfig {
  const definition = SCENARIOS.find((scenario) => scenario.id === id) ?? SCENARIOS[0];
  const tuning = SCENARIO_TUNING[definition.id];

  return {
    seed: definition.seed,
    pvIntensity: 1,
    windVolatility: 1,
    loadStress: 1,
    liquidityStress: tuning.liquidityStress,
    priceVolatility: tuning.priceVolatility,
    outageProbability: tuning.outageWindow ? 1 : 0,
  };
}

function buildGeneratedOutageWindow(
  definition: ScenarioDefinition,
  seed: number
): [number, number] {
  const rng = createRng(seed ^ definition.seed ^ 0x9e3779b9);
  const start = 44 + Math.floor(rng() * 32);
  const duration = 6 + Math.floor(rng() * 12);

  return [start, Math.min(start + duration, 88)];
}

function resolveOutageWindow(
  definition: ScenarioDefinition,
  baseTuning: ScenarioTuning,
  config: ScenarioConfig
): [number, number] | undefined {
  if (config.outageProbability <= 0) {
    return undefined;
  }

  if (baseTuning.outageWindow && config.outageProbability >= 1) {
    return baseTuning.outageWindow;
  }

  const outageRng = createRng(config.seed ^ definition.seed ^ 0x7f4a7c15);
  const outageHappens = outageRng() <= config.outageProbability;

  return outageHappens
    ? baseTuning.outageWindow ?? buildGeneratedOutageWindow(definition, config.seed)
    : undefined;
}

function buildScenarioTuning(
  definition: ScenarioDefinition,
  config: ScenarioConfig
): ScenarioTuning {
  const baseTuning = SCENARIO_TUNING[definition.id];

  return {
    ...baseTuning,
    pvScale: baseTuning.pvScale * config.pvIntensity,
    loadScale: baseTuning.loadScale * config.loadStress,
    windVolatility: config.windVolatility,
    liquidityStress: config.liquidityStress,
    priceVolatility: config.priceVolatility,
    outageWindow: resolveOutageWindow(definition, baseTuning, config),
  };
}

interface ForecastSurprise {
  /** Shift of the system balance in MW, negative when it runs short. */
  systemMw: number;
  /** Shift of the book's own output in MWh. */
  bookMwh: number;
}

/**
 * The event a scenario is named after, as something the day-ahead market did
 * not see. It moves the system balance, and through it the imbalance price and
 * the outlook, while the day-ahead price stays as it was set.
 */
function forecastSurprise(
  id: ScenarioId,
  tuning: ScenarioTuning,
  index: number
): ForecastSurprise {
  const inWindow = (from: number, to: number) => index >= from && index <= to;
  const surprise: ForecastSurprise = { systemMw: 0, bookMwh: 0 };

  if (id === "wind-drop" && inWindow(56, 75)) {
    surprise.systemMw -= 170;
    surprise.bookMwh -= 2;
  }

  if (id === "pv-oversupply" && inWindow(40, 60)) {
    surprise.systemMw += 140;
  }

  if (tuning.outageWindow && inWindow(...tuning.outageWindow)) {
    surprise.systemMw -= 190;
  }

  return surprise;
}

/**
 * Blend of the outturn and independent noise with the same spread, scaled by
 * its own skill so that ordinary errors are neither over- nor understated.
 *
 * The scenario events in `forecastSurprise` are scaled down with the rest, so
 * the outlook understates them. That is intended: they are what the forecast
 * got wrong that day, and only the scenario description warns about them.
 */
function systemOutlook(systemErrorMw: number, noiseMw: number, skill: number): number {
  return round(skill * (skill * systemErrorMw + Math.sqrt(1 - skill ** 2) * noiseMw), 1);
}

const MIN_PRICE_JUMP_PLN_MWH = 200;

/**
 * Share of one quarter's system error that carries over to the next. The
 * settled Polish system balance had a lag-1 autocorrelation of 0.93 in
 * September to November 2026 (PSE report "sk").
 */
const SYSTEM_PERSISTENCE = 0.9;

/** Turns independent shocks into a slowly wandering series of equal variance. */
function createDrift(): (shock: number) => number {
  let level: number | undefined;

  return (shock) => {
    level =
      level === undefined
        ? shock
        : SYSTEM_PERSISTENCE * level + Math.sqrt(1 - SYSTEM_PERSISTENCE ** 2) * shock;

    return level;
  };
}

/**
 * Polish imbalance price (CEN) for one quarter: the lower of the balancing
 * energy price and the day-ahead price when the system is long, the higher when
 * it is short, and the balancing energy price when it is exactly balanced. A
 * day-ahead price of zero counts as one grosz against the system.
 *
 * Source: PSE, Warunki Dotyczące Bilansowania, point 13.3, formula 13.1.
 */
export function imbalancePriceFor(
  balancingEnergyPrice: number,
  dayAheadPrice: number,
  systemImbalanceMw: number
): number {
  if (systemImbalanceMw === 0) {
    return balancingEnergyPrice;
  }

  if (systemImbalanceMw > 0) {
    return Math.min(balancingEnergyPrice, dayAheadPrice === 0 ? -0.01 : dayAheadPrice);
  }

  return Math.max(balancingEnergyPrice, dayAheadPrice === 0 ? 0.01 : dayAheadPrice);
}

function createPeriod(
  definition: ScenarioDefinition,
  tuning: ScenarioTuning,
  index: number,
  rng: () => number,
  outlookRng: () => number,
  systemDrift: (shock: number) => number,
  outlookDrift: (shock: number) => number
): PeriodSnapshot {
  const hour = index / 4;
  const daylight = daylightShape(hour);
  const cloudBase =
    definition.id === "chaos-hard-mode"
      ? 0.28 + 0.3 * Math.sin(index / 3) + (rng() - 0.5) * 0.45
      : 0.22 + 0.12 * wave(index, 8) + (rng() - 0.5) * 0.18;
  const cloudCover = clamp(cloudBase, 0.02, 0.92);
  const irradiance = round(daylight * (1 - cloudCover * 0.75) * 1000, 1);

  const windVolatility = tuning.windVolatility ?? 1;
  const surprise = forecastSurprise(definition.id, tuning, index);
  const windTrend = 7.5 + 2.4 * wave(index, -12) + 1.2 * Math.sin(index / 7);
  const windShock =
    tuning.windDropAfter && index >= tuning.windDropAfter
      ? -3.6 - 0.7 * Math.sin(index / 2)
      : 0;
  const windSpeedMs = clamp(
    windTrend + windShock + (rng() - 0.5) * 2.2 * tuning.volatility * windVolatility,
    1.2,
    17
  );

  const temperatureC = round(
    definition.id === "winter-peak"
      ? -5 + daylight * 5 + (rng() - 0.5) * 2
      : 13 + daylight * 10 - cloudCover * 2 + (rng() - 0.5) * 2.6,
    1
  );

  // Forecast and actual share the same cloud response. They used to differ
  // (0.55 vs 0.72), which made actual PV fall short of forecast in almost
  // every daylight period — a one-directional bias an operational forecaster
  // would have corrected out within a week. The error now comes only from the
  // noise terms, so it is centred and the day is not solvable by a standing
  // rule.
  const pvExpected = daylight * tuning.pvScale * 22 * (1 - cloudCover * 0.72);
  const pvForecast = pvExpected + (rng() - 0.5) * 1.1;
  const pvActual = pvExpected + (rng() - 0.5) * 2.4 * tuning.volatility;

  // Same wind speed drives both. The forecast used to be built from
  // (windSpeedMs + 0.8), which meant it systematically over-predicted output.
  const windExpected = tuning.windScale * clamp((windSpeedMs / 13) ** 2 * 12, 1.2, 20);
  const windForecast = clamp(windExpected + (rng() - 0.5) * 1.6, 0.4, 21);
  const windActual = clamp(
    windExpected + (rng() - 0.5) * 3.2 * tuning.volatility * windVolatility + surprise.bookMwh,
    0.4,
    21
  );

  const peakLoad =
    22 +
    (hour >= 7 && hour <= 10 ? 7 : 0) +
    (isEveningPeak(index) ? 12 : 0) +
    (definition.id === "winter-peak" ? 8 : 0);
  const tempLoad = temperatureC < 2 ? Math.abs(temperatureC - 2) * 0.55 : 0;
  const forecastLoad =
    tuning.loadScale * (peakLoad + tempLoad + 2.2 * wave(index, 3));
  // (rng() - 0.35) has mean +0.15, so actual load used to run above forecast
  // roughly two periods in three. Centred on 0.5 the error is symmetric.
  const actualLoad =
    forecastLoad +
    (rng() - 0.5) * 3.6 * tuning.volatility +
    (definition.id === "chaos-hard-mode" ? 2.6 * Math.sin(index / 2.5) : 0);

  const priceVolatility = tuning.priceVolatility;
  const middayDip = daylight > 0.55 ? tuning.middayPriceDip * daylight : 0;
  const eveningScarcity = isEveningPeak(index) ? tuning.eveningScarcity : 0;
  // --- system level -------------------------------------------------------
  // A book of this size is a price taker. The day-ahead fixing is set by the
  // whole system against D-1 forecasts, so it must not be derived from this
  // portfolio's own outturn — doing that put the realised result into the
  // price before the trader had made a single decision.
  const systemRenewableShape =
    daylight * tuning.pvScale * 20 * (1 - cloudCover * 0.72) +
    tuning.windScale * clamp((windSpeedMs / 13) ** 2 * 11, 1.2, 20);
  const systemForecastResidual = tuning.loadScale * (peakLoad + tempLoad) - systemRenewableShape;
  // The system's forecast error is its own, independent of the portfolio's.
  // Wind is about half of what drives it.
  const systemNoise = 6.5 * tuning.volatility * priceVolatility * (0.5 + 0.5 * windVolatility);
  const systemErrorMw = systemDrift(rng() - 0.5) * systemNoise;

  const scarcity =
    Math.max(systemForecastResidual, 0) * (9 + tuning.volatility * 2);
  const spotPrice =
    290 +
    tuning.priceShift +
    scarcity -
    middayDip +
    eveningScarcity +
    (rng() - 0.5) * 45 * tuning.volatility * priceVolatility;
  const rdnPrice = round(spotPrice, 2);

  // Positive when the system ends up long. This sign, not the participant's,
  // is what selects the imbalance price.
  const systemImbalanceMw = round(-systemErrorMw * 150 + surprise.systemMw, 1);
  // Drawn from its own stream, so the outlook does not disturb prices or volumes.
  const outlookNoiseMw = outlookDrift(outlookRng() - 0.5) * systemNoise * 150;

  // Balancing energy price: the ex-post cost of the balancing stack. It tracks
  // how short the system is and has fat tails. Settled imbalance prices ranged
  // from -45,017 PLN/MWh (29 October 2025) to +48,160 (21 October 2025) in the
  // PSE "energy-prices" report, checked on 30 December 2026.
  const stress = -systemImbalanceMw / 400;
  const tail = rng();
  const spike =
    tail > 0.985
      ? (900 + rng() * 2600) * priceVolatility
      : tail < 0.015
        ? -(700 + rng() * 2200) * priceVolatility
        : 0;
  const ordinaryBalancingPrice =
    spotPrice +
    stress * (95 + tuning.volatility * 40 * priceVolatility) +
    (rng() - 0.5) * 70 * priceVolatility;
  const balancingEnergyPrice = round(ordinaryBalancingPrice + spike, 2);

  // Single price, both directions (see PeriodSnapshot.imbalancePrice).
  const imbalancePrice = round(
    imbalancePriceFor(balancingEnergyPrice, rdnPrice, systemImbalanceMw),
    2
  );
  // A jump against the direction of the system is capped by the day-ahead price
  // and changes little, so only what reached the settled price counts.
  const isPriceJump =
    Math.abs(
      imbalancePrice - imbalancePriceFor(ordinaryBalancingPrice, rdnPrice, systemImbalanceMw)
    ) > MIN_PRICE_JUMP_PLN_MWH;

  const spread = clamp(
    12 +
      tuning.volatility * 11 * priceVolatility +
      Math.abs(spotPrice - 320) * 0.018 * priceVolatility,
    8,
    68 + Math.max(priceVolatility - 1, 0) * 24
  );

  return {
    index,
    label: formatPeriodLabel(index),
    hour,
    forecastGeneration: round(Math.max(pvForecast + windForecast, 0)),
    actualGeneration: round(Math.max(pvActual + windActual, 0)),
    forecastLoad: round(Math.max(forecastLoad, 0)),
    actualLoad: round(Math.max(actualLoad, 0)),
    rdnPrice,
    spotPrice: rdnPrice,
    intradayBid: round(spotPrice - spread / 2, 2),
    intradayAsk: round(spotPrice + spread / 2, 2),
    systemImbalanceMw,
    systemOutlookEarlyMw: systemOutlook(systemImbalanceMw, outlookNoiseMw, OUTLOOK_SKILL_EARLY),
    systemOutlookLateMw: systemOutlook(systemImbalanceMw, outlookNoiseMw, OUTLOOK_SKILL_LATE),
    balancingEnergyPrice,
    imbalancePrice,
    isPriceJump,
    liquidityMwh: round(
      clamp(
        32 -
          tuning.volatility * 5 -
          (isEveningPeak(index) ? 7 : 0) -
          tuning.liquidityStress * 18,
        tuning.liquidityStress > 0 ? 4 : 8,
        45
      ),
      1
    ),
    weather: {
      cloudCover: round(cloudCover, 2),
      irradiance,
      temperatureC,
      windSpeedMs: round(windSpeedMs, 1),
    },
  };
}

export function createScenario(
  id: ScenarioId = "sunny-negative",
  config?: ScenarioConfig
): Scenario {
  const definition = SCENARIOS.find((scenario) => scenario.id === id) ?? SCENARIOS[0];
  const scenarioConfig = scenarioConfigSchema.parse(
    config ?? createDefaultScenarioConfig(definition.id)
  );
  const tuning = buildScenarioTuning(definition, scenarioConfig);
  const rng = createRng(scenarioConfig.seed);
  const outlookRng = createRng(scenarioConfig.seed ^ 0x5bd1e995);
  const systemDrift = createDrift();
  const outlookDrift = createDrift();
  const periods = Array.from({ length: PERIODS_PER_DAY }, (_, index) =>
    createPeriod(definition, tuning, index, rng, outlookRng, systemDrift, outlookDrift)
  );

  return {
    definition,
    metadata: {
      source: "synthetic-calibrated",
      seed: scenarioConfig.seed,
      deliveryDate: definition.deliveryDate,
      marketArea: "PL Market",
      currency: "PLN",
      config: scenarioConfig,
    },
    periods,
  };
}

export function getScenarioDefinition(id: ScenarioId): ScenarioDefinition {
  return SCENARIOS.find((scenario) => scenario.id === id) ?? SCENARIOS[0];
}
