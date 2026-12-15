/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base address of the Django API including /api, e.g. https://api.khazaenterprise.com/api */
  readonly VITE_API_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
