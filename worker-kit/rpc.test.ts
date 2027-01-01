import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import { oc } from "@orpc/contract";
import { implement, type RouterClient } from "@orpc/server";
import { createExecutionContext } from "cloudflare:test";
import { beforeEach, expect, test, vi } from "vitest";
import type { AccessEnv } from "./access";
import { createRpcHandler, type RpcContext } from "./rpc";
import { createTestAccess } from "./testing";

const ORIGIN = "https://app.example.com";
const access = await createTestAccess();
const token = await access.createToken();
beforeEach(() => void vi.stubGlobal("fetch", async () => Response.json(access.certs.body)));

const contract = { greet: oc, refuse: oc.errors({ FULL: { message: "It is full" } }), fail: oc };
const os = implement(contract).$context<RpcContext<AccessEnv & { NAME: string }>>();
const router = os.router({
  greet: os.greet.handler(({ context }) => `Hello ${context.env.NAME}`),
  refuse: os.refuse.handler(({ errors }) => {
    throw errors.FULL();
  }),
  fail: os.fail.handler(() => {
    throw new Error("internal detail");
  }),
});
const handle = createRpcHandler(router);

const SIGNED_IN = { "cf-access-jwt-assertion": token, origin: ORIGIN };
const send = (path: string, init: RequestInit) =>
  handle(new Request(ORIGIN + path, init), { ...access.env, NAME: "Ada" }, createExecutionContext());
const client = (headers: Record<string, string>): RouterClient<typeof router> =>
  createORPCClient(new RPCLink({ url: "/rpc", headers, fetch: (path, init) => send(path, init) }));

test("a page of the same origin, after the login", async () => {
  expect(await client(SIGNED_IN).greet()).toBe("Hello Ada");
  const response = await send("/rpc/greet", { method: "POST", headers: SIGNED_IN });
  expect(response.headers.get("cache-control")).toBe("no-store");
});

test("everyone else gets an error that the client understands", async () => {
  await expect(client({ origin: ORIGIN }).greet()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  for (const origin of ["", "https://evil.com"]) {
    const call = client({ ...SIGNED_IN, origin }).greet();
    await expect(call).rejects.toMatchObject({ code: "FORBIDDEN" });
  }
  expect((await send("/rpc/greet", { headers: SIGNED_IN })).status).toBe(403);
  const unknown = (client(SIGNED_IN) as unknown as Record<string, () => Promise<unknown>>).nothing!();
  await expect(unknown).rejects.toMatchObject({ code: "NOT_FOUND", message: "There is no such operation" });
});

test("errors of the contract reach the client, others only the log", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  await expect(client(SIGNED_IN).refuse()).rejects.toMatchObject({ code: "FULL", message: "It is full" });
  expect(log).not.toHaveBeenCalled();
  await expect(client(SIGNED_IN).fail()).rejects.toMatchObject({
    code: "INTERNAL_SERVER_ERROR",
    message: expect.not.stringContaining("detail"),
  });
  expect(log).toHaveBeenCalledOnce();
});
