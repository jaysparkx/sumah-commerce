import { onCleanup } from "solid-js";

export interface Debounced<A extends unknown[]> {
  (...args: A): void;
  cancel(): void;
}

/** Debounces `fn`; pending calls are cancelled when the owning component unmounts. */
export function debounce<A extends unknown[]>(fn: (...args: A) => void, ms: number): Debounced<A> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lastArgs: A | undefined;
  const run = () => {
    timer = undefined;
    if (lastArgs) fn(...lastArgs);
    lastArgs = undefined;
  };
  const debounced = ((...args: A) => {
    lastArgs = args;
    if (timer) clearTimeout(timer);
    timer = setTimeout(run, ms);
  }) as Debounced<A>;
  debounced.cancel = () => {
    if (timer) clearTimeout(timer);
    timer = undefined;
    lastArgs = undefined;
  };
  try {
    onCleanup(debounced.cancel);
  } catch {
    /* created outside a reactive owner */
  }
  return debounced;
}
