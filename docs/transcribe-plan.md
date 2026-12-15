# Transcribe — plan

A new FretFlow section: add a song, and the app works out its **tempo map**,
**time signature**, **key signature** and **chord per bar**, then lets you fix,
loop, practise and export the result.

## Getting the audio

Spotify does not give third-party apps the audio. Full tracks are never
streamed to other apps, 30-second previews now come back empty for most
tracks, and the old Audio Analysis / Audio Features endpoints (tempo, key,
bars) are blocked for new apps since November 2024. Ripping audio from Spotify
would break its terms and DRM, so FretFlow won't do that.

- **Upload** a file you own (MP3, M4A, WAV, FLAC; what the browser can decode).
- **Spotify link** fills in the title and cover art (oEmbed). The audio then
  comes from either an upload or **listen along**: play the song on Spotify
  (best on another device or speaker) while FretFlow records through the mic.
  On desktop Chrome, capturing the Spotify tab's audio may work; DRM may
  silence it (checked in Phase 0).

## Where the analysis runs: on the device

Offline-first like the rest of FretFlow, nothing uploaded, no server cost.
Everything runs in a Web Worker with ONNX Runtime Web (WebGPU when available,
otherwise WebAssembly).

| Job | How | License |
|---|---|---|
| Beats and downbeats → tempo map, time signature | **Beat This!** (CPJKU, ISMIR 2024), browser port `@jgorset/beat-this`; `small0` checkpoint (≈10 MB) for phones, `final0` (83 MB) as the accurate option | MIT (code and weights) |
| Chords | **Large-Vocabulary Chord Recognition** (Music X Lab, ISMIR 2019), weights from the `lv-chordia` PyPI package, exported to ONNX (1 model ≈ 2 MB, 5-model ensemble ≈ 9 MB) + our TypeScript port of its HMM decoder | MIT |
| Key and tuning | Our own TypeScript: CQT chroma + key profiles, tuning estimate | — |

Essentia.js is avoided: it is AGPL, and this repository is public with no
license.

**Plan B** (decided at the end of Phase 0): if phones are too slow, the same
pipeline runs in a small Python worker on Fly next to PocketBase.

## Pipeline

1. Decode the file and resample to mono 22,050 Hz (main thread), hand the
   samples to the worker.
2. Log-mel spectrogram → Beat This! → beat and downbeat times.
3. Bars run from one downbeat to the next. Beats per bar → time signature per
   section; bar length → BPM per bar → tempo sections.
4. Hybrid constant-Q spectrum (288 bins, 36 per octave, from F♯0) → tuning
   offset; chord network → per-frame chord probabilities.
5. HMM decode with chord changes encouraged on detected beats; snap to bars:
   one chord if it holds most of the bar, otherwise split at the beat
   ("Am | G"). The network has no power-chord class, so a **power-chord check**
   (strong root and fifth, major/minor third ambiguous) labels "A5".
6. Key: chord and chroma evidence against all 24 keys, smoothed over bars to
   catch key changes, then best fit against FretFlow's own scales
   ("A Phrygian", not just "A minor").
7. Every result keeps a confidence and the runner-up alternatives.

## What you see

- **Summary chips:** `120 BPM · steady` · `4/4` · `E minor · 1♯ (E Aeolian)` ·
  `Tuning −14¢`
- **Tempo map:** BPM per bar, tempo sections ("bars 1–32: 120, 33–48: 140"),
  drift flagged on live recordings.
- **Chord chart:** lead-sheet grid, 4 bars per row, bar numbers, time-signature
  changes as badges on their bar, key changes as a banner row, low-confidence
  chords marked "?".
- **Player:** tap a bar to seek, loop a bar range, slow to 50–100 % with pitch
  kept, optional click on the detected beats, tap a chord to hear it.

## Fixing mistakes (core feature)

Typical errors: tempo halved or doubled, bar 1 one beat off, 7/8 or 5/4 read
as 4/4, 6/8 vs 3/4, major/minor or relative-key mix-ups, distorted chords.

One-tap fixes: ×2 / ÷2 tempo, move bar 1 by ±1 beat, set time signature or key
from bar N, chord picker with the top 3 guesses plus the full list. Edits are
stored as a layer over the automatic result, each with "reset to auto".

## MIDI export (and REAPER)

A Standard MIDI File (type 1) written by a small in-app writer, no dependency:

- **Tempo:** one tempo event per beat by default, so the DAW grid lands on
  every detected beat even when the band drifts. Option: per bar or per tempo
  section for a tidier map. (MIDI has no tempo ramps; per-beat steps cover it.)
- **Time signatures** at every bar where they change.
- **Key signatures** at every key change. MIDI only stores sharps/flats plus
  major/minor, so modes go in as their key signature (A Phrygian → 1 flat) with
  a text label "A Phrygian".
- **Text markers** for key names and chord names.
- **Optional chord track:** each bar's chord as held notes.
- **Alignment:** bar 1 sits on the first downbeat; anything before it becomes a
  short pickup bar, so audio and MIDI both start at the very beginning of the
  project.
- **In REAPER:** drag the `.mid` in and tick "Merge MIDI tempo map into project
  tempo map", then drop the audio at the project start. Tempo and time
  signatures come across; whether key signatures and text markers become
  project markers (or stay inside the MIDI item) is tested with a real file.
- **Fallback:** if markers don't come through, also write a REAPER project
  (`.rpp`, plain text) with the tempo map, key-change and chord markers, and
  the audio already on a track.
- On iPhone the file leaves through the share sheet (AirDrop, Files).

## Fits with the rest of FretFlow

- **Open in Play:** key → root and scale; a bar range → Custom Progression
  ("any" chord steps with `durationBeats`); time signature (maps to
  `PLAY_TIME_SIGNATURES`); BPM.
- **Make Project:** title and target BPM from the tempo map.
- **Feature usage:** `transcribe.*` feature IDs; time in Transcribe counts as
  practice.

## Data

- **Audio:** IndexedDB only, like riff clips; never uploaded.
- **Results:** new owner-only `fretflow_transcriptions` collection: title,
  artist, Spotify URL, duration, analysis JSON, edits JSON, analyzer version,
  audio SHA-256 (to relink the file on another device).
- **Models:** served by the app and cached on first use (CacheFirst, like the
  voice pack), not precached, so installing FretFlow stays light.

## Code layout

- `src/types/transcribe.ts`
- `src/workers/transcribe.worker.ts`
- `src/utils/transcribe/` — decode, CQT and tuning, chord decoder, rhythm
  (bars, meter, tempo map), key, MIDI writer
- `src/utils/transcribeStore.ts` (IndexedDB)
- `src/components/transcribe/` — workspace view, import, library, progress,
  summary chips, tempo chart, chord chart, bar edit sheet, player
- `MobileTab` / `MobileTabNav` (6th tab), `AppShell` desktop nav,
  `scripts/lib/schema.mjs`

## Phases

Each phase is typechecked, built and verified before it is pushed.

| # | Phase | Done when |
|---|---|---|
| 0 | **Spike:** both models in the browser on a phone | Outputs match the original Python on test songs; speed and memory known on iPhone and Android; licenses, Spotify oEmbed CORS, tab-audio capture and a REAPER test `.mid` checked. Decides device vs server. |
| 1 | Tab, import, library, player | Upload and Spotify links work, songs listed, player with seek/loop/speed, PocketBase collection. No analysis yet. |
| 2 | Beats → tempo map and time signature | Progress UI, beat-grid click, tempo/downbeat/meter fixes, **MIDI export with tempo map and time signatures** |
| 3 | Key signature, key changes, scale fit | Key fix; **key signatures and key markers in the MIDI export** |
| 4 | Chord per bar | Chart, confidence, chord picker, audition; **chord markers and optional chord track in the MIDI export** (REAPER `.rpp` if markers don't import) |
| 5 | Listen along for Spotify songs | Mic recording, tab capture where it works |
| 6 | Open in Play, Make Project, feature tracking | |

## Phase 0 results (so far)

Test page: `/transcribe-spike.html` (not linked from the app, not cached by the
service worker). Scripts and how to rerun them: `scripts/transcribe-spike/README.md`.

**Matches the original Python.** The ONNX models give the same outputs as
PyTorch (largest difference 1e-4). The browser CQT is within 0.8 % of librosa
(per-bin correlation 0.998 or better). The TypeScript chord decoder gives the
same segments as lv-chordia's own decoder on every test song. Browser beats
land within 20 ms of the Python beats.

**Accuracy on the six synthetic test songs** (5-model chord average; full
Beat This! model, with the small model in brackets where it differs):

| Song | Beats F | Downbeats F | Tempo | Meter | Key | Chords per bar |
|---|---|---|---|---|---|---|
| Pop 4/4, C | 0.98 | 0.97 | 120.1 | ✓ | ✓ | 1.00 |
| Same, tuned −30 ¢ | 0.98 (0.97) | 0.97 (0.94) | 120.1 | ✓ | ✓ | 1.00 (0.98) |
| Waltz 3/4, Am | 0.99 | 0.97 | 95.9 | ✓ | ✓ | 1.00 |
| 100 → 140 BPM, Em | 1.00 (0.83) | 0.97 (0.73) | 100 → 139.8 from bar 9 ✓ (small: missed) | ✓ | ✓ | 1.00 (0.96) |
| 5/4, D | 0.99 (1.00) | 0.96 (1.00) | 110.0 | ✓ | ✓ | 0.99 (1.00) |
| Drop A power chords | 0.99 | 0.97 | 160.1 | ✓ | ✓ | 1.00 (root and maj/min) |

Fixes made along the way:

- **Tuning.** librosa's tuning estimate only covers ±16 ¢, so a song 30 ¢
  flat came out with 25 % of its chords right. Estimating at semitone
  resolution fixes it (−28 ¢ measured, chords 100 %).
- **Odd meters.** The beat model's downbeats fall apart in 5/4 (bars of one to
  three beats). Bars are now counted from downbeat activation and chord
  changes together (see the first real song below).
- **Tempo.** Beat times come in 20 ms steps, so the median interval read
  110 BPM as 111.1. Section tempos now come from the median slope between
  pairs of beats, which gives 110.0 (see the first real song below). A
  beat the tracker dropped right at the tempo change (bar 9 came out with 3
  beats) is now put back when the beats on either side are steady.
- **Relative keys.** Chord functions now weigh more than raw chroma, because
  distortion skews chroma. Starting or ending on a key's tonic chord breaks the
  tie between relative keys (C major and A minor, for example).

Known gaps, for later phases:

- **Power chords.** The chord network has no power-chord class. A distorted
  fifth sounds major: the sum tone of root and fifth lands on the major third.
  The spike marks a chord "5" only when the network can't decide between major
  and minor, which caught 5–6 of 17 bars. Phase 4 needs a real fix, either a
  learned rule from real recordings or a user setting such as "this song is
  power chords".
- **The small beat model fails on the tempo change.** Its beats fall apart
  after the jump to 140 BPM. The full model handles it.
- **A single odd bar in a song with weak downbeat evidence** (a 2/4 bar
  inside 4/4) is usually missed. The bar lines after it then sit two beats
  off. Strong evidence still finds it. A "move bar 1" fix in Phase 2 covers
  the rest.
- All of this is synthetic audio. The real test set (see Testing) decides
  Phases 2–4.

**Speed** in headless Chromium in the cloud container. This is CPU only,
single-threaded WebAssembly, and not cross-origin isolated, which is the same
setup the app will have on a phone without WebGPU. Times are seconds of work
per minute of song:

| Step | Time |
|---|---|
| Beats, small model (10.5 MB) | 7–14 s |
| Beats, full model (83 MB) | 14–27 s |
| Chords, 5-model average (9.4 MB) | ~9 s |
| Chords, single model (1.9 MB) | ~2 s |
| Tuning, spectrum, decoding, key, bars | under 1 s |
| Model load (first run) | 2.2 s small, 5 s full, 0.5 s chords |

A 4-minute song takes about 45 s with the small beat model and the single
chord model, and about 1½–2 minutes with the full beat model and the 5-model
average. The per-minute figures run high on these ~30 s test songs because the
beat model works in 30 s windows.

**First real song** (4½-minute track, desktop Chrome on Windows, WebGPU):

- Beats took 3.2 s for the whole song on WebGPU, against about 40 s on the
  CPU in the cloud test browser.
- Every bar came out "no chord". Above roughly 8,000 frames (about 3 minutes
  of song), the chord network on WebGPU returns valid-looking probabilities
  that say "no chord" almost everywhere. This reproduces on Chrome's software
  GPU: 11,887 frames fail, while 3,840 and 7,680 frames match the CPU exactly.
  The fix runs the network in ~70 s windows with ~9 s of context each side.
  That was as accurate or better on the test songs (5-model average 97.8 % vs
  96.1 % on a 4½-minute file) and keeps buffers small on phones. Windows whose
  output fails a check are rerun on the CPU. The decoder can no longer be
  derailed by an invalid value.
- The meter came out as a patchwork (bars of 3+1, runs of 2/4) in a song you
  can count in 4/4 throughout. The beat model's downbeats also fire on
  accented beat 4s and half bars. The bars are now counted instead. The counter finds the main time signature from
  downbeat activation and chord changes together, counts in it, and starts a
  bar of another length only where the evidence of the following bars
  demands it: a one-bar 2/4 costs two changes. On simulated evidence shaped
  like this song it stays in 4/4, yet still finds a real 2/4 bar and a real
  7/4 section. The test page also has a "Time signature" setting that keeps
  the whole song in one meter. That is the start of the Phase 2 meter fix.
- The tempo map looked "all over the place" in a song played at 180 BPM
  throughout. There were three causes:
  - Beat times come in 20 ms steps, and 20 ms is 1.5 % of a bar at 180 BPM.
    Per-bar tempo swung between 177 and 183, and the chart scaled that swing
    to its full height.
  - Small swings started new sections (179.8, 180.0, 182.9).
  - The tracker followed a half-time feel for nine bars, which came out
    at 90 BPM.

  The fixes:
  - A run of four or more beats at twice the usual spacing gets the
    in-between beats back.
  - A new tempo section starts only where the beat period over the next eight
    beats differs from the eight before by more than 4 %. The period is the
    median slope between pairs of beats, so frame steps and jitter average
    out. Sections within 2.5 % merge.
  - Beats are smoothed onto a line fitted through eight neighbours each side,
    never across a section break, and moved by at most 30 ms. This happens in
    the rhythm stage, so the MIDI tempo map, the bar tempos and the chart all
    use the same beats.
  - The chart draws each section's tempo as a step, the bars faintly behind
    it, with at least 24 BPM of range.

  Results:
  - On simulated beats with random ±1-frame jitter at 180 BPM, bars stay
    within 177–181 and the song stays one section. Real changes are still
    found: 100 → 140, 120 → 125, and a ritardando 110 → 100.
  - On the test songs, the bars of every steady song stay within 0.6 BPM.
  - The MIDI tempo stays within 0.5 BPM inside the music, and every beat
    lands where the analysis puts it.
  - The small beat model still fails after the tempo change (see Known
    gaps): it now shows 193 BPM there instead of hiding the problem in one
    "99.6 BPM" section.

- 4/4 songs were still broken into odd bars ("nonsense") after counting.
  The cause was the scoring, made worse by syncopation:
  - The counter scored each bar line by the log of its evidence. When a
    song's downbeat evidence is weak overall (your song's contrast was 0.19,
    and most beats were below 0.5), every bar line *cost* score. Longer bars
    always looked better, and bars of 5–8 beats crept in wherever a change
    paid for itself. Syncopation then chose where.
  - Songs whose beats were under 90 % steady still used the beat tracker's
    own bar lines, which is where bars of one and two beats came from.

  The fixes:
  - Each beat is scored against the song's own evidence: how much more it
    looks like a downbeat than an ordinary beat of this song. The scale comes
    from the main grid's downbeats and other beats, and each beat's score is
    capped at ±2.
  - A bar outside the main time signature costs at least what one beat can
    gain. Half-bar accents (chords every two beats, a half-time backbeat)
    can't turn into 2/4, and a pushed downbeat can't merge two bars into
    8/4. A real section in another time signature still pays for itself.
  - Bars are always counted. The beat tracker's own bar lines are no longer
    used.
  - A chord pushed onto the "and" before a beat counts as a change on that
    beat. Before, it fell between the half-beat windows on either side and
    counted for neither.
  - The copied report now lists the odd bars, and the per-beat evidence as
    one digit per beat, so a song's bar counting can be replayed exactly.

  Tests:
  - Two new syncopated 4/4 songs stay 4/4 with both beat models: a rock
    chorus pushed on the "and" of 4 with beat 1 not struck, and 16th-note
    funk. A pop song with one real 2/4 bar is still counted exactly.
  - Simulated weak evidence like your song's, with syncopated and half-time
    stretches, over 20 random songs: before, every song broke, with about 51
    odd bars in 120. Now none break.
  - All 14 test songs keep the right meter, key and chords.

**Key changes** (pulled forward from Phase 3, because you asked about them):

- **How it works:**
  - Every bar scores each key signature on its chords and notes, using the
    same scores as the whole-song key.
  - The best path through the song pays a cost for each change, worth about
    1½ bars of clear evidence. A key has to fit clearly better for several
    bars before the song changes key. This is the same method that counts
    the bars.
  - The path follows key signatures, not keys. A verse in A minor and a
    chorus in C major share a signature, so they are one key.
  - Each section is then named major or minor from its own chords. A song
    with one section keeps the whole-song key.
  - A chord that fits both keys stays with the old key, unless it is the new
    key's tonic chord. For example, the E before a move from A minor to A
    major stays in A minor, and the change lands on the A chord.
- **What you see:**
  - A "key changes" chip and a key map with bars and key signatures.
  - A banner in the chord chart at each change.
  - Chords spelled with flats or sharps to suit each section's key.
  - In the MIDI file, a key signature and a "Key:" marker at the first beat
    of each section.
- **Test songs.** Five new synthetic songs, plus the original six.
  - **Changes found, with both beat models, at the exact bar:** C → D♭ up a
    semitone at bar 17; a chorus in C between verses in A major (bars 9 and
    17); A minor → A major at bar 9.
  - **No change reported, as intended:** a song with borrowed B♭ chords in C
    major; a song with an A minor verse and a C major chorus. The second one
    is named C major, while the test answer says A minor. That is the
    relative-key call, not a missed change.
  - The original six songs still keep one key each.
  - In the MIDI file, the key signatures land exactly on the bar starts.
- **Limits, on idealized chords:**
  - A move to a key one sharp or flat away (C → G) is subtle. Eight bars of
    it go unreported. Sixteen bars are found, but can start a bar or two
    early, because those bars fit both keys.
  - All of this is clean synthetic audio. Real songs, with chord-recognition
    mistakes and borrowed chords, will show whether the cost of a change is
    right.

Still to check on real phones: iPhone and Android timings with WebGPU and with
CPU, memory, Spotify oEmbed, tab-audio capture on desktop, and the `.mid` in
REAPER.

## Testing

- **Synthetic songs** rendered with known tempo, meter, key and chords; the
  pipeline must recover them. Automatic and copyright-free.
- **Real test set** from songs you own (pop/rock, Drop A metal, one odd meter,
  one tempo change, one live recording) with hand-written answers, scored after
  each phase.
- **Unit tests** (vitest) for the pure logic: bar snapping, tempo map, key
  scoring, chord label mapping, MIDI writer.

## Open decisions

1. Navigation: Transcribe as a 6th bottom tab (fit checked at 360 px in
   Phase 1) or inside Play/Projects.
2. Chord detail: simple by default (major, minor, 5, 7) with a "detailed"
   toggle, or detailed only.
