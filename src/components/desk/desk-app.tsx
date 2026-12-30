"use client";

import { MotionConfig } from "motion/react";
import { useEffect } from "react";

import { ContractsView } from "@/components/desk/contracts-view";
import { DeskHeader } from "@/components/desk/desk-header";
import { AlertsSheet, HelpSheet } from "@/components/desk/desk-sheets";
import { ReviewView } from "@/components/desk/review-view";
import { ScenarioView } from "@/components/desk/scenario-view";
import { TradeView } from "@/components/desk/trade-view";
import { keepDayInSession } from "@/lib/store/desk-session";
import { useSimulationStore, type AppView } from "@/lib/store/simulation-store";

// This module is loaded in the browser only.
keepDayInSession();

/** Time between quarters at 1x. */
const TICK_MS = 1400;

const VIEWS: Array<{ view: AppView; label: string; Content: () => React.ReactNode }> = [
  { view: "trade", label: "Trade", Content: TradeView },
  { view: "contracts", label: "Contracts", Content: ContractsView },
  { view: "scenario", label: "Scenario", Content: ScenarioView },
  { view: "review", label: "Review", Content: ReviewView },
];

function useClock() {
  const isRunning = useSimulationStore((state) => state.isRunning);
  const speed = useSimulationStore((state) => state.speed);
  const step = useSimulationStore((state) => state.step);
  const pause = useSimulationStore((state) => state.pause);

  useEffect(() => {
    if (!isRunning) {
      return;
    }

    const intervalId = window.setInterval(step, TICK_MS / speed);

    return () => window.clearInterval(intervalId);
  }, [isRunning, speed, step]);

  // The store outlives this page, so a running clock would go on without it.
  useEffect(
    () => () => {
      if (useSimulationStore.getState().isRunning) {
        pause();
      }
    },
    [pause]
  );
}

export function DeskApp() {
  const activeView = useSimulationStore((state) => state.activeView);
  const setView = useSimulationStore((state) => state.setView);
  const { Content } = VIEWS.find(({ view }) => view === activeView) ?? VIEWS[0];

  useClock();

  return (
    <MotionConfig reducedMotion="user">
      <HelpSheet />
      <AlertsSheet />
      <div className="-mx-3 sm:mx-0">
        <DeskHeader />
        <nav
          aria-label="Desk"
          className="grid grid-cols-4 border-b border-border sm:flex sm:gap-2 sm:px-2"
        >
          {VIEWS.map(({ view, label }) => (
            <button
              key={view}
              type="button"
              aria-current={view === activeView ? "page" : undefined}
              className="-mb-px h-11 border-b-2 border-transparent text-sm text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary aria-[current=page]:border-primary aria-[current=page]:font-semibold aria-[current=page]:text-foreground sm:px-3"
              onClick={() => setView(view)}
            >
              {label}
            </button>
          ))}
        </nav>
        <div className="pt-4">
          <Content />
        </div>
      </div>
    </MotionConfig>
  );
}
