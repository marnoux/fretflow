// Applies the FretFlow schema (scripts/lib/schema.mjs) to the live shared PocketBase.
// Safe to re-run: it creates missing `fretflow_*` collections and updates their fields,
// rules, and indexes, without deleting any collection, field, or record, and without
// altering other apps' collections or `users` API rules.
//
//   pnpm run pb:setup               (dry run: shows what it would change)
//   pnpm run pb:setup -- --commit   (applies changes)
//   pnpm run pb:setup -- --commit --force-oauth   (also refreshes Google OAuth2 credentials)
import { parseArgs } from "node:util";
import { superuserClient } from "./lib/pocketbase.mjs";
import { collections } from "./lib/schema.mjs";

const { values } = parseArgs({
  options: {
    commit: { type: "boolean", default: false },
    "force-oauth": { type: "boolean", default: false },
  },
  args: process.argv.slice(2).filter((a) => a !== "--"),
});

const commit = values.commit;
const forceOAuth = values["force-oauth"];

const pb = await superuserClient();
console.log(
  `FretFlow PocketBase setup ${commit ? "" : "(dry run: nothing is changed) "}on ${pb.baseURL}\n`,
);

const existing = new Map(
  (await pb.collections.getFullList()).map((c) => [c.name, c]),
);

/** Defined fields take the id of the existing field with the same name; extra fields are kept. */
function mergeFields(current, defined) {
  const byName = new Map(current.map((f) => [f.name, f]));
  const merged = current.map((f) => {
    const def = defined.find((d) => d.name === f.name);
    return def ? { ...f, ...def, id: f.id } : f;
  });
  for (const def of defined) {
    if (!byName.has(def.name)) merged.push(def);
  }
  return merged;
}

// ---------------------------------------------------------------- shared users (Google OAuth2 only)
const users = existing.get("users");
if (!users) {
  throw new Error("There is no `users` collection to share on this PocketBase.");
}

const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim();
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();

if (googleClientId && googleClientSecret) {
  const oauth2 = users.oauth2 ?? {};
  const existingGoogle = (oauth2.providers ?? []).find(
    (p) => p.name === "google",
  );
  const alreadyConfigured =
    oauth2.enabled === true &&
    existingGoogle?.clientId === googleClientId &&
    !forceOAuth;

  if (alreadyConfigured) {
    console.log(
      "users  Google OAuth2 already enabled with matching clientId (left untouched)",
    );
  } else {
    const others = (oauth2.providers ?? []).filter((p) => p.name !== "google");
    const nextOAuth2 = {
      ...oauth2,
      enabled: true,
      mappedFields: { ...oauth2.mappedFields, name: "name" },
      providers: [
        ...others,
        {
          name: "google",
          clientId: googleClientId,
          clientSecret: googleClientSecret,
        },
      ],
    };
    console.log(
      `users  ${existingGoogle ? "update" : "enable"} Google OAuth2 provider (preserving all existing rules & fields)`,
    );
    if (commit) {
      await pb.collections.update(users.id, { oauth2: nextOAuth2 });
    }
  }
} else {
  console.log(
    "users  GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET not set — leaving OAuth2 untouched",
  );
}

// ---------------------------------------------------------------- settings (batch API)
const { batch } = await pb.settings.getAll();
if (!batch.enabled || batch.maxRequests < 100) {
  console.log("settings  enable batch API (at least 100 requests)");
  if (commit) {
    await pb.settings.update({
      batch: {
        ...batch,
        enabled: true,
        maxRequests: Math.max(batch.maxRequests ?? 0, 100),
      },
    });
  }
} else {
  console.log(
    `settings  batch API already enabled (maxRequests=${batch.maxRequests})`,
  );
}

// ---------------------------------------------------------------- fretflow_* collections
const ids = Object.fromEntries([...existing].map(([name, c]) => [name, c.id]));

// Pass 1: create missing collections (without rules yet so cross-collection references resolve).
for (const define of collections) {
  const { name, type, fields } = define(ids);
  if (existing.has(name)) continue;
  console.log(`${name}  create`);
  if (!commit) {
    ids[name] = `(new ${name})`;
    continue;
  }
  const record = await pb.collections.create({ name, type, fields });
  existing.set(name, record);
  ids[name] = record.id;
}

// Pass 2: apply full field definitions, owner-only API rules, and indexes.
for (const define of collections) {
  const definition = define(ids);
  const current = existing.get(definition.name);
  if (!current) continue; // dry run for newly created collection

  const newFields = definition.fields.filter(
    (d) => !current.fields.some((f) => f.name === d.name),
  );
  if (newFields.length > 0) {
    console.log(
      `${definition.name}  add fields ${newFields.map((f) => f.name).join(", ")}`,
    );
  } else {
    console.log(`${definition.name}  sync rules, fields, and indexes`);
  }

  if (commit) {
    await pb.collections.update(current.id, {
      ...definition,
      fields: mergeFields(current.fields, definition.fields),
    });
  }
}

console.log(
  `\nGoogle Cloud Console authorized redirect URI:\n  ${pb.baseURL}/api/oauth2-redirect`,
);
console.log(
  commit
    ? "\nDone. FretFlow collections are live on PocketBase."
    : "\nDry run complete. Re-run with `-- --commit` to apply.",
);
