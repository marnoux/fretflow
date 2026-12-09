import { useEffect, useMemo, useState } from "react";
import {
  Minus,
  Play,
  Plus,
  Redo2,
  Square,
  Trash2,
  Undo2,
  VolumeX,
  X,
} from "lucide-react";
import type {
  ChordQuality,
  ChordVoicing,
  CustomChordType,
  CustomProgression,
  CustomProgressionStep,
  PitchClass,
  PlayTimeSignature,
  ScaleDefinition,
} from "../../types/scalePlayer";
import {
  ANY_CHORD_QUALITIES,
  BORROWABLE_MODES,
  PLAY_TIME_SIGNATURES,
  ROOT_OPTIONS,
  TIME_SIGNATURE_SPECS,
  buildDiatonicChords,
  getScaleById,
  resolveCustomStepChord,
} from "../../utils/musicTheory";

interface CustomProgressionEditorProps {
  isOpen: boolean;
  initialProgression: CustomProgression;
  rootPc: PitchClass;
  mainScale: ScaleDefinition;
  defaultVoicing: ChordVoicing;
  bpm: number;
  isPreviewing: boolean;
  onClose: () => void;
  onOpenBeatSettings: () => void;
  onTogglePreview: (prog: CustomProgression) => void;
  onSave: (prog: CustomProgression, andPlay: boolean) => void;
}

const CHORD_TYPE_OPTIONS: readonly { id: CustomChordType; label: string }[] = [
  { id: "bass", label: "Bass" },
  { id: "power", label: "Power" },
  { id: "triad", label: "Triad" },
  { id: "seventh", label: "7th" },
];

export function CustomProgressionEditor({
  isOpen,
  initialProgression,
  rootPc,
  mainScale,
  defaultVoicing,
  bpm,
  isPreviewing,
  onClose,
  onOpenBeatSettings,
  onTogglePreview,
  onSave,
}: CustomProgressionEditorProps) {
  const [draft, setDraft] = useState<CustomProgression>(initialProgression);
  const [undoStack, setUndoStack] = useState<CustomProgression[]>([]);
  const [redoStack, setRedoStack] = useState<CustomProgression[]>([]);

  // Step picker modal state
  const [editingStepIndex, setEditingStepIndex] = useState<number | null>(null);
  const [pickerTab, setPickerTab] = useState<"in-scale" | "any">("in-scale");
  const [draftStep, setDraftStep] = useState<CustomProgressionStep | null>(null);

  useEffect(() => {
    if (isOpen) {
      setDraft(initialProgression);
      setUndoStack([]);
      setRedoStack([]);
      setEditingStepIndex(null);
      setDraftStep(null);
    }
  }, [initialProgression, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        if (editingStepIndex !== null) {
          setEditingStepIndex(null);
          setDraftStep(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [editingStepIndex, isOpen, onClose]);

  const commitDraft = (updater: (prev: CustomProgression) => CustomProgression) => {
    setDraft((prev) => {
      const next = updater(prev);
      setUndoStack((u) => [...u.slice(-24), prev]);
      setRedoStack([]);
      return next;
    });
  };

  const handleUndo = () => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const previous = prev[prev.length - 1];
      setRedoStack((r) => [...r, draft]);
      setDraft(previous);
      return prev.slice(0, -1);
    });
  };

  const handleRedo = () => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      setUndoStack((u) => [...u, draft]);
      setDraft(next);
      return prev.slice(0, -1);
    });
  };

  const timeSpec = TIME_SIGNATURE_SPECS[draft.timeSignature];
  const beatsPerBar = timeSpec.beatsPerBar;
  const totalLoopBeats = draft.loopBars * beatsPerBar;
  const usedBeats = draft.steps.reduce((acc, s) => acc + s.durationBeats, 0);

  // Borrowable mode list always includes mainScale first if not in the 7 church modes
  const modeOptions = useMemo(() => {
    const ids = BORROWABLE_MODES.includes(mainScale.id)
      ? [...BORROWABLE_MODES]
      : [mainScale.id, ...BORROWABLE_MODES];
    return ids.map((id) => getScaleById(id));
  }, [mainScale.id]);

  const pickerScale = useMemo(
    () => getScaleById(draftStep?.borrowedScaleId ?? mainScale.id),
    [draftStep?.borrowedScaleId, mainScale.id],
  );

  const pickerChords = useMemo(
    () =>
      buildDiatonicChords(
        rootPc,
        pickerScale,
        draftStep?.chordType ?? "triad",
      ),
    [draftStep?.chordType, pickerScale, rootPc],
  );

  const openStepPickerForNew = () => {
    const remaining = Math.max(1, totalLoopBeats - usedBeats);
    const defaultDuration = Math.min(beatsPerBar, remaining);
    const newStep: CustomProgressionStep = {
      id: `step_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      durationBeats: defaultDuration,
      source: "in-scale",
      borrowedScaleId: mainScale.id,
      degreeIndex: 0,
      chordType:
        defaultVoicing === "drone"
          ? "bass"
          : defaultVoicing === "seventh"
            ? "seventh"
            : "triad",
      anyRootPc: rootPc,
      anyQuality: "maj",
    };
    setPickerTab("in-scale");
    setDraftStep(newStep);
    setEditingStepIndex(draft.steps.length);
  };

  const openStepPickerForExisting = (idx: number) => {
    const existing = draft.steps[idx];
    if (!existing) return;
    setPickerTab(existing.source === "any" ? "any" : "in-scale");
    setDraftStep({
      ...existing,
      borrowedScaleId: existing.borrowedScaleId ?? mainScale.id,
      degreeIndex: existing.degreeIndex ?? 0,
      chordType: existing.chordType ?? "triad",
      anyRootPc: existing.anyRootPc ?? rootPc,
      anyQuality: existing.anyQuality ?? "maj",
    });
    setEditingStepIndex(idx);
  };

  const applyDraftStep = (stepToSave: CustomProgressionStep) => {
    if (editingStepIndex === null) return;
    commitDraft((prev) => {
      const nextSteps = [...prev.steps];
      if (editingStepIndex >= nextSteps.length) {
        nextSteps.push(stepToSave);
      } else {
        nextSteps[editingStepIndex] = stepToSave;
      }
      const nextUsed = nextSteps.reduce((acc, s) => acc + s.durationBeats, 0);
      const neededBars = Math.min(
        16,
        Math.max(prev.loopBars, Math.ceil(nextUsed / beatsPerBar)),
      );
      return {
        ...prev,
        steps: nextSteps,
        loopBars: neededBars,
        updatedAt: new Date().toISOString(),
      };
    });
    setEditingStepIndex(null);
    setDraftStep(null);
  };

  const removeEditingStep = () => {
    if (editingStepIndex === null) return;
    commitDraft((prev) => ({
      ...prev,
      steps: prev.steps.filter((_, i) => i !== editingStepIndex),
      updatedAt: new Date().toISOString(),
    }));
    setEditingStepIndex(null);
    setDraftStep(null);
  };

  const handleContinuePrevious = () => {
    if (editingStepIndex === null || editingStepIndex === 0) return;
    const prevStep = draft.steps[editingStepIndex - 1];
    if (!prevStep) return;
    const addBeats = draftStep?.durationBeats ?? beatsPerBar;
    commitDraft((prev) => {
      const nextSteps = [...prev.steps];
      nextSteps[editingStepIndex - 1] = {
        ...prevStep,
        durationBeats: prevStep.durationBeats + addBeats,
      };
      if (editingStepIndex < nextSteps.length) {
        nextSteps.splice(editingStepIndex, 1);
      }
      return {
        ...prev,
        steps: nextSteps,
        updatedAt: new Date().toISOString(),
      };
    });
    setEditingStepIndex(null);
    setDraftStep(null);
  };

  if (!isOpen) return null;

  const canSave = draft.steps.length > 0;

  const buildFinalProgression = (): CustomProgression => ({
    ...draft,
    name: draft.name.trim() || "My progression",
    updatedAt: new Date().toISOString(),
  });

  // Build per-bar visual beat slots for clear feedback
  const barGrid = Array.from({ length: draft.loopBars }, (_, barIdx) => {
    const barStartBeat = barIdx * beatsPerBar;
    return {
      barNumber: barIdx + 1,
      beats: Array.from({ length: beatsPerBar }, (_, beatOffset) => {
        const globalBeat = barStartBeat + beatOffset;
        let cursor = 0;
        for (let sIdx = 0; sIdx < draft.steps.length; sIdx += 1) {
          const step = draft.steps[sIdx];
          if (globalBeat >= cursor && globalBeat < cursor + step.durationBeats) {
            return {
              beatOffset,
              stepIndex: sIdx,
              step,
              isStart: globalBeat === cursor,
            };
          }
          cursor += step.durationBeats;
        }
        return {
          beatOffset,
          stepIndex: -1,
          step: null,
          isStart: false,
        };
      }),
    };
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Custom progression editor"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-zinc-950/85 sm:p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col rounded-t-2xl sm:rounded-2xl border border-zinc-800 bg-zinc-950 shadow-2xl animate-slide-up">
        {/* Editor Header */}
        <div className="flex items-center justify-between gap-2 border-b border-zinc-800 px-4 py-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close editor"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
            <h2 className="text-sm sm:text-base font-semibold text-zinc-100">
              Progression Editor
            </h2>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              aria-label="Undo"
              title="Undo"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 disabled:opacity-35"
            >
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              aria-label="Redo"
              title="Redo"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 hover:bg-zinc-800 disabled:opacity-35"
            >
              <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onOpenBeatSettings}
              className="inline-flex h-8 items-center rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 font-mono text-xs font-semibold text-zinc-200 hover:border-zinc-700"
            >
              {bpm} BPM
            </button>
          </div>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Name & loop settings */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="sm:col-span-6">
              <label
                htmlFor="custom-prog-name"
                className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400"
              >
                Progression name
              </label>
              <input
                id="custom-prog-name"
                type="text"
                value={draft.name}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, name: e.target.value }))
                }
                placeholder="My progression"
                className="mt-1.5 h-10 w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-600 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-3">
              <label
                htmlFor="custom-prog-sig"
                className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400"
              >
                Time signature
              </label>
              <select
                id="custom-prog-sig"
                value={draft.timeSignature}
                onChange={(e) =>
                  commitDraft((prev) => ({
                    ...prev,
                    timeSignature: e.target.value as PlayTimeSignature,
                  }))
                }
                className="mt-1.5 h-10 w-full rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 text-sm font-medium text-zinc-100 focus:border-zinc-600 focus:outline-none"
              >
                {PLAY_TIME_SIGNATURES.map((sig) => (
                  <option key={sig} value={sig}>
                    {sig}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Loop length
              </p>
              <div className="mt-1.5 flex h-10 items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900 px-1.5">
                <button
                  type="button"
                  onClick={() =>
                    commitDraft((prev) => ({
                      ...prev,
                      loopBars: Math.max(1, prev.loopBars - 1),
                    }))
                  }
                  disabled={draft.loopBars <= 1}
                  aria-label="One bar less"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-800 text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
                >
                  <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <span className="text-xs font-semibold text-zinc-100 tabular-nums">
                  {draft.loopBars} {draft.loopBars === 1 ? "bar" : "bars"}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    commitDraft((prev) => ({
                      ...prev,
                      loopBars: Math.min(16, prev.loopBars + 1),
                    }))
                  }
                  disabled={draft.loopBars >= 16}
                  aria-label="One bar more"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-800 text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          {/* Chord steps timeline grid */}
          <div>
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Chord steps ({usedBeats}/{totalLoopBeats} beats filled)
              </p>
              <button
                type="button"
                onClick={openStepPickerForNew}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add chord
              </button>
            </div>

            <div className="mt-2.5 space-y-2">
              {barGrid.map((bar) => (
                <div
                  key={bar.barNumber}
                  className="flex items-stretch gap-2 rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-2"
                >
                  <div className="flex w-10 shrink-0 flex-col items-center justify-center rounded-lg bg-zinc-900 text-[10px] font-mono text-zinc-500">
                    <span>Bar</span>
                    <span className="text-xs font-bold text-zinc-300">
                      {bar.barNumber}
                    </span>
                  </div>
                  <div
                    className="grid flex-1 gap-1.5"
                    style={{
                      gridTemplateColumns: `repeat(${Math.min(beatsPerBar, 8)}, minmax(0, 1fr))`,
                    }}
                  >
                    {bar.beats.map((cell) => {
                      if (!cell.step) {
                        return (
                          <button
                            key={cell.beatOffset}
                            type="button"
                            onClick={openStepPickerForNew}
                            className="flex min-h-12 flex-col items-center justify-center rounded-lg border border-dashed border-zinc-800 bg-zinc-950/50 text-[10px] text-zinc-600 transition-colors hover:border-zinc-600 hover:text-zinc-300"
                          >
                            <span>b{cell.beatOffset + 1}</span>
                            <span>silence</span>
                          </button>
                        );
                      }

                      const resolved = resolveCustomStepChord(
                        cell.step,
                        rootPc,
                        mainScale,
                        defaultVoicing,
                      );

                      return (
                        <button
                          key={cell.beatOffset}
                          type="button"
                          onClick={() =>
                            openStepPickerForExisting(cell.stepIndex)
                          }
                          className={`flex min-h-12 flex-col items-center justify-center rounded-lg border px-1 text-center transition-colors ${
                            cell.step.isSilence
                              ? "border-zinc-700 bg-zinc-900/90 text-zinc-400"
                              : cell.isStart
                                ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-100 hover:bg-emerald-500/25"
                                : "border-emerald-500/25 bg-emerald-500/8 text-emerald-300/70 hover:bg-emerald-500/15"
                          }`}
                        >
                          {cell.step.isSilence ? (
                            <span className="text-[10px] font-medium">
                              {cell.isStart ? "Rest" : "···"}
                            </span>
                          ) : cell.isStart ? (
                            <>
                              <span className="text-xs font-bold leading-tight">
                                {resolved?.symbol ?? "—"}
                              </span>
                              <span className="text-[10px] text-emerald-300/80">
                                {resolved?.roman}
                              </span>
                            </>
                          ) : (
                            <span className="text-[10px] opacity-60">→</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* Compact editable step pills */}
            {draft.steps.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {draft.steps.map((step, idx) => {
                  const resolved = resolveCustomStepChord(
                    step,
                    rootPc,
                    mainScale,
                    defaultVoicing,
                  );
                  return (
                    <button
                      key={step.id}
                      type="button"
                      onClick={() => openStepPickerForExisting(idx)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200 hover:border-emerald-500/40"
                    >
                      <span className="font-mono text-[10px] text-zinc-500">
                        #{idx + 1}
                      </span>
                      <span className="font-semibold">
                        {step.isSilence ? "Silence" : (resolved?.symbol ?? "—")}
                      </span>
                      <span className="text-[10px] text-zinc-400">
                        {step.durationBeats}b
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                commitDraft((prev) => ({ ...prev, steps: [] }))
              }
              disabled={draft.steps.length === 0}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 text-xs font-medium text-zinc-300 hover:border-zinc-700 hover:text-zinc-100 disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Clear
            </button>
            <button
              type="button"
              onClick={() => onTogglePreview(buildFinalProgression())}
              disabled={!canSave}
              className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors disabled:opacity-40 ${
                isPreviewing
                  ? "border-emerald-400 bg-emerald-500 text-zinc-950"
                  : "border-zinc-700 bg-zinc-800 text-zinc-100 hover:bg-zinc-700"
              }`}
            >
              {isPreviewing ? (
                <>
                  <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                  Stop preview
                </>
              ) : (
                <>
                  <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                  Preview
                </>
              )}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!canSave}
              onClick={() => onSave(buildFinalProgression(), false)}
              className="inline-flex h-9 items-center rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 text-xs font-semibold text-zinc-100 hover:bg-zinc-800 disabled:opacity-40"
            >
              Save
            </button>
            <button
              type="button"
              disabled={!canSave}
              onClick={() => onSave(buildFinalProgression(), true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-400 px-3.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-300 disabled:opacity-40"
            >
              <Play className="h-3 w-3 fill-current" aria-hidden="true" />
              Save &amp; play
            </button>
          </div>
        </div>
      </div>

      {/* Nested Chord X of Y Picker Modal */}
      {editingStepIndex !== null && draftStep && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Chord ${editingStepIndex + 1} of ${Math.max(draft.steps.length, editingStepIndex + 1)}`}
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-zinc-950/75 p-0 sm:p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setEditingStepIndex(null);
              setDraftStep(null);
            }
          }}
        >
          <div className="w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-zinc-800 bg-zinc-900 p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-100">
                Chord {editingStepIndex + 1} of{" "}
                {Math.max(draft.steps.length, editingStepIndex + 1)}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setEditingStepIndex(null);
                  setDraftStep(null);
                }}
                aria-label="Close chord picker"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {/* Tabs: In scale / Any chord */}
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-zinc-800 bg-zinc-950 p-1">
              <button
                type="button"
                onClick={() => {
                  setPickerTab("in-scale");
                  setDraftStep((s) =>
                    s ? { ...s, source: "in-scale", isSilence: false } : s,
                  );
                }}
                className={`min-h-8 rounded-lg text-xs font-semibold ${
                  pickerTab === "in-scale"
                    ? "bg-zinc-800 text-zinc-100"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                In scale
              </button>
              <button
                type="button"
                onClick={() => {
                  setPickerTab("any");
                  setDraftStep((s) =>
                    s ? { ...s, source: "any", isSilence: false } : s,
                  );
                }}
                className={`min-h-8 rounded-lg text-xs font-semibold ${
                  pickerTab === "any"
                    ? "bg-zinc-800 text-zinc-100"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                Any chord
              </button>
            </div>

            {pickerTab === "in-scale" ? (
              <div className="space-y-3">
                {/* Modal borrowing selector */}
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="borrow-mode-select"
                    className="text-xs font-medium text-zinc-400"
                  >
                    Scale / borrow mode
                  </label>
                  <select
                    id="borrow-mode-select"
                    value={draftStep.borrowedScaleId ?? mainScale.id}
                    onChange={(e) =>
                      setDraftStep((s) =>
                        s
                          ? {
                              ...s,
                              borrowedScaleId: e.target.value,
                              isSilence: false,
                            }
                          : s,
                      )
                    }
                    className="h-8 rounded-lg border border-zinc-800 bg-zinc-950 px-2 text-xs text-zinc-200"
                  >
                    {modeOptions.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* 7 Chord pads */}
                <div className="grid grid-cols-4 gap-1.5">
                  {pickerChords.map((c) => {
                    const selected =
                      !draftStep.isSilence &&
                      draftStep.source === "in-scale" &&
                      draftStep.degreeIndex === c.degreeIndex;
                    return (
                      <button
                        key={c.degreeIndex}
                        type="button"
                        onClick={() =>
                          setDraftStep((s) =>
                            s
                              ? {
                                  ...s,
                                  source: "in-scale",
                                  degreeIndex: c.degreeIndex,
                                  isSilence: false,
                                }
                              : s,
                          )
                        }
                        className={`flex flex-col items-center rounded-xl border py-2 px-1 transition-colors ${
                          selected
                            ? "border-emerald-400/70 bg-emerald-400/15 text-emerald-200"
                            : "border-zinc-800 bg-zinc-950 text-zinc-200 hover:border-zinc-700"
                        }`}
                      >
                        <span className="text-[10px] text-zinc-400">
                          {c.roman}
                        </span>
                        <span className="text-sm font-bold">{c.symbol}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Type: Bass / Power / Triad / 7th */}
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Type
                  </p>
                  <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                    {CHORD_TYPE_OPTIONS.map((opt) => {
                      const active = (draftStep.chordType ?? "triad") === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            setDraftStep((s) =>
                              s ? { ...s, chordType: opt.id } : s,
                            )
                          }
                          className={`min-h-8 rounded-lg border text-xs font-medium ${
                            active
                              ? "border-emerald-400/60 bg-emerald-400/15 text-emerald-200"
                              : "border-zinc-800 bg-zinc-950 text-zinc-300"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Root
                  </p>
                  <div className="mt-1.5 grid grid-cols-6 gap-1">
                    {ROOT_OPTIONS.map((opt) => {
                      const active =
                        !draftStep.isSilence &&
                        (draftStep.anyRootPc ?? rootPc) === opt.pc;
                      return (
                        <button
                          key={opt.pc}
                          type="button"
                          onClick={() =>
                            setDraftStep((s) =>
                              s
                                ? {
                                    ...s,
                                    source: "any",
                                    anyRootPc: opt.pc,
                                    isSilence: false,
                                  }
                                : s,
                            )
                          }
                          className={`min-h-8 rounded-lg border text-xs font-semibold ${
                            active
                              ? "border-emerald-400/60 bg-emerald-400/15 text-emerald-200"
                              : "border-zinc-800 bg-zinc-950 text-zinc-300"
                          }`}
                        >
                          {opt.shortLabel}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Quality
                  </p>
                  <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                    {ANY_CHORD_QUALITIES.map((q) => {
                      const active =
                        !draftStep.isSilence &&
                        (draftStep.anyQuality ?? "maj") === q.quality;
                      return (
                        <button
                          key={q.quality}
                          type="button"
                          onClick={() =>
                            setDraftStep((s) =>
                              s
                                ? {
                                    ...s,
                                    source: "any",
                                    anyQuality: q.quality as ChordQuality,
                                    isSilence: false,
                                  }
                                : s,
                            )
                          }
                          className={`min-h-8 rounded-lg border px-2 text-xs font-medium ${
                            active
                              ? "border-emerald-400/60 bg-emerald-400/15 text-emerald-200"
                              : "border-zinc-800 bg-zinc-950 text-zinc-300"
                          }`}
                        >
                          {q.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Duration controls */}
            <div>
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Duration
                </p>
                <span className="font-mono text-xs text-zinc-300 tabular-nums">
                  {draftStep.durationBeats}{" "}
                  {draftStep.durationBeats === 1 ? "beat" : "beats"}
                </span>
              </div>
              <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                {[
                  { label: "1 beat", beats: 1 },
                  { label: "2 beats", beats: 2 },
                  { label: "1 bar", beats: beatsPerBar },
                  { label: "2 bars", beats: beatsPerBar * 2 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() =>
                      setDraftStep((s) =>
                        s ? { ...s, durationBeats: preset.beats } : s,
                      )
                    }
                    className={`min-h-8 rounded-lg border text-xs font-medium ${
                      draftStep.durationBeats === preset.beats
                        ? "border-emerald-400/60 bg-emerald-400/15 text-emerald-200"
                        : "border-zinc-800 bg-zinc-950 text-zinc-300"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <div className="mt-2 flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950 px-2 py-1">
                <button
                  type="button"
                  onClick={() =>
                    setDraftStep((s) =>
                      s
                        ? {
                            ...s,
                            durationBeats: Math.max(1, s.durationBeats - 1),
                          }
                        : s,
                    )
                  }
                  aria-label="Decrease duration"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-900 text-zinc-300"
                >
                  <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <span className="text-xs text-zinc-300">Custom beats</span>
                <button
                  type="button"
                  onClick={() =>
                    setDraftStep((s) =>
                      s
                        ? {
                            ...s,
                            durationBeats: Math.min(32, s.durationBeats + 1),
                          }
                        : s,
                    )
                  }
                  aria-label="Increase duration"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-900 text-zinc-300"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Extra step actions */}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {editingStepIndex > 0 && (
                <button
                  type="button"
                  onClick={handleContinuePrevious}
                  className="inline-flex h-8 items-center rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 text-[11px] font-medium text-zinc-300 hover:border-zinc-700"
                >
                  Continue previous chord
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  applyDraftStep({
                    ...draftStep,
                    isSilence: true,
                  })
                }
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 text-[11px] font-medium text-zinc-300 hover:border-zinc-700"
              >
                <VolumeX className="h-3 w-3" aria-hidden="true" />
                Replace with silence
              </button>
              {editingStepIndex < draft.steps.length && (
                <button
                  type="button"
                  onClick={removeEditingStep}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 text-[11px] font-medium text-rose-300 hover:bg-rose-500/20"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                  Remove this chord
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => applyDraftStep(draftStep)}
              className="w-full rounded-xl bg-emerald-400 py-2.5 text-xs font-semibold text-zinc-950 hover:bg-emerald-300"
            >
              Apply chord
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
