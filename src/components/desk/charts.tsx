"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { formatPln } from "@/lib/domain/format";
import type { PnlWaterfallEntry } from "@/lib/domain/types";
import { cn } from "@/lib/utils";

const TOOLTIP = {
  contentStyle: {
    background: "var(--popover)",
    border: "1px solid var(--border)",
    borderRadius: 6,
    color: "var(--popover-foreground)",
  },
  labelStyle: { color: "var(--popover-foreground)", fontWeight: 600 },
  itemStyle: { color: "var(--popover-foreground)" },
} as const;

const AXIS = {
  tickLine: false,
  axisLine: false,
  fontSize: 12,
  tick: { fill: "var(--muted-foreground)" },
} as const;

export interface ChartLine {
  key: string;
  name: string;
  color: string;
  isDashed?: boolean;
}

function compact(value: number): string {
  return Math.abs(value) >= 1000 ? `${Number((value / 1000).toFixed(1))}k` : String(value);
}

/** A chart in a labelled figure. The summary says in words what the lines show. */
function ChartFigure({
  title,
  summary,
  lines = [],
  children,
}: {
  title: string;
  summary: string;
  lines?: ChartLine[];
  children: React.ReactElement;
}) {
  return (
    <figure className="min-w-0 rounded-lg border border-border bg-card p-4">
      <figcaption>
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="mt-1 max-w-[70ch] text-sm leading-relaxed text-muted-foreground">{summary}</p>
      </figcaption>
      {lines.length > 0 ? (
        <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
          {lines.map((line) => (
            <li key={line.key} className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className={cn("w-5 border-t-2", line.isDashed && "border-dashed")}
                style={{ borderColor: line.color }}
              />
              {line.name}
            </li>
          ))}
        </ul>
      ) : null}
      <div aria-hidden="true" className="mt-3 h-56">
        <ResponsiveContainer
          width="100%"
          height="100%"
          minWidth={0}
          minHeight={0}
          initialDimension={{ width: 1, height: 1 }}
        >
          {children}
        </ResponsiveContainer>
      </div>
    </figure>
  );
}

export function LineFigure({
  title,
  summary,
  data,
  lines,
  now,
  limit,
  isMoney = false,
}: {
  title: string;
  summary: string;
  data: Array<Record<string, string | number | null>>;
  lines: ChartLine[];
  /** Label of the current quarter, marked with a vertical line. */
  now?: string;
  /** Draws a band of plus and minus this value. */
  limit?: number;
  isMoney?: boolean;
}) {
  return (
    <ChartFigure title={title} summary={summary} lines={lines}>
      <LineChart
        accessibilityLayer={false}
        data={data}
        margin={{ left: 0, right: 8, top: 8, bottom: 0 }}
      >
        <CartesianGrid stroke="var(--border)" vertical={false} />
        <XAxis dataKey="label" minTickGap={40} {...AXIS} />
        <YAxis
          width={44}
          tickFormatter={isMoney ? compact : undefined}
          domain={
            limit
              ? [(min: number) => Math.min(min, -limit), (max: number) => Math.max(max, limit)]
              : undefined
          }
          {...AXIS}
        />
        <Tooltip
          formatter={(value) =>
            isMoney ? formatPln(Number(value)) : `${Number(value).toFixed(1)} MWh`
          }
          {...TOOLTIP}
        />
        <ReferenceLine y={0} stroke="var(--muted-foreground)" />
        {limit
          ? [-limit, limit].map((y) => (
              <ReferenceLine key={y} y={y} stroke="var(--energy-warning)" strokeDasharray="2 6" />
            ))
          : null}
        {now ? (
          <ReferenceLine x={now} stroke="var(--muted-foreground)" strokeDasharray="4 4" />
        ) : null}
        {lines.map((line) => (
          <Line
            key={line.key}
            dataKey={line.key}
            name={line.name}
            stroke={line.color}
            strokeDasharray={line.isDashed ? "5 5" : undefined}
            strokeWidth={line.isDashed ? 1.5 : 2}
            dot={false}
            isAnimationActive={false}
          />
        ))}
      </LineChart>
    </ChartFigure>
  );
}

export function WaterfallFigure({
  title,
  summary,
  entries,
}: {
  title: string;
  summary: string;
  entries: PnlWaterfallEntry[];
}) {
  return (
    <ChartFigure title={title} summary={summary}>
      <BarChart
        accessibilityLayer={false}
        data={entries}
        margin={{ left: 0, right: 8, top: 8, bottom: 0 }}
      >
        <CartesianGrid stroke="var(--border)" vertical={false} />
        <XAxis dataKey="name" interval={0} {...AXIS} />
        <YAxis width={48} tickFormatter={compact} {...AXIS} />
        <Tooltip
          cursor={{ fill: "var(--muted)", opacity: 0.4 }}
          formatter={(value) => formatPln(Number(value))}
          {...TOOLTIP}
        />
        <ReferenceLine y={0} stroke="var(--muted-foreground)" />
        <Bar dataKey="value" name="Result" radius={[2, 2, 0, 0]} isAnimationActive={false}>
          {entries.map((entry) => (
            <Cell
              key={entry.name}
              fill={
                entry.kind === "total"
                  ? "var(--energy-cyan)"
                  : entry.value >= 0
                    ? "var(--energy-positive)"
                    : "var(--energy-negative)"
              }
            />
          ))}
        </Bar>
      </BarChart>
    </ChartFigure>
  );
}
