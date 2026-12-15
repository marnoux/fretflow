/**
 * Node harness for calibrate_cqt.py: runs the browser CQT on raw 22,050 Hz
 * float32 samples and writes the frames × 288 result.
 *
 *   node cqt-harness.mjs IN.f32 OUT.f32 [TUNING|auto]
 *
 * Bundle first (see ../README.md).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { computeCqt, estimateTuning } from "../../../src/utils/transcribe/cqt";
const [, , input, output, tuningArg] = process.argv;
const buf = readFileSync(input);
const y = new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
const t0 = performance.now();
const tuning = tuningArg !== undefined && tuningArg !== "auto" ? Number(tuningArg) : undefined;
const est = estimateTuning(y);
const t1 = performance.now();
const r = computeCqt(y, { tuning: tuning ?? est });
const t2 = performance.now();
writeFileSync(output, Buffer.from(r.data.buffer));
console.log(JSON.stringify({ frames: r.frames, tuningUsed: r.tuning, tuningEstimate: est, tuningMs: Math.round(t1 - t0), cqtMs: Math.round(t2 - t1), seconds: y.length / 22050 }));
