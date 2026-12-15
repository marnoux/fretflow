"""Score browser spike reports against ground truth and the Python reference.

    python score_browser.py SONG_DIR [BEAT_MODEL] [CHORD_MODEL]
"""

import json
import sys
from pathlib import Path

from scoring import f_measure, parse, score_beats, score_chords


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
        ref = json.loads((song_dir / f"{name}.reference.json").read_text())
        a = json.loads(report_file.read_text())["analysis"]
        used_downbeats = [bar["start"] for bar in a["rhythm"]["bars"]]
        b = score_beats(truth, a["beats"], used_downbeats)
        raw_down = score_beats(truth, a["beats"], a["downbeats"])["downbeatF"]
        check = a.get("meterCheck") or {}
        check_text = (f"main {check['beatsPerBar']} c={check['contrast']:.2f} tracker-reg={check['regularity']:.2f}"
                      f" steady={check.get('steadiness', 0):.2f}"
                      f"{' counted, ' + str(check.get('meterChanges')) + ' changes' if check.get('counted') else ''}") if check else "-"
        same_as_py = f_measure(ref[ref_key]["beats"], a["beats"], window=0.02)
        chords_free = score_chords(truth, segs(a["chordSegmentsFree"]))
        chords_beat = score_chords(truth, segs(a["chordSegments"]))
        chords_bars = score_chords(truth, bar_segments(a))
        power = [p["quality"] == "power" for bar in a["bars"] for p in bar["parts"]]
        truth_power = all(bar["chord"].endswith(":5") for bar in truth["bars"])
        meter = a["rhythm"]["timeSignature"]
        true_meter = f"{truth['meter'][0]['beatsPerBar']}/4"
        tempo = "; ".join(f"{s['fromBar']}-{s['toBar']}:{s['bpm']:.1f}" for s in a["rhythm"]["tempoSections"])
        true_tempo = "; ".join(f"{t['fromBar']}:{t['bpm']}" for t in truth["tempo"])
        key = a["keys"][0]["name"]
        print(f"{name:28s} beatF {b['beatF']:.2f} downF {b['downbeatF']:.2f} (tracker {raw_down:.2f}) (=py {same_as_py:.2f})"
              f" | meter {meter} (true {true_meter}; {check_text}) | tempo {tempo} (true {true_tempo})"
              f" | key {key} (true {truth['key']}) | tuning {a['tuning']['cents']:+d}c (true {truth['detuneCents']:+d})"
              f" | chords majmin free {chords_free['majmin']:.2f} beat-aware {chords_beat['majmin']:.2f} per-bar {chords_bars['majmin']:.2f}"
              f" | power {sum(power)}/{len(power)} (truth {'all' if truth_power else 'none'})")
