import { useEffect, useRef, useState } from "react";
import {
  BookmarkPlus,
  Check,
  Delete,
  Download,
  Hash,
  Mic,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  Square,
  Trash2,
  X,
} from "lucide-react";
import type {
  ActiveProject,
  RiffClipMetadata,
  RiffScratchpadNote,
} from "../../types/practice";
import { formatClock } from "../../hooks/useVisualTimer";
import { ensurePlaybackAudioSession } from "../../utils/iosAudioSession";
import {
  SCRATCHPAD_FRET_TOKENS,
  SCRATCHPAD_TECHNIQUE_TOKENS,
  auditionScratchpadTokens,
} from "../../utils/riffScratchpad";
import { usePractice } from "../../context/PracticeContext";

interface RiffCaptureBarProps {
  clips: RiffClipMetadata[];
  scratchpads: RiffScratchpadNote[];
  projects: ActiveProject[];
  activeProject: ActiveProject | null;
  masterVolume: number;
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
  onSaveScratchpad: (note: RiffScratchpadNote) => void;
  onDeleteScratchpad: (noteId: string) => void;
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
  const { trackFeatureUse } = usePractice();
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
      trackFeatureUse("practice.riff_recorder");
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

const SCRATCHPAD_BPM_PRESETS = [100, 120, 140, 160] as const;

export function RiffCaptureBar({
  clips,
  scratchpads,
  projects,
  activeProject,
  masterVolume,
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
  onSaveScratchpad,
  onDeleteScratchpad,
}: RiffCaptureBarProps) {
  const { trackFeatureUse } = usePractice();
  const projectMap = new Map(projects.map((p) => [p.id, p.title]));
  const [activeTab, setActiveTab] = useState<"voice" | "scratchpad">("voice");

  // Quick Riff Scratchpad draft state
  const [draftTokens, setDraftTokens] = useState<string[]>([
    "0",
    "Chug",
    "0",
    "6",
    "0",
    "1",
    "|",
    "0",
    "8",
    "7",
    "Bend",
  ]);
  const [draftTitle, setDraftTitle] = useState<string>("");
  const [draftBpm, setDraftBpm] = useState<number>(120);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [activeTokenIdx, setActiveTokenIdx] = useState<number | null>(null);
  const stopAuditionRef = useRef<(() => void) | null>(null);

  const stopAudition = () => {
    if (stopAuditionRef.current) {
      stopAuditionRef.current();
      stopAuditionRef.current = null;
    }
    setPlayingId(null);
    setActiveTokenIdx(null);
  };

  useEffect(() => {
    return () => {
      if (stopAuditionRef.current) {
        stopAuditionRef.current();
      }
    };
  }, []);

  const handleToggleAudition = (
    id: string,
    tokens: readonly string[],
    bpm: number,
  ) => {
    if (playingId === id) {
      stopAudition();
      return;
    }
    trackFeatureUse("practice.riff_scratchpad");
    stopAudition();
    setPlayingId(id);
    stopAuditionRef.current = auditionScratchpadTokens({
      tokens,
      bpm,
      masterVolume,
      onHighlightToken: (idx) => {
        if (id === "draft") {
          setActiveTokenIdx(idx);
        }
      },
      onFinished: () => {
        stopAuditionRef.current = null;
        setPlayingId(null);
        setActiveTokenIdx(null);
      },
    });
  };

  const handleAppendToken = (token: string) => {
    trackFeatureUse("practice.riff_scratchpad");
    setDraftTokens((prev) => (prev.length >= 48 ? prev : [...prev, token]));
  };

  const handleSaveDraft = () => {
    if (draftTokens.length === 0) return;
    trackFeatureUse("practice.riff_scratchpad");
    const now = new Date();
    const fallbackTitle = activeProject
      ? `${activeProject.title} Riff`
      : `Drop A Idea ${now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
    const note: RiffScratchpadNote = {
      id: `pad_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      title: draftTitle.trim() || fallbackTitle,
      tokens: [...draftTokens],
      bpm: draftBpm,
      projectId: activeProject?.id ?? null,
      linkedClipId: clips[0]?.id ?? null,
      createdAt: now.toISOString(),
    };
    onSaveScratchpad(note);
    setDraftTitle("");
  };

  return (
    <section
      aria-label="Instant riff voice memo and quick fret scratchpad"
      className="rounded-2xl border border-zinc-800 bg-zinc-900 p-4 sm:p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xs font-medium uppercase tracking-wider text-zinc-400">
            Riff Capture &amp; Scratchpad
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

      {/* Mode Switcher: Voice Memos | Quick Fret Scratchpad */}
      <div className="mt-3 flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-950/80 p-1">
        <button
          id="btn-riff-tab-voice"
          type="button"
          aria-pressed={activeTab === "voice"}
          onClick={() => {
            setActiveTab("voice");
            trackFeatureUse("practice.riff_recorder");
          }}
          className={`flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors touch-manipulation ${
            activeTab === "voice"
              ? "bg-zinc-800 text-zinc-100 shadow-sm"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <Mic className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Voice Clips</span>
          <span className="rounded bg-zinc-950/80 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
            {clips.length}
          </span>
        </button>
        <button
          id="btn-riff-tab-scratchpad"
          type="button"
          aria-pressed={activeTab === "scratchpad"}
          onClick={() => {
            setActiveTab("scratchpad");
            trackFeatureUse("practice.riff_scratchpad");
          }}
          className={`flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors touch-manipulation ${
            activeTab === "scratchpad"
              ? "bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/40"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          <Hash className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Fret Scratchpad</span>
          <span className="rounded bg-zinc-950/80 px-1.5 py-0.5 font-mono text-[10px] text-amber-300/90">
            {scratchpads.length}
          </span>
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

      {activeTab === "voice" ? (
        /* Recorded clips list */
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
      ) : (
        /* Quick Riff Scratchpad (Thumb-Tap Fret & Technique Logger + Synth Audition) */
        <div className="mt-3.5 space-y-3">
          {/* Live Token Tape Display */}
          <div className="min-h-[54px] rounded-xl border border-zinc-800 bg-zinc-950/90 p-2.5 flex flex-wrap items-center gap-1.5">
            {draftTokens.length === 0 ? (
              <span className="text-xs text-zinc-500">
                Tap Drop A frets &amp; techniques below to sketch a riff idea…
              </span>
            ) : (
              draftTokens.map((tok, idx) => {
                const isPlayingTok =
                  playingId === "draft" && activeTokenIdx === idx;
                const isBar = tok === "|";
                const isTech = (
                  SCRATCHPAD_TECHNIQUE_TOKENS as readonly string[]
                ).includes(tok);
                return (
                  <span
                    key={`${tok}-${idx}`}
                    className={`inline-flex items-center rounded-md px-1.5 py-0.5 font-mono text-xs font-bold transition-all ${
                      isPlayingTok
                        ? "bg-amber-400 text-zinc-950 scale-110 shadow"
                        : isBar
                          ? "text-zinc-500 px-0.5"
                          : isTech
                            ? "border border-rose-400/40 bg-rose-500/15 text-rose-200"
                            : tok === "0"
                              ? "border border-amber-400/40 bg-amber-500/15 text-amber-200"
                              : "border border-cyan-400/40 bg-cyan-500/15 text-cyan-100"
                    }`}
                  >
                    {tok}
                  </span>
                );
              })
            )}
          </div>

          {/* Row 1: Core Drop A Fret Buttons */}
          <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-10">
            {SCRATCHPAD_FRET_TOKENS.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => handleAppendToken(f)}
                className={`h-9 rounded-lg border font-mono text-xs font-bold transition-colors active:scale-95 touch-manipulation ${
                  f === "0"
                    ? "border-amber-400/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                    : "border-zinc-800 bg-zinc-950 text-zinc-100 hover:border-cyan-400/50 hover:text-cyan-200"
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          {/* Row 2: Technique Tokens + Backspace / Clear */}
          <div className="flex flex-wrap items-center gap-1.5">
            {SCRATCHPAD_TECHNIQUE_TOKENS.map((tech) => (
              <button
                key={tech}
                type="button"
                onClick={() => handleAppendToken(tech)}
                className="h-8 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 text-[11px] font-semibold text-zinc-200 hover:border-rose-400/50 hover:text-rose-200 active:scale-95 touch-manipulation"
              >
                {tech}
              </button>
            ))}

            <button
              type="button"
              disabled={draftTokens.length === 0}
              onClick={() => setDraftTokens((prev) => prev.slice(0, -1))}
              aria-label="Backspace last token"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 text-[11px] font-semibold text-zinc-300 hover:text-white disabled:opacity-40 touch-manipulation"
            >
              <Delete className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              disabled={draftTokens.length === 0}
              onClick={() => {
                stopAudition();
                setDraftTokens([]);
              }}
              aria-label="Clear scratchpad draft"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2 text-[11px] text-zinc-400 hover:text-zinc-200 disabled:opacity-40 touch-manipulation"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          {/* Title + Tempo + Play & Save Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              placeholder="Idea label (optional, e.g. Train Breakdown)"
              className="h-9 min-w-[160px] flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-amber-400/60 focus:outline-none"
            />

            <div className="inline-flex items-center rounded-xl border border-zinc-800 bg-zinc-950 p-0.5">
              {SCRATCHPAD_BPM_PRESETS.map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setDraftBpm(b)}
                  className={`h-7 rounded-lg px-2 font-mono text-[10px] font-bold ${
                    draftBpm === b
                      ? "bg-zinc-800 text-amber-300"
                      : "text-zinc-500 hover:text-zinc-200"
                  }`}
                >
                  {b}
                </button>
              ))}
            </div>

            <button
              id="btn-scratchpad-audition"
              type="button"
              disabled={draftTokens.length === 0}
              onClick={() =>
                handleToggleAudition("draft", draftTokens, draftBpm)
              }
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-bold transition-colors disabled:opacity-40 touch-manipulation ${
                playingId === "draft"
                  ? "bg-amber-400 text-zinc-950"
                  : "border border-amber-400/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
              }`}
            >
              {playingId === "draft" ? (
                <Pause className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              ) : (
                <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
              )}
              <span>{playingId === "draft" ? "Stop" : "Play"}</span>
            </button>

            <button
              id="btn-scratchpad-save"
              type="button"
              disabled={draftTokens.length === 0}
              onClick={handleSaveDraft}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-400 px-3 text-xs font-bold text-zinc-950 hover:bg-emerald-300 disabled:opacity-40 touch-manipulation"
            >
              <BookmarkPlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Save</span>
            </button>
          </div>

          {/* Saved Scratchpad Ideas */}
          {scratchpads.length > 0 && (
            <div className="space-y-2 border-t border-zinc-800/80 pt-3">
              {scratchpads.map((item) => {
                const isItemPlaying = playingId === item.id;
                const projName = item.projectId
                  ? (projectMap.get(item.projectId) ?? "Unassigned")
                  : "Unassigned";
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-zinc-800/90 bg-zinc-950/75 p-2.5 flex items-center gap-2.5"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        handleToggleAudition(item.id, item.tokens, item.bpm)
                      }
                      aria-label={
                        isItemPlaying
                          ? `Stop ${item.title}`
                          : `Play ${item.title}`
                      }
                      className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors touch-manipulation ${
                        isItemPlaying
                          ? "bg-amber-400 text-zinc-950"
                          : "bg-zinc-800 text-zinc-100 hover:bg-zinc-700"
                      }`}
                    >
                      {isItemPlaying ? (
                        <Pause
                          className="h-3.5 w-3.5 fill-current"
                          aria-hidden="true"
                        />
                      ) : (
                        <Play
                          className="h-3.5 w-3.5 fill-current"
                          aria-hidden="true"
                        />
                      )}
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-xs font-semibold text-zinc-100">
                          {item.title}
                        </p>
                        <span className="font-mono text-[10px] text-zinc-500 shrink-0">
                          {item.bpm} BPM · {projName}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-amber-200/90">
                        {item.tokens.join(" ")}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setDraftTokens([...item.tokens]);
                          setDraftTitle(item.title);
                          setDraftBpm(item.bpm);
                        }}
                        title="Load back into scratchpad keypad"
                        aria-label={`Load ${item.title} into editor`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (playingId === item.id) stopAudition();
                          onDeleteScratchpad(item.id);
                        }}
                        title="Delete riff scratchpad"
                        aria-label={`Delete ${item.title}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-800 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
