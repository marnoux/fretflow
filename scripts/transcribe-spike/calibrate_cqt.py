"""Fit and check the browser CQT against librosa.hybrid_cqt.

For each test song: write the 22,050 Hz mono samples librosa loads, run the
TypeScript CQT on them through a Node harness (same tuning as the reference),
then fit one gain per bin by least squares and report how close the two
spectra are. With --write, stores the gains in
src/utils/transcribe/cqtCalibration.json.

    python calibrate_cqt.py SONG_DIR HARNESS_MJS [--write]
"""

import json
import subprocess
import sys
from pathlib import Path

import librosa
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
CALIBRATION = ROOT / "src/utils/transcribe/cqtCalibration.json"

if __name__ == "__main__":
    song_dir, harness = Path(sys.argv[1]), sys.argv[2]
    write = "--write" in sys.argv
    current = np.array(json.loads(CALIBRATION.read_text())["gains"])
    pairs = []
    for wav in sorted(song_dir.glob("*.wav")):
        ref = json.loads(wav.with_suffix(".reference.json").read_text())
        y, _ = librosa.load(wav, sr=22050, mono=True)
        raw = wav.with_suffix(".22k.f32")
        y.astype(np.float32).tofile(raw)
        out = wav.with_suffix(".jscqt.f32")
        info = json.loads(subprocess.check_output(["node", harness, str(raw), str(out), str(ref["tuning"])]))
        mine = np.fromfile(out, dtype=np.float32).reshape(info["frames"], 288) / current  # undo old gains
        theirs = np.load(wav.with_suffix(".cqt.npy"))
        n = min(len(mine), len(theirs))
        pairs.append((wav.stem, mine[:n], theirs[:n], info))

    mine_all = np.concatenate([p[1] for p in pairs])
    theirs_all = np.concatenate([p[2] for p in pairs])
    gains = (mine_all * theirs_all).sum(0) / np.maximum((mine_all ** 2).sum(0), 1e-20)

    for name, mine, theirs, info in pairs:
        fitted = mine * gains
        num = np.linalg.norm(fitted - theirs)
        rel = num / np.linalg.norm(theirs)
        per_bin = [np.corrcoef(fitted[:, k], theirs[:, k])[0, 1] for k in range(18, 270)]
        print(f"{name:28s} frames {info['frames']} cqt {info['cqtMs']} ms tuning(js) {info['tuningEstimate']:+.2f}"
              f" ref {json.loads((Path(sys.argv[1]) / (name + '.reference.json')).read_text())['tuning']:+.2f}"
              f" | rel err {rel:.3f} | min bin corr {min(per_bin):.3f} median {np.median(per_bin):.4f}")
    print("gain range", float(gains.min()), float(gains.max()), "pseudo-region gains", gains[240:244])
    if write:
        CALIBRATION.write_text(json.dumps({
            "note": "Per-bin gains matching librosa.hybrid_cqt; fitted by scripts/transcribe-spike/calibrate_cqt.py",
            "librosa": librosa.__version__,
            "gains": [round(float(g), 6) for g in gains],
        }))
        print("wrote", CALIBRATION)
