import { useMediaQuery } from "@astryxdesign/core/hooks";
import { LinkProvider } from "@astryxdesign/core/Link";
import { Spinner } from "@astryxdesign/core/Spinner";
import { Banner } from "@astryxdesign/core/Banner";
import { VStack } from "@astryxdesign/core/Stack";
import { Suspense, lazy, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider, MutationCache, useQuery } from "@tanstack/react-query";
import {
  createRouter,
  createRootRoute,
  createRoute,
  RouterProvider,
  Link,
  Outlet,
  useRouterState,
} from "@tanstack/react-router";
import { AppProvider, AppShell } from "@sphr2k/app-kit/react";
import { SignedOutError } from "@sphr2k/app-kit/client";
import { Button } from "@astryxdesign/core/Button";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { Selector } from "@astryxdesign/core/Selector";
import { useTheme } from "next-themes";
import { access } from "./access";
import { DevicesPage } from "./pages/devices";
import { LogsPage } from "./pages/logs";
import { DomainsPage } from "./pages/domains";
import { BlocklistsPage } from "./pages/blocklists";
import { SettingsPage } from "./pages/settings";
import "@sphr2k/app-kit/styles.css";
import "./dashboard.css";
const Analytics = lazy(() => import("./pages/analytics"));
const session = access();
const errors = new EventTarget();
function report(error: Error) {
  errors.dispatchEvent(new CustomEvent("failure", { detail: error }));
}
const client = new QueryClient({
  mutationCache: new MutationCache({ onError: report }),
  defaultOptions: { queries: { retry: (n, e) => !(e instanceof SignedOutError) && n < 1, staleTime: 15000 } },
});
const navigation = [
  { href: "/analytics", label: "Overview" },
  { href: "/logs", label: "Query log" },
  { href: "/devices", label: "Devices" },
  { href: "/blocklists", label: "Blocklists" },
  { href: "/rules", label: "Rules" },
  { href: "/settings", label: "Settings" },
];
function Frame() {
  const compactNav = useMediaQuery("(max-width: 959px)");
  const path = useRouterState({ select: (s) => s.location.pathname });
  const user = useQuery({ queryKey: ["identity"], queryFn: session.user, retry: false });
  const [open, setOpen] = useState(false);
  const { theme, setTheme } = useTheme();
  const [error, setError] = useState<Error>();
  useEffect(() => {
    const handle = (e: Event) => setError((e as CustomEvent<Error>).detail);
    errors.addEventListener("failure", handle);
    return () => errors.removeEventListener("failure", handle);
  }, []);
  return (
    <LinkProvider component={Link}>
      <AppShell
        name={compactNav ? "nxdns · Menu" : "nxdns"}
        homeHref="/"
        current={path === "/" ? "/analytics" : path}
        navigation={navigation}
        avatar={{ name: user.data || "Account", onClick: () => setOpen(true) }}
      >
        <section
          className={["/devices", "/settings", "/rules", "/blocklists"].includes(path) ? "dns form-page" : "dns"}
        >
          <VStack gap={5}>
            {error && (
              <Banner
                role="alert"
                status="error"
                title={error.message}
                endContent={
                  <Button
                    label={error instanceof SignedOutError ? "Sign in" : "Dismiss"}
                    onClick={() => (error instanceof SignedOutError ? location.reload() : setError(undefined))}
                  />
                }
              />
            )}
            <Suspense fallback={<Spinner label="Loading DNS data…" />}>
              <Outlet />
            </Suspense>
            <Dialog isOpen={open} onOpenChange={setOpen} width={410} padding={5}>
              <DialogHeader title="Account" onOpenChange={setOpen} />
              <VStack gap={5}>
                <strong>{user.data || "nxdns"}</strong>
                <Selector label="Appearance" options={["system", "light", "dark"]} value={theme} onChange={setTheme} />
                <Button label="Sign out" onClick={() => location.assign(session.signOutUrl)} />
              </VStack>
            </Dialog>
          </VStack>
        </section>
      </AppShell>
    </LinkProvider>
  );
}
const root = createRootRoute({ component: Frame, notFoundComponent: () => <Link to="/">Return to overview</Link> });
const pages = {
  "/": Analytics,
  "/analytics": Analytics,
  "/devices": DevicesPage,
  "/logs": LogsPage,
  "/blocklists": BlocklistsPage,
  "/rules": DomainsPage,
  "/settings": SettingsPage,
};
const router = createRouter({
  scrollRestoration: true,
  routeTree: root.addChildren(
    Object.entries(pages).map(([path, component]) => createRoute({ getParentRoute: () => root, path, component })),
  ),
  defaultErrorComponent: ({ error, reset }) => (
    <Banner
      role="alert"
      status="error"
      title={error instanceof Error ? error.message : "Could not load this page."}
      endContent={
        <Button
          label={error instanceof SignedOutError ? "Sign in" : "Try again"}
          onClick={() => {
            if (error instanceof SignedOutError) location.reload();
            else {
              void client.resetQueries();
              reset();
            }
          }}
        />
      }
    />
  ),
});
createRoot(document.getElementById("root")!).render(
  <AppProvider locale="en-US" storageKey="nxdns-theme">
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </AppProvider>,
);
