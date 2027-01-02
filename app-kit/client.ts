import { createORPCClient } from "@orpc/client";
import { RPCLink, type RPCLinkOptions } from "@orpc/client/fetch";
import type { AnyContractRouter, ContractRouterClient } from "@orpc/contract";
import { SignedOutError } from "./errors";

export { SignedOutError };

/** With this header, Access answers 401 instead of redirecting to the login. */
const fetchSignedIn: typeof fetch = async (input, init) => {
  const headers = new Headers(init?.headers);
  headers.set("x-requested-with", "XMLHttpRequest");
  const response = await fetch(input, { ...init, headers });
  if (response.status === 401) throw new SignedOutError();
  return response;
};

/** Calls the router that `createRpcHandler` serves, as its contract describes it. Tests pass their own `fetch`. */
export const createRpcClient = <Contract extends AnyContractRouter>({
  fetch = fetchSignedIn,
}: Pick<RPCLinkOptions<{}>, "fetch"> = {}): ContractRouterClient<Contract> =>
  createORPCClient(new RPCLink({ url: "/rpc", fetch }));
