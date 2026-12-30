import { systemText, positionText } from "@/lib/domain/round-text";
import { cn } from "@/lib/utils";

const MAX_POSITION_MWH = 14;
const MAX_SYSTEM_MW = 420;

function Bar({
  name,
  text,
  share,
  isOutcome = false,
}: {
  name: string;
  text: string;
  /** From -1 (short) to 1 (surplus). */
  share: number;
  isOutcome?: boolean;
}) {
  const width = Math.max(Math.min(Math.abs(share), 1) * 50, share === 0 ? 0 : 2);
  const isLong = share > 0;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1.5 @xl:grid-cols-[9.5rem_minmax(0,1fr)_9rem] @xl:items-center">
      <span className="text-sm text-muted-foreground">{name}</span>
      <span
        className={cn(
          "metric-tabular text-right text-sm font-semibold @xl:order-3",
          share !== 0 && (isLong ? "text-[var(--energy-cyan)]" : "text-[var(--energy-amber)]")
        )}
      >
        {text}
      </span>
      <div className="relative col-span-2 h-7 overflow-hidden rounded-sm bg-[var(--energy-surface)] @xl:order-2 @xl:col-span-1">
        <div
          className={cn(
            "absolute inset-y-0 transition-[width,left] duration-900 ease-out motion-reduce:transition-none",
            isLong ? "bg-[var(--energy-cyan)]" : "bg-[var(--energy-amber)]",
            !isOutcome && name !== "You" && "opacity-55"
          )}
          style={{ left: isLong ? "50%" : `${50 - width}%`, width: `${width}%` }}
        />
        <div className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-foreground/70" />
      </div>
    </div>
  );
}

/**
 * You and the system on one axis. Bars on opposite sides mean your position
 * helps the system, bars on the same side mean it makes things worse.
 */
export function BalanceBars({
  openMwh,
  systemMw,
  isRevealed,
}: {
  openMwh: number;
  systemMw: number;
  isRevealed: boolean;
}) {
  // A leftover too small to show in the text should not draw a bar either.
  const shownMwh = Number(openMwh.toFixed(1));

  return (
    <div className="@container">
      <div className="flex flex-col gap-3">
        <div
          aria-hidden="true"
          className="hidden grid-cols-2 text-xs text-muted-foreground @xl:mr-[9.75rem] @xl:ml-[10.25rem] @xl:grid"
        >
          <span>Short of energy</span>
          <span className="text-right">Too much energy</span>
        </div>
        <Bar name="You" text={positionText(shownMwh)} share={shownMwh / MAX_POSITION_MWH} />
        <Bar
          name={isRevealed ? "System, outcome" : "System, forecast"}
          text={systemText(systemMw)}
          share={systemMw / MAX_SYSTEM_MW}
          isOutcome={isRevealed}
        />
      </div>
    </div>
  );
}
