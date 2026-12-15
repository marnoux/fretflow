"""Reference outputs from the original Python models, and scoring.

Runs the upstream Beat This! (final0 and small0 checkpoints) and lv-chordia
(5-model ensemble + HMM) on each WAV, writes `<name>.reference.json`, and
scores both against the ground truth from make_test_songs.py. Also writes the
librosa hybrid CQT (`<name>.cqt.npy`) used to calibrate the browser CQT.

    python reference.py SONG_DIR FINAL0_CKPT SMALL0_CKPT
"""

import json
import sys
from pathlib import Path

import librosa
import numpy as np

from scoring import score_beats, score_chords

if __name__ == "__main__":
    song_dir, final0, small0 = Path(sys.argv[1]), sys.argv[2], sys.argv[3]
    from beat_this.inference import Audio2Beats
    from lv_chordia import chord_recognition

    trackers = {"final0": Audio2Beats(final0), "small0": Audio2Beats(small0)}
    for wav in sorted(song_dir.glob("*.wav")):
        truth = json.loads(wav.with_suffix(".json").read_text())
        y, sr = librosa.load(wav, sr=22050, mono=True)
        out = {"name": wav.stem}
        for label, tracker in trackers.items():
            beats, downbeats = tracker(y, sr)
            out[label] = {"beats": [round(float(b), 4) for b in beats],
                          "downbeats": [round(float(d), 4) for d in downbeats]}
        tuning = librosa.estimate_tuning(y=y, sr=sr, bins_per_octave=36)
        cqt = np.abs(librosa.hybrid_cqt(y, sr=sr, hop_length=512, fmin=librosa.note_to_hz("F#0"),
                                        n_bins=288, bins_per_octave=36, tuning=tuning)).T.astype(np.float32)
        np.save(wav.with_suffix(".cqt.npy"), cqt)
        out["tuning"] = float(tuning)
        out["chords"] = chord_recognition(str(wav))
        wav.with_suffix(".reference.json").write_text(json.dumps(out, indent=1))

        line = [f"{wav.stem:28s} tuning {tuning:+.2f}"]
        for label in trackers:
            s = score_beats(truth, out[label]["beats"], out[label]["downbeats"])
            line.append(f"{label}: beatF {s['beatF']:.2f} downF {s['downbeatF']:.2f}")
        c = score_chords(truth, out["chords"])
        line.append(f"chords root {c['root']:.2f} majmin {c['majmin']:.2f}")
        print(" | ".join(line))
