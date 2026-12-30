"use client";

import { useDeskMetrics } from "@/components/desk/use-desk";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useSimulationStore } from "@/lib/store/simulation-store";

const HELP: Array<{ title: string; paragraphs: string[] }> = [
  {
    title: "What you are doing",
    paragraphs: [
      "You run a company that has contracts to buy and sell energy, some of them with wind and solar farms and factories. Output and demand never go exactly to plan, so in each quarter of an hour you end up with a little too much energy or too little.",
      "It is 10:45. Yesterday's auction is over and cannot be changed. You can trade the rest of the day, up to an hour before each delivery. Each step also shows how the quarter that starts at that time was settled, so you do not have to wait for the bill.",
    ],
  },
  {
    title: "What an open position costs",
    paragraphs: [
      "Whatever you leave open is settled at one imbalance price, the same for everyone. When the whole system has too much energy, that price is the lower of the balancing price and the day-ahead price. When the system is short, it is the higher of the two.",
      "So you lose when you are on the same side as the system and gain when you are on the other side. The system forecast tells you which is more likely. It gets better as delivery comes closer, and it is still wrong some of the time.",
    ],
  },
  {
    title: "What a trade costs",
    paragraphs: [
      "You buy at a higher price than you sell, and there is a small fee. There is only so much on offer in each quarter, so a large order gets a worse average price.",
      "Closing every position therefore loses money slowly. The skill is in choosing which ones to close.",
    ],
  },
  {
    title: "How you are scored",
    paragraphs: [
      "Your score is the money your decisions added compared with leaving the same book alone. The weather and the contracts you started with move the day's result far more than you can, so they do not count.",
      "The script plays the same day by a fixed rule and sees only the forecasts you see. It trades the contracts you start with and signs none. It is a good opponent and it has bad days too.",
    ],
  },
  {
    title: "What real companies must do",
    paragraphs: [
      "On the real market, companies have a legal duty to aim for balance, and the Polish system operator checks. Leaving positions open to earn on them can end with a report to the regulator. The simulator counts money only.",
    ],
  },
  {
    title: "Running the day",
    paragraphs: [
      "Next 15 min moves the clock by one quarter. Play lets it run. End day settles everything that is left. Restart gives you the same day again, with the same weather.",
    ],
  },
];

const sheetClass = "data-[side=right]:w-full data-[side=right]:sm:max-w-md";

export function HelpSheet() {
  const isOpen = useSimulationStore((state) => state.isHelpOpen);
  const setHelpOpen = useSimulationStore((state) => state.setHelpOpen);

  return (
    <Sheet open={isOpen} onOpenChange={setHelpOpen}>
      <SheetContent className={sheetClass}>
        <SheetHeader>
          <SheetTitle className="text-xl">How the desk works</SheetTitle>
          <SheetDescription>
            All data is made up by the simulator. No real money or market is involved.
          </SheetDescription>
        </SheetHeader>
        <div
          tabIndex={0}
          role="region"
          aria-label="Help text"
          className="flex flex-col gap-6 overflow-y-auto px-4 pb-8 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
        >
          {HELP.map((section) => (
            <section key={section.title}>
              <h3 className="text-base font-semibold">{section.title}</h3>
              {section.paragraphs.map((paragraph) => (
                <p key={paragraph} className="mt-2 leading-relaxed text-muted-foreground">
                  {paragraph}
                </p>
              ))}
            </section>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function AlertsSheet() {
  const isOpen = useSimulationStore((state) => state.isAlertsOpen);
  const setAlertsOpen = useSimulationStore((state) => state.setAlertsOpen);
  const { riskAlerts } = useDeskMetrics();

  return (
    <Sheet open={isOpen} onOpenChange={setAlertsOpen}>
      <SheetContent className={sheetClass}>
        <SheetHeader>
          <SheetTitle className="text-xl">Alerts</SheetTitle>
          <SheetDescription>Five checks on your book, updated every quarter.</SheetDescription>
        </SheetHeader>
        <ul className="flex flex-col divide-y divide-border overflow-y-auto px-4 pb-8">
          {riskAlerts.map((alert) => (
            <li key={alert.id} className="py-3" data-testid="alert">
              <h3 className="font-semibold">
                {alert.title}
                {alert.tone === "info" ? null : (
                  <span
                    className={
                      alert.tone === "danger"
                        ? "text-[var(--energy-negative)]"
                        : "text-[var(--energy-warning)]"
                    }
                  >
                    {alert.tone === "danger" ? ", high" : ", watch"}
                  </span>
                )}
              </h3>
              <p className="mt-1 text-muted-foreground">{alert.description}</p>
            </li>
          ))}
        </ul>
      </SheetContent>
    </Sheet>
  );
}
