// Cut the narrated live screen recording into the submission video: the presenter's voice at normal speed, silences and
// waits cut, zoomed crops, a few music-only speed-ups with a visible label, captions, the explainer's closing card,
// and the music ducked under the voice.
//   node video/live-edit.mjs <recording.mkv>      -> video/out/cloister-live-demo.mp4
// Needs video/out/cloister-demo-silent.mp4 (node video/render.mjs) and video/out/music.wav (python3 video/music.py).
// Segment times are for the 2 Dec 03:16 take; captions say only what the footage shows.
import { chromium } from "../node_modules/.pnpm/playwright-core@1.48.2/node_modules/playwright-core/index.mjs";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const SRC = process.argv[2];
if (!SRC) throw new Error("usage: node video/live-edit.mjs <recording.mkv>");
const OUT = join(here, "out"), TMP = join(OUT, "live"); mkdirSync(TMP, { recursive: true });
const EXPLAINER = join(OUT, "cloister-demo-silent.mp4"), MUSIC = join(OUT, "music.wav");
const BG = "0x0e0e13";
const FULL = [0, 0, 1920, 1080], LEFT_TOP = [0, 70, 955, 537], LEFT_LOW = [0, 500, 955, 537], LEFT_MID = [0, 300, 955, 537];
const LEFT_TALL = [0, 330, 955, 720], RIGHT_TOP = [960, 20, 955, 537], WEB = [320, 60, 1280, 720];

const C = {
  intro: "Cloister: a private ZK rollup on QoreChain, with <b>frame transactions</b>, <b>sponsored gas</b> and <b>post-quantum</b> signatures.",
  live: "The rollup's on-chain record: active, <b>ZK settlement</b>, a Groth16 proof, private to its members. Latest batch: 10.",
  swap: "One frame transaction, an atomic swap: alice pays 2 USD, carol pays 0.3 QOR, the operator <b>sponsors the gas</b>. No smart contract.",
  two: "Both legs in one transaction. A second transaction: carol withdraws to L1.",
  sign: "Four <b>ML-DSA-87</b> signatures: sender, co-signer and sponsor on the swap, carol on her withdrawal.",
  send: "Both sent together and accepted by the sequencer, so they go into <b>one batch</b>.",
  seal: "The sequencer seals the batch with <b>ML-KEM-1024</b> to the members and proves it with Groth16.",
  batch: "Batch 11: <b>2 frame transactions</b>, the proof <b>verified on QoreChain</b>, finalized.",
  wtStart: "Meanwhile the <b>watchtower</b> starts: it decrypts and re-executes every batch.",
  pub: "QoreChain's public explorer: look up the batch's post.",
  pub2: "The public sees one encrypted post, signed with ML-DSA-87. Its only token movements are the fees.",
  wt: "The <b>watchtower</b> re-executed all 12 batches from genesis: everything matches, <b>no alerts</b>.",
  ex1: "The rollup explorer (members' view): batch 11, submitted and finalized in the <b>same L1 block</b>, every check passed.",
  ex2: "The swap, frame by frame: <b>VERIFY_SENDER</b>, <b>VERIFY_PARTY</b>, <b>VERIFY_PAYER</b>, then the two atomic legs.",
};
// [a, b] source seconds; voice segments play at 1x with the recording's audio, the rest are music-only.
const LIVE = [
  { a: 0.0, b: 12.4, voice: true, crop: FULL, step: "intro", cap: C.intro },
  { a: 12.8, b: 16.2, voice: true, crop: LEFT_TOP, step: "is it live?", cap: C.live },
  { a: 23.9, b: 28.0, voice: true, crop: LEFT_TOP, step: "is it live?", cap: C.live },
  { a: 31.3, b: 39.4, voice: true, crop: LEFT_TOP, step: "build", cap: C.live },
  { a: 40.5, b: 71.8, voice: true, crop: LEFT_LOW, step: "frame transactions", cap: C.swap },
  { a: 72.9, b: 93.6, voice: true, crop: LEFT_LOW, step: "frame transactions", cap: C.two },
  { a: 95.6, b: 98.6, voice: true, crop: LEFT_LOW, step: "post-quantum signatures", cap: C.sign },
  { a: 108.9, b: 114.7, voice: true, crop: LEFT_LOW, step: "post-quantum signatures", cap: C.sign },
  { a: 124.2, b: 129.0, voice: true, crop: LEFT_TOP, step: "one batch", cap: C.send },
  { a: 132.3, b: 135.4, voice: true, crop: LEFT_TOP, step: "one batch", cap: C.send },
  { a: 138.0, b: 166.0, speed: 8, crop: RIGHT_TOP, step: "seal, prove, settle", cap: C.seal },
  { a: 166.0, b: 176.0, voice: true, crop: RIGHT_TOP, step: "seal, prove, settle", cap: C.batch },
  { a: 176.0, b: 183.4, voice: true, crop: LEFT_MID, step: "the watchtower", cap: C.wtStart },
  { a: 192.7, b: 201.0, voice: true, crop: WEB, step: "the public view", cap: C.pub },
  { a: 201.0, b: 207.0, speed: 1.5, crop: WEB, step: "the public view", cap: C.pub2 },
  { a: 210.7, b: 216.1, voice: true, crop: LEFT_TALL, step: "the watchtower", cap: C.wt },
  { a: 221.7, b: 227.2, voice: true, crop: LEFT_TALL, step: "the watchtower", cap: C.wt },
  { a: 227.4, b: 237.4, voice: true, crop: [330, 120, 1280, 720], step: "members' view", cap: C.ex1 },
  { a: 237.4, b: 253.3, voice: true, crop: [250, 150, 1440, 810], step: "members' view", cap: C.ex2 },
];
const OUTRO = [[167, 173.8]];      // the explainer's closing card: "verify it yourself"

// ---- caption overlays (transparent PNGs, same type as the explainer)
const br = await chromium.launch({ executablePath: `${homedir()}/.cache/ms-playwright/chromium-1140/chrome-linux/chrome` });
const p = await br.newPage({ viewport: { width: 1920, height: 1080 } });
await p.setContent(`<!doctype html><html><head><link href="https://fonts.googleapis.com/css2?family=Archivo:wght@500..900&family=JetBrains+Mono:wght@500;700&display=block" rel="stylesheet">
<style>html,body{margin:0;background:transparent;width:1920px;height:1080px;overflow:hidden}
.bar{position:absolute;left:0;right:0;top:0;height:56px;background:#0e0e13;border-bottom:2px solid #2c2a72}
.cap{position:absolute;left:0;right:0;bottom:0;height:150px;background:#0e0e13;border-top:2px solid #2c2a72;display:flex;align-items:center;justify-content:center;padding:0 110px;box-sizing:border-box}
.cap span{font:600 36px/1.25 Archivo,sans-serif;color:#fff;text-align:center}.cap b{color:#ede06a;font-weight:800}
.tag{position:absolute;top:9px;left:26px;font:700 22px JetBrains Mono,monospace;color:#fff;background:rgba(14,14,19,.86);border:1px solid #4b3fb4;border-radius:6px;padding:8px 14px;display:flex;gap:12px;align-items:center}
.dot{width:12px;height:12px;border-radius:50%;background:#ff4d4d;box-shadow:0 0 10px #ff4d4d}.step{color:#a9e34b}
.speed{position:absolute;top:7px;right:26px;font:800 30px Archivo,sans-serif;color:#141414;background:#ede06a;border-radius:6px;padding:2px 16px}
</style></head><body><div class="bar"></div><div class="tag"><span class="dot"></span>LIVE · cloister · qorechain-diana testnet <span class="step" id="step"></span></div>
<div class="speed" id="speed"></div><div class="cap"><span id="cap"></span></div></body></html>`, { waitUntil: "networkidle" });
await p.evaluate(async () => { for (const f of ['600 36px Archivo', '800 36px Archivo', '700 22px "JetBrains Mono"']) await document.fonts.load(f); });
for (const [i, s] of LIVE.entries()) {
  await p.evaluate(({ cap, step, speed }) => {
    document.getElementById("cap").innerHTML = cap; document.getElementById("step").textContent = "· " + step;
    const sp = document.getElementById("speed"); sp.textContent = speed > 1 ? `×${speed} speed` : ""; sp.style.display = speed > 1 ? "" : "none";
  }, s);
  await p.screenshot({ path: join(TMP, `cap${i}.png`), omitBackground: true });
}
await br.close();

// ---- picture and voice, part by part (every part gets an audio track of exactly its length)
const ff = (args) => execFileSync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", ...args], { stdio: "inherit" });
const ENC = ["-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-r", "30", "-c:a", "pcm_s16le", "-ar", "48000", "-ac", "2"];
const parts = [];
for (const [i, s] of LIVE.entries()) {
  const [x, y, w, h] = s.crop, TOP = 56, AH = 874, speed = s.speed ?? 1;
  const sw = Math.min(1920, Math.round(w * AH / h / 2) * 2);
  const len = (s.b - s.a) / speed;
  const v = `[0:v]trim=${s.a}:${s.b},setpts=(PTS-STARTPTS)/${speed},fps=30,crop=${w}:${h}:${x}:${y},scale=${sw}:${AH}:flags=lanczos,` +
    `pad=1920:1080:(ow-iw)/2:${TOP}:color=${BG}[v];[v][1:v]overlay=0:0[o]`;
  const a = s.voice
    ? `[0:a]atrim=${s.a}:${s.b},asetpts=PTS-STARTPTS,afade=t=in:d=0.08,afade=t=out:st=${(len - 0.12).toFixed(3)}:d=0.12,aresample=48000[au]`
    : `anullsrc=r=48000:cl=stereo,atrim=0:${len.toFixed(3)}[au]`;
  const o = join(TMP, `live${i}.mkv`);
  ff(["-i", SRC, "-i", join(TMP, `cap${i}.png`), "-filter_complex", `${v};${a}`, "-map", "[o]", "-map", "[au]", "-t", len.toFixed(3), ...ENC, o]);
  parts.push(o);
}
for (const [i, [a, e]] of OUTRO.entries()) {
  const o = join(TMP, `outro${i}.mkv`);
  ff(["-ss", String(a), "-to", String(e), "-i", EXPLAINER, "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-map", "0:v", "-map", "1:a", "-t", String(e - a), ...ENC, o]);
  parts.push(o);
}
const list = join(TMP, "list.txt"); writeFileSync(list, parts.map((f) => `file '${f}'`).join("\n") + "\n");
const joined = join(TMP, "joined.mkv");
ff(["-f", "concat", "-safe", "0", "-i", list, "-c", "copy", joined]);
const dur = Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", joined]).toString());

// ---- mix: cleaned, levelled voice on top; music under it, ducked whenever the voice speaks
const out = join(OUT, "cloister-live-demo.mp4");
const mix = `[0:a]highpass=f=90,lowpass=f=9000,afftdn=nf=-25,loudnorm=I=-16:TP=-2:LRA=9,asplit=2[voice][sc];` +
  `[1:a]atrim=0:${dur},asetpts=PTS-STARTPTS,loudnorm=I=-24:TP=-3,afade=t=in:d=1.5,afade=t=out:st=${(dur - 3).toFixed(2)}:d=3[m];` +
  `[m][sc]sidechaincompress=threshold=0.015:ratio=12:attack=30:release=600:makeup=1[duck];` +
  `[duck][voice]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.89[mix]`;
ff(["-i", joined, "-i", MUSIC, "-filter_complex", mix, "-map", "0:v", "-map", "[mix]", "-c:v", "copy",
  "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", out]);
console.log(`wrote ${out}: ${dur.toFixed(1)} s`);
