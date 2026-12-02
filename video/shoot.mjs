// Screenshots of the explorer for the demo video (real data from the watchtower's decrypted view of `cloister`).
import { chromium } from "../node_modules/.pnpm/playwright-core@1.48.2/node_modules/playwright-core/index.mjs";
import { homedir } from "node:os";
const exe = `${homedir()}/.cache/ms-playwright/chromium-1140/chrome-linux/chrome`;
const b = await chromium.launch({ executablePath: exe });
const W = Number(process.env.WIDTH ?? 1600), DSF = Number(process.env.DSF ?? 1.2);
const p = await b.newPage({ viewport: { width: W, height: 900 }, deviceScaleFactor: DSF });
const base = "http://127.0.0.1:8790/";
const shots = process.argv.slice(2);
for (const s of shots) {
  const [name, route] = s.split("=");
  await p.goto(base + route, { waitUntil: "networkidle" });
  await p.waitForTimeout(600);
  await p.screenshot({ path: `video/shots/${name}.png`, fullPage: name.endsWith("_full") });
  console.log("shot", name);
}
await b.close();
