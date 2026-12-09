import { useEffect, useRef, useState } from "react";
import {
  Check,
  Download,
  Mic,
  Pause,
  Pencil,
  Play,
  Square,
  Trash2,
  X,
} from "lucide-react";
import type { ActiveProject, RiffClipMetadata } from "../../types/practice";
import { formatClock } from "../../hooks/useVisualTimer";
import { ensurePlaybackAudioSession } from "../../utils/iosAudioSession";

interface RiffCaptureBarProps {
  clips: RiffClipMetadata[];
  projects: ActiveProject[];
  activeProject: ActiveProject | null;
  isSupported: boolean;
  isRecording: boolean;
  recordingSeconds: number;
  error: string | null;
  storageMode: "indexeddb" | "session";
  clipUrls: Record<string, string>;
  sessionOnlyIds: Record<string, boolean>;
  onToggleRecord: () => void;
  onClearError: () => void;
  onDownloadClip: (clip: RiffClipMetadata) => void;
  onDeleteClip: (clipId: string) => void;
  onRenameClip: (clipId: string, label: string) => void;
}

interface InlineClipPlayerProps {
  clip: RiffClipMetadata;
  url?: string;
  projectTitle: string;
  isSessionOnly: boolean;
  onDownload: () => void;
  onDelete: () => void;
  onRename: (label: string) => void;
}

function InlineClipPlayer({
  clip,
  url,
  projectTitle,
  isSessionOnly,
  onDownload,
  onDelete,
  onRename,
}: InlineClipPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(clip.durationSeconds);
  const [editing, setEditing] = useState(false);
  const [draftLabel, setDraftLabel] = useState(clip.label);

  useEffect(() => {
    setDraftLabel(clip.label);
  }, [clip.label]);

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el || !url) {
      return;
    }
    if (playing) {
      el.pause();
    } else {
      ensurePlaybackAudioSession({ fromUserGesture: true });
      void el.play().catch(() => {
        setPlaying(false);
      });
    }
  };

  const progressPct =
    duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div className="rounded-xl border border-zinc-800/90 bg-zinc-950/70 p-3">
      {url && (
        <audio
          ref={audioRef}
          src={url}
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            setCurrentTime(0);
          }}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) {
              setDuration(d);
            }
          }}
        />
      )}

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          disabled={!url}
          onClick={togglePlay}
          aria-label={playing ? `Pause ${clip.label}` : `Play ${clip.label}`}
          className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors touch-manipulation ${
            url
              ? playing
                ? "bg-amber-400 text-zinc-950"
                : "bg-zinc-800 text-zinc-100 hover:bg-zinc-700"
              : "bg-zinc-900 text-zinc-600 cursor-not-allowed"
          }`}
        >
          {playing ? (
            <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
          ) : (
            <Play className="h-4 w-4 fill-current" aria-hidden="true" />
          )}
        </button>

        <div className="min-w-0 flex-1">
          {editing ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (draftLabel.trim()) {
                  onRename(draftLabel.trim());
                }
                setEditing(false);
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                autoFocus
                value={draftLabel}
                onChange={(e) => setDraftLabel(e.target.value)}
                className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-zinc-100 focus:border-amber-400/60 focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Save clip label"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-amber-400 text-zinc-950"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setDraftLabel(clip.label);
                  setEditing(false);
                }}
                aria-label="Cancel rename"
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </form>
          ) : (
            <div className="flex items-center gap-1.5">
              <p className="truncate text-xs font-medium text-zinc-100">
                {clip.label}
              </p>
              <button
                type="button"
                onClick={() => setEditing(true)}
                aria-label={`Rename ${clip.label}`}
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-zinc-500 hover:bg-zinc-800 hover:text-zinc-200"
              >
                <Pencil className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Scrub bar + metadata */}
          <div className="mt-1.5 flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full rounded-full bg-teal-400 transition-[width] duration-150"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <span className="shrink-0 font-mono text-[11px] text-zinc-400 tabular-nums">
              {playing
                ? formatClock(currentTime)
                : formatClock(clip.durationSeconds)}
            </span>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-500">
            <span>{projectTitle}</span>
            {isSessionOnly && (
              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-300">
                Session only — download to keep
              </span>
            )}
            {!url && (
              <span className="text-zinc-500 italic">
                {clip.remoteAudioFile
                  ? "Loading synced audio…"
                  : "Audio stored on original device"}
              </span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            disabled={!url}
            onClick={onDownload}
            aria-label={`Download ${clip.label}`}
            title="Download riff clip"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            aria-label={`Delete ${clip.label}`}
            title="Delete riff clip"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-800 hover:text-zinc-200"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function RiffCaptureBar({
  clips,
  projects,
  activeProject,
  isSupported,
  isRecording,
  recordingSeconds,
  error,
  storageMode,
  clipUrls,
  sessionOnlyIds,
  onToggleRecord,
  onClearError,
  onDownloadClip,
  onDeleteClip,
  onRenameClip,
}: RiffCaptureBarProps) {
  const projectMap = new Map(projects.map((p) => [p.id, p.title]));

  return (
    <section
      aria-label="Instant riff voice memo capture"
      className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 sm:p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xs font-medium uppercase tracking-wider text-zinc-400">
            Riff Capture
          </h2>
          <p className="mt-0.5 truncate text-xs text-zinc-500">
            Saves to{" "}
            <span className="text-zinc-300">
              {activeProject ? activeProject.title : "Unassigned"}
            </span>
            {storageMode === "session"
              ? " · cloud sync (session cache)"
              : " · synced to PocketBase"}
          </p>
        </div>

        <button
          id="btn-riff-record-toggle"
          type="button"
          disabled={!isSupported && !isRecording}
          onClick={onToggleRecord}
          className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition-all active:scale-[0.98] touch-manipulation focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 disabled:cursor-not-allowed disabled:opacity-45 ${
            isRecording
              ? "border border-amber-400/60 bg-amber-400/20 text-amber-200"
              : "bg-zinc-100 text-zinc-950 hover:bg-white"
          }`}
        >
          {isRecording ? (
            <>
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400 animate-calm-pulse" />
              <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              <span className="font-mono tabular-nums">
                Stop · {formatClock(recordingSeconds)}
              </span>
            </>
          ) : (
            <>
              <Mic className="h-4 w-4" aria-hidden="true" />
              <span>Record Riff</span>
              <kbd className="hidden lg:inline-flex items-center rounded bg-zinc-950/15 px-1.5 py-0.5 font-mono text-[10px]">
                R
              </kbd>
            </>
          )}
        </button>
      </div>

      {error && (
        <div className="mt-3 flex items-start justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          <span>{error}</span>
          <button
            type="button"
            onClick={onClearError}
            aria-label="Dismiss recording message"
            className="text-amber-300 hover:text-amber-100"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Recorded clips list */}
      <div className="mt-3.5 space-y-2">
        {clips.length === 0 ? (
          <p className="rounded-xl border border-dashed border-zinc-800 px-3 py-4 text-center text-xs text-zinc-500">
            One tap to catch a fleeting riff before it vanishes from working
            memory.
          </p>
        ) : (
          clips.map((clip) => (
            <InlineClipPlayer
              key={clip.id}
              clip={clip}
              url={clipUrls[clip.id]}
              projectTitle={
                clip.projectId
                  ? (projectMap.get(clip.projectId) ?? "Unassigned")
                  : "Unassigned"
              }
              isSessionOnly={Boolean(sessionOnlyIds[clip.id])}
              onDownload={() => onDownloadClip(clip)}
              onDelete={() => onDeleteClip(clip.id)}
              onRename={(nextLabel) => onRenameClip(clip.id, nextLabel)}
            />
          ))
        )}
      </div>
    </section>
  );
}
