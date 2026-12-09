// Shared PocketBase backend URL (defaults to https://marnoux.fly.dev,
// overridable via VITE_PB_URL or VITE_POCKETBASE_URL).
const DEFAULT_PB_URL = "https://marnoux.fly.dev";

function resolvePbUrl(raw: string | undefined): string {
  const trimmed = raw?.trim();
  const url = new URL(trimmed || DEFAULT_PB_URL);
  const isLocal =
    url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !isLocal) {
    throw new Error("VITE_PB_URL must use https://");
  }
  return url.origin;
}

export const PB_URL: string = resolvePbUrl(
  import.meta.env.VITE_PB_URL || import.meta.env.VITE_POCKETBASE_URL,
);
