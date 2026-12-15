# Transcribe — Phase 0 spike scripts

These scripts check that the browser version of the Transcribe analysis gives
the same answers as the original Python models. They also build the ONNX model
files in `public/models/`. The app doesn't need any of this to run. See
`docs/transcribe-plan.md` for the plan and the Phase 0 results.

## What's here

| File | What it does |
| --- | --- |
| `make_test_songs.py` | Synthesises fourteen test songs, each with a ground-truth JSON. Six ~35 s songs: pop in 4/4, the same song tuned 30 ¢ flat, a waltz, a tempo change from 100 to 140 BPM, 5/4, and distorted Drop A power chords. Five 37–67 s key songs: C → D♭, a chorus in C between verses in A, A minor → A major, and two that must keep one key (an A minor verse with a C major chorus, and borrowed B♭ chords in C). Three meter songs: a rock chorus pushed on the "and" of 4, 16th-note funk (both must stay 4/4), and a pop song with one real 2/4 bar |
| `export_beat_small.py` | Exports the Beat This! `small0` checkpoint to ONNX (`beat-this-small0.onnx`) and checks it against PyTorch |
| `export_chords.py` | Exports lv-chordia's chord network to ONNX: seed 0 alone (`chords-s0.onnx`) and the 5-seed average (`chords-ens5.onnx`) |
| `reference.py` | Runs the original Python models on every song and writes `NAME.reference.json` and `NAME.cqt.npy` |
| `calibrate_cqt.py` | Fits the per-bin gains that make the TypeScript CQT match `librosa.hybrid_cqt` (`--write` stores them in `src/utils/transcribe/cqtCalibration.json`) |
| `chords_onnx.py` | Checks that ONNX plus the upstream decoder reproduces `lv_chordia.chord_recognition`, tests the semitone-resolution tuning fix, and dumps the head probabilities |
| `score_browser.py` | Scores the browser reports against the truth (including key sections) and against `reference.py` where a reference exists |
| `scoring.py` | Beat F-measure (±70 ms) and chord overlap scores |
| `harness/` | Node and Playwright harnesses for the TypeScript code. `chord-webgpu.cjs` compares the chord network on WebGPU and on the CPU using Chromium's software GPU |

## Models and where they come from

| File | Source | Licence |
| --- | --- | --- |
| `public/models/beat-this-small0.onnx` (10.5 MB) | Beat This! `small0.ckpt`, exported with `export_beat_small.py` | MIT (CPJKU) |
| `public/models/beat-this-final0.onnx` (83 MB, **not committed**) | `beat-this.onnx` from the `@jgorset/beat-this` GitHub release v1.0.0 | MIT |
| `public/models/chords-s0.onnx`, `chords-ens5.onnx` | lv-chordia 1.1.0 wheel (PyPI), exported with `export_chords.py` | MIT (Music X Lab) |

Notices are in `public/models/NOTICE.md`. To try the full beat model on your
own machine, download it:

```bash
curl -L -o public/models/beat-this-final0.onnx https://github.com/jgorset/beat-this/releases/download/v1.0.0/beat-this.onnx
```

Without it, the test page offers only the small model.

## Reproduce

Python 3.12. The versions that were checked are torch 2.15, librosa 1.0.1,
onnxruntime 1.32, onnx 1.23, beat-this 1.1.0 and lv-chordia 1.1.0.

```bash
uv venv -p 3.12 .venv && source .venv/bin/activate
```

```bash
uv pip install torch numpy scipy librosa soundfile onnx onnxruntime beat-this lv-chordia playwright
```

The Beat This! checkpoints come from the JKU file share that the `beat_this`
package downloads from:

```bash
mkdir -p ckpt && for f in small0 final0; do curl -L -o ckpt/$f.ckpt "https://cloud.cp.jku.at/index.php/s/7ik4RrBKTS273gp/download?path=%2F&files=$f.ckpt"; done
```

Export the models. `export_chords.py` takes the folder that holds `lv_chordia`
and the package's model cache:

```bash
python scripts/transcribe-spike/export_beat_small.py ckpt/small0.ckpt public/models/beat-this-small0.onnx
```

```bash
SITE=$(python -c "import lv_chordia,os;print(os.path.dirname(os.path.dirname(lv_chordia.__file__)))"); CACHE=$(python -c "import lv_chordia.mir.common as c;print(c.CACHE_DATA_PATH)"); python scripts/transcribe-spike/export_chords.py "$SITE" "$CACHE" public/models
```

Make the songs and the Python reference:

```bash
python scripts/transcribe-spike/make_test_songs.py songs
```

```bash
(cd scripts/transcribe-spike && python reference.py ../../songs ../../ckpt/final0.ckpt ../../ckpt/small0.ckpt)
```

Bundle the Node harnesses:

```bash
for h in cqt-harness decode-harness; do npx --yes esbuild@0.25.12 scripts/transcribe-spike/harness/$h.ts --bundle --platform=node --format=esm --outfile=harness-out/$h.mjs; done
```

Check the CQT and the chord decoder:

```bash
python scripts/transcribe-spike/calibrate_cqt.py songs harness-out/cqt-harness.mjs
```

```bash
(cd scripts/transcribe-spike && python chords_onnx.py ../../songs ../../public/models)
```

```bash
node harness-out/decode-harness.mjs songs
```

Run the test page in headless Chromium and score it:

```bash
pnpm build && mkdir -p dist/spike-songs && cp songs/*.wav dist/spike-songs/
```

```bash
pnpm preview --port 4173
```

In a second terminal:

```bash
node scripts/transcribe-spike/harness/browser-run.cjs songs small ensemble five-four-110-D metal-drop-a-160-A5 pop-120-4-4-C pop-120-4-4-C-detuned-30c tempo-change-100-140-Em waltz-96-3-4-Am
```

```bash
(cd scripts/transcribe-spike && python score_browser.py ../../songs small ensemble)
```

Add `ENGINE=webgpu` in front of `browser-run.cjs` to use Chromium's software
WebGPU adapter. It needs no GPU but is slow: a 35 s song takes about 7 minutes.

To compare WebGPU with the CPU on one song, start `pnpm dev --port 5199` and
run this in a second terminal:

```bash
node scripts/transcribe-spike/harness/chord-webgpu.cjs /songs/pop-120-4-4-C.wav /models/chords-s0.onnx webgpu
```

`songs/`, `ckpt/`, `harness-out/` and `.venv/` are scratch folders. Keep them
out of the repo.
