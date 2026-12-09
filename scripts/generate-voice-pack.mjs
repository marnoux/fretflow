#!/usr/bin/env node
/**
 * Generates FretFlow's static offline Kokoro-82M neural voice pack (.m4a AAC-LC)
 * from `src/data/voiceCatalog.json` into `public/audio/voice/`.
 *
 * Usage:
 *   pnpm run voice:generate                     # incremental build (default voice: af_bella, fp32)
 *   pnpm run voice:generate -- --voice am_michael --force
 *   pnpm run voice:generate -- --only ear-deg-8,voice-preview --force
 *   pnpm run voice:generate -- --list-voices
 *
 * Keeps heavy ONNX/Kokoro runtime isolated in `.cache/voice-gen` (gitignored)
 * so production `pnpm install` / CI builds stay fast and tiny.
 */

import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, "..");
const CATALOG_PATH = join(ROOT_DIR, "src/data/voiceCatalog.json");
const OUTPUT_DIR = join(ROOT_DIR, "public/audio/voice");
const MANIFEST_PATH = join(OUTPUT_DIR, "manifest.json");
const CACHE_DIR = join(ROOT_DIR, ".cache/voice-gen");
const HF_CACHE_DIR = join(CACHE_DIR, "hf-cache");
const MODEL_ID = "onnx-community/Kokoro-82M-v1.0-ONNX";

function parseArgs(argv) {
  const opts = {
    voice: null,
    dtype: "fp32",
    speed: 1.0,
    force: false,
    only: null,
    listVoices: false,
    bitrate: 48000,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--voice" && argv[i + 1]) {
      opts.voice = argv[++i];
    } else if (arg === "--dtype" && argv[i + 1]) {
      opts.dtype = argv[++i];
    } else if (arg === "--speed" && argv[i + 1]) {
      opts.speed = Number(argv[++i]) || 1.0;
    } else if (arg === "--bitrate" && argv[i + 1]) {
      opts.bitrate = Number(argv[++i]) || 48000;
    } else if (arg === "--only" && argv[i + 1]) {
      opts.only = new Set(
        argv[++i]
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      );
    } else if (arg === "--force") {
      opts.force = true;
    } else if (arg === "--list-voices") {
      opts.listVoices = true;
    }
  }
  return opts;
}

function detectEncoder() {
  const check = (cmd, args) => {
    const res = spawnSync(cmd, args, { stdio: "ignore" });
    return res.status === 0 || res.status === 1;
  };
  if (process.platform === "darwin" && existsSync("/usr/bin/afconvert")) {
    return "afconvert";
  }
  if (check("ffmpeg", ["-version"])) {
    return "ffmpeg";
  }
  throw new Error(
    "No AAC encoder found. On macOS /usr/bin/afconvert is used automatically; on Linux/Windows install ffmpeg.",
  );
}

function encodeWavToM4a(wavPath, m4aPath, encoder, bitrate) {
  if (encoder === "afconvert") {
    execFileSync(
      "/usr/bin/afconvert",
      [
        "-f",
        "m4af",
        "-d",
        "aac",
        "-c",
        "1",
        "-b",
        String(bitrate),
        "-q",
        "127",
        wavPath,
        m4aPath,
      ],
      { stdio: "pipe" },
    );
    return;
  }

  execFileSync(
    "ffmpeg",
    [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-i",
      wavPath,
      "-c:a",
      "aac",
      "-b:a",
      `${Math.round(bitrate / 1000)}k`,
      "-ac",
      "1",
      "-ar",
      "24000",
      "-movflags",
      "+faststart",
      m4aPath,
    ],
    { stdio: "pipe" },
  );
}

/**
 * Trims leading/trailing silence, normalizes active speech RMS to ~-16 dBFS,
 * applies a gentle soft-clip peak ceiling at -1.2 dBFS, and applies tiny fades
 * so chained clips never click.
 */
function processVoicePcm(rawSamples, sampleRate) {
  const n = rawSamples.length;
  if (n === 0) {
    return new Float32Array(0);
  }

  const trimThreshold = 0.008; // ~-42 dBFS
  let first = 0;
  while (first < n && Math.abs(rawSamples[first]) < trimThreshold) {
    first += 1;
  }
  let last = n - 1;
  while (last > first && Math.abs(rawSamples[last]) < trimThreshold) {
    last -= 1;
  }

  const leadPad = Math.round(sampleRate * 0.02);
  const tailPad = Math.round(sampleRate * 0.075);
  const start = Math.max(0, first - leadPad);
  const end = Math.min(n, last + 1 + tailPad);
  const out = new Float32Array(end - start);

  // Measure active speech RMS (ignore silent pauses between words)
  const activeThreshold = 0.012; // ~-38 dBFS
  let sumSq = 0;
  let activeCount = 0;
  for (let i = start; i < end; i += 1) {
    const v = rawSamples[i];
    if (Math.abs(v) >= activeThreshold) {
      sumSq += v * v;
      activeCount += 1;
    }
  }
  const activeRms = activeCount > 0 ? Math.sqrt(sumSq / activeCount) : 0.1;
  const targetRms = 0.158; // ~-16 dBFS
  const gain = Math.max(0.25, Math.min(3.0, targetRms / Math.max(activeRms, 0.01)));

  // Soft-knee ceiling at -1.2 dBFS (~0.87)
  const ceiling = 0.87;
  const knee = 0.72;
  for (let i = 0; i < out.length; i += 1) {
    const s = rawSamples[start + i] * gain;
    const abs = Math.abs(s);
    if (abs <= knee) {
      out[i] = s;
    } else {
      const sign = s < 0 ? -1 : 1;
      const excess = (abs - knee) / (ceiling - knee);
      out[i] = sign * (knee + (ceiling - knee) * Math.tanh(excess));
    }
  }

  // Smooth short fades to eliminate clicks when chaining clips
  const fadeInSamples = Math.min(Math.round(sampleRate * 0.008), out.length);
  for (let i = 0; i < fadeInSamples; i += 1) {
    out[i] *= i / fadeInSamples;
  }
  const fadeOutSamples = Math.min(Math.round(sampleRate * 0.028), out.length);
  for (let i = 0; i < fadeOutSamples; i += 1) {
    out[out.length - 1 - i] *= i / fadeOutSamples;
  }

  return out;
}

function writeMonoWav16(samples, sampleRate, outPath) {
  const dataBytes = samples.length * 2;
  const buf = Buffer.alloc(44 + dataBytes);

  buf.write("RIFF", 0, 4, "ascii");
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8, 4, "ascii");
  buf.write("fmt ", 12, 4, "ascii");
  buf.writeUInt32LE(16, 16); // PCM fmt size
  buf.writeUInt16LE(1, 20); // PCM format
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36, 4, "ascii");
  buf.writeUInt32LE(dataBytes, 40);

  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(clamped * 32767), offset);
    offset += 2;
  }

  writeFileSync(outPath, buf);
}

function hashClip(voice, dtype, text, speed, usesMusicPronunciation) {
  const payload = usesMusicPronunciation
    ? { model: MODEL_ID, voice, dtype, text, speed, musicIpaV: 2 }
    : { model: MODEL_ID, voice, dtype, text, speed };
  return createHash("sha256")
    .update(JSON.stringify(payload))
    .digest("hex")
    .slice(0, 16);
}

const MUSIC_IPA_PATTERN = /\b(of A|A|Phrygian)\b/g;
const PUNCT_SPLIT_PATTERN =
  /(\s*[;:,.!?¡¿—…"«»“”(){}[\]]+\s*)+/g;

function needsMusicPronunciationFix(text) {
  return /\b(?:of A|A|Phrygian)\b/.test(text);
}

async function phonemizeWithMusicFixes(text, phonemizeFn, lang = "en-us") {
  // Preserve Kokoro's punctuation segmentation while overriding musical A (/ˈeɪ/)
  // and Phrygian (/fɹˈɪdʒiən/) which eSpeak otherwise reads as schwa / "FRY-jun".
  const normalized = text
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\S \n]/g, " ")
    .replace(/  +/g, " ")
    .trim();

  const segments = [];
  let cursor = 0;
  for (const m of normalized.matchAll(PUNCT_SPLIT_PATTERN)) {
    const punct = m[0];
    if (cursor < m.index) {
      segments.push({ isPunct: false, text: normalized.slice(cursor, m.index) });
    }
    if (punct.length > 0) {
      segments.push({ isPunct: true, text: punct });
    }
    cursor = m.index + punct.length;
  }
  if (cursor < normalized.length) {
    segments.push({ isPunct: false, text: normalized.slice(cursor) });
  }

  const outParts = [];
  for (const seg of segments) {
    if (seg.isPunct) {
      outParts.push(seg.text);
      continue;
    }

    const subParts = [];
    let subCursor = 0;
    for (const m of seg.text.matchAll(MUSIC_IPA_PATTERN)) {
      if (subCursor < m.index) {
        const plain = seg.text.slice(subCursor, m.index).trim();
        if (plain) {
          subParts.push((await phonemizeFn(plain, lang)).join(" "));
        }
      }
      const token = m[1];
      if (token === "of A") {
        subParts.push("ʌv ˈeɪ");
      } else if (token === "A") {
        subParts.push("ˈeɪ");
      } else if (token === "Phrygian") {
        subParts.push("fɹˈɪdʒiən");
      }
      subCursor = m.index + m[0].length;
    }
    if (subCursor < seg.text.length) {
      const tail = seg.text.slice(subCursor).trim();
      if (tail) {
        subParts.push((await phonemizeFn(tail, lang)).join(" "));
      }
    }
    outParts.push(subParts.join(" "));
  }

  let ipa = outParts
    .join("")
    .replace(/ʲ/g, "j")
    .replace(/r/g, "ɹ")
    .replace(/x/g, "k")
    .replace(/ɬ/g, "l")
    .replace(/(?<=[a-zɹː])(?=hˈʌndɹɪd)/g, " ")
    .replace(/ z(?=[;:,.!?¡¿—…"«»“” ]|$)/g, "z");

  if (lang === "en-us") {
    ipa = ipa.replace(/(?<=nˈaɪn)ti(?!ː)/g, "di");
  }
  return ipa.trim();
}

async function loadPhonemizerModule() {
  const modPath = join(
    CACHE_DIR,
    "node_modules/phonemizer/dist/phonemizer.js",
  );
  return import(pathToFileURL(modPath).href);
}

async function loadKokoroModule() {
  const pkgDir = join(CACHE_DIR, "node_modules/kokoro-js");
  if (!existsSync(pkgDir)) {
    mkdirSync(CACHE_DIR, { recursive: true });
    console.log("Installing kokoro-js into .cache/voice-gen (gitignored)...");
    execFileSync(
      "npm",
      ["install", "--prefix", CACHE_DIR, "--no-fund", "--no-audit", "kokoro-js"],
      { stdio: "inherit" },
    );
  }

  const pkgJson = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));
  const entryRel =
    typeof pkgJson.exports === "string"
      ? pkgJson.exports
      : pkgJson.exports?.["."]?.import ||
        pkgJson.exports?.["."]?.default ||
        pkgJson.module ||
        pkgJson.main ||
        "dist/kokoro.js";
  const entryPath = join(pkgDir, entryRel);
  return import(pathToFileURL(entryPath).href);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const catalog = JSON.parse(readFileSync(CATALOG_PATH, "utf8"));
  const voice = opts.voice || catalog.defaultVoice || "af_bella";

  mkdirSync(HF_CACHE_DIR, { recursive: true });
  process.env.HF_HOME = HF_CACHE_DIR;

  const { KokoroTTS } = await loadKokoroModule();
  const { phonemize: phonemizeFn } = await loadPhonemizerModule();

  console.log(`Loading ${MODEL_ID} (dtype=${opts.dtype}, voice=${voice})...`);
  const tts = await KokoroTTS.from_pretrained(MODEL_ID, {
    dtype: opts.dtype,
    device: "cpu",
  });

  if (opts.listVoices) {
    console.log("Available Kokoro voices:");
    const voices = tts.voices || {};
    for (const [id, meta] of Object.entries(voices)) {
      console.log(`  ${id.padEnd(14)} ${meta.name || ""} (${meta.language || ""}, ${meta.gender || ""}, grade ${meta.overallGrade || "?"})`);
    }
    return;
  }

  const encoder = detectEncoder();
  mkdirSync(OUTPUT_DIR, { recursive: true });

  const existingManifest = existsSync(MANIFEST_PATH)
    ? JSON.parse(readFileSync(MANIFEST_PATH, "utf8"))
    : { clips: {} };

  const nextManifestClips = { ...(existingManifest.clips || {}) };
  const entries = Object.entries(catalog.clips);

  let generatedCount = 0;
  let skippedCount = 0;
  let totalBytes = 0;
  let totalDurationMs = 0;
  const startedAt = Date.now();

  for (let i = 0; i < entries.length; i += 1) {
    const [clipId, clip] = entries[i];
    if (opts.only && !opts.only.has(clipId)) {
      continue;
    }

    const effectiveSpeed = Number(((clip.speed ?? 1.0) * opts.speed).toFixed(3));
    const useMusicIpa = needsMusicPronunciationFix(clip.text);
    const clipHash = hashClip(
      voice,
      opts.dtype,
      clip.text,
      effectiveSpeed,
      useMusicIpa,
    );
    const outM4a = join(OUTPUT_DIR, `${clipId}.m4a`);
    const prevMeta = existingManifest.clips?.[clipId];

    if (
      !opts.force &&
      prevMeta &&
      prevMeta.hash === clipHash &&
      existsSync(outM4a) &&
      statSync(outM4a).size > 0
    ) {
      skippedCount += 1;
      totalBytes += prevMeta.bytes;
      totalDurationMs += prevMeta.durationMs;
      continue;
    }

    let raw;
    if (useMusicIpa) {
      const langCode = voice.startsWith("b") ? "en" : "en-us";
      const ipa = await phonemizeWithMusicFixes(clip.text, phonemizeFn, langCode);
      const { input_ids } = tts.tokenizer(ipa, { truncation: true });
      raw = await tts.generate_from_ids(input_ids, {
        voice,
        speed: effectiveSpeed,
      });
    } else {
      raw = await tts.generate(clip.text, {
        voice,
        speed: effectiveSpeed,
      });
    }
    const sampleRate = raw.sampling_rate || 24000;
    const processed = processVoicePcm(raw.audio, sampleRate);
    const durationMs = Math.round((processed.length / sampleRate) * 1000);

    const tmpWav = join(CACHE_DIR, `${clipId}.tmp.wav`);
    writeMonoWav16(processed, sampleRate, tmpWav);
    try {
      encodeWavToM4a(tmpWav, outM4a, encoder, opts.bitrate);
    } finally {
      if (existsSync(tmpWav)) {
        unlinkSync(tmpWav);
      }
    }

    const bytes = statSync(outM4a).size;
    nextManifestClips[clipId] = {
      hash: clipHash,
      bytes,
      durationMs,
    };
    generatedCount += 1;
    totalBytes += bytes;
    totalDurationMs += durationMs;

    const pct = Math.round(((i + 1) / entries.length) * 100);
    console.log(
      `[${String(i + 1).padStart(3)}/${entries.length}] (${String(pct).padStart(3)}%) ${clipId.padEnd(32)} ${(durationMs / 1000).toFixed(2)}s  ${(bytes / 1024).toFixed(1)} KB`,
    );
  }

  // Clean up orphaned .m4a files removed from voiceCatalog.json
  if (!opts.only) {
    const validIds = new Set(Object.keys(catalog.clips));
    for (const key of Object.keys(nextManifestClips)) {
      if (!validIds.has(key)) {
        delete nextManifestClips[key];
      }
    }
    for (const file of readdirSync(OUTPUT_DIR)) {
      if (!file.endsWith(".m4a")) continue;
      const id = file.slice(0, -4);
      if (!validIds.has(id)) {
        unlinkSync(join(OUTPUT_DIR, file));
        console.log(`Removed stale clip: ${file}`);
      }
    }
  }

  // Recompute exact totals across full catalog
  totalBytes = 0;
  totalDurationMs = 0;
  for (const clipId of Object.keys(catalog.clips)) {
    const meta = nextManifestClips[clipId];
    if (meta) {
      totalBytes += meta.bytes;
      totalDurationMs += meta.durationMs;
    }
  }

  const manifest = {
    version: catalog.version,
    model: MODEL_ID,
    dtype: opts.dtype,
    voice,
    format: "m4a",
    encoder,
    bitrate: opts.bitrate,
    clipCount: Object.keys(nextManifestClips).length,
    totalBytes,
    totalDurationMs,
    generatedAt: new Date().toISOString(),
    clips: nextManifestClips,
  };
  writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`);

  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
  console.log(
    `\nDone in ${elapsedSec}s! Generated ${generatedCount}, skipped ${skippedCount}.`,
  );
  console.log(
    `Total voice pack: ${manifest.clipCount} clips, ${(totalDurationMs / 1000).toFixed(1)}s audio, ${(totalBytes / (1024 * 1024)).toFixed(2)} MB.`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
