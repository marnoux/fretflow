"""Synthetic test songs with known beats, bars, meter, tempo, key and chords.

Copyright-free audio for the Transcribe spike: drums, bass and a chord part
(clean plucked chords, or distorted palm-muted power chords for the metal
song), rendered at 44.1 kHz with a ground-truth JSON next to each WAV.

    python make_test_songs.py OUT_DIR
"""

import json
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

SR = 44100
RNG = np.random.default_rng(7)

NOTE = {"C": 0, "C#": 1, "Db": 1, "D": 2, "Eb": 3, "D#": 3, "E": 4, "F": 5,
        "F#": 6, "Gb": 6, "G": 7, "Ab": 8, "G#": 8, "A": 9, "Bb": 10, "A#": 10, "B": 11}
QUALITY = {"maj": [0, 4, 7], "min": [0, 3, 7], "7": [0, 4, 7, 10], "min7": [0, 3, 7, 10],
           "maj7": [0, 4, 7, 11], "5": [0, 7, 12]}


def hz(midi):
    return 440.0 * 2 ** ((midi - 69) / 12)


def pluck(freq, dur, bright=1.0, decay=1.6):
    """Additive plucked string with slight inharmonicity."""
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for h in range(1, 16):
        f = freq * h * np.sqrt(1 + 0.0004 * h * h)
        if f > SR / 2.2:
            break
        amp = (1 / h) * np.exp(-(h - 1) * 0.18 / bright)
        out += amp * np.exp(-t * decay * (1 + 0.35 * h)) * np.sin(2 * np.pi * f * t + RNG.uniform(0, 6.28))
    attack = np.minimum(1, t / 0.004)
    return out * attack


def kick(dur=0.35):
    t = np.arange(int(dur * SR)) / SR
    f = 50 + 90 * np.exp(-t * 35)
    phase = 2 * np.pi * np.cumsum(f) / SR
    return np.sin(phase) * np.exp(-t * 9) + 0.15 * RNG.normal(size=t.size) * np.exp(-t * 200)


def snare(dur=0.25):
    t = np.arange(int(dur * SR)) / SR
    noise = RNG.normal(size=t.size)
    noise = np.convolve(noise, [1, -0.6], mode="same")
    return 0.5 * noise * np.exp(-t * 18) + 0.5 * np.sin(2 * np.pi * 190 * t) * np.exp(-t * 25)


def hat(dur=0.06):
    t = np.arange(int(dur * SR)) / SR
    noise = np.diff(RNG.normal(size=t.size + 1))
    return 0.25 * noise * np.exp(-t * 70)


def crash(dur=1.2):
    t = np.arange(int(dur * SR)) / SR
    noise = np.diff(RNG.normal(size=t.size + 1))
    return 0.5 * noise * np.exp(-t * 3.5)


def add(buf, sig, at, gain=1.0):
    i = int(round(at * SR))
    if i >= buf.size:
        return
    j = min(buf.size, i + sig.size)
    buf[i:j] += gain * sig[: j - i]


def chord_pcs(name):
    if name == "N":
        return None, []
    root, quality = name.split(":")
    r = NOTE[root]
    return r, [(r + i) for i in QUALITY[quality]]


def render(song):
    """song: dict(name, sections=[{bpm, beats_per_bar, bars:[chord,...]}], style, key, keys, lead_in, detune_cents)

    keys: [{fromBar, key}] when the key changes; defaults to one section in `key`.
    """
    lead_in = song.get("lead_in", 0.5)
    detune = 2 ** (song.get("detune_cents", 0) / 1200)
    beats, downbeats, bars, tempo, meter = [], [], [], [], []
    t = lead_in
    bar_index = 0
    for section in song["sections"]:
        spb = 60.0 / section["bpm"]
        tempo.append({"fromBar": bar_index + 1, "bpm": section["bpm"]})
        meter.append({"fromBar": bar_index + 1, "beatsPerBar": section["beats_per_bar"]})
        for chord in section["bars"]:
            bar_start = t
            downbeats.append(round(bar_start, 4))
            for b in range(section["beats_per_bar"]):
                beats.append(round(t, 4))
                t += spb
            bars.append({"bar": bar_index + 1, "start": round(bar_start, 4), "end": round(t, 4),
                         "beats": section["beats_per_bar"], "bpm": section["bpm"], "chord": chord,
                         "push": section.get("push", False)})
            bar_index += 1
    total = t + 2.0
    n = int(total * SR)
    drums, bass, harm = np.zeros(n), np.zeros(n), np.zeros(n)
    style = song["style"]

    for k, bar in enumerate(bars):
        if style in ("push", "funk"):
            render_syncopated(style, bars, k, drums, bass, harm, detune)
            continue
        bpb, spb = bar["beats"], 60.0 / bar["bpm"]
        root, pcs = chord_pcs(bar["chord"])
        for b in range(bpb):
            bt = bar["start"] + b * spb
            # drums
            if style == "metal":
                add(drums, kick(0.18), bt, 0.9)
                add(drums, kick(0.18), bt + spb / 2, 0.8)
                if b % 2 == 1:
                    add(drums, snare(), bt, 0.9)
            elif style == "waltz":
                add(drums, kick() if b == 0 else snare(0.15), bt, 0.9 if b == 0 else 0.4)
            else:
                if b % 2 == 0:
                    add(drums, kick(), bt, 1.0)
                else:
                    add(drums, snare(), bt, 0.8)
            for e in range(2):
                add(drums, hat(), bt + e * spb / 2, 0.6 if e == 0 else 0.35)
            if root is None:
                continue
            # bass and chords
            if style == "metal":
                low = 33 + ((root - 9) % 12)  # A1 = 33 (7-string Drop A low string)
                for e in range(2):
                    at = bt + e * spb / 2
                    for midi in (low, low + 7, low + 12):
                        add(harm, pluck(hz(midi) * detune, spb / 2 * 0.9, bright=2.0, decay=6.0), at, 0.5)
                    add(bass, pluck(hz(low - 12 + 12) * detune, spb / 2 * 0.9, decay=4), at, 0.6)
            else:
                bass_midi = 36 + root if root < 8 else 24 + root
                if b == 0 or (style == "pop" and b == 2):
                    add(bass, pluck(hz(bass_midi) * detune, spb * 1.8, bright=0.6, decay=1.2), bt, 0.9)
                strum = b == 0 or (style == "pop" and b == 2) or style == "waltz" and b > 0
                if strum:
                    voicing = sorted({52 + ((p - 4) % 12) for p in pcs} | {64 + ((p - 4) % 12) for p in pcs[:3]})
                    for i, midi in enumerate(voicing):
                        add(harm, pluck(hz(midi) * detune, spb * (2.0 if b == 0 else 1.0)), bt + i * 0.012, 0.35)

    if style == "metal":
        harm = np.tanh(harm * 6.0) * 0.35
        harm = np.convolve(harm, np.ones(3) / 3, mode="same")
    mix = drums * 0.5 + bass * 0.45 + harm * 0.8
    # small room
    delayed = np.zeros_like(mix)
    for d, g in ((0.031, 0.25), (0.047, 0.18), (0.071, 0.12)):
        k = int(d * SR)
        delayed[k:] += g * mix[:-k]
    mix = mix + delayed
    mix /= np.max(np.abs(mix)) * 1.12
    for bar in bars:
        del bar["push"]
    return mix.astype(np.float32), {
        "name": song["name"], "sampleRate": SR, "duration": round(total, 3), "key": song["key"],
        "keys": song.get("keys", [{"fromBar": 1, "key": song["key"]}]),
        "detuneCents": song.get("detune_cents", 0), "beats": beats, "downbeats": downbeats,
        "bars": bars, "tempo": tempo, "meter": meter,
    }


def strum(harm, pcs, at, dur, detune, gain=0.35):
    voicing = sorted({52 + ((p - 4) % 12) for p in pcs} | {64 + ((p - 4) % 12) for p in pcs[:3]})
    for i, midi in enumerate(voicing):
        add(harm, pluck(hz(midi) * detune, dur, decay=3.0 if dur < 0.4 else 1.6), at + i * 0.008, gain)


def render_syncopated(style, bars, k, drums, bass, harm, detune):
    """4/4 bars that hide the downbeat.

    push: rock with the next chord pushed onto the "and" of 4 (kick, crash, chord), so a
    pushed bar's beat 1 is not struck at all. funk: 16th-note hats, a kick on "the one" but
    chord stabs and bass on 16th off-beats, with each chord change a 16th early.
    """
    bar = bars[k]
    spb = 60.0 / bar["bpm"]
    at = lambda beat: bar["start"] + beat * spb  # noqa: E731 - beat in the bar, from 0
    root, pcs = chord_pcs(bar["chord"])
    nxt = bars[k + 1] if k + 1 < len(bars) else None
    n_root, n_pcs = chord_pcs(nxt["chord"]) if nxt else (None, [])
    pushed_into = k > 0 and bar["push"]  # this bar's chord already arrived on the last "and"
    pushing = nxt is not None and nxt["push"]
    bass_of = lambda r: 36 + r if r < 8 else 24 + r  # noqa: E731
    if style == "push":
        for e in range(8):
            add(drums, hat(), at(e / 2), 0.55 if e % 2 == 0 else 0.3)
        for beat in (1, 3):
            add(drums, snare(), at(beat), 0.8)
        kicks = [1.5, 2] + ([] if pushed_into else [0])
        for beat in kicks:
            add(drums, kick(), at(beat), 1.0)
        if not pushed_into:
            add(bass, pluck(hz(bass_of(root)) * detune, spb * 1.4, bright=0.6, decay=1.2), at(0), 0.9)
            strum(harm, pcs, at(0), spb * 1.4, detune)
        add(bass, pluck(hz(bass_of(root)) * detune, spb * 0.45, bright=0.6, decay=2.0), at(1.5), 0.8)
        add(bass, pluck(hz(bass_of(root)) * detune, spb * 1.4, bright=0.6, decay=1.2), at(2), 0.9)
        strum(harm, pcs, at(1.5), spb * 0.45, detune, 0.3)
        strum(harm, pcs, at(2), spb * 1.4, detune)
        if pushing:
            add(drums, kick(), at(3.5), 1.0)
            add(drums, crash(), at(3.5), 0.9)
            add(bass, pluck(hz(bass_of(n_root)) * detune, spb * 2.0, bright=0.6, decay=1.0), at(3.5), 0.9)
            strum(harm, n_pcs, at(3.5), spb * 2.0, detune, 0.4)
    else:  # funk
        for e in range(16):
            add(drums, hat(0.04), at(e / 4), 0.45 if e % 4 == 0 else 0.25 if e % 2 == 0 else 0.15)
        for beat in (0, 0.75, 2.5):
            add(drums, kick(0.25), at(beat), 1.0)
        for beat in (1, 3):
            add(drums, snare(), at(beat), 0.85)
        for beat in (1.75, 3.25):
            add(drums, snare(0.1), at(beat), 0.15)
        for beat in (0.75, 1.5, 2.5, 3.0):
            add(bass, pluck(hz(bass_of(root)) * detune, spb * 0.4, bright=0.8, decay=3.0), at(beat), 0.85)
        if not pushed_into:
            add(bass, pluck(hz(bass_of(root)) * detune, spb * 0.4, bright=0.8, decay=3.0), at(0), 0.85)
        for beat in (0.5, 1.25, 2.25, 2.75, 3.5):
            strum(harm, pcs, at(beat), spb * 0.2, detune, 0.3)
        if pushing:
            add(bass, pluck(hz(bass_of(n_root)) * detune, spb * 0.5, bright=0.8, decay=3.0), at(3.75), 0.85)
            strum(harm, n_pcs, at(3.75), spb * 0.5, detune, 0.35)


SONGS = [
    {"name": "pop-120-4-4-C", "style": "pop", "key": "C major",
     "sections": [{"bpm": 120, "beats_per_bar": 4, "bars": ["C:maj", "G:maj", "A:min", "F:maj"] * 4}]},
    {"name": "pop-120-4-4-C-detuned-30c", "style": "pop", "key": "C major", "detune_cents": -30,
     "sections": [{"bpm": 120, "beats_per_bar": 4, "bars": ["C:maj", "G:maj", "A:min", "F:maj"] * 4}]},
    {"name": "waltz-96-3-4-Am", "style": "waltz", "key": "A minor",
     "sections": [{"bpm": 96, "beats_per_bar": 3, "bars": ["A:min", "D:min", "E:7", "A:min"] * 4}]},
    {"name": "tempo-change-100-140-Em", "style": "pop", "key": "E minor",
     "sections": [{"bpm": 100, "beats_per_bar": 4, "bars": ["E:min", "C:maj", "G:maj", "D:maj"] * 2},
                  {"bpm": 140, "beats_per_bar": 4, "bars": ["E:min", "C:maj", "G:maj", "D:maj"] * 2}]},
    {"name": "five-four-110-D", "style": "pop", "key": "D major",
     "sections": [{"bpm": 110, "beats_per_bar": 5, "bars": ["D:maj", "B:min", "G:maj", "A:maj"] * 3}]},
    {"name": "metal-drop-a-160-A5", "style": "metal", "key": "A minor",
     "sections": [{"bpm": 160, "beats_per_bar": 4,
                   "bars": ["A:5", "A:5", "F:5", "G:5", "A:5", "Bb:5", "A:5", "G:5"] * 2}]},
    # Key changes, and two songs that must keep one key
    {"name": "key-up-semitone-C-Db", "style": "pop", "key": "C major",
     "keys": [{"fromBar": 1, "key": "C major"}, {"fromBar": 17, "key": "Db major"}],
     "sections": [{"bpm": 120, "beats_per_bar": 4,
                   "bars": ["C:maj", "G:maj", "A:min", "F:maj"] * 4 + ["Db:maj", "Ab:maj", "Bb:min", "Gb:maj"] * 4}]},
    {"name": "key-chorus-A-C-A", "style": "pop", "key": "A major",
     "keys": [{"fromBar": 1, "key": "A major"}, {"fromBar": 9, "key": "C major"}, {"fromBar": 17, "key": "A major"}],
     "sections": [{"bpm": 120, "beats_per_bar": 4,
                   "bars": ["A:maj", "E:maj", "F#:min", "D:maj"] * 2 + ["C:maj", "G:maj", "A:min", "F:maj"] * 2
                   + ["A:maj", "E:maj", "F#:min", "D:maj"] * 2}]},
    {"name": "key-parallel-Am-A", "style": "pop", "key": "A minor",
     "keys": [{"fromBar": 1, "key": "A minor"}, {"fromBar": 9, "key": "A major"}],
     "sections": [{"bpm": 110, "beats_per_bar": 4,
                   "bars": ["A:min", "G:maj", "F:maj", "E:maj"] * 2 + ["A:maj", "D:maj", "E:maj", "A:maj"] * 2}]},
    {"name": "key-relative-Am-C-one-key", "style": "pop", "key": "A minor",
     "sections": [{"bpm": 120, "beats_per_bar": 4,
                   "bars": ["A:min", "F:maj", "C:maj", "G:maj"] * 4 + ["C:maj", "G:maj", "A:min", "F:maj"] * 4}]},
    {"name": "key-borrowed-bVII-C-one-key", "style": "pop", "key": "C major",
     "sections": [{"bpm": 120, "beats_per_bar": 4,
                   "bars": ["C:maj", "G:maj", "A:min", "F:maj", "C:maj", "Bb:maj", "F:maj", "C:maj"] * 3}]},
    # Syncopated 4/4 (the bars must stay 4/4) and one real 2/4 bar (which should be found)
    {"name": "syncopated-push-128-Em", "style": "push", "key": "E minor",
     "sections": [{"bpm": 128, "beats_per_bar": 4, "bars": ["E:min", "C:maj", "G:maj", "D:maj"] * 2},
                  {"bpm": 128, "beats_per_bar": 4, "push": True, "bars": ["E:min", "C:maj", "G:maj", "D:maj"] * 4},
                  {"bpm": 128, "beats_per_bar": 4, "bars": ["E:min", "C:maj", "G:maj", "D:maj"] * 2}]},
    {"name": "syncopated-funk-100-Am", "style": "funk", "key": "A minor",
     "sections": [{"bpm": 100, "beats_per_bar": 4, "push": True,
                   "bars": ["A:min7", "A:min7", "D:7", "D:7"] * 4}]},
    {"name": "pop-4-4-with-one-2-4-bar", "style": "pop", "key": "C major",
     "sections": [{"bpm": 120, "beats_per_bar": 4, "bars": ["C:maj", "G:maj", "A:min", "F:maj"] * 2},
                  {"bpm": 120, "beats_per_bar": 2, "bars": ["G:maj"]},
                  {"bpm": 120, "beats_per_bar": 4, "bars": ["C:maj", "G:maj", "A:min", "F:maj"] * 2}]},
]

if __name__ == "__main__":
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    for song in SONGS:
        audio, truth = render(song)
        sf.write(out / f"{song['name']}.wav", audio, SR, subtype="PCM_16")
        (out / f"{song['name']}.json").write_text(json.dumps(truth, indent=1))
        print(song["name"], f"{truth['duration']:.1f}s", len(truth["bars"]), "bars")
