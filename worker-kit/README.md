# worker-kit

Parts that other Workers can use too. The Worker imports from here, and nothing here imports from the Worker, so that the folder can move as a whole.

- `server`: `isSignedIn(request, env, ctx)` tells whether Cloudflare Access has let a request through. `createRpcHandler(router)` serves an oRPC router below `/rpc`, with the login, protection against other sites, and one form of errors.
- `client.ts`: `createRpcClient<typeof contract>()` calls that router. A lost login becomes a `SignedOutError`.
- `react`: `startApp(app)` shows the Common Shell with the pages of an application.
- `vite.ts`: `workerApp()` is the Vite configuration for all of this.
- `testing.ts`: `createTestAccess()` signs valid Access tokens for tests.

## Common Shell

```tsx
startApp({
  name: "nxdns",
  icon: "/icon.svg",
  sections: [
    { path: "/devices", label: "Devices", icon: DeviceAll, page: DevicesPage },
    { path: "/logs", label: "Logs", icon: ListBulleted, page: LogsPage },
  ],
  settings: SettingsPage,
  signIn: access(),
});
```

The application says what it has. The shell makes the title bar, the sidebar, which becomes a menu on a phone, the user menu, the routes and the page titles from it.

Pages load their data with `useSuspenseQuery`. While they wait, the shell shows that they load, and after an error it offers another try. A mutation that fails shows a toast. If the login has run out, a dialog leads back to it.

Three things have to exist in the application:

- `index.html` with an element `root`
- `notFoundHandling: "single-page-application"` for the assets, so that every path opens the application
- `font-src https://use.typekit.net` in the Content Security Policy, for the font of React Spectrum
