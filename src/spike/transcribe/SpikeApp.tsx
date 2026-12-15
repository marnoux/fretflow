import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { TranscriptionAnalysis, AnalysisStage } from "../../utils/transcribe/analysis";
import { buildTranscriptionMidi } from "../../utils/transcribe/midiFile";
import {
  decodeSong,
  describeDevice,
  playWithClicks,
  testSpotifyOembed,
  testTabAudioCapture,
  type DecodedSong,
  type Playback,
} from "./audio";
import type { Provider, WorkerRequest, WorkerResponse } from "./transcribe.worker";

const BEAT_MODELS = {
  small: { url: "/models/beat-this-small0.onnx", label: "Small (10 MB)" },
  full: { url: "/models/beat-this-final0.onnx", label: "Full (83 MB)" },
} as const;
const CHORD_MODELS = {
  single: { url: "/models/chords-s0.onnx", label: "1 model (2 MB)" },
  ensemble: { url: "/models/chords-ens5.onnx", label: "5-model average (9 MB)" },
} as const;
/** "auto" detects the time signature; a number keeps the whole song in n/4 */
type MeterSetting = "auto" | "2" | "3" | "4" | "5" | "6" | "7";
const METER_OPTIONS: { value: MeterSetting; label: string }[] = [
  { value: "auto", label: "Detect" },
  ...(["2", "3", "4", "5", "6", "7"] as const).map((n) => ({ value: n, label: `Always ${n}/4` })),
];
type BeatModel = keyof typeof BEAT_MODELS;
type ChordModel = keyof typeof CHORD_MODELS;

const STAGE_LABELS: Record<AnalysisStage, string> = {
  beats: "Beats and downbeats",
  tuning: "Tuning",
  cqt: "Spectrum",
  "chord-model": "Chord network",
  meter: "Meter check",
  "chord-decode": "Chord decoding",
  key: "Key",
  bars: "Chord per bar",
};

function keySignatureText(accidentals: number): string {
  if (accidentals === 0) return "no sharps or flats";
  const n = Math.abs(accidentals);
  return `${n} ${accidentals < 0 ? "flat" : "sharp"}${n === 1 ? "" : "s"}`;
}

interface RunReport {
  song: string;
  durationSec: number;
  decodeMs: number;
  loadMs: { beatModel: number; chordModel: number } | null;
  totalMs: number;
  memoryMb: number | null;
  settings: { beatModel: BeatModel; chordModel: ChordModel; provider: Provider; meter: MeterSetting };
  analysis: TranscriptionAnalysis;
}

function formatMs(ms: number | undefined): string {
  if (ms === undefined) return "—";
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`;
}

function download(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function Chip({ children, tone = "zinc" }: { children: ReactNode; tone?: "zinc" | "emerald" | "amber" }) {
  const tones = {
    zinc: "border-zinc-700 bg-zinc-900 text-zinc-200",
    emerald: "border-emerald-500/40 bg-emerald-500/10 text-emerald-200",
    amber: "border-amber-500/40 bg-amber-500/10 text-amber-200",
  };
  return (
    <span className={`inline-flex items-center rounded-full border px-3 py-1 text-sm ${tones[tone]}`}>
      {children}
    </span>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-400">{title}</h2>
      {children}
    </section>
  );
}

function Select<T extends string>(props: {
  label: string;
  value: T;
  options: { value: T; label: string; disabled?: boolean }[];
  onChange: (v: T) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-xs text-zinc-400">
      {props.label}
      <select
        className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-2 text-sm text-zinc-100"
        value={props.value}
        onChange={(e) => props.onChange(e.target.value as T)}
      >
        {props.options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Smallest tempo range the chart shows, so a steady song draws flat */
const CHART_MIN_SPAN_BPM = 24;

/** Bars outside the main time signature, for the report */
function oddBarsText(analysis: TranscriptionAnalysis): string {
  const r = analysis.rhythm;
  const odd = r.bars.filter((b) => !b.incomplete && b.beatsInBar !== r.beatsPerBar);
  if (odd.length === 0) return "none";
  const listed = odd.slice(0, 16).map((b) => `${b.number} (${b.beatsInBar}/4)`).join(", ");
  return odd.length > 16 ? `${listed} and ${odd.length - 16} more` : listed;
}

/** Per-beat downbeat evidence as one digit per beat, "|" before each bar: lets the bar counting be replayed */
function beatEvidenceText(analysis: TranscriptionAnalysis): string {
  const r = analysis.rhythm;
  const barStarts = new Set<number>();
  let beat = r.pickupBeats.length;
  for (const bar of r.bars) {
    barStarts.add(beat);
    beat += bar.beatsInBar;
  }
  return analysis.meterEvidence
    .map((e, i) => `${barStarts.has(i) ? "|" : ""}${Math.min(9, Math.max(0, Math.floor(e * 10)))}`)
    .join("");
}

function TempoChart({ analysis }: { analysis: TranscriptionAnalysis }) {
  const { tempoSections, mainBpm } = analysis.rhythm;
  const bars = analysis.rhythm.bars.filter((b) => !b.incomplete);
  if (bars.length < 2 || tempoSections.length === 0) return null;
  // Scale to the sections; a lone rushed bar may run off the top or bottom
  const sectionBpms = tempoSections.map((s) => s.bpm);
  const span = Math.max(CHART_MIN_SPAN_BPM, 0.16 * mainBpm, Math.max(...sectionBpms) - Math.min(...sectionBpms) + 12);
  const middle = (Math.max(...sectionBpms) + Math.min(...sectionBpms)) / 2;
  const lo = Math.floor(middle - span / 2);
  const hi = Math.ceil(middle + span / 2);
  const w = 600;
  const h = 120;
  const first = bars[0].number;
  const count = bars[bars.length - 1].number - first + 1;
  const x = (barNumber: number) => ((barNumber - first) / count) * (w - 40) + 36;
  const y = (bpm: number) => h - 18 - ((Math.min(hi, Math.max(lo, bpm)) - lo) / (hi - lo)) * (h - 30);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full" role="img" aria-label="Tempo map: tempo of each section, and of each bar">
      <text x={0} y={y(hi) + 4} className="fill-zinc-500 text-[10px]">{hi}</text>
      <text x={0} y={y(lo) + 4} className="fill-zinc-500 text-[10px]">{lo}</text>
      <line x1={36} x2={w - 4} y1={h - 18} y2={h - 18} className="stroke-zinc-700" />
      <polyline
        fill="none"
        strokeWidth={1}
        className="stroke-zinc-500"
        points={bars.map((b) => `${x(b.number + 0.5)},${y(b.bpm)}`).join(" ")}
      />
      {tempoSections.map((s, i) => (
        <g key={s.fromBar}>
          {i > 0 && (
            <line
              x1={x(s.fromBar)}
              x2={x(s.fromBar)}
              y1={y(tempoSections[i - 1].bpm)}
              y2={y(s.bpm)}
              strokeWidth={2}
              className="stroke-emerald-400"
            />
          )}
          <line
            x1={x(s.fromBar)}
            x2={x(Math.min(s.toBar, first + count - 1) + 1)}
            y1={y(s.bpm)}
            y2={y(s.bpm)}
            strokeWidth={2.5}
            className="stroke-emerald-400"
          />
        </g>
      ))}
      <text x={36} y={h - 4} className="fill-zinc-500 text-[10px]">bar {first}</text>
      <text x={w - 4} y={h - 4} textAnchor="end" className="fill-zinc-500 text-[10px]">
        bar {bars[bars.length - 1].number}
      </text>
    </svg>
  );
}

export function SpikeApp() {
  const [device, setDevice] = useState<Record<string, string>>({});
  const [hasFullModel, setHasFullModel] = useState(false);
  const [beatModel, setBeatModel] = useState<BeatModel>("small");
  const [chordModel, setChordModel] = useState<ChordModel>("ensemble");
  const [provider, setProvider] = useState<Provider>("wasm");
  const [meter, setMeter] = useState<MeterSetting>("auto");
  const [song, setSong] = useState<DecodedSong | null>(null);
  const [status, setStatus] = useState<string>("Pick a song to start.");
  const [stage, setStage] = useState<{ stage: AnalysisStage; detail?: { done: number; total: number } } | null>(null);
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<RunReport | null>(null);
  const [playing, setPlaying] = useState(false);
  const [clicks, setClicks] = useState(true);
  const [position, setPosition] = useState(0);
  const [spotifyLink, setSpotifyLink] = useState("");
  const [spotifyResult, setSpotifyResult] = useState("");
  const [tabResult, setTabResult] = useState("");
  const workerRef = useRef<Worker | null>(null);
  const loadedRef = useRef<string>("");
  const loadMsRef = useRef<RunReport["loadMs"]>(null);
  const playbackRef = useRef<Playback | null>(null);

  useEffect(() => {
    void describeDevice().then((d) => {
      setDevice(d);
      if (d.webgpu.startsWith("yes")) setProvider("webgpu");
    });
    void fetch(BEAT_MODELS.full.url, { method: "HEAD" })
      .then((r) =>
        // A missing file may come back as the app's HTML page, so check it's the real thing
        setHasFullModel(
          r.ok &&
            !(r.headers.get("content-type") ?? "").includes("text/html") &&
            Number(r.headers.get("content-length") ?? 0) > 1_000_000,
        ),
      )
      .catch(() => setHasFullModel(false));
    return () => workerRef.current?.terminate();
  }, []);

  const call = useCallback(
    (request: WorkerRequest, transfer: Transferable[] = []) =>
      new Promise<WorkerResponse>((resolve, reject) => {
        workerRef.current ??= new Worker(new URL("./transcribe.worker.ts", import.meta.url), { type: "module" });
        const worker = workerRef.current;
        worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
          const msg = event.data;
          if (msg.type === "stage") {
            setStage({ stage: msg.stage, detail: msg.detail });
            return;
          }
          if (msg.type === "error") reject(new Error(msg.message));
          else resolve(msg);
        };
        worker.onerror = (e) => reject(new Error(e.message || "Worker failed to start."));
        worker.postMessage(request, transfer);
      }),
    [],
  );

  const analyze = useCallback(
    async (target: DecodedSong) => {
      setBusy(true);
      setReport(null);
      try {
        const key = `${beatModel}|${chordModel}|${provider}`;
        if (loadedRef.current !== key) {
          setStatus("Loading models (first time downloads them)…");
          const loaded = await call({
            type: "load",
            beatModelUrl: BEAT_MODELS[beatModel].url,
            chordModelUrl: CHORD_MODELS[chordModel].url,
            provider,
          });
          if (loaded.type === "loaded") loadMsRef.current = loaded.ms;
          loadedRef.current = key;
        }
        setStatus("Analysing…");
        const t0 = performance.now();
        const samples = target.samples.slice();
        const done = await call(
          { type: "analyze", samples, beatsPerBar: meter === "auto" ? undefined : Number(meter) },
          [samples.buffer],
        );
        if (done.type !== "result") throw new Error("Unexpected worker reply.");
        const next: RunReport = {
          song: target.name,
          durationSec: target.buffer.duration,
          decodeMs: target.decodeMs,
          loadMs: loadMsRef.current,
          totalMs: Math.round(performance.now() - t0),
          memoryMb: done.memoryMb,
          settings: { beatModel, chordModel, provider, meter },
          analysis: done.analysis,
        };
        setReport(next);
        setStatus(`Done in ${formatMs(next.totalMs)}.`);
        return next;
      } catch (error) {
        loadedRef.current = "";
        setStatus(`Failed: ${error instanceof Error ? error.message : String(error)}`);
        throw error;
      } finally {
        setBusy(false);
        setStage(null);
      }
    },
    [beatModel, chordModel, provider, meter, call],
  );

  // Hook for automated runs (Playwright): analyse a URL and return the report
  useEffect(() => {
    (window as unknown as { __spike: unknown }).__spike = {
      analyzeUrl: async (url: string) => {
        const blob = await (await fetch(url)).blob();
        const decoded = await decodeSong(blob, url.split("/").pop() ?? url);
        setSong(decoded);
        return analyze(decoded);
      },
    };
  }, [analyze]);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    stopPlayback();
    setReport(null);
    setStatus("Decoding…");
    try {
      setSong(await decodeSong(file, file.name));
      setStatus("Ready. Press Analyse.");
    } catch (error) {
      setSong(null);
      setStatus(`This browser couldn't decode that file (${error instanceof Error ? error.message : "unknown error"}).`);
    }
  };

  function stopPlayback() {
    playbackRef.current?.stop();
    playbackRef.current = null;
    setPlaying(false);
  }

  function startPlayback(from: number) {
    if (!song) return;
    playbackRef.current?.stop();
    playbackRef.current = playWithClicks(song.buffer, from, report?.analysis.rhythm.beats ?? [], clicks && !!report, () => setPlaying(false));
    setPlaying(true);
  }

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      setPosition(playbackRef.current?.position() ?? 0);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const analysis = report?.analysis;
  const openingKey = analysis?.keySections[0]?.key ?? analysis?.keys[0];
  const keyChanges = analysis?.keySections.slice(1) ?? [];
  const currentBar = useMemo(
    () => (playing && analysis ? analysis.rhythm.bars.find((b) => position >= b.start && position < b.end)?.number : undefined),
    [playing, analysis, position],
  );

  const summaryText = useMemo(() => {
    if (!report || !analysis) return "";
    const r = analysis.rhythm;
    const lines = [
      `Song: ${report.song} (${report.durationSec.toFixed(0)} s)`,
      `Settings: beats ${report.settings.beatModel}, chords ${report.settings.chordModel}, engine ${report.settings.provider}, time signature ${report.settings.meter}`,
      `Device: ${device.browser} · WebGPU ${device.webgpu} · cores ${device.cores} · memory ${device["device memory"]} · isolated ${device["cross-origin isolated"]}`,
      `Times: decode ${formatMs(report.decodeMs)}, model load ${report.loadMs ? `${formatMs(report.loadMs.beatModel)} + ${formatMs(report.loadMs.chordModel)}` : "cached"}, analysis ${formatMs(report.totalMs)}`,
      `Stages: ${Object.entries(analysis.timingsMs).map(([k, v]) => `${k} ${formatMs(v)}`).join(", ")}`,
      `Heap: ${report.memoryMb ?? "n/a"} MB`,
      `Tempo: ${r.mainBpm.toFixed(1)} BPM overall; sections ${r.tempoSections.map((s) => `bars ${s.fromBar}-${s.toBar} ${s.bpm.toFixed(1)}`).join("; ")}`,
      `Beat fixes: ${analysis.beatFixes.missedBeatsFilled} missed beats filled, ${analysis.beatFixes.halfTimeBeatsAdded} added in half-time stretches`,
      `Time signature: ${r.timeSignature}; sections ${r.meterSections.map((m) => `bars ${m.fromBar}-${m.toBar} ${m.timeSignature}`).join("; ")}`,
      `Chord check: ${analysis.chordModelCheck.windows} windows, ${analysis.chordModelCheck.fallbackWindows} rerun on CPU, ${analysis.chordModelCheck.badFrames} bad frames`,
      `Meter check: ${analysis.meterCheck ? `${analysis.meterCheck.beatsPerBar}/4 ${analysis.meterCheck.forced ? "(set)" : `(contrast ${analysis.meterCheck.contrast.toFixed(2)})`}, ${analysis.meterCheck.counted ? `bars counted, ${analysis.meterCheck.meterChanges} changes` : "tracker's bars"}, tracker regular ${analysis.meterCheck.regularity.toFixed(2)}, steady ${analysis.meterCheck.steadiness.toFixed(2)}` : "n/a"}`,
      `Odd bars: ${oddBarsText(analysis)}`,
      `Beat evidence (0-9 per beat, | = bar line): ${beatEvidenceText(analysis)}`,
      `Key: ${analysis.keys.slice(0, 3).map((k) => `${k.name} (${k.score.toFixed(2)})`).join(", ")}`,
      `Key sections: ${analysis.keySections.map((k) => `bars ${k.fromBar}-${k.toBar} ${k.key.name}${analysis.keySections.length > 1 ? ` (lead ${k.margin.toFixed(2)})` : ""}`).join("; ")}`,
      `Tuning: ${analysis.tuning.cents > 0 ? "+" : ""}${analysis.tuning.cents} cents (A = ${analysis.tuning.referenceHz} Hz)`,
      `Chords: ${analysis.bars.map((b) => `${b.bar}:${b.parts.map((p) => p.symbol).join("|")}`).join(" ")}`,
    ];
    return lines.join("\n");
  }, [report, analysis, device]);

  const midiName = (song?.name ?? "song").replace(/\.[^.]+$/, "");

  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-4 px-4 pb-16 pt-[max(1rem,env(safe-area-inset-top))]">
      <header className="flex flex-col gap-1">
        <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">FretFlow · Transcribe · Phase 0</p>
        <h1 className="text-2xl font-semibold">Test page</h1>
        <p className="text-sm text-zinc-400">
          Checks that tempo, time signature, key and chords can be worked out on this device. Your song stays on this device; nothing is uploaded.
        </p>
      </header>

      <Card title="1 · Pick a song">
        <input
          type="file"
          accept="audio/*,.mp3,.m4a,.wav,.flac,.ogg,.aac"
          onChange={(e) => void onFile(e.target.files?.[0])}
          className="block w-full text-sm text-zinc-300 file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-500/20 file:px-4 file:py-2 file:text-emerald-200"
        />
        {song && (
          <p className="mt-2 text-sm text-zinc-400">
            {song.name} · {song.buffer.duration.toFixed(1)} s · decoded in {formatMs(song.decodeMs)}
          </p>
        )}
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Select
            label="Beat model"
            value={beatModel}
            onChange={setBeatModel}
            options={[
              { value: "small", label: BEAT_MODELS.small.label },
              { value: "full", label: `${BEAT_MODELS.full.label}${hasFullModel ? "" : " — not on this server"}`, disabled: !hasFullModel },
            ]}
          />
          <Select
            label="Chord model"
            value={chordModel}
            onChange={setChordModel}
            options={[
              { value: "ensemble", label: CHORD_MODELS.ensemble.label },
              { value: "single", label: CHORD_MODELS.single.label },
            ]}
          />
          <Select
            label="Engine"
            value={provider}
            onChange={setProvider}
            options={[
              { value: "webgpu", label: "GPU (WebGPU)", disabled: !device.webgpu?.startsWith("yes") },
              { value: "wasm", label: "CPU (WebAssembly)" },
            ]}
          />
          <Select label="Time signature" value={meter} onChange={setMeter} options={METER_OPTIONS} />
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!song || busy}
            onClick={() => song && void analyze(song).catch(() => undefined)}
            className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-zinc-950 disabled:opacity-40"
          >
            {busy ? "Working…" : "Analyse"}
          </button>
          <span className="text-sm text-zinc-400" role="status">
            {status}
            {stage && ` ${STAGE_LABELS[stage.stage]}${stage.detail ? ` ${stage.detail.done}/${stage.detail.total}` : ""}…`}
          </span>
        </div>
      </Card>

      {report && analysis && (
        <>
          <Card title="2 · Result">
            <div className="flex flex-wrap gap-2">
              <Chip tone="emerald">♩ {analysis.rhythm.mainBpm.toFixed(1)} BPM</Chip>
              <Chip tone="emerald">{analysis.rhythm.timeSignature}</Chip>
              {openingKey && (
                <Chip tone="emerald">
                  {openingKey.name} · {keySignatureText(openingKey.accidentals)}
                </Chip>
              )}
              {keyChanges.length > 0 && (
                <Chip tone="emerald">
                  {keyChanges.length} key change{keyChanges.length > 1 ? "s" : ""}
                </Chip>
              )}
              <Chip>
                Tuning {analysis.tuning.cents > 0 ? "+" : ""}
                {analysis.tuning.cents}¢ (A={analysis.tuning.referenceHz})
              </Chip>
            </div>
            {keyChanges.length > 0 ? (
              <>
                <h3 className="mt-4 text-sm font-medium text-zinc-300">Key map</h3>
                <ul className="text-sm text-zinc-400">
                  {analysis.keySections.map((k) => (
                    <li key={k.fromBar}>
                      Bars {k.fromBar}–{k.toBar}: {k.key.name} ({keySignatureText(k.key.accidentals)})
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="mt-3 text-sm text-zinc-400">
                Also possible: {analysis.keys.slice(1, 3).map((k) => k.name).join(", ")}
              </p>
            )}
            <h3 className="mt-4 text-sm font-medium text-zinc-300">Tempo map</h3>
            <TempoChart analysis={analysis} />
            <p className="text-xs text-zinc-500">Green: tempo of each section. Grey: each bar.</p>
            <ul className="mt-1 text-sm text-zinc-400">
              {analysis.rhythm.tempoSections.map((s) => (
                <li key={s.fromBar}>
                  Bars {s.fromBar}–{s.toBar}: {s.bpm.toFixed(1)} BPM
                  {s.spread > 0.03 ? " (drifting)" : ""}
                </li>
              ))}
            </ul>
            <h3 className="mt-4 text-sm font-medium text-zinc-300">Time signature</h3>
            <ul className="text-sm text-zinc-400">
              {analysis.rhythm.meterSections.map((m) => (
                <li key={m.fromBar}>
                  Bars {m.fromBar}–{m.toBar}: {m.timeSignature}
                </li>
              ))}
            </ul>
          </Card>

          <Card title="3 · Chord per bar">
            <div className="mb-3 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => (playing ? stopPlayback() : startPlayback(0))}
                className="rounded-xl border border-zinc-700 px-4 py-2 text-sm font-medium"
              >
                {playing ? "Stop" : "Play from the start"}
              </button>
              <label className="flex items-center gap-2 text-sm text-zinc-300">
                <input type="checkbox" checked={clicks} onChange={(e) => setClicks(e.target.checked)} />
                Click on the detected beats
              </label>
            </div>
            <p className="mb-3 text-xs text-zinc-500">Tap a bar to play from it. “?” marks a chord the model is unsure of.</p>
            <div className="grid grid-cols-4 gap-1.5">
              {analysis.bars.map((bar) => {
                const info = analysis.rhythm.bars[bar.bar - 1];
                const unsure = bar.parts.some((p) => p.confidence < 0.5);
                const keyChange = keyChanges.find((k) => k.fromBar === bar.bar);
                return (
                  <Fragment key={bar.bar}>
                  {keyChange && (
                    <div className="col-span-4 mt-1 rounded-lg bg-emerald-500/15 px-2 py-1 text-sm font-medium text-emerald-300">
                      Key change · bar {bar.bar}: {keyChange.key.name} ({keySignatureText(keyChange.key.accidentals)})
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => startPlayback(info.start)}
                    className={`flex min-h-14 flex-col items-start rounded-lg border px-2 py-1 text-left ${
                      currentBar === bar.bar ? "border-emerald-400 bg-emerald-500/15" : "border-zinc-800 bg-zinc-950"
                    }`}
                  >
                    <span className="text-[10px] text-zinc-500">
                      {bar.bar}
                      {info.beatsInBar !== analysis.rhythm.beatsPerBar ? ` · ${info.beatsInBar}/4` : ""}
                    </span>
                    <span className="text-base font-semibold">
                      {bar.parts.map((p) => p.symbol).join(" | ")}
                      {unsure && <span className="ml-1 text-amber-400">?</span>}
                    </span>
                  </button>
                  </Fragment>
                );
              })}
            </div>
          </Card>

          <Card title="4 · Timing on this device">
            <ul className="space-y-1 text-sm text-zinc-300">
              <li>Decode: {formatMs(report.decodeMs)}</li>
              <li>
                Model load:{" "}
                {report.loadMs ? `${formatMs(report.loadMs.beatModel)} beats + ${formatMs(report.loadMs.chordModel)} chords` : "already loaded"}
              </li>
              {Object.entries(analysis.timingsMs).map(([k, v]) => (
                <li key={k}>
                  {STAGE_LABELS[k as AnalysisStage]}: {formatMs(v)}
                </li>
              ))}
              <li className="font-semibold">Total analysis: {formatMs(report.totalMs)}</li>
              <li>
                JS heap after:{" "}
                {report.memoryMb !== null ? `${report.memoryMb} MB` : "not reported by this browser"}
              </li>
            </ul>
          </Card>

          <Card title="5 · Take it with you">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="rounded-xl bg-zinc-100 px-4 py-2 text-sm font-semibold text-zinc-950"
                onClick={() =>
                  download(
                    `${midiName} - tempo map.mid`,
                    buildTranscriptionMidi({
                      title: midiName,
                      rhythm: analysis.rhythm,
                      key: analysis.keys[0],
                      keySections: analysis.keySections,
                      bars: analysis.bars,
                      includeChordTrack: true,
                    }),
                    "audio/midi",
                  )
                }
              >
                Download MIDI (for REAPER)
              </button>
              <button
                type="button"
                className="rounded-xl border border-zinc-700 px-4 py-2 text-sm"
                onClick={() => void navigator.clipboard.writeText(summaryText).then(() => setStatus("Report copied."))}
              >
                Copy report
              </button>
              <button
                type="button"
                className="rounded-xl border border-zinc-700 px-4 py-2 text-sm"
                onClick={() => download(`${midiName} - analysis.json`, JSON.stringify({ device, ...report }, null, 1), "application/json")}
              >
                Download full JSON
              </button>
            </div>
            <p className="mt-2 text-xs text-zinc-500">
              REAPER: drag the .mid in, tick “Merge MIDI tempo map into project tempo map”, then put the song at the very start of the project.
            </p>
          </Card>
        </>
      )}

      <Card title="Checks">
        <div className="flex flex-col gap-3 text-sm">
          <div className="flex flex-col gap-2">
            <span className="text-zinc-300">Spotify link lookup (title and cover art)</span>
            <div className="flex gap-2">
              <input
                value={spotifyLink}
                onChange={(e) => setSpotifyLink(e.target.value)}
                placeholder="https://open.spotify.com/track/…"
                className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2"
              />
              <button
                type="button"
                className="rounded-lg border border-zinc-700 px-3"
                disabled={!spotifyLink}
                onClick={() => void testSpotifyOembed(spotifyLink).then(setSpotifyResult)}
              >
                Test
              </button>
            </div>
            {spotifyResult && <span className="text-zinc-400">{spotifyResult}</span>}
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-zinc-300">Capture a browser tab's sound (desktop): open Spotify in another tab, play a song, then share that tab with audio.</span>
            <button
              type="button"
              className="self-start rounded-lg border border-zinc-700 px-3 py-2"
              onClick={() => {
                setTabResult("Listening for 5 s…");
                void testTabAudioCapture().then(setTabResult);
              }}
            >
              Test tab audio
            </button>
            {tabResult && <span className="text-zinc-400">{tabResult}</span>}
          </div>
          <dl className="grid grid-cols-[auto,1fr] gap-x-3 gap-y-1 text-xs text-zinc-500">
            {Object.entries(device).map(([k, v]) => (
              <div key={k} className="contents">
                <dt>{k}</dt>
                <dd className="break-all text-zinc-400">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </Card>
    </div>
  );
}
