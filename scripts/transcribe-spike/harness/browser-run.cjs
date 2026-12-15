/**
 * Runs the test page in headless Chromium on the test songs and saves each
 * report next to them as NAME.browser.BEAT.CHORD.json for score_browser.py.
 * Needs `pnpm build`, the songs copied to dist/spike-songs/ and
 * `pnpm preview --port 4173` running.
 *
 *   [ENGINE=webgpu] node browser-run.cjs SONG_DIR [small|full] [ensemble|single] SONG...
 */
const { chromium } = require("playwright");
const fs = require("fs");
const [, , outDir, beatModel = "small", chordModel = "ensemble", ...songs] = process.argv;
(async () => {
  // ENGINE=webgpu uses Chromium's software WebGPU adapter (slow, but needs no GPU)
  const engine = process.env.ENGINE || "wasm";
  const browser = await chromium.launch(
    engine === "webgpu"
      ? { args: ["--enable-unsafe-webgpu", "--enable-features=Vulkan", "--use-vulkan=swiftshader", "--use-webgpu-adapter=swiftshader", "--disable-vulkan-surface"] }
      : {},
  );
  const page = await browser.newPage();
  page.on("console", (m) => { if (m.type() === "error") console.log("console:", m.text().slice(0, 300)); });
  page.on("pageerror", (e) => console.log("pageerror:", e.message));
  await page.goto("http://localhost:4173/transcribe-spike.html");
  await page.waitForFunction(() => window.__spike);
  // pick models via the selects
  const selects = page.locator("select");
  await selects.nth(0).selectOption(beatModel);
  await selects.nth(1).selectOption(chordModel);
  await selects.nth(2).selectOption(engine);
  for (const song of songs) {
    const t0 = Date.now();
    const report = await page.evaluate((url) => window.__spike.analyzeUrl(url), `/spike-songs/${song}.wav`);
    fs.writeFileSync(`${outDir}/${song}.browser.${beatModel}.${chordModel}.json`, JSON.stringify(report));
    const a = report.analysis;
    console.log(song.padEnd(28), `wall ${((Date.now() - t0) / 1000).toFixed(1)}s`, JSON.stringify(a.timingsMs), "load", JSON.stringify(report.loadMs));
  }
  await page.screenshot({ path: `${outDir}/spike-${beatModel}-${chordModel}.png`, fullPage: true });
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
