import { GATE_CLOSURE_LEAD_PERIODS } from "./markets";
import type {
  Contract,
  ContractSettlement,
  ContractTemplate,
  PeriodSnapshot,
  Scenario,
} from "./types";

export const CONTRACT_TEMPLATES: ContractTemplate[] = [
  {
    templateId: "ppa-pv-pay-as-produced",
    name: "Wind and solar output",
    type: "ppa-pay-as-produced",
    side: "buy",
    counterparty: "Renewable SPV",
    deliveryStart: 0,
    deliveryEnd: 95,
    granularity: "15m",
    volumeFormula: { kind: "generation-indexed", factor: 1 },
    priceFormula: { kind: "fixed", plnPerMwh: 285 },
    imbalanceResponsibility: "portfolio",
    nominationDeadline: "D-1 14:30",
    penaltyRule: "No penalty; production profile risk remains with portfolio.",
    settlementRule: "Actual metered generation settles at fixed PPA price.",
    serviceFeePerMwh: 2.5,
    rationale:
      "Buys whatever the wind and solar plants produce, so every forecast miss lands in the book.",
    risk: "It tends to leave you with too much when prices are lowest.",
  },
  {
    templateId: "industrial-retail-load",
    name: "Factory supply",
    type: "retail-load",
    side: "sell",
    counterparty: "Industrial LoadCo",
    deliveryStart: 0,
    deliveryEnd: 95,
    granularity: "15m",
    volumeFormula: { kind: "load-indexed", factor: 0.85 },
    priceFormula: { kind: "spot-indexed", premium: 34 },
    imbalanceResponsibility: "portfolio",
    nominationDeadline: "D-1 13:00",
    penaltyRule: "Load deviation is carried into balancing settlement.",
    settlementRule: "Actual consumption settles spot plus supply margin.",
    serviceFeePerMwh: 1.8,
    rationale:
      "Uses up much of the wind and solar you buy.",
    risk: "Cold evenings can leave you short.",
  },
  {
    templateId: "base-forward-buy",
    name: "Flat block, all day",
    type: "forward-otc",
    side: "buy",
    counterparty: "OTC Trader",
    deliveryStart: 0,
    deliveryEnd: 95,
    granularity: "block",
    volumeFormula: { kind: "fixed", mwh: 7 },
    priceFormula: { kind: "fixed", plnPerMwh: 318 },
    imbalanceResponsibility: "portfolio",
    nominationDeadline: "D-1 12:00",
    penaltyRule: "Firm nomination; no shape optionality.",
    settlementRule: "Fixed BASE energy profile.",
    serviceFeePerMwh: 0,
    rationale: "Adds the same volume to every quarter of the day.",
    risk: "At noon on a sunny day it is energy you do not need.",
  },
  {
    templateId: "peak-shaped-sell",
    name: "Daytime block sale",
    type: "shaped-profile",
    side: "sell",
    counterparty: "Utility Buyer",
    deliveryStart: 28,
    deliveryEnd: 87,
    granularity: "hourly",
    volumeFormula: { kind: "fixed", mwh: 8.5, peakOnly: true },
    priceFormula: { kind: "fixed", plnPerMwh: 466 },
    imbalanceResponsibility: "portfolio",
    nominationDeadline: "D-1 15:00",
    penaltyRule: "Firm shape; missing volume is settled at imbalance.",
    settlementRule: "Peak-hours shaped delivery.",
    serviceFeePerMwh: 0,
    rationale: "Sells 8.5 MWh every quarter from 07:00 to 22:00 at a fixed price.",
    risk: "It leaves you short if the wind drops or the evening is busier than planned.",
  },
  {
    templateId: "swing-flex-buy",
    name: "Evening top-up",
    type: "flexible-swing",
    side: "buy",
    counterparty: "Flex Provider",
    deliveryStart: 44,
    deliveryEnd: 88,
    granularity: "15m",
    volumeFormula: { kind: "swing", nominatedMwh: 5, minMwh: 0, maxMwh: 12 },
    priceFormula: { kind: "spot-indexed", premium: 18 },
    imbalanceResponsibility: "counterparty",
    nominationDeadline: "D intraday - 60 min",
    penaltyRule: "Nominations outside min/max are clipped and charged at premium.",
    settlementRule: "Nominated flexible profile within min/max band.",
    serviceFeePerMwh: -1.2,
    rationale: "Buys 5 MWh every quarter from midday until late evening.",
    risk: "You pay a premium for it, and it adds a surplus if you are already balanced.",
  },
];

export const DEFAULT_CONTRACT_TEMPLATE_IDS = [
  "ppa-pv-pay-as-produced",
  "industrial-retail-load",
  "base-forward-buy",
] as const;

export function createDefaultContracts(
  templateIds: readonly string[] = DEFAULT_CONTRACT_TEMPLATE_IDS
): Contract[] {
  return templateIds.map((templateId, index) =>
    createContractFromTemplate(templateId, `seed-${index + 1}`)
  );
}

export function createContractFromTemplate(
  templateId: string,
  suffix: string,
  signedAtPeriod = -1
): Contract {
  const template = CONTRACT_TEMPLATES.find((candidate) => candidate.templateId === templateId);

  if (!template) {
    throw new Error(`Unknown contract template id: ${templateId}`);
  }

  return {
    ...template,
    id: `${template.templateId}-${suffix}`,
    signedAtPeriod,
  };
}

/** Margin the counterparty keeps on a contract priced during the day. */
const INTRADAY_DEALER_MARGIN_PLN_MWH = 6;

/**
 * A template as it can be signed at `currentPeriod`: it delivers only from the
 * first period whose gate is still open, at the volume-weighted day-ahead price
 * of what is left to deliver, plus or minus the dealer's margin.
 *
 * Returns null once nothing is left to deliver.
 */
export function offerContract(
  templateId: string,
  suffix: string,
  scenario: Scenario,
  currentPeriod: number
): Contract | null {
  const contract = createContractFromTemplate(templateId, suffix, currentPeriod);
  const deliveryStart = Math.max(
    contract.deliveryStart,
    currentPeriod + GATE_CLOSURE_LEAD_PERIODS + 1
  );
  const remaining = { ...contract, deliveryStart };
  let volumeMwh = 0;
  let value = 0;

  for (const period of scenario.periods) {
    const periodVolume = evaluateContractVolume(remaining, period, "forecast");
    volumeMwh += periodVolume;
    value += periodVolume * period.rdnPrice;
  }

  if (volumeMwh === 0) {
    return null;
  }

  const margin =
    contract.side === "buy" ? INTRADAY_DEALER_MARGIN_PLN_MWH : -INTRADAY_DEALER_MARGIN_PLN_MWH;

  return {
    ...remaining,
    serviceFeePerMwh: 0,
    priceFormula:
      contract.priceFormula.kind === "fixed"
        ? { kind: "fixed", plnPerMwh: Math.round(value / volumeMwh + margin) }
        : { kind: "spot-indexed", premium: margin },
  };
}

export function evaluateContractVolume(
  contract: Contract,
  period: PeriodSnapshot,
  basis: "forecast" | "actual"
): number {
  if (period.index < contract.deliveryStart || period.index > contract.deliveryEnd) {
    return 0;
  }

  const hour = period.hour;
  const isPeak = hour >= 7 && hour < 22;
  const formula = contract.volumeFormula;

  if ("peakOnly" in formula && formula.peakOnly && !isPeak) {
    return 0;
  }

  switch (formula.kind) {
    case "fixed":
      return formula.mwh;
    case "generation-indexed":
      return (
        (basis === "actual" ? period.actualGeneration : period.forecastGeneration) *
        formula.factor
      );
    case "load-indexed":
      return (basis === "actual" ? period.actualLoad : period.forecastLoad) * formula.factor;
    case "swing":
      return Math.min(Math.max(formula.nominatedMwh, formula.minMwh), formula.maxMwh);
    default:
      return 0;
  }
}

export function evaluateContractPrice(contract: Contract, period: PeriodSnapshot): number {
  const formula = contract.priceFormula;

  if (formula.kind === "fixed") {
    return formula.plnPerMwh;
  }

  return period.rdnPrice + formula.premium;
}

export function settleContractsForPeriod(
  period: PeriodSnapshot,
  contracts: Contract[],
  basis: "forecast" | "actual" = "actual"
): ContractSettlement {
  return contracts.reduce<ContractSettlement>(
    (accumulator, contract) => {
      const volumeMwh = evaluateContractVolume(contract, period, basis);

      if (volumeMwh === 0) {
        return accumulator;
      }

      const price = evaluateContractPrice(contract, period);
      const cashflow = volumeMwh * price;
      const serviceFee = volumeMwh * contract.serviceFeePerMwh;
      const isGeneration = contract.type === "ppa-pay-as-produced";
      const isLoad = contract.type === "retail-load";

      if (contract.side === "buy") {
        accumulator.boughtMwh += volumeMwh;
        accumulator.purchaseCost += cashflow;
      } else {
        accumulator.soldMwh += volumeMwh;
        accumulator.salesRevenue += cashflow;
      }

      if (isGeneration) {
        accumulator.generationMwh += volumeMwh;
      }

      if (isLoad) {
        accumulator.loadMwh += volumeMwh;
      }

      accumulator.serviceFees += serviceFee;
      accumulator.pnl =
        accumulator.salesRevenue +
        accumulator.serviceFees -
        accumulator.purchaseCost -
        accumulator.penalties;

      return accumulator;
    },
    {
      boughtMwh: 0,
      soldMwh: 0,
      generationMwh: 0,
      loadMwh: 0,
      purchaseCost: 0,
      salesRevenue: 0,
      serviceFees: 0,
      penalties: 0,
      pnl: 0,
    }
  );
}

/** The book without anything the player signed during the day. */
export function openingBook(contracts: Contract[]): Contract[] {
  return contracts.filter((contract) => contract.signedAtPeriod < 0);
}
