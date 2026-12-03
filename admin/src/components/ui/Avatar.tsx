const PALETTE = [
  "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  "bg-amber-500/18 text-amber-800 dark:text-amber-300",
  "bg-rose-500/15 text-rose-700 dark:text-rose-300",
  "bg-teal-500/15 text-teal-700 dark:text-teal-300",
];

/** Initials circle with a stable color derived from the name. */
export function Avatar(props: { name: string; class?: string }) {
  const initials = () =>
    props.name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0] ?? "")
      .join("") || "?";
  const color = () => PALETTE[[...props.name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % PALETTE.length];
  return (
    <span class={`grid shrink-0 place-items-center rounded-full font-bold ${color()} ${props.class ?? "size-9 text-sm"}`} aria-hidden="true">
      {initials()}
    </span>
  );
}

/** Avatar + primary line + secondary line, used in tables and lists. */
export function PersonCell(props: { name: string; sub?: string; subDir?: "ltr" }) {
  return (
    <div class="flex min-w-0 items-center gap-3">
      <Avatar name={props.name} />
      <div class="min-w-0">
        <p class="truncate font-medium text-text">{props.name}</p>
        {props.sub && (
          <p class="truncate text-xs text-muted" dir={props.subDir}>
            {props.sub}
          </p>
        )}
      </div>
    </div>
  );
}
