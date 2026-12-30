"use client";

import {
  BellIcon,
  CircleHelpIcon,
  PauseIcon,
  PlayIcon,
  RotateCcwIcon,
  SkipForwardIcon,
  StepForwardIcon,
} from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { selectClass } from "@/components/desk/styles";
import { useDeskMetrics } from "@/components/desk/use-desk";
import { Button } from "@/components/ui/button";
import { getTradablePeriods } from "@/lib/domain/metrics";
import { PORTFOLIOS } from "@/lib/domain/portfolios";
import { SCENARIOS } from "@/lib/domain/scenarios";
import type { ScenarioId } from "@/lib/domain/types";
import { useSimulationStore } from "@/lib/store/simulation-store";

const SPEEDS = [0.5, 1, 2, 4, 8];

function ConfirmDialog({
  isOpen,
  title,
  children,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  isOpen: boolean;
  title: string;
  children: React.ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    if (isOpen) {
      dialog.current?.showModal();
    } else {
      dialog.current?.close();
    }
  }, [isOpen]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-xl border border-border bg-popover p-5 text-popover-foreground backdrop:bg-black/60"
      onClose={onCancel}
    >
      <h2 id={titleId} className="text-lg font-semibold">
        {title}
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{children}</p>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="outline" className="h-10 px-4" onClick={onCancel}>
          Keep trading
        </Button>
        <Button className="h-10 px-4" onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}

export function DeskHeader() {
  const scenario = useSimulationStore((state) => state.scenario);
  const scenarioId = useSimulationStore((state) => state.scenarioId);
  const portfolioId = useSimulationStore((state) => state.portfolioId);
  const currentPeriod = useSimulationStore((state) => state.currentPeriod);
  const isRunning = useSimulationStore((state) => state.isRunning);
  const isClosed = useSimulationStore((state) => state.isClosed);
  const speed = useSimulationStore((state) => state.speed);
  const statusMessage = useSimulationStore((state) => state.statusMessage);
  const requestNewDay = useSimulationStore((state) => state.requestNewDay);
  const toggleRun = useSimulationStore((state) => state.toggleRun);
  const step = useSimulationStore((state) => state.step);
  const runToEnd = useSimulationStore((state) => state.runToEnd);
  const setSpeed = useSimulationStore((state) => state.setSpeed);
  const setHelpOpen = useSimulationStore((state) => state.setHelpOpen);
  const setAlertsOpen = useSimulationStore((state) => state.setAlertsOpen);
  const alerts = useDeskMetrics().riskAlerts.filter((alert) => alert.tone !== "info");
  const pendingNewDay = useSimulationStore((state) => state.pendingNewDay);
  const confirmNewDay = useSimulationStore((state) => state.confirmNewDay);
  const cancelNewDay = useSimulationStore((state) => state.cancelNewDay);
  const pause = useSimulationStore((state) => state.pause);
  const [isEndAsked, setIsEndAsked] = useState(false);
  const nextOpen = getTradablePeriods(scenario, currentPeriod)[0];

  return (
    <header className="flex flex-col gap-3 border-b border-border px-3 py-3 md:px-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="grid min-w-0 grow grid-cols-2 gap-2 sm:max-w-xl">
          <label className="min-w-0 text-xs text-muted-foreground">
            Scenario
            <select
              className={`${selectClass} mt-1`}
              value={scenarioId}
              onChange={(event) =>
                requestNewDay({ scenarioId: event.target.value as ScenarioId })
              }
            >
              {SCENARIOS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </select>
          </label>
          <label className="min-w-0 text-xs text-muted-foreground">
            Portfolio
            <select
              className={`${selectClass} mt-1`}
              value={portfolioId}
              onChange={(event) => requestNewDay({ portfolioId: event.target.value })}
            >
              {PORTFOLIOS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="order-2 ml-auto flex gap-1 sm:order-3">
          <Button
            variant="ghost"
            className="h-10 px-3"
            aria-label={`Alerts, ${alerts.length} need attention`}
            onClick={() => setAlertsOpen(true)}
          >
            <BellIcon data-icon="inline-start" />
            <span className="metric-tabular">{alerts.length}</span>
          </Button>
          <Button variant="ghost" className="h-10 px-3" onClick={() => setHelpOpen(true)}>
            <CircleHelpIcon data-icon="inline-start" />
            Help
          </Button>
        </div>
        <div className="order-1 flex min-w-0 items-baseline gap-3 max-sm:flex-1 max-sm:flex-col max-sm:gap-0">
          <span className="metric-tabular text-2xl font-semibold" data-testid="clock">
            {scenario.periods[currentPeriod].label}
          </span>
          <span className="metric-tabular text-sm text-muted-foreground">
            {scenario.metadata.deliveryDate}
            {isClosed ? ", day over" : nextOpen ? `, trading from ${nextOpen.label}` : ", trading closed"}
          </span>
        </div>
        <div className="order-3 flex flex-wrap items-center gap-2 sm:order-2">
          <Button className="h-10 px-4" disabled={isClosed} onClick={step}>
            <StepForwardIcon data-icon="inline-start" />
            Next 15 min
          </Button>
          <Button variant="outline" className="h-10 px-3" disabled={isClosed} onClick={toggleRun}>
            {isRunning ? (
              <PauseIcon data-icon="inline-start" />
            ) : (
              <PlayIcon data-icon="inline-start" />
            )}
            {isRunning ? "Pause" : "Play"}
          </Button>
          <select
            aria-label="Clock speed"
            className={`${selectClass} w-auto!`}
            value={speed}
            onChange={(event) => setSpeed(Number(event.target.value))}
          >
            {SPEEDS.map((option) => (
              <option key={option} value={option}>
                {option}x
              </option>
            ))}
          </select>
          <Button
            variant="outline"
            className="h-10 px-3"
            disabled={isClosed}
            onClick={() => {
              if (!nextOpen) {
                runToEnd();
                return;
              }

              if (isRunning) {
                pause();
              }

              setIsEndAsked(true);
            }}
          >
            <SkipForwardIcon data-icon="inline-start" />
            End day
          </Button>
          <Button variant="outline" className="h-10 px-3" onClick={() => requestNewDay({})}>
            <RotateCcwIcon data-icon="inline-start" />
            Restart
          </Button>
        </div>
      </div>
      <p
        aria-live={isRunning ? "off" : "polite"}
        className="text-sm text-muted-foreground"
        data-testid="status-message"
      >
        {statusMessage}
      </p>
      <ConfirmDialog
        isOpen={pendingNewDay !== undefined}
        title="Start a new day?"
        confirmLabel="Start new day"
        onConfirm={confirmNewDay}
        onCancel={cancelNewDay}
      >
        This day is not finished. Your trades and contracts in it will be lost.
      </ConfirmDialog>
      <ConfirmDialog
        isOpen={isEndAsked}
        title="End the day now?"
        confirmLabel="Settle the day"
        onConfirm={() => {
          setIsEndAsked(false);
          runToEnd();
        }}
        onCancel={() => setIsEndAsked(false)}
      >
        You can still trade from {nextOpen?.label}. Everything left open will be settled as it is.
      </ConfirmDialog>
    </header>
  );
}
