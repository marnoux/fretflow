"""Chord pipeline on the exported ONNX models, decoded with lv-chordia's own HMM.

Checks that (1) the ONNX ensemble + upstream decoder reproduces
`lv_chordia.chord_recognition`, and (2) estimating tuning at semitone
resolution (instead of librosa's ±1/6-semitone window at 36 bins per octave)
fixes songs tuned 20-50 cents off, such as 432 Hz recordings.
Also dumps the ONNX head probabilities so the TypeScript decoder can be
compared against the upstream one.

    python chords_onnx.py SONG_DIR MODEL_DIR
"""

import json
import sys
from pathlib import Path
import importlib.resources

import librosa
import numpy as np
import onnxruntime as ort
from lv_chordia.extractors.xhmm_ismir import XHMMDecoder

from scoring import score_chords

HEADS = ["triad", "bass", "seventh", "ninth", "eleventh", "thirteenth"]


def decoder():
    with importlib.resources.path("lv_chordia.data", "submission_chord_list.txt") as f:
        return XHMMDecoder(template_file=str(f))


class Entry:  # the bits of mir.DataEntry the decoder reads
    class prop:
        sr = 22050
        hop_length = 512


def decode(hmm, probs):
    segs = hmm.decode_to_chordlab(Entry, probs, False)
    return [{"start_time": round(a, 2), "end_time": round(b, 2), "chord": c} for a, b, c in segs]


def run(session, cqt):
    return session.run(None, {"cqt": cqt[None].astype(np.float32)})


def hybrid(y, tuning):
    return np.abs(librosa.hybrid_cqt(y, sr=22050, hop_length=512, fmin=librosa.note_to_hz("F#0"), n_bins=288,
                                     bins_per_octave=36, tuning=tuning)).T.astype(np.float32)


if __name__ == "__main__":
    song_dir, model_dir = Path(sys.argv[1]), Path(sys.argv[2])
    sessions = {m: ort.InferenceSession(str(model_dir / f"chords-{m}.onnx")) for m in ("ens5", "s0")}
    hmm = decoder()
    for wav in sorted(song_dir.glob("*.wav")):
        truth = json.loads(wav.with_suffix(".json").read_text())
        ref = json.loads(wav.with_suffix(".reference.json").read_text())
        y = np.fromfile(wav.with_suffix(".22k.f32"), dtype=np.float32)
        cqt = np.load(wav.with_suffix(".cqt.npy"))
        probs = run(sessions["ens5"], cqt)
        same = decode(hmm, probs) == ref["chords"]
        for head, p in zip(HEADS, probs):
            p.astype(np.float32).tofile(wav.with_suffix(f".probs.{head}.f32"))
        semitone = float(librosa.estimate_tuning(y=y, sr=22050, bins_per_octave=12))
        cqt12 = hybrid(y, semitone * 3)
        ens12 = score_chords(truth, decode(hmm, run(sessions["ens5"], cqt12)))
        s0_12 = score_chords(truth, decode(hmm, run(sessions["s0"], cqt12)))
        base = score_chords(truth, ref["chords"])
        print(f"{wav.stem:28s} onnx==upstream {same} | upstream majmin {base['majmin']:.2f}"
              f" | semitone tuning {semitone * 100:+.0f}c: ens5 {ens12['majmin']:.2f} s0 {s0_12['majmin']:.2f}")
