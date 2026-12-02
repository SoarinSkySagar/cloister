// Render video/scenes.html to an MP4 (1920x1080, 30 fps) by stepping its render(t) and screenshotting each frame.
//   node video/render.mjs                      -> video/out/cloister-demo.mp4
//   node video/render.mjs --stills 4,30,60     -> video/out/still-<t>.png (layout check)
import { chromium } from "../node_modules/.pnpm/playwright-core@1.48.2/node_modules/playwright-core/index.mjs";
import { spawn } from "node:child_process";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const FPS = 30;
const b = await chromium.launch({ executablePath: `${homedir()}/.cache/ms-playwright/chromium-1140/chrome-linux/chrome` });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
await p.goto(pathToFileURL(join(here, "scenes.html")).href, { waitUntil: "networkidle" });
await p.evaluate(async () => { for (const f of ['400 20px "JetBrains Mono"', '700 20px "JetBrains Mono"', '600 20px "JetBrains Mono"', '900 40px Archivo', '700 40px "Courier Prime"']) await document.fonts.load(f); await document.fonts.ready; });
const fonts = await p.evaluate(() => [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family));
console.log("fonts loaded:", [...new Set(fonts)].join(", ") || "none (system fallback)");
const total = await p.evaluate(() => window.TOTAL);

const si = process.argv.indexOf("--stills");
if (si !== -1) {
  for (const t of process.argv[si + 1].split(",").map(Number)) {
    await p.evaluate((t) => window.render(t), t);
    await p.screenshot({ path: join(here, "out", `still-${t}.png`) });
    console.log("still", t);
  }
  await b.close();
  process.exit(0);
}

const out = join(here, "out", "cloister-demo.mp4");
const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-",
  "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], { stdio: ["pipe", "inherit", "inherit"] });
const frames = Math.round(total * FPS);
const t0 = Date.now();
for (let i = 0; i < frames; i++) {
  await p.evaluate((t) => window.render(t), i / FPS);
  const buf = await p.screenshot({ type: "jpeg", quality: 92 });
  if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
  if (i % 300 === 0) console.log(`frame ${i}/${frames} (${Math.round((Date.now() - t0) / 1000)} s)`);
}
ff.stdin.end();
await new Promise((r) => ff.on("close", r));
await b.close();
console.log(`wrote ${out}: ${frames} frames, ${total} s`);
