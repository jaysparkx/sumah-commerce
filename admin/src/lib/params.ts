import { useSearchParams } from "@solidjs/router";

type Patch = Record<string, string | number | undefined | null>;

/** Typed access to list filters kept in the URL (?q=&status=&page=…). */
export function useListParams() {
  const [params, setParams] = useSearchParams();

  const get = (key: string): string => {
    const value = params[key];
    return (Array.isArray(value) ? value[0] : value) ?? "";
  };

  /** Updates filters; any change other than `page` resets to the first page. */
  const set = (patch: Patch) => {
    const next: Patch = { ...patch };
    if (!("page" in patch)) next.page = undefined;
    for (const key of Object.keys(next)) if (next[key] === "") next[key] = undefined;
    setParams(next, { replace: true });
  };

  const page = () => Math.max(1, Number(get("page")) || 1);

  return { get, set, page };
}

export const PAGE_SIZE = 25;
