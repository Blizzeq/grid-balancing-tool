import type { GameRound } from "./rounds";

export interface Lesson {
  title: string;
  intro: string;
  hint: string;
  takeaway: string;
  round: GameRound;
}

/** Fixed rounds, each built around one idea. */
export const LESSONS: readonly Lesson[] = [
  {
    title: "You have too much energy",
    intro:
      "You bought 6 MWh more than your customers will use at noon. Whatever is still open at delivery is settled at the imbalance price, and nobody knows that price yet. You can sell now, or wait.",
    hint: "The forecast says the whole system will have too much energy as well. When everyone has a surplus, the imbalance price drops.",
    takeaway:
      "Same side as the system: an open position costs money. Closing it gives up a little to be safe.",
    round: {
      id: "lesson-1",
      scenarioName: "Lesson",
      label: "12:00",
      openMwh: 6,
      dayAheadPrice: 400,
      bid: 392,
      ask: 408,
      outlookLeadMinutes: 60,
      outlookMw: 150,
      expectedImbalancePrice: 336,
      systemMw: 170,
      imbalancePrice: 322,
      closePrice: 392,
      doublePrice: 408,
      feePlnMwh: 0.75,
    },
  },
  {
    title: "You are short",
    intro:
      "Now it is the evening peak and you are missing 5 MWh. If you do nothing, the system operator supplies it and sends you the bill at the imbalance price.",
    hint: "The system is expected to be short too. When everyone needs energy, the imbalance price climbs.",
    takeaway:
      "It works the same way in both directions. Short together with the system means paying more than the market asks now.",
    round: {
      id: "lesson-2",
      scenarioName: "Lesson",
      label: "18:15",
      openMwh: -5,
      dayAheadPrice: 520,
      bid: 508,
      ask: 532,
      outlookLeadMinutes: 60,
      outlookMw: -160,
      expectedImbalancePrice: 589,
      systemMw: -140,
      imbalancePrice: 585,
      closePrice: 532,
      doublePrice: 508,
      feePlnMwh: 0.75,
    },
  },
  {
    title: "The system can use your surplus",
    intro:
      "You are 5 MWh long, but this time the system looks slightly short. Your extra energy is useful, so you may get more than the market offers.",
    hint: "Opposite sides, but the signal is weak. That is enough to leave the position open, and not enough to make it bigger.",
    takeaway:
      "Opposite side to the system: an open position can earn money. One price applies to everyone, so helping the system pays.",
    round: {
      id: "lesson-3",
      scenarioName: "Lesson",
      label: "09:30",
      openMwh: 5,
      dayAheadPrice: 450,
      bid: 441,
      ask: 459,
      outlookLeadMinutes: 90,
      outlookMw: -60,
      expectedImbalancePrice: 476,
      systemMw: -75,
      imbalancePrice: 488,
      closePrice: 441,
      doublePrice: 459,
      feePlnMwh: 0.75,
    },
  },
  {
    title: "A strong signal",
    intro:
      "You are 4 MWh short and the system is expected to have a large surplus. Energy should be cheap at settlement, which is good news for anyone who still needs some.",
    hint: "Opposite sides and a strong signal. This is where doubling makes sense: sell 4 more now, and settle all 8 at the low price.",
    takeaway:
      "Doubling needs a strong signal, because a miss costs twice as much. Real companies are legally required to aim for balance, so this one is for the game.",
    round: {
      id: "lesson-4",
      scenarioName: "Lesson",
      label: "14:45",
      openMwh: -4,
      dayAheadPrice: 300,
      bid: 292,
      ask: 308,
      outlookLeadMinutes: 60,
      outlookMw: 220,
      expectedImbalancePrice: 205,
      systemMw: 190,
      imbalancePrice: 212,
      closePrice: 308,
      doublePrice: 292,
      feePlnMwh: 0.75,
    },
  },
  {
    title: "The price is below zero",
    intro:
      "A sunny Sunday. There is so much solar power that sellers pay to get rid of energy. You have 7 MWh too much, and selling it will cost you 52 PLN for each MWh.",
    hint: "Paying 52 hurts. Compare it with what the imbalance price is expected to be.",
    takeaway:
      "The rule does not change below zero. Compare the price you can get now with the price you expect later, and take the better one.",
    round: {
      id: "lesson-5",
      scenarioName: "Lesson",
      label: "13:00",
      openMwh: 7,
      dayAheadPrice: -40,
      bid: -52,
      ask: -28,
      outlookLeadMinutes: 60,
      outlookMw: 190,
      expectedImbalancePrice: -122,
      systemMw: 210,
      imbalancePrice: -135,
      closePrice: -52,
      doublePrice: -28,
      feePlnMwh: 0.75,
    },
  },
  {
    title: "Your turn, without the easy ending",
    intro:
      "You are 6 MWh short and the system should have a surplus. You know what to do by now. Make the call and see how it ends.",
    hint: "Opposite sides, strong signal.",
    takeaway:
      "A good decision can lose money. The outlook is right more often than it is wrong, not always. The game scores the decision, and the money shows the luck.",
    round: {
      id: "lesson-6",
      scenarioName: "Lesson",
      label: "20:30",
      openMwh: -6,
      dayAheadPrice: 480,
      bid: 470,
      ask: 490,
      outlookLeadMinutes: 120,
      outlookMw: 170,
      expectedImbalancePrice: 407,
      systemMw: -90,
      imbalancePrice: 540,
      closePrice: 490,
      doublePrice: 470,
      feePlnMwh: 0.75,
    },
  },
];
