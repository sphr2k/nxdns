import { createORPCClient } from "@orpc/client";
import { RPCLink, type RPCLinkOptions } from "@orpc/client/fetch";
import type { ContractRouterClient } from "@orpc/contract";
import type { contract } from "./contract";

export type Client = ContractRouterClient<typeof contract>;

/** Calls the Worker as the contract describes it. For the dashboard and the tests. */
export const createClient = (options: Pick<RPCLinkOptions<{}>, "fetch"> = {}): Client =>
  createORPCClient(new RPCLink({ url: "/rpc", ...options }));
