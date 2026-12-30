import Link from "next/link";

import { FirstRound } from "@/components/play/first-round";
import { HomeRecord } from "@/components/play/home-records";
import { PlayShell } from "@/components/play/play-shell";

const MODES = [
  {
    id: "learn",
    href: "/learn",
    name: "Learn",
    time: "3 minutes",
    description: "Six short situations, no clock. After each one you see what happened and why.",
  },
  {
    id: "arcade",
    href: "/arcade",
    name: "Arcade",
    time: "2 minutes",
    description: "Twelve quick decisions against the clock, or survival until your money runs out.",
  },
  {
    id: "daily",
    href: "/daily",
    name: "Daily",
    time: "4 minutes",
    description: "Eight rounds a day, the same for everyone. Compare your result with a friend.",
  },
  {
    id: "desk",
    href: "/desk",
    name: "Trading desk",
    time: "15 minutes",
    description:
      "A whole trading day with contracts, an order book, charts and a script to beat.",
  },
] as const;

export default function Home() {
  return (
    <PlayShell>
      <section className="grid gap-8 pt-4 pb-10 sm:pt-8 sm:pb-14">
        <div className="flex flex-col gap-4">
          <h1 className="max-w-[18ch] text-4xl leading-[1.08] font-semibold tracking-tight text-balance sm:text-6xl">
            Keep the power grid in balance
          </h1>
          <p className="max-w-[58ch] text-lg leading-relaxed text-muted-foreground">
            Electricity has to be used the moment it is made. You run a small trading desk in Poland,
            and every quarter of an hour you have a bit too much energy or a bit too little. Sell it,
            buy it, or bet that the rest of the country needs the opposite.
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 sm:p-6">
          <FirstRound />
        </div>
      </section>

      <section aria-labelledby="modes-heading">
        <h2 id="modes-heading" className="mb-2 text-2xl font-semibold">
          Four ways to play
        </h2>
        <ul className="divide-y divide-border border-y border-border">
          {MODES.map((mode) => (
            <li
              key={mode.id}
              className="relative grid gap-x-6 gap-y-1 px-1 py-4 hover:bg-card sm:grid-cols-[10rem_1fr_6rem] sm:items-baseline sm:px-3"
            >
              <h3 className="text-lg font-semibold">
                <Link
                  href={mode.href}
                  className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-primary"
                >
                  {mode.name}
                </Link>
              </h3>
              <div>
                <p className="max-w-[60ch] text-muted-foreground">{mode.description}</p>
                <HomeRecord mode={mode.id} />
              </div>
              <p className="text-sm text-muted-foreground sm:text-right">{mode.time}</p>
            </li>
          ))}
        </ul>
      </section>

      <p className="mt-10 max-w-[68ch] text-sm leading-relaxed text-muted-foreground">
        Prices and volumes are generated in your browser. They follow the published rules of the
        Polish market, with one imbalance price for everyone, but no real market data is used and
        nothing here is trading advice.{" "}
        <a
          href="https://github.com/Blizzeq/grid-balancing-tool"
          className="text-foreground underline underline-offset-4 hover:text-primary"
        >
          Source code and model notes
        </a>
      </p>
    </PlayShell>
  );
}
