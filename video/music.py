#!/usr/bin/env python3
"""Synthesise an original ambient-electronic score for the demo video (no samples, no third-party audio).

    python3 video/music.py            -> video/out/music.wav (177 s, 44.1 kHz stereo)

96 BPM, D minor: Dm9 - Bbmaj7 - Fmaj7 - Cadd9, one chord per two bars, a 20 s loop.
Layers (pad, arpeggio with ping-pong echo, bass pulse, kick, hats, risers) are rendered
once per loop and arranged against the scene boundaries in scenes.html.
"""
import array, math, os, random, wave

SR = 44100
BEAT = 60 / 96                       # 0.625 s
CHORD = 8 * BEAT                      # 5 s
LOOP = 4 * CHORD                      # 20 s
N = int(LOOP * SR)
TOTAL = 177.0
SCENES = [0, 9, 20, 49, 70, 97, 124, 150, 167, 177]
random.seed(8141)

def hz(m): return 440.0 * 2 ** ((m - 69) / 12)

PAD = [[50, 53, 57, 64], [46, 50, 53, 57], [41, 48, 57, 64], [48, 52, 55, 62]]
BASS = [38, 34, 41, 36]
ARP = [[62, 65, 69, 72], [58, 62, 65, 69], [60, 65, 69, 72], [60, 64, 67, 74]]
ARP_PAT = [0, 2, 1, 3, 2, 1, 3, 2, 0, 2, 1, 3, 2, 3, 1, 2]

TS = 4096
WARM = [sum(math.sin(2 * math.pi * h * i / TS) / h * math.exp(-h / 3.0) for h in range(1, 9)) for i in range(TS)]
pk = max(abs(v) for v in WARM); WARM = [v / pk for v in WARM]
SINE = [math.sin(2 * math.pi * i / TS) for i in range(TS)]

def zeros(n=N): return array.array("d", bytes(8 * n))

def osc_add(buf, table, f, start, length, env, gain):
    """Add table oscillator into buf (wrapping at the loop end) with envelope env(i)."""
    inc = f * TS / SR; ph = random.random() * TS
    for i in range(length):
        buf[(start + i) % N] += table[int(ph) & 4095] * env(i) * gain
        ph += inc

def lowpass(buf, a):
    y = 0.0
    for _ in range(2):                 # run twice so the wrap-around settles
        for i in range(N):
            y += a * (buf[i] - y); buf[i] = y

# --- pad: two detuned voices per note, panned apart, slow swell per chord, crossfaded tails
padL, padR = zeros(), zeros()
cl = int(CHORD * SR); att = int(1.6 * SR); rel = int(2.2 * SR)
def pad_env(i):
    if i < att: return (i / att) ** 1.5
    if i < cl: return 1.0
    return max(0.0, 1 - (i - cl) / rel) ** 2
for c, notes in enumerate(PAD):
    for m in notes:
        osc_add(padL, WARM, hz(m) * 0.997, c * cl, cl + rel, pad_env, 0.11)
        osc_add(padR, WARM, hz(m) * 1.003, c * cl, cl + rel, pad_env, 0.11)
lowpass(padL, 0.08); lowpass(padR, 0.08)

# --- arpeggio: plucked sine eighths, then a dotted-eighth ping-pong echo
arp = zeros(); e8 = int(BEAT / 2 * SR); plen = int(0.6 * SR)
for c, notes in enumerate(ARP):
    for k, idx in enumerate(ARP_PAT):
        f = hz(notes[idx]); start = c * cl + k * e8
        osc_add(arp, SINE, f, start, plen, lambda i: (min(1, i / 60)) * math.exp(-i / (0.16 * SR)), 0.16)
        osc_add(arp, SINE, f * 2, start, plen, lambda i: math.exp(-i / (0.05 * SR)), 0.04)
arpL, arpR = zeros(), zeros(); d = int(0.75 * BEAT * SR)
for i in range(N):
    arpL[i] = arp[i]; arpR[i] = arp[i]
for _ in range(2):
    for i in range(N):
        arpR[i] = arp[i] + 0.38 * arpL[(i - d) % N]
        arpL[i] = arp[i] + 0.38 * arpR[(i - d) % N]

# --- bass: pulsing eighths on the chord root
bass = zeros(); blen = e8
for c, root in enumerate(BASS):
    for k in range(16):
        acc = 1.0 if k % 4 == 0 else 0.7
        osc_add(bass, SINE, hz(root), c * cl + k * e8, blen,
                lambda i, a=acc: a * min(1, i / 80) * math.exp(-i / (0.14 * SR)), 0.30)
        osc_add(bass, SINE, hz(root) * 2, c * cl + k * e8, blen,
                lambda i, a=acc: a * math.exp(-i / (0.06 * SR)), 0.06)

# --- kick on every beat, plus a ducking curve for pad and bass
kick = zeros(); duck = array.array("d", [1.0] * N); bl = int(BEAT * SR); klen = int(0.4 * SR)
for b in range(int(LOOP / BEAT)):
    s = b * bl; ph = 0.0
    for i in range(klen):
        t = i / SR; f = 45 + 85 * math.exp(-t / 0.03)
        ph += 2 * math.pi * f / SR
        kick[(s + i) % N] += math.sin(ph) * math.exp(-t / 0.18) * 0.55
    for i in range(bl):
        duck[(s + i) % N] = 1 - 0.35 * math.exp(-(i / SR) / 0.12)

# --- hats on the off-beats: differentiated noise, short decay
hat = zeros(); hlen = int(0.06 * SR)
for b in range(int(LOOP / BEAT)):
    s = b * bl + bl // 2; p1 = p2 = 0.0
    for i in range(hlen):
        x = random.uniform(-1, 1); y = x - p1; z = y - p2; p1, p2 = x, y
        hat[(s + i) % N] += z * math.exp(-i / (0.012 * SR)) * 0.05

# --- arrangement: per-layer gain breakpoints (time s, gain), linear in between
ARR = {
    "pad":  [(0, 0), (3, 0.9), (20, 0.9), (49, 0.8), (150, 0.8), (167, 0.9), (173, 0.6), (177, 0)],
    "arp":  [(0, 0), (9, 0), (11, 0.45), (20, 0.75), (49, 0.85), (97, 0.85), (98, 0.55), (124, 0.85), (150, 0.85), (151, 0.45), (167, 0.35), (172, 0)],
    "bass": [(0, 0), (19.5, 0), (20.5, 0.75), (49, 0.85), (97, 0.85), (98, 0.4), (110, 0.4), (111, 0.85), (150, 0.85), (151, 0), (177, 0)],
    "kick": [(0, 0), (48.8, 0), (49, 0.85), (97, 0.85), (97.2, 0), (110, 0), (110.2, 0.85), (150, 0.85), (150.2, 0), (177, 0)],
    "hat":  [(0, 0), (30, 0), (32, 0.6), (49, 1.0), (97, 1.0), (97.2, 0), (110, 0), (112, 1.0), (150, 1.0), (150.2, 0), (177, 0)],
}
RISERS = [49, 124]                     # filtered-noise swell into the batching and watchtower scenes

def curve(points, n):
    out = array.array("d", bytes(8 * n)); j = 0
    for i in range(n):
        t = i / SR
        while j + 1 < len(points) - 1 and t >= points[j + 1][0]: j += 1
        (t0, g0), (t1, g1) = points[j], points[j + 1]
        out[i] = g1 if t >= t1 else g0 + (g1 - g0) * (t - t0) / (t1 - t0)
    return out

NT = int(TOTAL * SR)
G = {k: curve(v, NT) for k, v in ARR.items()}
riser = array.array("d", bytes(8 * NT)); y = 0.0
for r in RISERS:
    s = int((r - 2.0) * SR)
    for i in range(int(2.0 * SR)):
        p = i / (2.0 * SR); a = 0.02 + 0.25 * p * p
        y += a * (random.uniform(-1, 1) - y)
        riser[s + i] += y * 0.35 * p ** 2

L = array.array("h", bytes(2 * NT * 2))
gp, ga, gb, gk, gh = G["pad"], G["arp"], G["bass"], G["kick"], G["hat"]
for i in range(NT):
    j = i % N; dk = 1 - (1 - duck[j]) * gk[i]
    common = bass[j] * gb[i] * dk + kick[j] * gk[i] + riser[i]
    l = padL[j] * gp[i] * dk + arpL[j] * ga[i] * 0.8 + common + hat[j] * gh[i] * 1.1
    r = padR[j] * gp[i] * dk + arpR[j] * ga[i] * 0.8 + common + hat[j] * gh[i] * 0.9
    L[2 * i] = int(32767 * math.tanh(l * 0.9)); L[2 * i + 1] = int(32767 * math.tanh(r * 0.9))

out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out", "music.wav")
with wave.open(out, "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(L.tobytes())
print("wrote", out)
