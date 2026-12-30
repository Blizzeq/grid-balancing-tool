"use client";

import { useMemo, useState } from "react";

import { LineFigure } from "@/components/desk/charts";
import { NumberField } from "@/components/desk/number-field";
import { useDeskMetrics } from "@/components/desk/use-desk";
import { Button } from "@/components/ui/button";
import { formatMwh, formatPrice } from "@/lib/domain/format";
import { buildScenarioCalibrationReport } from "@/lib/domain/markets";
import { createDefaultScenarioConfig, createScenario } from "@/lib/domain/scenarios";
import type { ScenarioConfig } from "@/lib/domain/types";
import { useSimulationStore } from "@/lib/store/simulation-store";

const MAX_SEED = 999_999;

const times = (value: number) => `${value.toFixed(2)}x`;
const percent = (value: number) => `${Math.round(value * 100)}%`;

const SLIDERS: Array<{
  key: Exclude<keyof ScenarioConfig, "seed">;
  label: string;
  min: number;
  max: number;
  format: (value: number) => string;
}> = [
  { key: "pvIntensity", label: "Sunshine", min: 0.4, max: 2.2, format: times },
  { key: "windVolatility", label: "Wind swings", min: 0.4, max: 2.2, format: times },
  { key: "loadStress", label: "Demand", min: 0.6, max: 1.8, format: times },
  { key: "priceVolatility", label: "Price swings", min: 0.5, max: 2.2, format: times },
  { key: "liquidityStress", label: "Thin market", min: 0, max: 1, format: percent },
  { key: "outageProbability", label: "Chance of an outage", min: 0, max: 1, format: percent },
];

function randomSeed() {
  return 1 + Math.floor(Math.random() * MAX_SEED);
}

function sameConfig(left: ScenarioConfig, right: ScenarioConfig) {
  return (Object.keys(left) as Array<keyof ScenarioConfig>).every((key) => left[key] === right[key]);
}

function SettingsForm() {
  const scenarioId = useSimulationStore((state) => state.scenarioId);
  const scenario = useSimulationStore((state) => state.scenario);
  const active = useSimulationStore((state) => state.scenarioConfig);
  const draft = useSimulationStore((state) => state.scenarioConfigDraft);
  const updateDraft = useSimulationStore((state) => state.updateScenarioConfigDraft);
  const requestNewDay = useSimulationStore((state) => state.requestNewDay);
  const [seed, setSeed] = useState(draft.seed);
  const isSeedValid = Number.isInteger(seed) && seed >= 1 && seed <= MAX_SEED;
  const hasChanges = !sameConfig(active, draft);
  const isDefault = sameConfig(active, createDefaultScenarioConfig(scenarioId)) && !hasChanges;
  const rows = useMemo(() => {
    const now = buildScenarioCalibrationReport(scenario);
    const next = buildScenarioCalibrationReport(createScenario(scenarioId, draft));

    return [
      ["Average day-ahead price", formatPrice(now.averageRdnPrice), formatPrice(next.averageRdnPrice)],
      ["Quarters below zero", String(now.negativeRdnPeriods), String(next.negativeRdnPeriods)],
      [
        "Average volume on offer",
        formatMwh(now.averageLiquidityMwh),
        formatMwh(next.averageLiquidityMwh),
      ],
      ["Widest spread", formatPrice(now.maxBidAskSpread), formatPrice(next.maxBidAskSpread)],
    ];
  }, [scenario, scenarioId, draft]);

  function changeSeed(value: number) {
    setSeed(value);

    if (Number.isInteger(value) && value >= 1 && value <= MAX_SEED) {
      updateDraft({ seed: value });
    }
  }

  return (
    <section
      aria-labelledby="settings-title"
      className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4"
    >
      <div>
        <h2 id="settings-title" className="text-lg font-semibold">
          Change the day
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          The seed picks the weather and the surprises. The same seed always gives the same day.
        </p>
      </div>
      <div>
        <div className="flex items-end gap-2">
          <label className="grow text-sm text-muted-foreground">
            Seed
            <NumberField
              className="metric-tabular mt-1 h-10 text-foreground"
              inputMode="numeric"
              aria-describedby="seed-hint"
              value={seed}
              onValueChange={changeSeed}
            />
          </label>
          <Button variant="outline" className="h-10 px-4" onClick={() => changeSeed(randomSeed())}>
            Random
          </Button>
        </div>
        <p id="seed-hint" className="mt-1 text-sm text-muted-foreground">
          {isSeedValid ? null : (
            <span className="text-[var(--energy-warning)]">
              Enter a whole number from 1 to 999,999.
            </span>
          )}
        </p>
      </div>
      <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
        {SLIDERS.map((slider) => (
          <label key={slider.key} className="text-sm">
            <span className="flex justify-between gap-3">
              <span className="text-muted-foreground">{slider.label}</span>
              <span className="metric-tabular">{slider.format(draft[slider.key])}</span>
            </span>
            <input
              type="range"
              className="mt-1 h-6 w-full accent-[var(--primary)] focus-visible:outline-2 focus-visible:outline-primary"
              min={slider.min}
              max={slider.max}
              step={0.05}
              value={draft[slider.key]}
              onChange={(event) => updateDraft({ [slider.key]: Number(event.target.value) })}
            />
          </label>
        ))}
      </div>
      <table className="metric-tabular w-full text-right text-sm">
        <caption className="sr-only">What the new settings change</caption>
        <thead className="text-muted-foreground">
          <tr className="border-b border-border">
            <td />
            <th scope="col" className="py-2 font-normal">
              Today
            </th>
            <th scope="col" className="py-2 font-normal">
              New day
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, now, next]) => (
            <tr key={name} className="border-b border-border/60">
              <th scope="row" className="py-2 text-left font-normal text-muted-foreground">
                {name}
              </th>
              <td className="py-2">{now}</td>
              <td className="py-2">{next}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex flex-wrap gap-2">
        <Button
          className="h-10 px-4"
          disabled={!hasChanges || !isSeedValid}
          onClick={() => requestNewDay({ settings: "draft" })}
        >
          Start this day
        </Button>
        <Button
          variant="outline"
          className="h-10 px-4"
          disabled={isDefault}
          onClick={() => requestNewDay({ settings: "default" })}
        >
          Back to defaults
        </Button>
      </div>
    </section>
  );
}

export function ScenarioView() {
  const { loadSeries, generationSeries } = useDeskMetrics();
  const scenario = useSimulationStore((state) => state.scenario);
  const seed = useSimulationStore((state) => state.scenarioConfig.seed);
  const now = useSimulationStore((state) => state.scenario.periods[state.currentPeriod].label);

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <SettingsForm key={`${scenario.definition.id}-${seed}`} />
      <div className="flex min-w-0 flex-col gap-4">
        <LineFigure
          title="Wind and solar in your book"
          summary="Forecast from the day before, and what the plants really produced so far."
          data={generationSeries.map(({ label, forecast, actual }) => ({
            label,
            forecast: forecast ?? null,
            actual: actual ?? null,
          }))}
          lines={[
            { key: "forecast", name: "Forecast", color: "var(--energy-warning)", isDashed: true },
            { key: "actual", name: "Actual", color: "var(--energy-warning)" },
          ]}
          now={now}
        />
        <LineFigure
          title="Demand from your customers"
          summary="Forecast from the day before, and what they really used so far."
          data={loadSeries.map(({ label, forecast, actual }) => ({
            label,
            forecast: forecast ?? null,
            actual: actual ?? null,
          }))}
          lines={[
            { key: "forecast", name: "Forecast", color: "var(--energy-cyan)", isDashed: true },
            { key: "actual", name: "Actual", color: "var(--energy-cyan)" },
          ]}
          now={now}
        />
      </div>
    </div>
  );
}
