/* @refresh reload */
import { Router } from "@solidjs/router";
import { render } from "solid-js/web";
import { ToastRegion } from "~/components/ui/Toast";
import { routes } from "./routes";
import "./app.css";

const base = import.meta.env.BASE_URL.replace(/\/$/, "");

render(
  () => (
    <>
      <Router base={base}>{routes}</Router>
      <ToastRegion />
    </>
  ),
  document.getElementById("root")!,
);
