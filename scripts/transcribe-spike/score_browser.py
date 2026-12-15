"""Score browser spike reports against ground truth and the Python reference.

    python score_browser.py SONG_DIR [BEAT_MODEL] [CHORD_MODEL]
"""

import json
import sys
from pathlib import Path

from scoring import NOTE, f_measure, parse, score_beats, score_chords


def bar_segments(analysis):
    """Chord-per-bar result as time segments."""
    out = []
    bars = {b["number"]: b for b in analysis["rhythm"]["bars"]}
    for bar in analysis["bars"]:
        info = bars[bar["bar"]]
        times = info["beatTimes"] + [info["end"]]
        for part in bar["parts"]:
            start = times[part["startBeat"]]
            end = times[min(len(times) - 1, part["startBeat"] + part["beats"])]
            label = "N" if part["rootPc"] is None else f"{'C C# D Eb E F F# G Ab A Bb B'.split()[part['rootPc']]}:" + \
                ("5" if part["quality"] == "power" else "min" if part["quality"] in ("min", "min7", "dim", "min7b5", "dim7") else "maj")
            out.append({"start_time": start, "end_time": end, "chord": label})
    return out


def key_id(name):
    """'D♭ major' / 'Db major' -> (pitch class, mode)"""
    tonic, mode = name.replace("♭", "b").replace("♯", "#").split()
    return NOTE[tonic], mode


def score_keys(truth, analysis):
    """Key sections against the truth: the same key signatures in the same order, each change
    within a bar; exact when the major/minor naming matches too."""
    true_keys = truth.get("keys") or [{"fromBar": 1, "key": truth["key"]}]
    found = analysis.get("keySections") or [{"fromBar": 1, "key": analysis["keys"][0]}]
    def signature(key):  # pitch class of the major tonic: C major and A minor are both 0
        pc, mode = key
        return pc if mode == "major" else (pc + 3) % 12

    pairs = list(zip(found, true_keys))
    same_changes = len(found) == len(true_keys) and all(
        signature(key_id(f["key"]["name"])) == signature(key_id(t["key"])) and abs(f["fromBar"] - t["fromBar"]) <= 1
        for f, t in pairs)
    exact = same_changes and all(key_id(f["key"]["name"]) == key_id(t["key"]) for f, t in pairs)
    verdict = "OK" if exact else "OK (relative key named)" if same_changes else "WRONG"
    text = ", ".join(f"{f['fromBar']}:{f['key']['name']}" for f in found)
    true_text = ", ".join(f"{t['fromBar']}:{t['key']}" for t in true_keys)
    return verdict, text, true_text


def runs(lengths):
    """[4, 4, 2, 4] -> '2×4 1×2 1×4' (bars × beats per bar)"""
    out = []
    for n in lengths:
        if out and out[-1][1] == n:
            out[-1][0] += 1
        else:
            out.append([1, n])
    return " ".join(f"{count}×{n}" for count, n in out)


def segs(list_):
    return [{"start_time": s["start"], "end_time": s["end"], "chord": s["label"]} for s in list_]


if __name__ == "__main__":
    song_dir = Path(sys.argv[1])
    beat_model = sys.argv[2] if len(sys.argv) > 2 else "small"
    chord_model = sys.argv[3] if len(sys.argv) > 3 else "ensemble"
    ref_key = {"small": "small0", "full": "final0"}[beat_model]
    print(f"beats={beat_model} chords={chord_model}")
    for truth_file in sorted(song_dir.glob("*.json")):
        if truth_file.name.count(".") > 1:
            continue
        name = truth_file.stem
        report_file = song_dir / f"{name}.browser.{beat_model}.{chord_model}.json"
        if not report_file.exists():
            continue
        truth = json.loads(truth_file.read_text())
        ref_file = song_dir / f"{name}.reference.json"
        ref = json.loads(ref_file.read_text()) if ref_file.exists() else None
        a = json.loads(report_file.read_text())["analysis"]
        used_downbeats = [bar["start"] for bar in a["rhythm"]["bars"]]
        b = score_beats(truth, a["beats"], used_downbeats)
        raw_down = score_beats(truth, a["beats"], a["downbeats"])["downbeatF"]
        check = a.get("meterCheck") or {}
        check_text = (f"main {check['beatsPerBar']} c={check['contrast']:.2f} tracker-reg={check['regularity']:.2f}"
                      f" steady={check.get('steadiness', 0):.2f}"
                      f"{' counted, ' + str(check.get('meterChanges')) + ' changes' if check.get('counted') else ''}") if check else "-"
        same_as_py = f"{f_measure(ref[ref_key]['beats'], a['beats'], window=0.02):.2f}" if ref else "-"
        chords_free = score_chords(truth, segs(a["chordSegmentsFree"]))
        chords_beat = score_chords(truth, segs(a["chordSegments"]))
        chords_bars = score_chords(truth, bar_segments(a))
        power = [p["quality"] == "power" for bar in a["bars"] for p in bar["parts"]]
        truth_power = all(bar["chord"].endswith(":5") for bar in truth["bars"])
        meter = runs([bar["beatsInBar"] for bar in a["rhythm"]["bars"] if not bar["incomplete"]])
        true_meter = runs([bar["beats"] for bar in truth["bars"]])
        tempo = "; ".join(f"{s['fromBar']}-{s['toBar']}:{s['bpm']:.1f}" for s in a["rhythm"]["tempoSections"])
        true_tempo = "; ".join(f"{t['fromBar']}:{t['bpm']}" for t in truth["tempo"])
        keys_ok, keys_text, true_keys = score_keys(truth, a)
        print(f"{name:28s} beatF {b['beatF']:.2f} downF {b['downbeatF']:.2f} (tracker {raw_down:.2f}) (=py {same_as_py})"
              f" | meter {meter} (true {true_meter}; {check_text}) | tempo {tempo} (true {true_tempo})"
              f" | keys {keys_ok} {keys_text} (true {true_keys}) | tuning {a['tuning']['cents']:+d}c (true {truth['detuneCents']:+d})"
              f" | chords majmin free {chords_free['majmin']:.2f} beat-aware {chords_beat['majmin']:.2f} per-bar {chords_bars['majmin']:.2f}"
              f" | power {sum(power)}/{len(power)} (truth {'all' if truth_power else 'none'})")
