import {
  CheckCircle2,
  Play,
  SkipForward,
  Square,
  Timer,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  MICRO_SPRINT_CIRCUITS,
  getCircuitById,
  getCircuitTotalMinutes,
  type MicroSprintBlock,
} from "../../utils/microSprints";

interface MicroSprintCircuitCardProps {
  selectedCircuitId: string;
  isCircuitActive: boolean;
  activeBlockIndex: number;
  voiceCuesEnabled: boolean;
  onSelectCircuit: (circuitId: string) => void;
  onStartCircuit: (circuitId: string) => void;
  onSkipBlock: () => void;
  onStopCircuit: () => void;
  onToggleVoiceCues: () => void;
  onLoadBlockTempo?: (block: MicroSprintBlock) => void;
}

export function MicroSprintCircuitCard({
  selectedCircuitId,
  isCircuitActive,
  activeBlockIndex,
  voiceCuesEnabled,
  onSelectCircuit,
  onStartCircuit,
  onSkipBlock,
  onStopCircuit,
  onToggleVoiceCues,
}: MicroSprintCircuitCardProps) {
  const circuit = getCircuitById(selectedCircuitId);
  const totalMinutes = getCircuitTotalMinutes(circuit);
  const currentBlock = circuit.blocks[activeBlockIndex] ?? circuit.blocks[0];
  const nextBlock = circuit.blocks[activeBlockIndex + 1] ?? null;

  return (
    <section
      aria-label="2-Minute Micro-Sprint Auto-Rotator"
      className={`rounded-2xl border p-4 transition-colors ${
        isCircuitActive
          ? "border-teal-400/60 bg-teal-500/[0.06]"
          : "border-zinc-800 bg-zinc-900"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-teal-400/15 text-teal-300">
            <Timer className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
              2-Min Micro-Sprint Circuit
            </h2>
            <p className="text-[11px] text-zinc-400">
              Auto-rotates blocks with a chime before boredom hits
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleVoiceCues}
          aria-pressed={voiceCuesEnabled}
          title={
            voiceCuesEnabled
              ? "Spoken block switch cues ON"
              : "Spoken block switch cues OFF"
          }
          className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
            voiceCuesEnabled
              ? "border-teal-400/50 bg-teal-400/15 text-teal-200"
              : "border-zinc-800 bg-zinc-950 text-zinc-500 hover:text-zinc-300"
          }`}
        >
          {voiceCuesEnabled ? (
            <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
          )}
          <span className="hidden sm:inline">Voice Cues</span>
        </button>
      </div>

      {/* Circuit selector pills (disabled while running to prevent accidental reset) */}
      {!isCircuitActive && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {MICRO_SPRINT_CIRCUITS.map((c) => {
            const selected = c.id === circuit.id;
            return (
              <button
                key={c.id}
                id={`btn-circuit-${c.id}`}
                type="button"
                onClick={() => onSelectCircuit(c.id)}
                aria-pressed={selected}
                className={`rounded-xl border px-2.5 py-1.5 text-xs font-semibold transition-colors touch-manipulation ${
                  selected
                    ? "border-teal-400/60 bg-teal-400/15 text-teal-200"
                    : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                }`}
              >
                {c.name}
              </button>
            );
          })}
        </div>
      )}

      {/* Active Block Banner OR Block Preview Queue */}
      {isCircuitActive && currentBlock ? (
        <div className="mt-3 space-y-2.5">
          <div className="rounded-xl border border-teal-400/50 bg-zinc-950/90 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-teal-300">
                Block {activeBlockIndex + 1} of {circuit.blocks.length} ·{" "}
                {currentBlock.minutes}m
              </span>
              {currentBlock.suggestedBpm && (
                <span className="rounded-md bg-zinc-900 border border-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                  {currentBlock.suggestedBpm} BPM
                  {currentBlock.enableBurst ? " + Burst" : ""}
                </span>
              )}
            </div>
            <p className="mt-1 text-sm font-bold text-zinc-100">
              {currentBlock.title}
            </p>
            <p className="mt-0.5 text-xs text-zinc-400">{currentBlock.cue}</p>
          </div>

          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-[11px] text-zinc-400">
              {nextBlock ? (
                <>
                  <span className="text-zinc-500">Up next: </span>
                  <span className="font-medium text-zinc-200">
                    {nextBlock.title}
                  </span>
                </>
              ) : (
                <span className="text-amber-300 font-medium">
                  Final block — finish strong!
                </span>
              )}
            </p>
            <div className="flex shrink-0 items-center gap-1.5">
              {nextBlock && (
                <button
                  id="btn-circuit-skip"
                  type="button"
                  onClick={onSkipBlock}
                  className="inline-flex h-8 items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
                >
                  <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                  Next
                </button>
              )}
              <button
                id="btn-circuit-stop"
                type="button"
                onClick={onStopCircuit}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/25"
              >
                <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                End
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-3 space-y-2.5">
          <div className="space-y-1.5">
            {circuit.blocks.map((block, idx) => (
              <div
                key={block.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800/80 bg-zinc-950/70 px-3 py-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-zinc-800 font-mono text-[10px] font-bold text-teal-300">
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-zinc-200">
                      {block.title}
                    </p>
                    <p className="truncate text-[10px] text-zinc-500">
                      {block.cue}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 font-mono text-[11px] font-semibold text-zinc-400">
                  {block.minutes}m
                </span>
              </div>
            ))}
          </div>

          <button
            id="btn-start-micro-circuit"
            type="button"
            onClick={() => onStartCircuit(circuit.id)}
            className="w-full inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-teal-400 px-4 py-2.5 text-xs font-bold text-zinc-950 hover:bg-teal-300 active:scale-[0.98] transition-all touch-manipulation"
          >
            <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            <span>
              Start {circuit.name} ({totalMinutes} min · Auto-Switch)
            </span>
          </button>
        </div>
      )}

      {/* Progress dots when running */}
      {isCircuitActive && (
        <div className="mt-3 flex items-center gap-1.5">
          {circuit.blocks.map((b, idx) => {
            const done = idx < activeBlockIndex;
            const active = idx === activeBlockIndex;
            return (
              <div
                key={b.id}
                className={`flex h-1.5 flex-1 items-center rounded-full transition-colors ${
                  done
                    ? "bg-teal-400"
                    : active
                      ? "bg-amber-400 animate-pulse"
                      : "bg-zinc-800"
                }`}
                title={`${b.title}${done ? " (Done)" : active ? " (Active)" : ""}`}
              />
            );
          })}
          <CheckCircle2
            className="h-3.5 w-3.5 shrink-0 text-zinc-600"
            aria-hidden="true"
          />
        </div>
      )}
    </section>
  );
}
