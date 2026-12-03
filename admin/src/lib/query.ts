import { createEffect, createSignal, untrack, type Accessor } from "solid-js";
import { ApiError } from "~/api/client";

export interface Query<T> {
  data: Accessor<T | undefined>;
  error: Accessor<ApiError | undefined>;
  loading: Accessor<boolean>;
  refetch: () => void;
  mutate: (value: T | undefined) => void;
}

export function toApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  return new ApiError(0, "client", e instanceof Error ? e.message : String(e));
}

/**
 * Loads data whenever `source` changes. Unlike createResource it never throws on read,
 * keeps the previous data while refetching and ignores out-of-order responses.
 * Return `false` from `source` to skip loading.
 */
export function createQuery<S, T>(source: () => S | false, fetcher: (s: S) => Promise<T>): Query<T> {
  const [data, setData] = createSignal<T | undefined>();
  const [error, setError] = createSignal<ApiError | undefined>();
  const [loading, setLoading] = createSignal(false);
  let requestId = 0;
  let last: S | false = false;

  const load = (s: S) => {
    const id = ++requestId;
    setLoading(true);
    setError(undefined);
    fetcher(s).then(
      (value) => {
        if (id !== requestId) return;
        setData(() => value);
        setLoading(false);
      },
      (e: unknown) => {
        if (id !== requestId) return;
        setError(toApiError(e));
        setLoading(false);
      },
    );
  };

  createEffect(() => {
    const s = source();
    last = s;
    if (s !== false) untrack(() => load(s));
  });

  return {
    data,
    error,
    loading,
    refetch: () => {
      if (last !== false) load(last);
    },
    mutate: (value) => setData(() => value),
  };
}

/** createQuery for fetchers without parameters. */
export const createLoader = <T>(fetcher: () => Promise<T>) => createQuery(() => true, fetcher);
