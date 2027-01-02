# nxdns

A private DNS over HTTPS resolver with blocklists, for the devices of one person. It is one Cloudflare Worker with a dashboard.

## How it works

**Devices.** In Settings, choose Add device. Use Install to download its Apple profile or expand the row to copy its address, `/dns-query/<key>`. Apple devices install a profile from `/apple.mobileconfig?key=<key>`, which applies to the whole system. Removing the device turns its key off.

**Decision.** A rule matches its domain and all subdomains. The allowlist comes first, then the denylist, then the blocklists. Names that are not blocked go to the chosen upstream: Cloudflare, Google, Quad9 or AdGuard without its filter.

**Blocklists.** `src/catalog.json` names the lists that can be enabled. A daily cron downloads the enabled ones. A list keeps its last good state if the download fails or suddenly has at most half of its domains. All enabled lists are merged into one sorted file in KV, and queries search its text directly. Each line holds a domain and the sum of the bits of the lists that contain it. The `bit` of a list is therefore fixed: never change it or give it to another list. A new list gets the next power of two.

Own lists can be added by address in the dashboard. They take the bits that the catalog leaves free, up to 2<sup>30</sup>. A list may have 10 MB, and everything merged 20 MB.

**CNAME cloaking.** Some sites hide a tracker behind a name of their own. If a name matches nothing, the CNAME targets in the answer are checked too, and a blocked one blocks the query.

**Connection test.** The dashboard looks up a random name below `nxdns.test`, which only this resolver sees, and then asks which device that lookup came from.

**Logs.** Every query is written to Workers Analytics Engine with its device, domain and the lists that matched. Cloudflare deletes it after three months. The log in the dashboard is live: it follows new queries as long as the first page is shown.

**Contract.** `src/contract.ts` defines every operation of the dashboard with [oRPC](https://orpc.dev) and Zod. The Worker implements it in `src/api.ts`. The dashboard and the tests call it through `src/client.ts`, so the compiler notices when one side changes. Changes name what should happen, such as blocking a domain, and the Worker reads the current settings before it applies them. An old tab therefore undoes nothing.

**Dashboard.** `src/ui` holds its pages, in React with [Astryx](https://github.com/meta/astryx). TanStack Query loads the data, and Astryx Charts draws the statistics. `src/ui/main.tsx` lists the pages. The frame around them comes from the shared parts.

**Shared parts.** `@sphr2k/app-kit` ([release tags](https://github.com/sphr2k/app-kit/tags), pinned by Bun) holds what other Workers can use too: the login check, the oRPC endpoint and its client, the frame of the dashboard, the Vite configuration and signed tokens for tests.

## Bindings

`cloudflare.config.ts` declares them:

| Binding         | For                                                                      |
| --------------- | ------------------------------------------------------------------------ |
| `STORE`         | KV: settings, device keys, lists, the merged blocklist, connection tests |
| `QUERIES`       | Analytics Engine dataset that the log is written to                      |
| `ANALYTICS`     | SQL access to that dataset, for the log and the statistics               |
| `ASSETS`        | the dashboard                                                            |
| `ACCESS_ISSUER` | URL of the Cloudflare Access team, `https://<team>.cloudflareaccess.com` |
| `ACCESS_AUD`    | audience of the Access application                                       |

The Worker also needs a daily cron trigger, which updates the lists. Invocation logs have to stay off, because the path of a query contains the key of a device.

## Login

Cloudflare Access protects the dashboard. Create a self-hosted application for the hostname, and set `ACCESS_AUD` to its audience. Devices cannot sign in, so make `/dns-query/*` and `/apple.mobileconfig` public with path overrides. The Worker checks the token of Access on every call of `/rpc/*` and `/api/icon`.

## Development

```sh
mise run check   # types, lint, format and tests
bunx cf dev      # local, without login
mise run deploy  # brings the working copy live without a release
```

The next release replaces what `mise run deploy` has brought live. Merges to `main` are released by [sphr2k/ci](https://github.com/sphr2k/ci).

Run `bunx cf build` then `CHROME=/path/to/chromium node scripts/dashboard.mjs` to check desktop and mobile layouts against fixtures. No production service is contacted.

## Dashboard review

Follow the [app-kit design guide](https://github.com/sphr2k/app-kit/blob/63d69887d1e5e730b11f1dcfd1b024b4f4367631/DESIGN.md). Use Allow and Block for domain actions throughout the dashboard.

After installing dependencies, run `bunx cf build` and `CHROME=/path/to/chromium SCREENSHOTS=/tmp/nxdns-review node scripts/dashboard.mjs`. Compare the five routes at 390, 768 and 1440 px in both themes. The browser test uses local RPC fixtures and does not change resolver settings.
