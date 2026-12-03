import { createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js";

export interface TrendPoint {
  label: string;
  /** Bar series (e.g. order count). */
  bar: number;
  /** Line series (e.g. revenue in minor units) — scaled for drawing only. */
  line: number;
}

interface TrendChartProps {
  points: TrendPoint[];
  lineLabel: string;
  barLabel: string;
  formatLine: (v: number) => string;
  formatLineAxis: (v: number) => string;
  formatBar?: (v: number) => string;
  height?: number;
}

const PAD = { top: 12, end: 12, bottom: 28, start: 52 };

/** Hand-rolled SVG combo chart: bars (count) + line/area (amount), with hover tooltip. */
export function TrendChart(props: TrendChartProps) {
  let wrap!: HTMLDivElement;
  const [width, setWidth] = createSignal(600);
  const [hover, setHover] = createSignal<number | null>(null);
  const height = () => props.height ?? 240;

  onMount(() => {
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(240, entry.contentRect.width)));
    ro.observe(wrap);
    onCleanup(() => ro.disconnect());
  });

  const geo = createMemo(() => {
    const pts = props.points;
    const w = width() - PAD.start - PAD.end;
    const h = height() - PAD.top - PAD.bottom;
    const maxLine = Math.max(1, ...pts.map((p) => p.line));
    const maxBar = Math.max(1, ...pts.map((p) => p.bar));
    const step = pts.length > 0 ? w / pts.length : w;
    const x = (i: number) => PAD.start + step * i + step / 2;
    const yLine = (v: number) => PAD.top + h - (v / maxLine) * h;
    const yBar = (v: number) => (v / maxBar) * h * 0.85;
    const line = pts.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${yLine(p.line).toFixed(1)}`).join(" ");
    const area = pts.length ? `${line} L${x(pts.length - 1)},${PAD.top + h} L${x(0)},${PAD.top + h} Z` : "";
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => ({ y: PAD.top + h - f * h, value: Math.round(maxLine * f) }));
    const labelEvery = Math.max(1, Math.ceil(pts.length / Math.floor(w / 64)));
    return { w, h, step, x, yLine, yBar, line, area, ticks, labelEvery };
  });

  const onMove = (e: PointerEvent) => {
    const rect = wrap.getBoundingClientRect();
    const i = Math.floor((e.clientX - rect.left - PAD.start) / geo().step);
    setHover(i >= 0 && i < props.points.length ? i : null);
  };

  return (
    <div ref={wrap} dir="ltr" class="relative w-full min-w-0 overflow-hidden select-none" onPointerMove={onMove} onPointerLeave={() => setHover(null)}>
      <svg width={width()} height={height()} role="img" aria-label={`${props.lineLabel} / ${props.barLabel}`} class="block">
        <For each={geo().ticks}>
          {(tick) => (
            <g>
              <line x1={PAD.start} x2={width() - PAD.end} y1={tick.y} y2={tick.y} stroke="var(--border)" stroke-dasharray="3 4" />
              <text x={PAD.start - 8} y={tick.y + 4} text-anchor="end" font-size="11" fill="var(--muted)">
                {props.formatLineAxis(tick.value)}
              </text>
            </g>
          )}
        </For>
        <For each={props.points}>
          {(p, i) => {
            const bw = () => Math.max(2, Math.min(28, geo().step * 0.55));
            const bh = () => geo().yBar(p.bar);
            return (
              <rect
                x={geo().x(i()) - bw() / 2}
                y={PAD.top + geo().h - bh()}
                width={bw()}
                height={bh()}
                rx="3"
                fill="var(--teal)"
                opacity={hover() === i() ? 0.45 : 0.22}
              />
            );
          }}
        </For>
        <path d={geo().area} fill="var(--link)" opacity="0.08" />
        <path d={geo().line} fill="none" stroke="var(--link)" stroke-width="2.25" stroke-linejoin="round" stroke-linecap="round" />
        <For each={props.points}>
          {(p, i) => (
            <Show when={i() % geo().labelEvery === 0}>
              <text x={geo().x(i())} y={height() - 8} text-anchor="middle" font-size="11" fill="var(--muted)">
                {p.label}
              </text>
            </Show>
          )}
        </For>
        <Show when={hover() !== null}>
          <line x1={geo().x(hover()!)} x2={geo().x(hover()!)} y1={PAD.top} y2={PAD.top + geo().h} stroke="var(--border-strong)" />
          <circle cx={geo().x(hover()!)} cy={geo().yLine(props.points[hover()!].line)} r="4.5" fill="var(--surface)" stroke="var(--link)" stroke-width="2" />
        </Show>
      </svg>
      <Show when={hover() !== null && props.points[hover()!]}>
        {(p) => (
          <div
            class="pointer-events-none absolute top-2 z-10 min-w-36 rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-pop"
            style={{ "inset-inline-start": `${Math.min(width() - 160, Math.max(0, geo().x(hover()!) + 12))}px` }}
          >
            <p class="mb-1 font-bold text-text">{p().label}</p>
            <p class="flex items-center gap-2 text-muted">
              <span class="size-2 rounded-full bg-link" />
              {props.lineLabel}: <span class="font-medium text-text">{props.formatLine(p().line)}</span>
            </p>
            <p class="flex items-center gap-2 text-muted">
              <span class="size-2 rounded-full bg-teal" />
              {props.barLabel}: <span class="font-medium text-text">{props.formatBar ? props.formatBar(p().bar) : p().bar}</span>
            </p>
          </div>
        )}
      </Show>
      <div class="mt-2 flex gap-4 text-xs text-muted" dir="auto">
        <span class="flex items-center gap-1.5"><span class="h-0.5 w-4 rounded bg-link" />{props.lineLabel}</span>
        <span class="flex items-center gap-1.5"><span class="size-2.5 rounded-sm bg-teal/40" />{props.barLabel}</span>
      </div>
    </div>
  );
}
