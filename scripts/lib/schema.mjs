// FretFlow schema on the shared PocketBase instance (https://marnoux.fly.dev).
// Applied by scripts/setup-pocketbase.mjs, which only adds and updates:
// it never deletes a collection, a field, or another app's rules.
//
// Conventions shared with finance & calorie-tracker:
// - All FretFlow collections are prefixed `fretflow_`.
// - Accounts live in the shared `users` collection (Google OAuth2 enabled).
// - Every `fretflow_*` record belongs to one user and is strictly owner-only.

export const OWNER =
  '@request.auth.collectionName = "users" && user = @request.auth.id';
export const CREATE_OWNED =
  '@request.auth.collectionName = "users" && @request.body.user = @request.auth.id';
export const UPDATE_OWNED = `${OWNER} && (@request.body.user:isset = false || @request.body.user = @request.auth.id)`;

const PROJECT_OWNED_OPT =
  '(@request.body.project:isset = false || @request.body.project = "" || @request.body.project.user = @request.auth.id)';
const ACTIVE_PROJECT_OWNED_OPT =
  '(@request.body.active_project:isset = false || @request.body.active_project = "" || @request.body.active_project.user = @request.auth.id)';

const BUCKETS = ["mechanics", "repertoire", "theory", "freeplay"];

const created = {
  name: "created",
  type: "autodate",
  onCreate: true,
  onUpdate: false,
};
const updated = {
  name: "updated",
  type: "autodate",
  onCreate: true,
  onUpdate: true,
};

/**
 * Collection definitions in creation order. `ids` maps existing/created collection
 * names to their PocketBase IDs for relation fields.
 */
export const collections = [
  // Guitar practice projects (songs, riffs, etudes). Max 3 pinned is enforced in UI;
  // deleting a project leaves related logs/riffs intact with project cleared.
  (ids) => ({
    name: "fretflow_projects",
    type: "base",
    listRule: OWNER,
    viewRule: OWNER,
    createRule: CREATE_OWNED,
    updateRule: UPDATE_OWNED,
    deleteRule: OWNER,
    fields: [
      {
        name: "user",
        type: "relation",
        collectionId: ids.users,
        maxSelect: 1,
        required: true,
        cascadeDelete: true,
      },
      { name: "title", type: "text", required: true, max: 200 },
      { name: "subtitle", type: "text", max: 200 },
      // 0 = unset; valid BPM is 40..240
      { name: "target_bpm", type: "number", onlyInt: true, min: 0, max: 240 },
      { name: "is_pinned", type: "bool" },
      { name: "is_polish_focus", type: "bool" },
      { name: "last_log_summary", type: "text", max: 500 },
      // Preserves original timestamp when migrating from localStorage or importing backups.
      { name: "client_created_at", type: "date" },
      created,
      updated,
    ],
    indexes: [
      "CREATE INDEX idx_fretflow_projects_user ON fretflow_projects (user, created)",
    ],
  }),

  // Logged practice sprints & ear-training sessions.
  (ids) => ({
    name: "fretflow_practice_logs",
    type: "base",
    listRule: OWNER,
    viewRule: OWNER,
    createRule: `${CREATE_OWNED} && ${PROJECT_OWNED_OPT}`,
    updateRule: `${UPDATE_OWNED} && ${PROJECT_OWNED_OPT}`,
    deleteRule: OWNER,
    fields: [
      {
        name: "user",
        type: "relation",
        collectionId: ids.users,
        maxSelect: 1,
        required: true,
        cascadeDelete: true,
      },
      {
        name: "project",
        type: "relation",
        collectionId: ids.fretflow_projects,
        maxSelect: 1,
        required: false,
        cascadeDelete: false,
      },
      {
        name: "bucket",
        type: "select",
        values: BUCKETS,
        maxSelect: 1,
        required: true,
      },
      { name: "section", type: "text", required: true, max: 300 },
      // 0 = null / no BPM recorded
      { name: "clean_bpm", type: "number", onlyInt: true, min: 0, max: 240 },
      {
        name: "duration_seconds",
        type: "number",
        onlyInt: true,
        min: 0,
        max: 86400,
      },
      { name: "note", type: "text", max: 2000 },
      { name: "logged_at", type: "date", required: true },
      created,
      updated,
    ],
    indexes: [
      "CREATE INDEX idx_fretflow_logs_user_logged ON fretflow_practice_logs (user, logged_at)",
      "CREATE INDEX idx_fretflow_logs_project ON fretflow_practice_logs (project)",
    ],
  }),

  // Recorded riff audio memos: metadata + protected audio file stored in PocketBase.
  (ids) => ({
    name: "fretflow_riff_clips",
    type: "base",
    listRule: OWNER,
    viewRule: OWNER,
    createRule: `${CREATE_OWNED} && ${PROJECT_OWNED_OPT}`,
    updateRule: `${UPDATE_OWNED} && ${PROJECT_OWNED_OPT}`,
    deleteRule: OWNER,
    fields: [
      {
        name: "user",
        type: "relation",
        collectionId: ids.users,
        maxSelect: 1,
        required: true,
        cascadeDelete: true,
      },
      {
        name: "project",
        type: "relation",
        collectionId: ids.fretflow_projects,
        maxSelect: 1,
        required: false,
        cascadeDelete: false,
      },
      { name: "label", type: "text", required: true, max: 200 },
      {
        name: "duration_seconds",
        type: "number",
        onlyInt: true,
        min: 0,
        max: 3600,
      },
      { name: "mime_type", type: "text", max: 100 },
      {
        name: "audio",
        type: "file",
        maxSelect: 1,
        maxSize: 26214400, // 25 MB
        protected: true,
      },
      { name: "recorded_at", type: "date", required: true },
      created,
      updated,
    ],
    indexes: [
      "CREATE INDEX idx_fretflow_riffs_user_recorded ON fretflow_riff_clips (user, recorded_at)",
      "CREATE INDEX idx_fretflow_riffs_project ON fretflow_riff_clips (project)",
    ],
  }),

  // Single state document per user: active selection, practice preferences,
  // Scale Player settings & custom progressions, and Ear Trainer settings & stats.
  (ids) => ({
    name: "fretflow_user_state",
    type: "base",
    listRule: OWNER,
    viewRule: OWNER,
    createRule: `${CREATE_OWNED} && ${ACTIVE_PROJECT_OWNED_OPT}`,
    updateRule: `${UPDATE_OWNED} && ${ACTIVE_PROJECT_OWNED_OPT}`,
    deleteRule: OWNER,
    fields: [
      {
        name: "user",
        type: "relation",
        collectionId: ids.users,
        maxSelect: 1,
        required: true,
        cascadeDelete: true,
      },
      {
        name: "active_project",
        type: "relation",
        collectionId: ids.fretflow_projects,
        maxSelect: 1,
        required: false,
        cascadeDelete: false,
      },
      {
        name: "active_bucket",
        type: "select",
        values: BUCKETS,
        maxSelect: 1,
      },
      { name: "preferences", type: "json", maxSize: 1000000 },
      { name: "scale_player", type: "json", maxSize: 1000000 },
      { name: "ear_trainer", type: "json", maxSize: 1000000 },
      created,
      updated,
    ],
    indexes: [
      "CREATE UNIQUE INDEX idx_fretflow_user_state_user ON fretflow_user_state (user)",
    ],
  }),
];
