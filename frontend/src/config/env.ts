import { resolveApiBaseUrl } from "./apiBaseUrl";

/**
 * The API address comes from the environment only (VITE_API_BASE_URL), never from the source code:
 *  - local development: frontend/.env.development (committed, localhost)
 *  - production: set in the Render dashboard (the build refuses to run without it)
 * It is evaluated, not thrown, so a bad value shows a clear screen instead of a blank page.
 */
export const apiConfig = resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL, import.meta.env.PROD);
