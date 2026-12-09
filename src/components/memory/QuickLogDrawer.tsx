import { useEffect, useRef, useState, type FormEvent } from "react";
import { BookMarked, Check, Trash2, X } from "lucide-react";
import {
  PRACTICE_BUCKETS,
  type ActiveProject,
  type PracticeBucket,
  type PracticeLogEntry,
} from "../../types/practice";

interface QuickLogDrawerProps {
  isOpen: boolean;
  activeProject: ActiveProject | null;
  projects: ActiveProject[];
  activeBucket: PracticeBucket;
  prefillCleanBpm: number | null;
  prefillDurationSeconds: number;
  prefillSectionHint?: string;
  lastResumeLine: string | null;
  logs: PracticeLogEntry[];
  onClose: () => void;
  onSaveLog: (entry: {
    projectId: string | null;
    bucket: PracticeBucket;
    section: string;
    cleanBpm: number | null;
    durationSeconds: number;
    note?: string;
  }) => void;
  onDeleteLog: (logId: string) => void;
}

function formatRelativeTimestamp(iso: string): string {
  try {
    const date = new Date(iso);
    return date.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export function QuickLogDrawer({
  isOpen,
  activeProject,
  projects,
  activeBucket,
  prefillCleanBpm,
  prefillDurationSeconds,
  prefillSectionHint,
  lastResumeLine,
  logs,
  onClose,
  onSaveLog,
  onDeleteLog,
}: QuickLogDrawerProps) {
  const [section, setSection] = useState("");
  const [cleanBpmInput, setCleanBpmInput] = useState("");
  const [note, setNote] = useState("");
  const [savedToast, setSavedToast] = useState(false);

  const sectionInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    setSection(prefillSectionHint ?? "");
    setCleanBpmInput(prefillCleanBpm !== null ? String(prefillCleanBpm) : "");
    setNote("");
    setSavedToast(false);

    const timer = window.setTimeout(() => {
      sectionInputRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, [isOpen, prefillCleanBpm, prefillSectionHint]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsedBpm = cleanBpmInput.trim() ? Number(cleanBpmInput) : null;
    const validBpm =
      parsedBpm !== null && Number.isFinite(parsedBpm)
        ? Math.max(40, Math.min(240, Math.round(parsedBpm)))
        : null;

    onSaveLog({
      projectId: activeProject?.id ?? null,
      bucket: activeBucket,
      section: section.trim() || "Practice sprint",
      cleanBpm: validBpm,
      durationSeconds: prefillDurationSeconds,
      note: note.trim() || undefined,
    });

    setSavedToast(true);
    window.setTimeout(() => {
      onClose();
    }, 350);
  };

  const projectNameMap = new Map(projects.map((p) => [p.id, p.title]));
  const bucketLabel =
    PRACTICE_BUCKETS.find((b) => b.id === activeBucket)?.shortLabel ??
    activeBucket;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-log-drawer-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/80 backdrop-blur-sm sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-2xl rounded-t-2xl sm:rounded-2xl border border-zinc-800 bg-zinc-900 p-4 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl max-h-[88dvh] overflow-y-auto animate-slide-up">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <BookMarked
                className="h-4 w-4 text-amber-400 shrink-0"
                aria-hidden="true"
              />
              <h2
                id="quick-log-drawer-title"
                className="text-base font-semibold text-zinc-100"
              >
                Quick Log Bookmark
              </h2>
              <span className="rounded-md bg-zinc-800 px-2 py-0.5 text-xs text-zinc-300">
                {activeProject ? activeProject.title : "Free Play"}
              </span>
              <span className="rounded-md bg-teal-400/10 px-2 py-0.5 text-xs text-teal-300">
                {bucketLabel}
              </span>
            </div>

            {lastResumeLine && (
              <p className="mt-1.5 text-xs text-zinc-400">
                <span className="text-zinc-500">Previous bookmark: </span>
                <span className="text-zinc-200">{lastResumeLine}</span>
              </p>
            )}
          </div>

          <button
            id="btn-close-quick-log"
            type="button"
            onClick={onClose}
            aria-label="Close quick log drawer"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Single-row quick log form (saves on Enter) */}
        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
            <div className="sm:col-span-5">
              <label
                htmlFor="input-log-section"
                className="block text-xs text-zinc-400"
              >
                Section / drill
              </label>
              <input
                ref={sectionInputRef}
                id="input-log-section"
                type="text"
                value={section}
                onChange={(e) => setSection(e.target.value)}
                placeholder="e.g., Verse riff bars 1–8"
                className="mt-1 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-400/60 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="input-log-bpm"
                className="block text-xs text-zinc-400"
              >
                Clean BPM
              </label>
              <input
                id="input-log-bpm"
                type="number"
                min={40}
                max={240}
                value={cleanBpmInput}
                onChange={(e) => setCleanBpmInput(e.target.value)}
                placeholder="110"
                className="mt-1 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 tabular-nums focus:border-amber-400/60 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-5">
              <label
                htmlFor="input-log-note"
                className="block text-xs text-zinc-400"
              >
                Cue for next time (optional)
              </label>
              <input
                id="input-log-note"
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g., Relax wrist on bar 4"
                className="mt-1 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-amber-400/60 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-zinc-500">
              Press{" "}
              <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[11px] text-zinc-300">
                Enter
              </kbd>{" "}
              to save &amp; drop a bookmark for next time.
            </span>

            <button
              id="btn-save-quick-log"
              type="submit"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-amber-400 px-4 py-2 text-sm font-semibold text-zinc-950 transition-colors hover:bg-amber-300 touch-manipulation"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              {savedToast ? "Saved!" : "Save Log"}
            </button>
          </div>
        </form>

        {/* Recent working-memory logs */}
        <div className="mt-6 border-t border-zinc-800 pt-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-medium uppercase tracking-wider text-zinc-400">
              Recent Bookmarks ({logs.length})
            </h3>
            <span className="text-[11px] text-zinc-500">
              Externalized memory — no streaks
            </span>
          </div>

          {logs.length === 0 ? (
            <p className="mt-3 text-xs text-zinc-500">
              Your saved sprint notes will show up here for effortless
              next-session pickup.
            </p>
          ) : (
            <ul className="mt-2.5 max-h-56 space-y-2 overflow-y-auto pr-1">
              {logs.slice(0, 15).map((entry) => {
                const projectName = entry.projectId
                  ? (projectNameMap.get(entry.projectId) ?? "Project")
                  : "Free Play";
                return (
                  <li
                    key={entry.id}
                    className="flex items-start justify-between gap-3 rounded-xl border border-zinc-800/80 bg-zinc-950/60 px-3 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="font-medium text-zinc-100">
                          {entry.section}
                        </span>
                        {entry.cleanBpm !== null && (
                          <span className="rounded bg-teal-400/15 px-1.5 py-0.5 font-mono text-[11px] font-medium text-teal-300 tabular-nums">
                            {entry.cleanBpm} BPM
                          </span>
                        )}
                        <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[11px] text-zinc-400">
                          {projectName}
                        </span>
                      </div>
                      {entry.note && (
                        <p className="mt-1 text-xs text-zinc-400">
                          {entry.note}
                        </p>
                      )}
                      <p className="mt-1 text-[11px] text-zinc-500">
                        {formatRelativeTimestamp(entry.createdAt)}
                        {entry.durationSeconds > 0 &&
                          ` · ${Math.max(1, Math.round(entry.durationSeconds / 60))}m`}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onDeleteLog(entry.id)}
                      aria-label={`Delete log ${entry.section}`}
                      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-800 hover:text-zinc-200"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
