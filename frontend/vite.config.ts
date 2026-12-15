import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { resolveApiBaseUrl } from "./src/config/apiBaseUrl.ts";

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  // A production build bakes VITE_API_BASE_URL into the site. Fail loudly (and keep the previous Render
  // deploy live) instead of publishing a site that points nowhere, or at localhost.
  if (command === "build") {
    const env = loadEnv(mode, process.cwd(), "VITE_"); // .env files + variables set on the host (Render)
    const { error } = resolveApiBaseUrl(env.VITE_API_BASE_URL, true);
    if (error) {
      throw new Error(
        `\n\nBuild stopped: ${error}\n` +
          "Set VITE_API_BASE_URL in the Render dashboard (Environment) and redeploy. See INTEGRATION.md.\n",
      );
    }
  }

  return {
    plugins: [react(), tailwindcss()],
  };
});
