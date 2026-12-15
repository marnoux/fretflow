/**
 * Checks the TypeScript chord decoder against lv-chordia's own: decodes the
 * head probabilities chords_onnx.py dumped and compares with the segments in
 * each .reference.json.
 *
 *   node decode-harness.mjs SONG_DIR
 *
 * Bundle first (see ../README.md).
 */
import { readFileSync, readdirSync } from "node:fs";
import { chordObservations, decodeChordPath, pathToSegments, HEAD_SIZES, type ChordHeads, type HeadName } from "../../../src/utils/transcribe/chordDecoder";
const dir = process.argv[2];
for (const f of readdirSync(dir).filter((n) => n.endsWith(".reference.json")).sort()) {
  const name = f.replace(".reference.json", "");
  const ref = JSON.parse(readFileSync(`${dir}/${f}`, "utf8"));
  const heads: Partial<ChordHeads> = {};
  let frames = 0;
  for (const h of Object.keys(HEAD_SIZES) as HeadName[]) {
    const b = readFileSync(`${dir}/${name}.probs.${h}.f32`);
    heads[h] = new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
    frames = heads[h]!.length / HEAD_SIZES[h];
  }
  heads.frames = frames;
  const t0 = performance.now();
  const obs = chordObservations(heads as ChordHeads);
  const segs = pathToSegments(decodeChordPath(obs, frames));
  const ms = performance.now() - t0;
  const mine = segs.map((s) => `${s.start.toFixed(2)}-${s.end.toFixed(2)} ${s.label}`);
  const theirs = ref.chords.map((s: any) => `${s.start_time.toFixed(2)}-${s.end_time.toFixed(2)} ${s.chord}`);
  const same = mine.length === theirs.length && mine.every((m, i) => m === theirs[i]);
  console.log(name.padEnd(28), "identical:", same, `${segs.length} segments, ${ms.toFixed(0)} ms`);
  if (!same) console.log(mine.slice(0, 6), theirs.slice(0, 6));
}
