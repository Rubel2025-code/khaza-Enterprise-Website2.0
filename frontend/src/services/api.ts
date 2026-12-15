import { apiConfig } from "../config/env";
import { createApiClient } from "./apiClient";

/** The one shared client. Its address comes from VITE_API_BASE_URL (see src/config/env.ts). */
export const api = createApiClient({ baseUrl: apiConfig.baseUrl });
