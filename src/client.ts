import { createRpcClient } from "@sphr2k/app-kit/client";
import type { contract } from "./contract";

/** Calls the Worker as the contract describes it. For the dashboard and the tests. */
export const createClient = createRpcClient<typeof contract>;
