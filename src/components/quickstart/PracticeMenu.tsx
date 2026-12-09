import { BookOpen, Compass, Music, Wrench } from "lucide-react";
import { PRACTICE_BUCKETS, type PracticeBucket } from "../../types/practice";

interface PracticeMenuProps {
  activeBucket: PracticeBucket;
  onSelectBucket: (
    bucket: PracticeBucket,
    suggestedMinutes: number | null,
  ) => void;
  compact?: boolean;
}

function BucketIcon({ bucket }: { bucket: PracticeBucket }) {
  switch (bucket) {
    case "mechanics":
      return <Wrench className="h-4 w-4" aria-hidden="true" />;
    case "repertoire":
      return <Music className="h-4 w-4" aria-hidden="true" />;
    case "theory":
      return <BookOpen className="h-4 w-4" aria-hidden="true" />;
    case "freeplay":
      return <Compass className="h-4 w-4" aria-hidden="true" />;
  }
}

export function PracticeMenu({
  activeBucket,
  onSelectBucket,
  compact = false,
}: PracticeMenuProps) {
  return (
    <section aria-label="Practice energy buckets" className="space-y-2.5">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-medium uppercase tracking-wider text-zinc-400">
          Practice Menu
        </h2>
        <span className="text-xs text-zinc-500">Match your energy</span>
      </div>

      <div
        className={
          compact
            ? "grid grid-cols-2 gap-2"
            : "grid grid-cols-2 gap-2.5 sm:grid-cols-4"
        }
      >
        {PRACTICE_BUCKETS.map((bucket) => {
          const isSelected = activeBucket === bucket.id;
          return (
            <button
              key={bucket.id}
              id={`bucket-${bucket.id}`}
              type="button"
              onClick={() => onSelectBucket(bucket.id, bucket.suggestedMinutes)}
              aria-pressed={isSelected}
              className={`group flex flex-col items-start justify-between rounded-xl border p-3 text-left transition-all touch-manipulation focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 ${
                isSelected
                  ? "border-teal-400/60 bg-teal-400/10 text-zinc-100"
                  : "border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700 hover:bg-zinc-900/80"
              }`}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <span
                  className={`inline-flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
                    isSelected
                      ? "bg-teal-400/20 text-teal-300"
                      : "bg-zinc-800 text-zinc-400 group-hover:text-zinc-200"
                  }`}
                >
                  <BucketIcon bucket={bucket.id} />
                </span>
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium tabular-nums ${
                    isSelected
                      ? "bg-teal-400/20 text-teal-200"
                      : "bg-zinc-800/80 text-zinc-400"
                  }`}
                >
                  {bucket.durationHint}
                </span>
              </div>

              <div className="mt-2.5">
                <p className="text-sm font-medium leading-tight text-zinc-100">
                  {compact ? bucket.shortLabel : bucket.label}
                </p>
                {!compact && (
                  <p className="mt-1 line-clamp-2 text-xs leading-snug text-zinc-400">
                    {bucket.description}
                  </p>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
