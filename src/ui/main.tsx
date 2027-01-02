import { Suspense, lazy, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider, MutationCache, useQuery } from "@tanstack/react-query";
import {
  createRouter,
  createRootRoute,
  createRoute,
  RouterProvider,
  Outlet,
  useRouterState,
} from "@tanstack/react-router";
import { AppProvider, AppShell } from "@sphr2k/app-kit/react";
import { SignedOutError } from "@sphr2k/app-kit/client";
import { Button } from "@astryxdesign/core/Button";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { Selector } from "@astryxdesign/core/Selector";
import { ShieldCheckIcon } from "@heroicons/react/24/outline";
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
const filters = [
  { href: "/blocklists", label: "Blocklists" },
  { href: "/allowlist", label: "Allowlist" },
  { href: "/denylist", label: "Denylist" },
];
const navigation = [
  { href: "/analytics", label: "Overview" },
  { href: "/logs", label: "Query log" },
  { href: "/devices", label: "Devices" },
  { label: "Filtering", items: filters },
  { href: "/settings", label: "Settings" },
];
function Frame() {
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
    <AppShell
      name="nxdns"
      logo={<ShieldCheckIcon width={26} />}
      homeHref="/"
      current={path === "/" ? "/analytics" : path}
      navigation={navigation}
      avatar={{ name: user.data || "Account", onClick: () => setOpen(true) }}
    >
      <section className="dns">
        {error && (
          <div role="alert" className="line">
            <strong>{error.message}</strong>
            <Button
              label={error instanceof SignedOutError ? "Sign in" : "Dismiss"}
              onClick={() => (error instanceof SignedOutError ? location.reload() : setError(undefined))}
            />
          </div>
        )}
        <Suspense fallback={<p role="status">Loading DNS data…</p>}>
          <Outlet />
        </Suspense>
        <Dialog isOpen={open} onOpenChange={setOpen} width={410} padding={5}>
          <DialogHeader title="Account" onOpenChange={setOpen} />
          <div className="flow">
            <strong>{user.data || "nxdns"}</strong>
            <Selector label="Appearance" options={["system", "light", "dark"]} value={theme} onChange={setTheme} />
            <Button label="Sign out" onClick={() => location.assign(session.signOutUrl)} />
          </div>
        </Dialog>
      </section>
    </AppShell>
  );
}
const root = createRootRoute({ component: Frame, notFoundComponent: () => <a href="/">Return to overview</a> });
const pages = {
  "/": Analytics,
  "/analytics": Analytics,
  "/devices": DevicesPage,
  "/logs": LogsPage,
  "/blocklists": BlocklistsPage,
  "/allowlist": () => <DomainsPage kind="allow" />,
  "/denylist": () => <DomainsPage kind="deny" />,
  "/settings": SettingsPage,
};
const router = createRouter({
  routeTree: root.addChildren(
    Object.entries(pages).map(([path, component]) => createRoute({ getParentRoute: () => root, path, component })),
  ),
  defaultErrorComponent: ({ error, reset }) => (
    <div role="alert">
      <p>{error instanceof Error ? error.message : "Could not load this page."}</p>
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
    </div>
  ),
});
createRoot(document.getElementById("root")!).render(
  <AppProvider locale="en-US" storageKey="nxdns-theme">
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </AppProvider>,
);
