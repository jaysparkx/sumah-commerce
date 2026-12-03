import { For, Index } from "solid-js";

export interface FunnelStage {
  label: string;
  count: string;
  /** 0–100, share of the first stage. */
  percent: number;
}

const GHOSTS = 2;

/**
 * Funnel as vertical bars: a highlighted emerald bar per stage with its % above,
 * followed by thin grey bars stepping down toward the next stage.
 */
export function FunnelChart(props: { stages: FunnelStage[]; ariaLabel: string }) {
  const ghosts = (i: number) => {
    const from = props.stages[i].percent;
    const next = props.stages[i + 1]?.percent;
    if (next === undefined) return [];
    return Array.from({ length: GHOSTS }, (_, g) => from + ((next - from) * (g + 1)) / (GHOSTS + 1));
  };
  return (
    <div class="min-w-0 overflow-x-auto" role="img" aria-label={props.ariaLabel}>
      <div class="flex h-56 min-w-[480px] items-end gap-1.5">
        <Index each={props.stages}>
          {(stage, i) => (
            <>
              <div class="flex h-full w-[60px] shrink-0 flex-col items-center justify-end gap-1.5">
                <span class="text-xs font-bold tabular-nums">{stage().percent}%</span>
                <div
                  class="w-full rounded-t-xl rounded-b-md bg-linear-to-b from-emerald to-emerald-strong"
                  style={{ height: `${Math.max(3, stage().percent * 0.82)}%` }}
                />
              </div>
              <For each={ghosts(i)}>
                {(h) => <div class="min-w-1 flex-1 self-end rounded-t-md bg-surface-3" style={{ height: `${Math.max(2, h * 0.82)}%` }} />}
              </For>
            </>
          )}
        </Index>
      </div>
      <div class="mt-3 flex min-w-[480px] items-start gap-1.5">
        <Index each={props.stages}>
          {(stage, i) => (
            <>
              <div class="w-[60px] shrink-0 text-center">
                <p class="text-[11px] leading-tight text-muted">{stage().label}</p>
                <p class="text-sm font-bold tabular-nums">{stage().count}</p>
              </div>
              <For each={ghosts(i)}>{() => <div class="min-w-1 flex-1" />}</For>
            </>
          )}
        </Index>
      </div>
    </div>
  );
}
