import { ORPCError, RPCSerializer } from "@orpc/client";
import { onError, type Router } from "@orpc/server";
import { RPCHandler } from "@orpc/server/fetch";
import { type AccessEnv, isSignedIn } from "./access";

/** What every handler gets. */
export type RpcContext<Env> = { env: Env };

const PREFIX = "/rpc";
export const isRpc = (url: URL): boolean => url.pathname.startsWith(`${PREFIX}/`);

/** An error in front of the router, in the form that the client knows from the router. */
function refuse(status: number, code: string, message: string): Response {
  const body = new RPCSerializer().serialize(new ORPCError(code, { message }).toJSON());
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

/** Access sends its cookie with requests from other sites too. A POST from there has another origin. */
const isFromOwnPage = (request: Request): boolean =>
  request.method === "POST" && request.headers.get("origin") === new URL(request.url).origin;

/**
 * Serves a router below `/rpc`, behind the login and only to pages of the same origin. The client learns only errors of
 * the contract. Others go to the log and become an "Internal server error".
 */
export function createRpcHandler<Env extends AccessEnv>(router: Router<RpcContext<Env>>) {
  const handler = new RPCHandler<RpcContext<Env>>(router, {
    clientInterceptors: [onError((error) => void (error instanceof ORPCError || console.error(error)))],
  });
  return async (request: Request, env: Env, ctx: ExecutionContext): Promise<Response> => {
    if (!(await isSignedIn(request, env, ctx))) return refuse(401, "UNAUTHORIZED", "Not signed in");
    if (!isFromOwnPage(request)) return refuse(403, "FORBIDDEN", "Not from a page of this origin");
    const { response } = await handler.handle(request, { prefix: PREFIX, context: { env } });
    if (!response) return refuse(404, "NOT_FOUND", "There is no such operation");
    response.headers.set("cache-control", "no-store");
    return response;
  };
}
