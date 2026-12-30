import { formatPln } from "./format";
import type { GameRound, RoundChoice, RoundResult, RoundVerdict } from "./rounds";

export const VERDICT_LABEL: Record<RoundVerdict, string> = {
  "good-read": "Good call",
  "bad-luck": "Good call, bad luck",
  lucky: "Lucky",
  misread: "Wrong call",
};

export const CHOICE_LABEL: Record<RoundChoice, string> = {
  close: "Close it",
  hold: "Leave it open",
  double: "Double it",
};

const CHOICE_AS_NOUN: Record<RoundChoice, string> = {
  close: "closing",
  hold: "leaving it open",
  double: "doubling",
};

export function signedPln(value: number): string {
  return `${value > 0 ? "+" : ""}${formatPln(value)}`;
}

export function positionText(openMwh: number): string {
  const volume = Number(Math.abs(openMwh).toFixed(1));

  return volume === 0 ? "balanced" : `${volume} MWh ${openMwh > 0 ? "too much" : "short"}`;
}

export function systemText(systemMw: number): string {
  if (systemMw === 0) {
    return "in balance";
  }

  return `${Math.abs(systemMw)} MW ${systemMw > 0 ? "too much" : "short"}`;
}

/** What each choice does, with the price it trades or settles at. */
export function choiceDetail(round: GameRound, choice: RoundChoice): string {
  const volume = Math.abs(round.openMwh);
  const isLong = round.openMwh > 0;

  switch (choice) {
    case "close":
      return `${isLong ? "Sell" : "Buy"} ${volume} MWh at ${round.closePrice.toFixed(0)}`;
    case "hold":
      return `Settle ${volume} MWh near ${round.expectedImbalancePrice}`;
    case "double":
      return `${isLong ? "Buy" : "Sell"} ${volume} more at ${round.doublePrice.toFixed(0)}`;
  }
}

/** Two or three sentences: what the system did, and how good the decision was. */
export function explainResult(result: RoundResult): string {
  const { round, choice, bestChoice, verdict, timedOut } = result;
  const gap = Math.abs(round.imbalancePrice - round.dayAheadPrice);
  const priceMove =
    gap === 0
      ? "the same as day-ahead"
      : `${gap} ${round.imbalancePrice > round.dayAheadPrice ? "above" : "below"} day-ahead`;
  const outcome = `The system ended ${systemText(round.systemMw)} and the imbalance price came out at ${round.imbalancePrice} PLN/MWh, ${priceMove}.`;

  if (timedOut) {
    return `Time ran out, so the position stayed open. ${outcome} The outlook favoured ${CHOICE_AS_NOUN[bestChoice]}.`;
  }

  switch (verdict) {
    case "good-read":
      if (choice === "close" && result.pnlPln < 0) {
        return `${outcome} Closing cost ${formatPln(-result.pnlPln)}. Leaving it open would have ${
          result.values.hold.actualPln < 0 ? "cost" : "earned"
        } ${formatPln(Math.abs(result.values.hold.actualPln))}.`;
      }

      if (result.pnlPln < 0) {
        return `${outcome} That cost ${formatPln(-result.pnlPln)}, still less than closing.`;
      }

      return `${outcome} The outlook favoured ${CHOICE_AS_NOUN[choice]}, and it worked.`;
    case "bad-luck":
      return `${outcome} The outlook favoured ${CHOICE_AS_NOUN[choice]}, so the decision was right. This time the outcome was not.`;
    case "lucky":
      return `${outcome} ${
        result.pnlPln < 0 ? `It lost less than ${choice === "close" ? "leaving it open" : "closing"} would have` : "It worked"
      }, but the outlook favoured ${CHOICE_AS_NOUN[bestChoice]}. ${
        result.values[choice].expectedPln < 0
          ? "Do this every time and you lose on average."
          : choice === "double"
            ? "The signal was too weak to carry twice the risk."
            : "It was expected to earn more."
      }`;
    case "misread":
      return `${outcome} The outlook favoured ${CHOICE_AS_NOUN[bestChoice]}.`;
  }
}
