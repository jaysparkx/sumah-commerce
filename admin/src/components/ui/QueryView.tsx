import { Match, Switch, type JSX } from "solid-js";
import type { Query } from "~/lib/query";
import { ErrorState } from "./EmptyState";
import { SkeletonRows } from "./Skeleton";

/** Renders loading skeleton → error with retry → content for a Query. */
export function QueryView<T>(props: {
  query: Query<T>;
  children: (data: T) => JSX.Element;
  skeleton?: JSX.Element;
}) {
  return (
    <Switch>
      <Match when={props.query.error() && !props.query.loading()}>
        <ErrorState message={props.query.error()?.message} onRetry={props.query.refetch} />
      </Match>
      <Match when={props.query.data()}>{(data) => props.children(data())}</Match>
      <Match when={true}>{props.skeleton ?? <SkeletonRows />}</Match>
    </Switch>
  );
}
