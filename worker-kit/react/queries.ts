import { ORPCError } from "@orpc/client";
import { ToastQueue } from "@react-spectrum/s2/Toast";
import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { SignedOutError } from "../client";

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Key of the entry that becomes true when the login has run out. */
export const SIGNED_OUT = ["signed-out"];

/** Queries that fail show in their page. Mutations that fail show a toast, as their page is still right. */
export function createQueries(): QueryClient {
  const onSignedOut = () => void queries.setQueryData(SIGNED_OUT, true);
  const queries = new QueryClient({
    queryCache: new QueryCache({
      onError: (error) => void (error instanceof SignedOutError && onSignedOut()),
    }),
    mutationCache: new MutationCache({
      onError: (error) =>
        void (error instanceof SignedOutError
          ? onSignedOut()
          : ToastQueue.negative(messageOf(error), { timeout: 10_000 })),
    }),
    defaultOptions: {
      queries: {
        // Another try helps after a lost connection or a crash, but not if the Worker has refused.
        retry: (count, error) =>
          count < 2 &&
          !(error instanceof SignedOutError) &&
          !(error instanceof ORPCError && error.code !== "INTERNAL_SERVER_ERROR"),
      },
    },
  });
  return queries;
}
