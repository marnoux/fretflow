/// <reference lib="webworker" />
/**
 * Phase 0 spike worker: loads Beat This! and the chord network with ONNX
 * Runtime Web, then runs the Transcribe pipeline on mono 22,050 Hz samples.
 */
import * as ort from "onnxruntime-web/webgpu";
import { createBeatThis, type BeatThis } from "@jgorset/beat-this";
import { analyzeAudio, type AnalysisStage } from "../../utils/transcribe/analysis";
import { HEAD_SIZES, type ChordHeads, type HeadName } from "../../utils/transcribe/chordDecoder";
import { CQT_BINS } from "../../utils/transcribe/cqt";

export type Provider = "webgpu" | "wasm";

export type WorkerRequest =
  | {
      type: "load";
      beatModelUrl: string;
      chordModelUrl: string;
      provider: Provider;
    }
  | { type: "analyze"; samples: Float32Array; beatsPerBar?: number };

export type WorkerResponse =
  | { type: "loaded"; ms: { beatModel: number; chordModel: number }; threads: number; chordProviders: string[] }
  | { type: "stage"; stage: AnalysisStage; detail?: { done: number; total: number } }
  | { type: "result"; analysis: Awaited<ReturnType<typeof analyzeAudio>>; memoryMb: number | null }
  | { type: "error"; message: string };

const scope = self as unknown as DedicatedWorkerGlobalScope;
let tracker: BeatThis | null = null;
let chordSession: ort.InferenceSession | null = null;
/** CPU copy of the chord network, made when a WebGPU window fails the output check */
let chordFallback: ort.InferenceSession | null = null;
let chordModelUrl = "";
let chordProvider: Provider = "wasm";

function post(message: WorkerResponse) {
  scope.postMessage(message);
}

function memoryMb(): number | null {
  const perf = performance as Performance & { memory?: { usedJSHeapSize: number } };
  return perf.memory ? Math.round(perf.memory.usedJSHeapSize / 2 ** 20) : null;
}

async function load(req: Extract<WorkerRequest, { type: "load" }>) {
  await tracker?.dispose();
  await chordSession?.release();
  await chordFallback?.release();
  chordFallback = null;
  chordModelUrl = req.chordModelUrl;
  chordProvider = req.provider;
  const t0 = performance.now();
  tracker = await createBeatThis({ modelUrl: req.beatModelUrl, executionProvider: req.provider });
  const t1 = performance.now();
  // The chord network's LSTM has no WebGPU kernel; ONNX Runtime runs that part on the CPU.
  const providers = req.provider === "webgpu" ? ["webgpu", "wasm"] : ["wasm"];
  chordSession = await ort.InferenceSession.create(req.chordModelUrl, {
    executionProviders: providers,
    graphOptimizationLevel: "all",
  });
  const t2 = performance.now();
  post({
    type: "loaded",
    ms: { beatModel: Math.round(t1 - t0), chordModel: Math.round(t2 - t1) },
    threads: ort.env.wasm.numThreads ?? 1,
    chordProviders: providers,
  });
}

async function runSession(
  session: ort.InferenceSession,
  cqt: Float32Array,
  frames: number,
): Promise<ChordHeads> {
  const input = new ort.Tensor("float32", cqt, [1, frames, CQT_BINS]);
  const out = await session.run({ cqt: input });
  const heads = { frames } as ChordHeads;
  for (const name of Object.keys(HEAD_SIZES) as HeadName[]) {
    heads[name] = out[name].data as Float32Array;
  }
  input.dispose();
  return heads;
}

async function runChords(cqt: Float32Array, frames: number): Promise<ChordHeads> {
  if (!chordSession) throw new Error("Chord model not loaded.");
  return runSession(chordSession, cqt, frames);
}

async function runChordsOnCpu(cqt: Float32Array, frames: number): Promise<ChordHeads> {
  chordFallback ??= await ort.InferenceSession.create(chordModelUrl, {
    executionProviders: ["wasm"],
    graphOptimizationLevel: "all",
  });
  return runSession(chordFallback, cqt, frames);
}

scope.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  try {
    if (req.type === "load") {
      await load(req);
      return;
    }
    if (!tracker) throw new Error("Models not loaded.");
    const t = tracker;
    const analysis = await analyzeAudio(req.samples, {
      runBeats: async (samples) => {
        const r = await t.analyze(samples);
        return {
          beats: r.beats,
          downbeats: r.downbeats,
          downbeatActivation: r.downbeatConfidence,
        };
      },
      runChords,
      runChordsFallback: chordProvider === "webgpu" ? runChordsOnCpu : undefined,
      onStage: (stage, detail) => post({ type: "stage", stage, detail }),
    }, { beatsPerBar: req.beatsPerBar });
    post({ type: "result", analysis, memoryMb: memoryMb() });
  } catch (error) {
    post({ type: "error", message: error instanceof Error ? error.message : String(error) });
  }
};
