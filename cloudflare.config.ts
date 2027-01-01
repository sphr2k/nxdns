import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

// The name is also the package name. For releases, the stack in the delivery repository owns the bindings, the domain
// and the cron. `mise run deploy` brings the working copy live without a release, so mode "live" repeats them.
export default defineConfig(({ mode }) => {
  const live = mode === "live";
  return {
    ...(live && { accountId: "456d2dfa5fb8925920dcfc42d77b3604" }),
    worker: {
      name: "nxdns",
      compatibilityDate: "2026-12-01",
      entrypoint,
      assets: {
        runWorkerFirst: ["/rpc/*", "/api/*", "/dns-query/*", "/apple.mobileconfig"],
        // Every other path is a page of the dashboard.
        notFoundHandling: "single-page-application",
      },
      // The path of a query is the key of a device. Invocation logs would contain it.
      observability: { enabled: false },
      ...(live && {
        domains: ["dns.janw.eu"],
        triggers: [triggers.scheduled({ schedule: "17 4 * * *" })],
        workersDev: false,
        previewUrls: false,
      }),
      env: {
        STORE: bindings.kv(live ? { id: "1989ab79da7945c4a978d5ab1a18fd26" } : {}),
        ACCESS_AUD: bindings.text(live ? "f1f1fe6ad8d5a1120453d20a1c6d2c60723f64fda1a2cfa504f539089a45690d" : ""),
        ACCESS_ISSUER: bindings.text(live ? "https://janw.cloudflareaccess.com" : ""),
        ASSETS: bindings.assets(),
        // The dataset keeps its old name, because its log cannot move.
        QUERIES: bindings.analyticsEngineDataset({ name: "adblock_dns" }),
        // Has no local stand-in, so `cf dev` shows the real log.
        ANALYTICS: bindings.analyticsSql({ dev: { remote: true } }),
      },
    },
  };
});
