import { createUniqueId, For, Show } from "solid-js";

export interface GaugeTile {
  label: string;
  value: string;
  color: string;
}

const TICKS = 56;
const W = 320;
const R = 150;
const CY = 168;

/** rose (0) → amber (0.5) → emerald (1) */
const tickColor = (p: number) => (p < 0.5 ? `hsl(${350 + p * 2 * 48} 85% 58%)` : `hsl(${38 + (p - 0.5) * 2 * 120} 70% 45%)`);

/**
 * Radial tick gauge over a soft green dome, with small stat tiles above.
 * `ratio` is 0–1, or null when there is nothing to measure.
 */
export function GaugeCard(props: { title: string; label: string; ratio: number | null; tiles: GaugeTile[] }) {
  const id = createUniqueId();
  const ticks = Array.from({ length: TICKS }, (_, i) => {
    const p = i / (TICKS - 1);
    const angle = Math.PI - p * Math.PI;
    const long = i % 3 === 0;
    const r1 = R - (long ? 26 : 16);
    return {
      p,
      x1: W / 2 + Math.cos(angle) * r1,
      y1: CY - Math.sin(angle) * r1,
      x2: W / 2 + Math.cos(angle) * R,
      y2: CY - Math.sin(angle) * R,
    };
  });
  const percent = () => (props.ratio === null ? "—" : `${(props.ratio * 100).toFixed(1)}%`);

  return (
    <section class="surface-card flex min-w-0 flex-col overflow-hidden p-5 md:p-6">
      <h2 class="text-[17px] font-bold">{props.title}</h2>
      <div class="mt-4 grid grid-cols-3 gap-2.5">
        <For each={props.tiles}>
          {(tile) => (
            <div class="min-w-0 rounded-2xl bg-surface-2 px-3 py-2.5">
              <p class="flex items-center gap-1.5 truncate text-xs text-muted">
                <span class="size-2 shrink-0 rounded-full" style={{ background: tile.color }} aria-hidden="true" />
                {tile.label}
              </p>
              <p class="mt-1 truncate text-xl font-bold tabular-nums">{tile.value}</p>
            </div>
          )}
        </For>
      </div>
      <div class="relative mx-auto mt-4 w-full max-w-[340px]" dir="ltr">
        <svg viewBox={`0 0 ${W} ${CY + 4}`} class="block w-full" role="img" aria-label={`${props.label}: ${percent()}`}>
          <defs>
            <radialGradient id={`${id}-dome`} cx="0.5" cy="1" r="0.75">
              <stop offset="0" stop-color="var(--emerald)" stop-opacity="0.22" />
              <stop offset="1" stop-color="var(--emerald)" stop-opacity="0.02" />
            </radialGradient>
          </defs>
          <path d={`M${W / 2 - (R - 34)},${CY} A${R - 34},${R - 34} 0 0 1 ${W / 2 + (R - 34)},${CY} Z`} fill={`url(#${id}-dome)`} />
          <For each={ticks}>
            {(tick) => (
              <line
                x1={tick.x1}
                y1={tick.y1}
                x2={tick.x2}
                y2={tick.y2}
                stroke={tickColor(tick.p)}
                stroke-width="3"
                stroke-linecap="round"
                opacity={props.ratio !== null && tick.p <= props.ratio ? 1 : 0.16}
              />
            )}
          </For>
        </svg>
        <div class="absolute inset-x-0 bottom-1 text-center">
          <p class="text-sm text-muted">{props.label}</p>
          <p class="text-[40px] leading-tight font-bold tracking-tight tabular-nums">{percent()}</p>
        </div>
      </div>
      <Show when={props.ratio === null}>
        <span class="sr-only">—</span>
      </Show>
    </section>
  );
}
