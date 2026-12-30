import { describe, expect, it } from "vitest";

import {
  ROUND_CHOICES,
  levelForRound,
  replayGame,
  SHIFT_ROUNDS,
  STARTING_BUDGET_PLN,
  applyResult,
  createGameRound,
  dailySeed,
  resolveRound,
  startGame,
  summarizeGame,
  warsawDate,
  type GameRound,
  type RoundChoice,
} from "../rounds";
import { LESSONS } from "../lessons";
import { explainResult } from "../round-text";
import { parseRecords } from "../../store/records";

const surplusRound: GameRound = {
  id: "test",
  scenarioName: "Test day",
  label: "12:00",
  openMwh: 5,
  dayAheadPrice: 400,
  bid: 390,
  ask: 410,
  outlookLeadMinutes: 30,
  outlookMw: 200,
  expectedImbalancePrice: 314,
  systemMw: 180,
  imbalancePrice: 300,
  closePrice: 390,
  doublePrice: 410,
  feePlnMwh: 1,
};

function play(seed: number, choose: (round: GameRound) => RoundChoice) {
  let state = startGame(seed, SHIFT_ROUNDS);

  for (let index = 0; index < SHIFT_ROUNDS && state.status === "playing"; index += 1) {
    const round = createGameRound(seed, index);
    state = applyResult(state, resolveRound(round, choose(round)), 0);
  }

  return state;
}

describe("game rounds", () => {
  it("values every choice against the day-ahead price", () => {
    const { values } = resolveRound(surplusRound, "close");

    // Sold 5 MWh 10 below day-ahead, plus a 1 PLN/MWh fee.
    expect(values.close.actualPln).toBe(-55);
    // 5 MWh left to an imbalance price 100 below day-ahead.
    expect(values.hold.actualPln).toBe(-500);
    // 10 MWh left open, 5 of them bought 10 above day-ahead, plus the fee.
    expect(values.double.actualPln).toBe(-1055);
  });

  it("separates a good decision from a good outcome", () => {
    const unlucky = { ...surplusRound, systemMw: -100, imbalancePrice: 450 };

    expect(resolveRound(surplusRound, "close").verdict).toBe("good-read");
    expect(resolveRound(surplusRound, "double").verdict).toBe("misread");
    expect(resolveRound(unlucky, "close").verdict).toBe("bad-luck");
    expect(resolveRound(unlucky, "double").verdict).toBe("lucky");
  });

  it("prefers doubling only when the system is clearly on the other side", () => {
    const short = (outlookMw: number, expectedImbalancePrice: number) =>
      resolveRound({ ...surplusRound, outlookMw, expectedImbalancePrice }, "hold").bestChoice;

    expect(short(-250, 507)).toBe("double");
    expect(short(-70, 430)).toBe("hold");
    expect(short(100, 357)).toBe("close");
  });

  it("does not punish waiting on a weak signal from the other side", () => {
    const weak = resolveRound(
      { ...surplusRound, outlookMw: -30, expectedImbalancePrice: 413 },
      "hold"
    );

    expect(weak.bestChoice).toBe("hold");
    expect(weak.isGoodDecision).toBe(true);
  });

  it("closes only when the system is on the same side", () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      for (let index = 0; index < SHIFT_ROUNDS; index += 1) {
        const round = createGameRound(seed, index);

        if (resolveRound(round, "hold").bestChoice === "close") {
          expect(Math.sign(round.openMwh)).toBe(Math.sign(round.outlookMw));
        }
      }
    }
  });

  it("teaches the decision it then scores as best", () => {
    expect(LESSONS.map(({ round }) => resolveRound(round, "hold").bestChoice)).toEqual([
      "close",
      "close",
      "hold",
      "double",
      "close",
      "double",
    ]);
  });

  it("says a lucky choice loses on average only when it does", () => {
    const text = (index: number, choice: RoundChoice) =>
      explainResult(resolveRound(LESSONS[index].round, choice));

    expect(text(3, "hold")).toContain("expected to earn more");
    expect(text(2, "double")).toContain("twice the risk");
    expect(
      explainResult(
        resolveRound({ ...surplusRound, systemMw: -100, imbalancePrice: 450 }, "double")
      )
    ).toContain("lose on average");
  });

  it("gives less time the longer survival lasts", () => {
    expect([0, 11, 12, 16, 400].map((index) => levelForRound(index).seconds)).toEqual([
      15, 8, 7, 6, 3,
    ]);
    expect(levelForRound(16).minMwh).toBeGreaterThan(levelForRound(11).minMwh);
    expect(levelForRound(400).maxMwh).toBe(12);
  });

  it("picks a daily game up where it was left", () => {
    const whole = replayGame(7, 8, ["close", "hold", "close"]);
    const resumed = applyResult(
      replayGame(7, 8, ["close", "hold"]),
      resolveRound(createGameRound(7, 2), "close"),
      0
    );

    expect(resumed).toEqual(whole);
  });

  it("survives broken saved records and keeps the readable part", () => {
    const empty = { daily: {}, hasFinishedLessons: false };

    for (const stored of [null, "x", 5, [], { daily: null, shift: "best" }]) {
      expect(parseRecords(stored)).toMatchObject(empty);
    }

    const shift = { points: 100, rounds: 12, pnlPln: -5 };
    expect(parseRecords({ daily: { today: 1 }, shift }).shift).toEqual(shift);
  });

  it("does not treat running out of time as a decision", () => {
    const round = { ...surplusRound, outlookMw: -70, expectedImbalancePrice: 430 };

    expect(resolveRound(round, "hold").isGoodDecision).toBe(true);
    expect(resolveRound(round, "hold", true).isGoodDecision).toBe(false);
  });

  it("always deals the same rounds for the same seed", () => {
    expect(createGameRound(20261230, 5)).toEqual(createGameRound(20261230, 5));
    expect(createGameRound(20261230, 5)).not.toEqual(createGameRound(20261231, 5));
  });

  it("keeps all three choices useful and rewards reading the outlook", () => {
    const best: Record<RoundChoice, number> = { close: 0, hold: 0, double: 0 };
    const games = 60;
    let bestTotal = 0;
    let closeTotal = 0;

    for (let seed = 1; seed <= games; seed += 1) {
      const reader = play(seed, (round) => resolveRound(round, "hold").bestChoice);

      reader.results.forEach((result) => (best[result.bestChoice] += 1));
      bestTotal += reader.budgetPln;
      closeTotal += play(seed, () => "close").budgetPln;
    }

    const rounds = best.close + best.hold + best.double;

    for (const choice of ROUND_CHOICES) {
      expect(best[choice] / rounds, choice).toBeGreaterThan(0.12);
    }

    expect(bestTotal / games).toBeGreaterThan(closeTotal / games + 1000);
  });

  it("ends when the money runs out and keeps the summary consistent", () => {
    const disaster = resolveRound({ ...surplusRound, imbalancePrice: -2000 }, "double");
    const bust = applyResult(startGame(1, null), disaster, 1);

    expect(bust.status).toBe("bust");
    expect(applyResult(bust, disaster, 1)).toBe(bust);

    const summary = summarizeGame(play(3, () => "close"));

    expect(summary.pnlPln).toBe(summary.alwaysClosePnlPln);
    expect(summary.rounds).toBe(SHIFT_ROUNDS);
    expect(STARTING_BUDGET_PLN + summary.pnlPln).toBeGreaterThan(0);
  });

  it("changes the daily game at midnight in Warsaw", () => {
    expect(warsawDate(new Date("2026-12-30T22:59:00Z"))).toBe("2026-12-30");
    expect(warsawDate(new Date("2026-12-30T23:01:00Z"))).toBe("2026-12-31");
    expect(dailySeed("2026-12-30")).not.toBe(dailySeed("2026-12-31"));
  });
});
