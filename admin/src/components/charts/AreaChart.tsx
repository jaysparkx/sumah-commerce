import { createMemo, createSignal, createUniqueId, For, onCleanup, onMount, Show } from "solid-js";

export interface AreaPoint {
  label: string;
  value: number;
  /** Extra tooltip line, e.g. "12 orders". */
  sub?: string;
}

interface AreaChartProps {
  points: AreaPoint[];
  ariaLabel: string;
  format: (v: number) => string;
  formatAxis: (v: number) => string;
  height?: number;
}

const PAD = { top: 16, end: 8, bottom: 28, start: 48 };

/**
 * Emerald line over a field of thin vertical gradient bars, with a dark rounded tooltip.
 * Values are scaled for drawing only (never used for money arithmetic).
 */
export function AreaChart(props: AreaChartProps) {
  const id = createUniqueId();
  let wrap!: HTMLDivElement;
  const [width, setWidth] = createSignal(600);
  const [hover, setHover] = createSignal<number | null>(null);
  const height = () => props.height ?? 260;

  onMount(() => {
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(240, entry.contentRect.width)));
    ro.observe(wrap);
    onCleanup(() => ro.disconnect());
  });

  const geo = createMemo(() => {
    const pts = props.points;
    const w = width() - PAD.start - PAD.end;
    const h = height() - PAD.top - PAD.bottom;
    const max = Math.max(1, ...pts.map((p) => p.value)) * 1.1;
    const step = pts.length > 1 ? w / (pts.length - 1) : w;
    const x = (i: number) => PAD.start + (pts.length > 1 ? step * i : w / 2);
    const y = (v: number) => PAD.top + h - (v / max) * h;
    const base = PAD.top + h;
    const line = pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
    const area = pts.length ? `${line} L${x(pts.length - 1)},${base} L${x(0)},${base} Z` : "";
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({ y: PAD.top + h - f * h, value: Math.round((max / 1.1) * f) }));
    const labelEvery = Math.max(1, Math.ceil(pts.length / Math.max(1, Math.floor(w / 70))));
    return { w, h, step, x, y, base, line, area, ticks, labelEvery };
  });

  const onMove = (e: PointerEvent) => {
    const rect = wrap.getBoundingClientRect();
    const n = props.points.length;
    if (!n) return;
    const i = n > 1 ? Math.round((e.clientX - rect.left - PAD.start) / geo().step) : 0;
    setHover(Math.min(n - 1, Math.max(0, i)));
  };

  const tipX = () => (hover() === null ? 0 : Math.min(width() - 80, Math.max(80, geo().x(hover()!))));

  return (
    <div ref={wrap} dir="ltr" class="relative w-full min-w-0 overflow-hidden select-none" onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
      <svg width={width()} height={height()} role="img" aria-label={props.ariaLabel} class="block">
        <defs>
          <pattern id={`${id}-stripes`} width="5" height="8" patternUnits="userSpaceOnUse">
            <rect width="1.6" height="8" fill="var(--emerald)" />
          </pattern>
          <linearGradient id={`${id}-fade`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="white" stop-opacity="0.12" />
            <stop offset="1" stop-color="white" stop-opacity="0.95" />
          </linearGradient>
          <mask id={`${id}-mask`} maskUnits="userSpaceOnUse" x="0" y="0" width={width()} height={height()}>
            <rect x="0" y={PAD.top} width={width()} height={geo().h} fill={`url(#${id}-fade)`} />
          </mask>
          <linearGradient id={`${id}-col`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stop-color="var(--emerald)" stop-opacity="0.35" />
            <stop offset="1" stop-color="var(--emerald)" stop-opacity="0.02" />
          </linearGradient>
        </defs>
        <For each={geo().ticks}>
          {(tick) => (
            <g>
              <line x1={PAD.start} x2={width() - PAD.end} y1={tick.y} y2={tick.y} stroke="var(--border)" stroke-dasharray="2 5" />
              <text x={PAD.start - 10} y={tick.y + 4} text-anchor="end" font-size="11" fill="var(--muted)">
                {props.formatAxis(tick.value)}
              </text>
            </g>
          )}
        </For>
        <path d={geo().area} fill={`url(#${id}-stripes)`} mask={`url(#${id}-mask)`} />
        <For each={props.points}>
          {(p, i) => (
            <rect x={geo().x(i()) - 4} y={geo().y(p.value)} width="8" height={Math.max(0, geo().base - geo().y(p.value))} rx="2" fill={`url(#${id}-col)`} />
          )}
        </For>
        <path d={geo().line} fill="none" stroke="var(--emerald-strong)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" />
        <For each={props.points}>
          {(p, i) => (
            <Show when={i() % geo().labelEvery === 0}>
              <text
                x={geo().x(i())}
                y={height() - 8}
                text-anchor={props.points.length > 1 && i() === 0 ? "start" : props.points.length > 1 && i() === props.points.length - 1 ? "end" : "middle"}
                font-size="11"
                fill="var(--muted)"
              >
                {p.label}
              </text>
            </Show>
          )}
        </For>
        <Show when={hover() !== null}>
          <line x1={geo().x(hover()!)} x2={geo().x(hover()!)} y1={geo().y(props.points[hover()!].value)} y2={geo().base} stroke="var(--emerald-strong)" stroke-dasharray="3 3" opacity="0.6" />
          <circle cx={geo().x(hover()!)} cy={geo().y(props.points[hover()!].value)} r="6" fill="var(--surface)" stroke="var(--emerald-strong)" stroke-width="2.5" />
        </Show>
      </svg>
      <Show when={hover() !== null && props.points[hover()!]}>
        {(p) => (
          <div
            class="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-xl bg-tooltip px-3.5 py-2 text-center text-tooltip-fg shadow-pop"
            style={{ "inset-inline-start": `${tipX()}px`, top: `${geo().y(p().value) - 14}px` }}
          >
            <p class="text-sm font-bold whitespace-nowrap">{p().label}</p>
            <p class="text-xs whitespace-nowrap opacity-80">{props.format(p().value)}</p>
            <Show when={p().sub}>
              <p class="text-[11px] whitespace-nowrap opacity-60">{p().sub}</p>
            </Show>
            <span class="absolute start-1/2 -bottom-1 size-2.5 -translate-x-1/2 rotate-45 bg-tooltip" aria-hidden="true" />
          </div>
        )}
      </Show>
    </div>
  );
}
