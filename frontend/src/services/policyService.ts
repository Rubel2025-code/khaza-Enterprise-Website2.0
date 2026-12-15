import type { Policies } from "../types/api.types";
import { api } from "./api";

/** The booking rules configured on the server (cancellation notice, longest rental). Public. */
export function getPolicies(signal?: AbortSignal): Promise<Policies> {
  return api.get<Policies>("/policies/", undefined, { auth: false, signal });
}
