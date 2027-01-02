# app-kit

Shared application code. The React entry takes a SignIn implementation from the host. The Cloudflare adapter lives in src/ui/access.ts. The Worker imports from here, and nothing here imports from the Worker, so that the folder can move as a whole.

- `server`: `isSignedIn(request, env, ctx)` tells whether Cloudflare Access has let a request through. `createRpcHandler(router)` serves an oRPC router below `/rpc`, with the login, protection against other sites, and one form of errors.
- `client.ts`: `createRpcClient<typeof contract>()` calls that router. A lost login becomes a `SignedOutError`.
- `react`: `startApp(app)` shows the Common Shell with the pages of an application.
- `vite.ts`: `workerApp()` is the Vite configuration for all of this.
- `testing.ts`: `createTestAccess()` signs valid Access tokens for tests.

## Common Shell

```tsx
import { startApp } from "../../app-kit/react";
import { access } from "./access";

startApp({
  name: "nxdns",
  sections: [
    { path: "/devices", label: "Devices", icon: DeviceAll, page: DevicesPage },
    { path: "/logs", label: "Logs", icon: ListBulleted, page: LogsPage, isWide: true },
  ],
  settings: SettingsPage,
  signIn: access(),
});
```

The application says what it has. The shell makes the title bar, the sidebar, which collapses to icons and becomes a menu on a phone, the user menu, the routes and the page titles from it.

Title and content share one narrow column in the middle. `isWide` gives tables and charts more room.

Pages are made of a few parts that look the same everywhere:

- `PageAction`: what the page offers as a whole, next to its title
- `Page` and `Block`: the parts of a page, each with a title and an action of its own
- `Rows` and `Row`: a list with lines between the entries
- `Bar`: controls in one line

Pages load their data with `useSuspenseQuery`. While they wait, the shell shows that they load, and after an error it offers another try. A mutation that fails shows a toast. If the login has run out, a dialog leads back to it.

Names in a contract become addresses such as `/rpc/devices/all`. Ad blockers refuse some of them: EasyPrivacy has a rule for `/rpc/log/`. A group of operations should not be called `log`, `track` or `analytics`.

Three things have to exist in the application:

- `index.html` with an element `root`
- `notFoundHandling: "single-page-application"` for the assets, so that every path opens the application
- `font-src https://use.typekit.net` in the Content Security Policy, for the font of React Spectrum
