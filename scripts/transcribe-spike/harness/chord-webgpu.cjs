const { chromium } = require("playwright");
/**
 * Compares the chord network on WebGPU and on the CPU for one song, with
 * Chromium's software WebGPU adapter (SwiftShader), so it runs without a GPU.
 * Start `pnpm dev --port 5199` first; SONG_URL is a path the dev server
 * serves, e.g. /songs/long.wav.
 *
 *   node chord-webgpu.cjs SONG_URL [/models/chords-s0.onnx] [webgpu|wasm] [MAX_FRAMES]
 *
 * Found with it: one pass over 11,887 frames reads "no chord" almost
 * everywhere on WebGPU; 3,840 and 7,680 frames match the CPU exactly.
 */
const [, , song, model = "/models/chords-s0.onnx", provider = "webgpu", maxFrames] = process.argv;
(async () => {
  const browser = await chromium.launch({ args: ["--enable-unsafe-webgpu", "--enable-features=Vulkan", "--use-vulkan=swiftshader", "--use-webgpu-adapter=swiftshader", "--disable-vulkan-surface"] });
  const page = await browser.newPage();
  page.on("console", (m) => { const t = m.text(); if (!t.includes("cpuid") && !t.includes("VerifyEachNode") && !t.includes("Rerunning")) console.log("console:", t.slice(0, 300)); });
  page.on("pageerror", (e) => console.log("pageerror:", e.message));
  await page.goto("http://localhost:5199/scripts/transcribe-spike/harness/chord-webgpu.html");
  await page.waitForFunction(() => window.ready, null, { timeout: 120000 });
  const providers = provider === "webgpu" ? ["webgpu", "wasm"] : ["wasm"];
  const res = await page.evaluate(([s, m, p, f]) => window.runTest(s, m, p, f), [song, model, providers, Number(maxFrames || 0)]);
  console.log(JSON.stringify(res, null, 0));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
