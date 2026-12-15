# Model notices

These ONNX files are format conversions of published, MIT-licensed weights.
The trained weights are unchanged.

| File | Source |
|---|---|
| `beat-this-small0.onnx` | Beat This! `small0` checkpoint, exported by `scripts/transcribe-spike/export_beat_small.py` |
| `beat-this-final0.onnx` (not committed) | Beat This! `final0`, ONNX export by Johannes Gorset (`@jgorset/beat-this` v1.0.0 release) |
| `chords-s0.onnx`, `chords-ens5.onnx` | Large-Vocabulary Chord Recognition (`lv-chordia` 1.1.0), one model / average of its five seeds, exported by `scripts/transcribe-spike/export_chords.py` |

Beat This!: Foscarin, Schlüter and Widmer (2024), "Beat this! Accurate beat
tracking without DBN postprocessing", ISMIR 2024. https://github.com/CPJKU/beat_this

Large-Vocabulary Chord Recognition: Jiang, Chen, Cui and Xia (2019),
"Large-vocabulary Chord Transcription via Chord Structure Decomposition",
ISMIR 2019. https://github.com/music-x-lab/ISMIR2019-Large-Vocabulary-Chord-Recognition

---

MIT License

Copyright (c) 2026 Johannes Gorset
Copyright (c) 2024 Institute of Computational Perception, JKU Linz, Austria

---

MIT License

Copyright (c) 2023 Music X Lab

---

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
