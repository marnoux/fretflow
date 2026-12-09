// Connects to the live shared PocketBase as a superuser for schema setup scripts.
// PB_URL, PB_EMAIL and PB_PASSWORD come from the environment or from `.env` (gitignored).
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import PocketBase from "pocketbase";

const envFile = fileURLToPath(new URL("../../.env", import.meta.url));
if (existsSync(envFile)) {
  process.loadEnvFile(envFile);
}

export async function superuserClient(env = process.env) {
  const url = (env.PB_URL ?? "").trim().replace(/\/+$/, "");
  const email = env.PB_EMAIL?.trim();
  const password = env.PB_PASSWORD;

  if (!url || !email || !password) {
    throw new Error(
      "Set PB_URL, PB_EMAIL and PB_PASSWORD (a superuser) in .env. See .env.example.",
    );
  }
  if (new URL(url).protocol !== "https:") {
    throw new Error(
      `Refusing to send superuser credentials over HTTP to ${url}; use https://.`,
    );
  }

  const pb = new PocketBase(url);
  pb.autoCancellation(false);
  await pb.collection("_superusers").authWithPassword(email, password);
  return pb;
}
