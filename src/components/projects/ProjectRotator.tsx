import { useState, type FormEvent } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { MAX_PINNED_PROJECTS, type ActiveProject } from "../../types/practice";

interface ProjectRotatorProps {
  pinnedProjects: ActiveProject[];
  parkedProjects: ActiveProject[];
  activeProjectId: string | null;
  onSelectProject: (projectId: string | null) => void;
  onAddProject: (input: {
    title: string;
    subtitle?: string;
    targetBpm?: number;
    isPolishFocus?: boolean;
  }) => void;
  onUpdateProject: (input: {
    id: string;
    title: string;
    subtitle?: string;
    targetBpm?: number;
    isPolishFocus?: boolean;
  }) => void;
  onTogglePin: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
}

export function ProjectRotator({
  pinnedProjects,
  parkedProjects,
  activeProjectId,
  onSelectProject,
  onAddProject,
  onUpdateProject,
  onTogglePin,
  onDeleteProject,
}: ProjectRotatorProps) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [showParked, setShowParked] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Add form state
  const [newTitle, setNewTitle] = useState("");
  const [newSubtitle, setNewSubtitle] = useState("");
  const [newTargetBpm, setNewTargetBpm] = useState("");
  const [newPolish, setNewPolish] = useState(false);

  // Edit form state
  const [editTitle, setEditTitle] = useState("");
  const [editSubtitle, setEditSubtitle] = useState("");
  const [editTargetBpm, setEditTargetBpm] = useState("");
  const [editPolish, setEditPolish] = useState(false);

  const slotsRemaining = Math.max(
    0,
    MAX_PINNED_PROJECTS - pinnedProjects.length,
  );

  const handleCreate = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newTitle.trim();
    if (!trimmed) {
      return;
    }
    const parsedBpm = newTargetBpm.trim() ? Number(newTargetBpm) : undefined;
    onAddProject({
      title: trimmed,
      subtitle: newSubtitle.trim() || undefined,
      targetBpm:
        parsedBpm && Number.isFinite(parsedBpm)
          ? Math.max(40, Math.min(240, Math.round(parsedBpm)))
          : undefined,
      isPolishFocus: newPolish,
    });
    setNewTitle("");
    setNewSubtitle("");
    setNewTargetBpm("");
    setNewPolish(false);
    setShowAddForm(false);
  };

  const startEditing = (project: ActiveProject) => {
    setEditingId(project.id);
    setEditTitle(project.title);
    setEditSubtitle(project.subtitle ?? "");
    setEditTargetBpm(project.targetBpm ? String(project.targetBpm) : "");
    setEditPolish(Boolean(project.isPolishFocus));
  };

  const handleSaveEdit = (e: FormEvent, projectId: string) => {
    e.preventDefault();
    const trimmed = editTitle.trim();
    if (!trimmed) {
      return;
    }
    const parsedBpm = editTargetBpm.trim() ? Number(editTargetBpm) : undefined;
    onUpdateProject({
      id: projectId,
      title: trimmed,
      subtitle: editSubtitle.trim() || undefined,
      targetBpm:
        parsedBpm && Number.isFinite(parsedBpm)
          ? Math.max(40, Math.min(240, Math.round(parsedBpm)))
          : undefined,
      isPolishFocus: editPolish,
    });
    setEditingId(null);
  };

  return (
    <section
      aria-label="Active project rotator"
      className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 sm:p-5"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              Active Rotation
            </h2>
            <span className="rounded-md bg-zinc-800 px-1.5 py-0.5 text-[11px] font-medium text-zinc-300 tabular-nums">
              {pinnedProjects.length}/{MAX_PINNED_PROJECTS} pinned
            </span>
          </div>
          <p className="mt-0.5 text-xs text-zinc-500">
            Capped at 3 songs or riffs to keep choice friction low.
          </p>
        </div>

        <button
          id="btn-add-project-toggle"
          type="button"
          onClick={() => setShowAddForm((prev) => !prev)}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-zinc-700 hover:bg-zinc-800 touch-manipulation"
        >
          {showAddForm ? (
            <>
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Cancel
            </>
          ) : (
            <>
              <Plus className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              Add Song
            </>
          )}
        </button>
      </div>

      {/* Add project inline form */}
      {showAddForm && (
        <form
          onSubmit={handleCreate}
          className="mt-3.5 space-y-2.5 rounded-xl border border-zinc-800 bg-zinc-950 p-3.5 animate-slide-up"
        >
          <div>
            <label
              htmlFor="input-new-project-title"
              className="block text-xs text-zinc-400"
            >
              Song, riff, or drill title
            </label>
            <input
              id="input-new-project-title"
              type="text"
              required
              autoFocus
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="e.g., Neon Riff #2 or Alternate Picking Etude"
              className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-400/60 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label
                htmlFor="input-new-project-subtitle"
                className="block text-xs text-zinc-400"
              >
                Tuning / notes tag (optional)
              </label>
              <input
                id="input-new-project-subtitle"
                type="text"
                value={newSubtitle}
                onChange={(e) => setNewSubtitle(e.target.value)}
                placeholder="e.g., Drop C, 7-String Standard"
                className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-400/60 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="input-new-project-bpm"
                className="block text-xs text-zinc-400"
              >
                Target BPM
              </label>
              <input
                id="input-new-project-bpm"
                type="number"
                min={40}
                max={240}
                value={newTargetBpm}
                onChange={(e) => setNewTargetBpm(e.target.value)}
                placeholder="120"
                className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 tabular-nums focus:border-amber-400/60 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={newPolish}
                onChange={(e) => setNewPolish(e.target.checked)}
                className="h-4 w-4 rounded border-zinc-700 bg-zinc-900 accent-amber-400"
              />
              <span>In the &ldquo;90% Wall&rdquo; finishing stage</span>
            </label>

            <button
              id="btn-create-project-submit"
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-amber-300"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              {slotsRemaining > 0 ? "Pin to Rotation" : "Add to Parked"}
            </button>
          </div>
        </form>
      )}

      {/* Pinned project cards (max 3) */}
      <div className="mt-3.5 space-y-2.5">
        {pinnedProjects.map((project) => {
          const isActive = activeProjectId === project.id;
          const isEditing = editingId === project.id;

          if (isEditing) {
            return (
              <form
                key={project.id}
                onSubmit={(e) => handleSaveEdit(e, project.id)}
                className="space-y-2.5 rounded-xl border border-amber-400/40 bg-zinc-950 p-3.5"
              >
                <input
                  type="text"
                  required
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-sm text-zinc-100 focus:border-amber-400/60 focus:outline-none"
                />
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={editSubtitle}
                    onChange={(e) => setEditSubtitle(e.target.value)}
                    placeholder="Tuning / tag"
                    className="col-span-2 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-100 focus:border-amber-400/60 focus:outline-none"
                  />
                  <input
                    type="number"
                    min={40}
                    max={240}
                    value={editTargetBpm}
                    onChange={(e) => setEditTargetBpm(e.target.value)}
                    placeholder="BPM"
                    className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-100 tabular-nums focus:border-amber-400/60 focus:outline-none"
                  />
                </div>
                <div className="flex items-center justify-between">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
                    <input
                      type="checkbox"
                      checked={editPolish}
                      onChange={(e) => setEditPolish(e.target.checked)}
                      className="h-3.5 w-3.5 rounded accent-amber-400"
                    />
                    <span>90% Wall polish</span>
                  </label>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="rounded-lg px-2.5 py-1 text-xs text-zinc-400 hover:text-zinc-200"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="rounded-lg bg-amber-400 px-3 py-1 text-xs font-semibold text-zinc-950 hover:bg-amber-300"
                    >
                      Save
                    </button>
                  </div>
                </div>
              </form>
            );
          }

          return (
            <div
              key={project.id}
              className={`group rounded-xl border transition-all ${
                isActive
                  ? "border-amber-400/50 bg-amber-400/[0.07]"
                  : "border-zinc-800 bg-zinc-950/60 hover:border-zinc-700"
              }`}
            >
              <div className="flex items-start justify-between gap-2 p-3.5">
                <button
                  id={`btn-select-project-${project.id}`}
                  type="button"
                  onClick={() => onSelectProject(project.id)}
                  aria-pressed={isActive}
                  className="min-w-0 flex-1 text-left touch-manipulation focus:outline-none"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        isActive ? "bg-amber-400" : "bg-zinc-700"
                      }`}
                    />
                    <span className="truncate text-sm font-semibold text-zinc-100">
                      {project.title}
                    </span>
                    {project.subtitle && (
                      <span className="rounded-md bg-zinc-800 px-1.5 py-0.5 text-[11px] text-zinc-300">
                        {project.subtitle}
                      </span>
                    )}
                    {project.targetBpm && (
                      <span className="rounded-md bg-zinc-900 border border-zinc-800 px-1.5 py-0.5 text-[11px] text-zinc-400 tabular-nums">
                        {project.targetBpm} BPM
                      </span>
                    )}
                    {project.isPolishFocus && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-medium text-amber-300">
                        <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                        90% Wall
                      </span>
                    )}
                  </div>

                  <p className="mt-1.5 pl-3.5 text-xs leading-relaxed text-zinc-400">
                    {project.lastLogSummary ? (
                      <>
                        <span className="text-zinc-500">Resume: </span>
                        <span className="text-zinc-200">
                          {project.lastLogSummary}
                        </span>
                      </>
                    ) : (
                      <span className="italic text-zinc-500">
                        No logs yet — finish a sprint to drop a bookmark here.
                      </span>
                    )}
                  </p>
                </button>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => startEditing(project)}
                    aria-label={`Edit ${project.title}`}
                    title="Edit project"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-800 hover:text-zinc-200"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onTogglePin(project.id)}
                    aria-label={`Unpin ${project.title}`}
                    title="Move to parked backlog"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-800 hover:text-zinc-200"
                  >
                    <PinOff className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteProject(project.id)}
                    aria-label={`Delete ${project.title}`}
                    title="Delete project"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-800 hover:text-zinc-200"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {pinnedProjects.length === 0 && (
          <div className="rounded-xl border border-dashed border-zinc-800 px-4 py-5 text-center text-xs text-zinc-500">
            No songs pinned yet. Add 1–3 active songs or jam freely below.
          </div>
        )}

        {/* Free Play / No Project selector */}
        <button
          id="btn-select-freeplay-project"
          type="button"
          onClick={() => onSelectProject(null)}
          aria-pressed={activeProjectId === null}
          className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs transition-colors touch-manipulation ${
            activeProjectId === null
              ? "border-teal-400/50 bg-teal-400/10 text-teal-200"
              : "border-zinc-800/80 bg-zinc-950/40 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
          }`}
        >
          <span className="inline-flex items-center gap-2 font-medium">
            <Compass className="h-3.5 w-3.5" aria-hidden="true" />
            Free Play / Standalone Drill (No Project)
          </span>
          {activeProjectId === null && (
            <span className="rounded bg-teal-400/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-teal-300">
              Active
            </span>
          )}
        </button>
      </div>

      {/* Collapsible Parked Projects backlog */}
      {parkedProjects.length > 0 && (
        <div className="mt-3.5 border-t border-zinc-800/80 pt-3">
          <button
            id="btn-toggle-parked-projects"
            type="button"
            onClick={() => setShowParked((prev) => !prev)}
            className="flex w-full items-center justify-between text-xs text-zinc-400 hover:text-zinc-200"
          >
            <span>Parked projects ({parkedProjects.length})</span>
            {showParked ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>

          {showParked && (
            <div className="mt-2.5 space-y-2">
              {slotsRemaining === 0 && (
                <p className="text-[11px] text-zinc-500">
                  Unpin one of the 3 active slots above before pinning another
                  song.
                </p>
              )}
              {parkedProjects.map((project) => (
                <div
                  key={project.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800/70 bg-zinc-950/50 px-3 py-2"
                >
                  <button
                    type="button"
                    onClick={() => onSelectProject(project.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate text-xs font-medium text-zinc-300">
                      {project.title}
                    </p>
                    {project.lastLogSummary && (
                      <p className="truncate text-[11px] text-zinc-500">
                        {project.lastLogSummary}
                      </p>
                    )}
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={slotsRemaining === 0}
                      onClick={() => onTogglePin(project.id)}
                      title={
                        slotsRemaining > 0
                          ? "Pin to active rotation"
                          : "Unpin an active slot first (max 3)"
                      }
                      className="inline-flex h-7 items-center gap-1 rounded-lg border border-zinc-800 px-2 text-[11px] text-zinc-300 transition-colors hover:border-zinc-700 hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Pin className="h-3 w-3" aria-hidden="true" />
                      Pin
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteProject(project.id)}
                      aria-label={`Delete ${project.title}`}
                      className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
