"""Scores for the Transcribe spike: beat/downbeat F-measure and chord overlap."""

import numpy as np

NOTE = {"C": 0, "C#": 1, "Db": 1, "D": 2, "Eb": 3, "D#": 3, "E": 4, "F": 5, "F#": 6, "Gb": 6,
        "G": 7, "Ab": 8, "G#": 8, "A": 9, "Bb": 10, "A#": 10, "B": 11}


def f_measure(reference, estimate, window=0.07):
    reference, estimate = np.asarray(reference), np.asarray(estimate)
    if len(reference) == 0 or len(estimate) == 0:
        return 0.0
    used = np.zeros(len(estimate), bool)
    hits = 0
    for r in reference:
        d = np.abs(estimate - r)
        d[used] = np.inf
        i = int(np.argmin(d))
        if d[i] <= window:
            used[i] = True
            hits += 1
    p, r = hits / len(estimate), hits / len(reference)
    return 0.0 if p + r == 0 else 2 * p * r / (p + r)


def score_beats(truth, beats, downbeats):
    return {"beatF": f_measure(truth["beats"], beats), "downbeatF": f_measure(truth["downbeats"], downbeats)}


def parse(label):
    """'C:maj' / 'C' / 'C:min7/b7' / 'N' -> (root pc or None, 'maj'|'min'|'5'|None)"""
    if label in ("N", "X", None):
        return None, None
    root, _, quality = label.partition(":")
    pc = NOTE[root]
    quality = quality.split("/")[0]
    if quality.startswith("min") or quality == "hdim7" or quality.startswith("dim"):
        return pc, "min"
    if quality == "5":
        return pc, "5"
    return pc, "maj"


def label_at(segments, t, key=("start_time", "end_time", "chord")):
    for s in segments:
        if s[key[0]] <= t < s[key[1]]:
            return s[key[2]]
    return "N"


def score_chords(truth, segments, step=0.05):
    """Fraction of time (within bars) where root matches, and root+maj/min matches.
    Power chords (truth '5') count as a match for either major or minor."""
    root_ok = majmin_ok = total = 0
    for bar in truth["bars"]:
        t_root, t_q = parse(bar["chord"])
        for t in np.arange(bar["start"] + step / 2, bar["end"], step):
            e_root, e_q = parse(label_at(segments, t))
            total += 1
            if e_root == t_root:
                root_ok += 1
                if t_q == "5" or e_q == t_q:
                    majmin_ok += 1
    return {"root": root_ok / total, "majmin": majmin_ok / total}
