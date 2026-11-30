import { anyApi } from "convex/server";
import type { ApiFromModules, FilterApi, FunctionReference } from "convex/server";
import type * as rooms from "../rooms";

type FullApi = ApiFromModules<{ rooms: typeof rooms }>;

export const api = anyApi as unknown as FilterApi<FullApi, FunctionReference<"query" | "mutation", "public">>;
export const internal = anyApi as unknown as FilterApi<FullApi, FunctionReference<"mutation", "internal">>;
