import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, Flame, Search, X, Zap } from "lucide-react";
import type { PitchClass } from "../../types/scalePlayer";
import {
  FEEL_CATEGORIES,
  ROOT_OPTIONS,
  SCALES,
  SCALE_BY_ID,
  SCALE_CATEGORIES,
} from "../../utils/musicTheory";
import {
  DROP_A_CORE_SCALES,
  getSingleStringFretMap,
} from "../../utils/dropAMetalTheory";

interface ScaleSelectorDrawerProps {
  isOpen: boolean;
  rootPc: PitchClass;
  scaleId: string;
  onClose: () => void;
  onSelectRoot: (pc: PitchClass) => void;
  onSelectScale: (scaleId: string) => void;
}

export function ScaleSelectorDrawer({
  isOpen,
  rootPc,
  scaleId,
  onClose,
  onSelectRoot,
  onSelectScale,
}: ScaleSelectorDrawerProps) {
  const [tab, setTab] = useState<"feel" | "name">("feel");
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [isOpen, onClose]);

  const normalizedQuery = query.trim().toLowerCase();

  const filteredByName = useMemo(() => {
    return SCALE_CATEGORIES.map((cat) => {
      const scales = SCALES.filter((s) => {
        if (s.category !== cat.id) return false;
        if (!normalizedQuery) return true;
        return (
          s.name.toLowerCase().includes(normalizedQuery) ||
          s.shortName.toLowerCase().includes(normalizedQuery) ||
          s.description.toLowerCase().includes(normalizedQuery) ||
          s.mood.toLowerCase().includes(normalizedQuery) ||
          cat.title.toLowerCase().includes(normalizedQuery)
        );
      });
      return { cat, scales };
    }).filter((group) => group.scales.length > 0);
  }, [normalizedQuery]);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="scale-selector-title"
      className="fixed inset-0 z-50 flex justify-start bg-zinc-950/75 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-md flex-col border-r border-zinc-800 bg-zinc-950 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3.5">
          <div className="flex items-center gap-2">
            <button
              id="btn-close-scale-drawer"
              type="button"
              onClick={onClose}
              aria-label="Close scale selector"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <h2
              id="scale-selector-title"
              className="text-base font-semibold text-zinc-100"
            >
              Select Scale
            </h2>
          </div>
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
            53 scales · 12 keys
          </span>
        </div>

        {/* 12 Root keys */}
        <div className="border-b border-zinc-800/80 px-4 py-3">
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
            Root Key
          </p>
          <div className="grid grid-cols-6 gap-1.5">
            {ROOT_OPTIONS.map((opt) => {
              const active = opt.pc === rootPc;
              return (
                <button
                  key={opt.pc}
                  type="button"
                  onClick={() => onSelectRoot(opt.pc)}
                  aria-pressed={active}
                  className={`min-h-9 rounded-lg border px-1 text-xs font-semibold transition-colors touch-manipulation ${
                    active
                      ? "border-emerald-400/70 bg-emerald-400/15 text-emerald-200"
                      : "border-zinc-800 bg-zinc-900/90 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {/* Tabs: By feel / By name */}
          <div className="mt-3 grid grid-cols-2 gap-1 rounded-xl border border-zinc-800 bg-zinc-900 p-1">
            <button
              type="button"
              onClick={() => {
                setTab("feel");
                setQuery("");
              }}
              aria-pressed={tab === "feel"}
              className={`min-h-8 rounded-lg text-xs font-semibold transition-colors ${
                tab === "feel"
                  ? "bg-zinc-800 text-zinc-100 shadow-sm"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              By feel
            </button>
            <button
              type="button"
              onClick={() => setTab("name")}
              aria-pressed={tab === "name"}
              className={`min-h-8 rounded-lg text-xs font-semibold transition-colors ${
                tab === "name"
                  ? "bg-zinc-800 text-zinc-100 shadow-sm"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              By name
            </button>
          </div>

          {tab === "name" && (
            <div className="relative mt-2.5">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500"
                aria-hidden="true"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search 53 scales (e.g. Phrygian, Lydian, Hirajoshi)..."
                className="h-9 w-full rounded-lg border border-zinc-800 bg-zinc-900 pl-8 pr-8 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-zinc-600 focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label="Clear scale search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-200"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Scrollable scale list */}
        <div className="flex-1 overflow-y-auto px-4 py-3.5 space-y-5">
          {tab === "feel" ? (
            <>
              {/* Curated Drop A Metal Core quick-pick section */}
              <div className="space-y-2 rounded-2xl border border-amber-400/30 bg-amber-500/[0.06] p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Zap
                      className="h-3.5 w-3.5 text-amber-400 shrink-0"
                      aria-hidden="true"
                    />
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                      Drop A Metal Core
                    </h3>
                  </div>
                  {rootPc !== 9 && (
                    <button
                      type="button"
                      onClick={() => onSelectRoot(9)}
                      className="rounded-md border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200 hover:bg-amber-400/25"
                    >
                      Anchor to A
                    </button>
                  )}
                </div>

                <div className="space-y-1.5">
                  {DROP_A_CORE_SCALES.map((meta) => {
                    const scale = SCALE_BY_ID.get(meta.scaleId);
                    if (!scale) return null;
                    const selected = scale.id === scaleId;
                    const fretMap = getSingleStringFretMap(scale);
                    return (
                      <button
                        key={scale.id}
                        id={`btn-core-scale-${scale.id}`}
                        type="button"
                        onClick={() => {
                          onSelectScale(scale.id);
                          onClose();
                        }}
                        className={`flex w-full flex-col gap-1 rounded-xl border px-3 py-2.5 text-left transition-colors touch-manipulation ${
                          selected
                            ? "border-amber-400/70 bg-amber-400/15 text-amber-100"
                            : "border-zinc-800/90 bg-zinc-950/80 text-zinc-200 hover:border-amber-400/40 hover:bg-zinc-900"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold">
                            {scale.name}
                          </span>
                          <span className="shrink-0 rounded-md bg-zinc-800/90 px-1.5 py-0.5 text-[10px] font-medium text-amber-300/90">
                            {meta.genres}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-400">{meta.vibe}</p>
                        <div className="flex flex-wrap items-center justify-between gap-1 pt-0.5 font-mono text-[10px] text-zinc-400">
                          <span>{meta.formula}</span>
                          <span className="text-zinc-300">
                            Frets: {fretMap}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <p className="text-xs text-zinc-400">All moods — what should it sound like?</p>
              {FEEL_CATEGORIES.map((group) => (
                <div key={group.id} className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                    {group.title}
                  </h3>
                  <div className="space-y-1.5">
                    {group.scaleIds.map((id) => {
                      const scale = SCALE_BY_ID.get(id);
                      if (!scale) return null;
                      const selected = scale.id === scaleId;
                      return (
                        <button
                          key={scale.id}
                          type="button"
                          onClick={() => {
                            onSelectScale(scale.id);
                            onClose();
                          }}
                          className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left transition-colors touch-manipulation ${
                            selected
                              ? "border-emerald-400/60 bg-emerald-400/10 text-emerald-200"
                              : "border-zinc-800/90 bg-zinc-900/70 text-zinc-200 hover:border-zinc-700 hover:bg-zinc-900"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-semibold">
                                {scale.shortName}
                              </span>
                              {scale.featured && (
                                <Flame
                                  className="h-3.5 w-3.5 text-amber-400 shrink-0"
                                  aria-hidden="true"
                                />
                              )}
                            </div>
                            <p className="mt-0.5 text-xs text-zinc-400">
                              {scale.description}
                            </p>
                          </div>
                          <span className="ml-2 shrink-0 rounded-md bg-zinc-800/80 px-2 py-0.5 text-[11px] font-medium text-zinc-400">
                            {scale.intervals.length} notes
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </>
          ) : filteredByName.length === 0 ? (
            <p className="py-8 text-center text-xs text-zinc-500">
              No scales matching &ldquo;{query}&rdquo;.
            </p>
          ) : (
            filteredByName.map(({ cat, scales }) => (
              <div key={cat.id} className="space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-xs font-semibold text-zinc-200">
                    {cat.title}
                  </h3>
                  <span className="text-[11px] text-zinc-500">
                    {cat.subtitle}
                  </span>
                </div>
                <div className="space-y-1.5">
                  {scales.map((scale) => {
                    const selected = scale.id === scaleId;
                    return (
                      <button
                        key={scale.id}
                        type="button"
                        onClick={() => {
                          onSelectScale(scale.id);
                          onClose();
                        }}
                        className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left transition-colors touch-manipulation ${
                          selected
                            ? "border-emerald-400/60 bg-emerald-400/10 text-emerald-200"
                            : "border-zinc-800/90 bg-zinc-900/70 text-zinc-200 hover:border-zinc-700 hover:bg-zinc-900"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold">
                              {scale.shortName}
                            </span>
                            {scale.featured && (
                              <Flame
                                className="h-3 w-3 text-amber-400 shrink-0"
                                aria-hidden="true"
                              />
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-400">
                            {scale.description}
                          </p>
                        </div>
                        <span className="ml-2 shrink-0 text-[10px] font-mono text-zinc-500">
                          {scale.intervals.length}n
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
