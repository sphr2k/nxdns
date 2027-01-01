# worker-kit

Parts that other Workers can use too. The Worker imports from here, and nothing here imports from the Worker, so that the folder can move as a whole.

- `access.ts`: `isSignedIn(request, env, ctx)` tells whether Cloudflare Access has let a request through.
- `rpc.ts`: `createRpcHandler(router)` serves an oRPC router below `/rpc`, with the login, protection against other sites, and one form of errors.
- `testing.ts`: `createTestAccess()` signs valid Access tokens for tests.
