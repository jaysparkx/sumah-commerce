import { createSignal, type Accessor } from "solid-js";
import type { ApiError } from "~/api/client";
import { notify } from "~/components/ui/Toast";
import { toApiError } from "./query";

export interface Action<A extends unknown[], R> {
  pending: Accessor<boolean>;
  error: Accessor<ApiError | undefined>;
  /** Resolves with the result on 2xx, or `undefined` after showing `error.message`. */
  run: (...args: A) => Promise<R | undefined>;
}

interface ActionOptions<R> {
  /** Toast shown only after a 2xx response. */
  success?: string | ((result: R) => string);
  onSuccess?: (result: R) => void;
  onError?: (error: ApiError) => void;
  /** Set false when the form shows the error inline instead of a toast. */
  toastError?: boolean;
}

export function createAction<A extends unknown[], R>(
  fn: (...args: A) => Promise<R>,
  options: ActionOptions<R> = {},
): Action<A, R> {
  const [pending, setPending] = createSignal(false);
  const [error, setError] = createSignal<ApiError | undefined>();

  const run = async (...args: A): Promise<R | undefined> => {
    setPending(true);
    setError(undefined);
    try {
      const result = await fn(...args);
      const msg = typeof options.success === "function" ? options.success(result) : options.success;
      if (msg) notify.success(msg);
      options.onSuccess?.(result);
      return result;
    } catch (e) {
      const err = toApiError(e);
      setError(err);
      if (options.toastError !== false) notify.error(err.message);
      options.onError?.(err);
      return undefined;
    } finally {
      setPending(false);
    }
  };

  return { pending, error, run };
}
