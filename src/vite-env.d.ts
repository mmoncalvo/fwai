/// <reference types="vite/client" />
interface ImportMetaEnv {
  /** URL del servidor si la web se sirve desde otro origen (vacío: mismo origen). */
  readonly VITE_API_URL?: string
}
