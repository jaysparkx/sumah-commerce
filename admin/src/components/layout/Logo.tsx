import { theme } from "~/lib/theme";

const base = import.meta.env.BASE_URL;

export function Logo(props: { class?: string }) {
  return (
    <img
      src={`${base}brand/${theme() === "dark" ? "sumah-logo-dark" : "sumah-logo-light"}.png`}
      alt="SUMAH"
      class={props.class ?? "h-9 w-auto"}
      width="108"
      height="36"
    />
  );
}

export function ShieldIcon(props: { class?: string }) {
  return <img src={`${base}brand/sumah-shield-icon.png`} alt="" class={props.class ?? "size-8"} width="32" height="32" />;
}
