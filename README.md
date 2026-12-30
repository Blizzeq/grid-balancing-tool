# GridBalance

[![CI](https://github.com/Blizzeq/grid-balancing-tool/actions/workflows/ci.yml/badge.svg)](https://github.com/Blizzeq/grid-balancing-tool/actions/workflows/ci.yml)

A browser game about keeping a power portfolio in balance. You see what you are
short of or have too much of, you see a forecast for the whole Polish system,
and you decide: close the position, leave it open, or double it.

[Play it](https://grid-balancing-tool.vercel.app). No account, nothing to install.

![A round in Arcade: your position, the system forecast and three choices](./public/screenshots/arcade.png)

## Four ways to play

**Learn** has six short lessons. Each one is a single decision with the result
explained right after it.

**Arcade** gives you a budget of 5,000 PLN and a clock. A shift is twelve rounds.
Survival goes on until the money runs out or you stop, with less time and more
at stake the longer you last.

**Daily** is eight rounds, the same for everyone that day, with a result you can
copy and share. Your first try is the one that counts.

**Trading desk** is the full version. You run a book of wind, solar and factory
contracts through one day in 15-minute steps, trade against an order book and
finish against a script that sees only the forecasts you see.

![The trading desk with the order form, open quarters and the position through the day](./public/screenshots/desk.png)

## Good decision or good luck?

One round can go wrong after the right choice. The game keeps the two apart.
In the quick games every result is marked as a good call, a good call with bad luck, lucky or a
wrong call, depending on what the forecast said when you decided and on what
happened later.
Accuracy counts the decisions. The budget counts the money.

On the desk your score is the money your decisions added compared with leaving
the same book alone. The weather moves the day's total far more than you can, so it
does not count.

![The review after a finished day](./public/screenshots/review.png)

## How the market works here

Everything you leave open is settled at one imbalance price, the same for
everybody. Its level depends on the whole system:

| System | Imbalance price |
| --- | --- |
| Too much energy | the lower of the balancing price and the day-ahead price |
| Short of energy | the higher of the two |

You lose when you are out on the same side as the system and gain when you are
on the other side. Closing costs the spread and a fee every time, so closing
everything is a slow way to lose.

These rules come from public documents:

- one imbalance price per 15 minutes, from
  [PSE's balancing terms](https://www.pse.pl/documents/20182/8268383859/WDB_zal_Z_6_2026_tz.pdf/2bd2bfcb-4f41-4ac0-9e38-a3357a64d95f)
- intraday trading that ends an hour before delivery, from
  [TGE](https://tge.pl/electricity-idm)
- day-ahead prices for every 15 minutes, from the
  [SDAC change of October 2025](https://nemo-committee.eu/assets/files/15-minute-mtu-in-sdac-was-implemented.pdf)

Real companies also have a legal duty to aim for balance
([Regulation 2019/943, Article 5](https://eur-lex.europa.eu/eli/reg/2019/943/oj)).
The game counts money only.

## What is made up

- All prices, weather and volumes come from a seeded generator. The same seed
  always gives the same day. Nothing is downloaded and no real trades are made.
- The system's forecast error drifts over hours, as it does in PSE's published
  data. Its size is my choice and is not fitted to history.
- About one quarter in seventy gets a price jump that nothing announces. The review
  labels those as luck.
- Your own forecast errors are random in each quarter and independent of the
  system's. In reality the same wind front hits both.
- Intraday prices start at the day-ahead price and ignore the public system
  forecast. A real market would price it in, so reading the forecast pays better
  here than it would for real.
- On the wind drop, outage and solar surplus days the system forecast understates
  the event, and so it does during the outage in chaotic weather. The scenario
  description is the only warning. Arcade and Daily deal rounds from the same days
  without naming them, so there it is plain bad luck.
- Intraday prices for a given quarter do not move during the day. On a real
  market they do.
- There is one intraday product, one price area and one currency.

PSE publishes the real numbers through its API, for example
[imbalance prices](https://api.raporty.pse.pl/api/energy-prices) and
[the system balance](https://api.raporty.pse.pl/api/sk).

## Run it

You need Node.js 24.

```bash
npm install
npm run dev
```

Then open http://localhost:3000.

```bash
npm run typecheck
npm run lint
npm run test
npm run build
npm run smoke
```

The smoke test walks through every mode on a desktop and a phone screen. It needs the app
running, and `SMOKE_URL` points it somewhere other than port 3000.

## Where things are

| Path | What is there |
| --- | --- |
| `src/lib/domain/scenarios.ts` | weather, prices, system balance and the imbalance price |
| `src/lib/domain/markets.ts` | order book, gate closure and forecasts |
| `src/lib/domain/settlement.ts` | what each quarter pays |
| `src/lib/domain/strategy.ts` | the script you play against |
| `src/lib/domain/rounds.ts` | rounds, scoring and levels for the quick games |
| `src/components/play` | Learn, Arcade and Daily |
| `src/components/desk` | the trading desk |

Built with Next.js, React, TypeScript, Zustand, Zod and Recharts.

[MIT licence](./LICENSE)
