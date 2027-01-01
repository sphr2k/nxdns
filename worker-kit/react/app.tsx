import "@react-spectrum/s2/page.css";
import "./page.css";
import { QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, createRoute, createRouter, Navigate, redirect, RouterProvider } from "@tanstack/react-router";
import { type ComponentType, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createQueries } from "./queries";
import { Shell } from "./shell";
import type { SignIn } from "./sign-in";
import { Failure, Loading } from "./states";

export interface Section {
  path: `/${string}`;
  label: string;
  /** An icon of React Spectrum. */
  icon: ComponentType;
  page: ComponentType;
  /** For tables and charts, which need more room than lists and forms. */
  isWide?: boolean;
}

/** What an application has. How that looks, on a phone too, is up to the shell. */
export interface App {
  name: string;
  /** Address of the picture next to the name. */
  icon: string;
  /** The first one is the start page. */
  sections: [Section, ...Section[]];
  /** Opens from the user menu. */
  settings?: ComponentType;
  signIn: SignIn;
}

/** Shows the application in the element with the id `root`. */
export function startApp(app: App) {
  const start = app.sections[0].path;
  const root = createRootRoute({
    component: () => <Shell app={app} />,
    notFoundComponent: () => <Navigate to={start} replace />,
  });
  const route = (path: string, component: ComponentType) =>
    createRoute({ getParentRoute: () => root, path, component: component as () => React.ReactNode });
  const router = createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: "/",
        beforeLoad: () => {
          throw redirect({ to: start, replace: true });
        },
      }),
      ...app.sections.map(({ path, page }) => route(path, page)),
      ...(app.settings ? [route("/settings", app.settings)] : []),
    ]),
    defaultPendingComponent: Loading,
    defaultErrorComponent: Failure,
  });

  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <QueryClientProvider client={createQueries()}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </StrictMode>,
  );
}
