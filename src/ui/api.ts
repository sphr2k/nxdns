import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { type MutationFunctionContext, useQuery } from "@tanstack/react-query";
import { createClient } from "../client";
import type { Settings } from "../contract";

/** Options for queries and mutations of every operation in the contract. */
export const api = createTanstackQueryUtils(createClient());

/** For mutations that answer with the new settings. */
export const keepSettings = {
  onSuccess(settings: Settings, _input: unknown, _result: unknown, { client }: MutationFunctionContext) {
    client.setQueryData(api.settings.get.queryKey(), settings);
  },
};

/** The same, for mutations that change a blocklist too. Ends once the lists are up to date. */
export const keepLists = {
  onSuccess(...args: Parameters<typeof keepSettings.onSuccess>) {
    keepSettings.onSuccess(...args);
    return args[3].client.invalidateQueries({ queryKey: api.lists.all.queryKey() });
  },
};

/** Turns the reasons of a decision into names. */
export function useReasonNames(): (reasons: string[]) => string {
  const { data = [] } = useQuery(api.lists.all.queryOptions());
  const names = new Map([
    ["allowlist", "Allow rule"],
    ["denylist", "Block rule"],
    ...data.map(({ id, name }): [string, string] => [id, name]),
  ]);
  return (reasons) => reasons.map((reason) => names.get(reason) ?? reason).join(", ");
}
