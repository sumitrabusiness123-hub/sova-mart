"""Original 60 s soundtrack for "A Small Gift, A Thousand Smiles", synthesised from scratch (no samples).

Usage: python3 build_audio.py <out.wav>
Score in D major at 72 bpm, following the music plan in ../README.md §8:
  0-14 felt piano · 14-22 + cello/strings · 22-34 pizzicato + celesta · 34-40 string swell
  40-42 single piano note (flashback) · 42-42.5 silence · 42.5-46 warm swell
  46-53 uplifting arpeggios + light percussion · 53-60 strings + 4-note SOVA MART sonic logo.
Sound effects (street, bells, paper, crickets, toy car) are layered on cue with the picture.
"""
import sys

import numpy as np
import soundfile as sf
from scipy.signal import butter, fftconvolve, sosfilt

SR = 48000
DUR = 60.0
N = int(SR * DUR)
rng = np.random.default_rng(42)
music = np.zeros((N, 2))
sfx = np.zeros((N, 2))

BEAT = 60 / 72
BAR = 4 * BEAT


def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


NOTE = {n: i for i, n in enumerate(["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"])}


def m(name):  # "F#4" -> midi
    return 12 * (int(name[-1]) + 1) + NOTE[name[:-1]]


CHORDS = {"D": ["D", "F#", "A"], "Bm": ["B", "D", "F#"], "G": ["G", "B", "D"], "A": ["A", "C#", "E"], "Em": ["E", "G", "B"]}


def place(buf, sig, t, gain=1.0, pan=0.0):
    i = int(t * SR)
    if i >= N or i + len(sig) <= 0:
        return
    s = sig[: max(0, N - i)] * gain
    l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
    buf[i:i + len(s), 0] += s * l
    buf[i:i + len(s), 1] += s * r


def env_adsr(n, a, d_rate, rel=0.05):
    t = np.arange(n) / SR
    e = np.minimum(1, t / max(a, 1e-4)) * np.exp(-t * d_rate)
    rn = int(rel * SR)
    if rn and n > rn:
        e[-rn:] *= np.linspace(1, 0, rn)
    return e


def piano(f, dur=2.5, vel=0.5):
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for k in range(1, 9):
        fk = f * k * np.sqrt(1 + 0.0004 * k * k)
        if fk > 16000:
            break
        out += (1 / k ** 1.4) * np.sin(2 * np.pi * fk * t) * np.exp(-t * (1.1 + 0.55 * k) * (0.6 + f / 900))
    out *= np.minimum(1, t / 0.004)
    out[-int(0.08 * SR):] *= np.linspace(1, 0, int(0.08 * SR))
    return out * vel * 0.32


def strings(f, dur, vel=0.3, attack=0.8, release=1.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    vib = 1 + 0.0022 * np.sin(2 * np.pi * 5.2 * t)
    for det in (-0.004, -0.0015, 0.0015, 0.004):
        ph = 2 * np.pi * f * (1 + det) * np.cumsum(vib) / SR
        for k in range(1, 10):
            if f * k > 9000:
                break
            out += (1 / k) * np.sin(k * ph + det * 100)
    out /= 8
    e = np.minimum(1, t / attack)
    rn = int(min(release, dur / 2) * SR)
    e[-rn:] *= np.linspace(1, 0, rn) ** 1.5
    out = sosfilt(butter(2, 2600, "low", fs=SR, output="sos"), out * e)
    return out * vel * 0.25


def pluck(f, vel=0.4):
    n = int(0.45 * SR)
    t = np.arange(n) / SR
    out = sum((1 / k ** 1.2) * np.sin(2 * np.pi * f * k * t) * np.exp(-t * (9 + 3 * k)) for k in range(1, 7))
    return out * np.minimum(1, t / 0.002) * vel * 0.35


def bell(f, dur=2.2, vel=0.4, decay=1.6):
    n = int(dur * SR)
    t = np.arange(n) / SR
    parts = [(1, 1.0), (2.0, 0.45), (3.01, 0.25), (4.17, 0.18), (5.43, 0.08)]
    out = sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t * decay * (1 + 0.6 * r)) for r, a in parts)
    out *= np.minimum(1, t / 0.002)
    return out * vel * 0.3


def noise(dur, lo=None, hi=None):
    x = rng.standard_normal(int(dur * SR))
    if lo and hi:
        x = sosfilt(butter(2, [lo, hi], "band", fs=SR, output="sos"), x)
    elif hi:
        x = sosfilt(butter(2, hi, "low", fs=SR, output="sos"), x)
    elif lo:
        x = sosfilt(butter(2, lo, "high", fs=SR, output="sos"), x)
    return x


def fade(x, fi=0.3, fo=0.3):
    n = len(x)
    a, b = int(fi * SR), int(fo * SR)
    if a:
        x[:a] *= np.linspace(0, 1, a)
    if b:
        x[-b:] *= np.linspace(1, 0, b)
    return x


def chord_notes(ch, octave):
    out = []
    prev = -1
    for n_ in CHORDS[ch]:
        mm = m(f"{n_}{octave}")
        while mm <= prev:
            mm += 12
        out.append(mm)
        prev = mm
    return out


# ------------------------------------------------------------------ SCORE
# A · 0-14  felt piano
prog_a = ["D", "Bm", "G", "A", "D"]
for b, ch in enumerate(prog_a):
    t0 = 0.3 + b * BAR
    if t0 > 14:
        break
    root = m(f"{CHORDS[ch][0]}2")
    place(music, piano(hz(root), 3.5, 0.55), t0, pan=-0.2)
    place(music, piano(hz(root + 7), 2.5, 0.35), t0 + 2 * BEAT, pan=-0.2)
    tones = chord_notes(ch, 4)
    arp = [tones[0], tones[1], tones[2], tones[0] + 12, tones[2], tones[1], tones[2], tones[0] + 12]
    for i, mm in enumerate(arp):
        tt = t0 + i * BEAT / 2
        if tt < 14:
            place(music, piano(hz(mm), 2.2, 0.26 + 0.05 * (i == 0)), tt, pan=0.25)
melody_a = [("F#5", 6.97, 2), ("E5", 8.63, 1), ("D5", 9.47, 1), ("E5", 10.3, 2), ("A4", 11.97, 2)]
for nm, tt, beats in melody_a:
    place(music, piano(hz(m(nm)), 3.0, 0.42), tt, pan=0.1)

# B · 14-22  + cello / strings (minor colour)
prog_b = [("Bm", 14.0), ("G", 17.33), ("D", 20.67)]
for ch, t0 in prog_b:
    root = m(f"{CHORDS[ch][0]}2")
    place(music, strings(hz(root), BAR + 1.0, 0.55, attack=1.0), t0, pan=-0.35)
    for mm in chord_notes(ch, 3):
        place(music, strings(hz(mm), BAR + 1.0, 0.22, attack=1.2), t0, pan=0.3)
    place(music, piano(hz(root + 12), 3.0, 0.4), t0, pan=-0.2)
    tones = chord_notes(ch, 4)
    for i, mm in enumerate([tones[0], tones[2], tones[1], tones[2]]):
        place(music, piano(hz(mm), 2.2, 0.24), t0 + i * BEAT, pan=0.25)
place(music, piano(hz(m("D5")), 3.0, 0.4), 18.6, pan=0.1)
place(music, piano(hz(m("F#5")), 3.0, 0.38), 19.4, pan=0.1)

# C · 22-34  pizzicato + celesta (curious, light)
prog_c = [("G", 22.3), ("A", 25.63), ("D", 28.97), ("Bm", 32.3)]
for ch, t0 in prog_c:
    root = m(f"{CHORDS[ch][0]}2")
    tones = chord_notes(ch, 3)
    for i in range(8):
        tt = t0 + i * BEAT / 2
        if tt > 34:
            break
        place(music, pluck(hz(root if i % 4 == 0 else tones[(i // 2) % 3] + 12), 0.5), tt, pan=-0.3 + 0.15 * (i % 2))
cel = [("A5", 23.0), ("B5", 23.42), ("A5", 23.83), ("F#5", 24.25), ("E5", 26.3), ("F#5", 26.72), ("A5", 27.13),
       ("D6", 29.4), ("C#6", 29.82), ("A5", 30.23), ("B5", 31.1), ("A5", 31.9)]
for nm, tt in cel:
    place(music, bell(hz(m(nm)), 1.8, 0.33, decay=2.2), tt, pan=0.35)
place(music, strings(hz(m("D3")), 5.5, 0.18, attack=2.5), 28.6, pan=0.0)  # the rise begins as the box appears

# D · 34-40  swell
prog_d = [("G", 34.0, 2.0), ("A", 36.0, 2.0), ("D", 38.0, 2.1)]
for i, (ch, t0, d) in enumerate(prog_d):
    vel = 0.35 + 0.15 * i
    root = m(f"{CHORDS[ch][0]}2")
    place(music, strings(hz(root), d + 0.4, vel + 0.2, attack=0.5, release=0.4), t0, pan=-0.3)
    for mm in chord_notes(ch, 3) + chord_notes(ch, 4):
        place(music, strings(hz(mm), d + 0.4, vel * 0.55, attack=0.5, release=0.4), t0, pan=0.25)
for nm, tt in [("B4", 34.0), ("D5", 34.83), ("C#5", 36.0), ("E5", 36.83), ("F#5", 38.0), ("A5", 38.83)]:
    place(music, piano(hz(m(nm)), 2.4, 0.5), tt, pan=0.1)
    place(music, piano(hz(m(nm) - 12), 2.4, 0.35), tt, pan=-0.1)

# 40-42 single note for the flashback, then silence until 42.5
place(music, piano(hz(m("D4")), 2.0, 0.55), 40.1, pan=0.0)
place(music, piano(hz(m("A4")), 1.8, 0.3), 40.9, pan=0.1)

# 42.5-46 warm swell for the hug
for ch, t0, d in [("D", 42.5, 2.0), ("G", 44.3, 1.9)]:
    root = m(f"{CHORDS[ch][0]}2")
    place(music, strings(hz(root), d + 0.6, 0.6, attack=0.7, release=0.6), t0, pan=-0.3)
    for mm in chord_notes(ch, 3) + chord_notes(ch, 4):
        place(music, strings(hz(mm), d + 0.6, 0.3, attack=0.7, release=0.6), t0, pan=0.25)
    place(music, piano(hz(root + 12), 3.0, 0.45), t0, pan=-0.2)
for nm, tt in [("F#5", 42.5), ("A5", 43.33), ("D6", 44.3), ("B5", 45.13)]:
    place(music, piano(hz(m(nm)), 2.6, 0.45), tt, pan=0.15)

# E · 46-53 uplifting
prog_e = [("D", 46.0), ("A", 47.67), ("Bm", 49.33), ("G", 51.0)]
for ch, t0 in prog_e:
    root = m(f"{CHORDS[ch][0]}2")
    place(music, strings(hz(root), 2.2, 0.45, attack=0.3, release=0.4), t0, pan=-0.3)
    for mm in chord_notes(ch, 4):
        place(music, strings(hz(mm), 2.2, 0.18, attack=0.3, release=0.4), t0, pan=0.3)
    tones = chord_notes(ch, 4) + [chord_notes(ch, 4)[0] + 12]
    for i in range(8):
        tt = t0 + i * BEAT / 4 * 0.0 + i * (1.667 / 8)
        place(music, piano(hz(tones[[0, 1, 2, 3, 2, 1, 2, 3][i]]), 1.4, 0.26), tt, pan=0.3 - 0.1 * (i % 2))
kick_t = np.arange(int(0.25 * SR)) / SR
kick = np.sin(2 * np.pi * (45 * kick_t + (110 - 45) * (1 - np.exp(-kick_t * 30)) / 30)) * np.exp(-kick_t * 18) * np.minimum(1, kick_t / 0.003) * np.linspace(1, 0, len(kick_t)) * 0.5
_st = np.arange(int(0.07 * SR)) / SR
shaker = noise(0.07, lo=6000) * np.minimum(1, _st / 0.004) * np.exp(-_st * 60) * 0.10
t = 46.0
while t < 53.0:
    place(music, kick, t)
    place(music, shaker, t + BEAT / 2, pan=0.3)
    t += BEAT

# F · 53-60 brand reveal: sustained D chord + sonic logo
place(music, strings(hz(m("D2")), 6.8, 0.5, attack=1.0, release=2.5), 53.1, pan=-0.3)
for mm in chord_notes("D", 3) + chord_notes("D", 4):
    place(music, strings(hz(mm), 6.8, 0.22, attack=1.2, release=2.5), 53.1, pan=0.3)
for nm, tt in [("D5", 54.25), ("F#5", 54.47), ("A5", 54.69), ("D6", 54.95)]:
    place(music, bell(hz(m(nm)), 3.5, 0.7 if nm == "D6" else 0.55, decay=0.9), tt, pan=0.15)
for mm in chord_notes("D", 4):
    place(music, piano(hz(mm), 4.0, 0.35), 54.95, pan=-0.1)

# ------------------------------------------------------------------ SFX
amb = noise(60, hi=900) * 0.035
amb_mask = np.zeros(N)
for a, b in [(0, 6.6), (22.3, 28.05), (46.0, 49.25)]:
    seg = np.zeros(int((b - a) * SR)) + 1
    amb_mask[int(a * SR):int(a * SR) + len(seg)] = fade(seg, 0.4, 0.3)
place(sfx, amb * amb_mask, 0, pan=0)
chatter = noise(60, 300, 1800) * 0.02 * amb_mask
place(sfx, chatter, 0, pan=-0.4)
for tt in (1.3, 1.52):  # rickshaw bell
    place(sfx, bell(2100, 0.8, 0.5, decay=4), tt, pan=-0.6)
for i, nm in enumerate(["A6", "C#7", "E7", "A7"]):  # window shimmer
    place(sfx, bell(hz(m(nm)), 1.5, 0.22, decay=2.5), 3.2 + i * 0.07, pan=0.4)
sw = noise(1.0, 2000, 7000) * np.hanning(int(1.0 * SR)) * 0.05
place(sfx, sw, 6.6, pan=0.2)
for tt in (24.65, 24.88):  # shop door bell
    place(sfx, bell(1760, 1.4, 0.55, decay=2.6), tt, pan=0.4)
slide = noise(1.2, 300, 2500) * np.linspace(1, 0, int(1.2 * SR)) ** 2 * 0.12  # box on glass
place(sfx, slide, 28.3, pan=0.3)
for i in range(16):  # paper rustle / tear
    place(sfx, noise(0.05, 1500, 7000) * np.hanning(int(0.05 * SR)) * rng.uniform(0.1, 0.25), 34.35 + i * 0.045 + rng.uniform(0, 0.02), pan=rng.uniform(-0.3, 0.3))
wh = noise(0.6, 400, 4000) * np.hanning(int(0.6 * SR)) * 0.1  # lid whoosh
place(sfx, wh, 34.9, pan=0)
for i in range(9):  # confetti sparkle
    place(sfx, bell(hz(m("A6") + int(rng.integers(0, 12))), 1.0, 0.18, decay=3), 35.35 + i * 0.09, pan=rng.uniform(-0.7, 0.7))
ct = np.arange(int(1.8 * SR)) / SR  # crickets
cr = np.sin(2 * np.pi * 4600 * ct) * np.maximum(0, np.sin(2 * np.pi * 18 * ct)) ** 4 * (0.5 + 0.5 * np.sin(2 * np.pi * 1.6 * ct)) ** 2 * 0.03
place(sfx, fade(cr, 0.2, 0.2), 40.1, pan=-0.5)
place(sfx, noise(0.5, 800, 6000) * np.hanning(int(0.5 * SR)) * 0.12, 41.7, pan=0)  # flash whoosh
for start, d, gain in [(46.1, 2.7, 0.14), (49.2, 1.1, 0.07)]:  # toy-car motor
    tt = np.arange(int(d * SR)) / SR
    pitch = 140 + 90 * np.sin(np.pi * tt / d)
    ph = 2 * np.pi * np.cumsum(pitch) / SR
    motor = sum(np.sin(k * ph) / k for k in range(1, 12)) * (0.7 + 0.3 * np.sin(2 * np.pi * 32 * tt))
    motor = sosfilt(butter(2, [150, 3000], "band", fs=SR, output="sos"), motor)
    motor = fade(motor * np.sin(np.pi * tt / d) ** 0.6, 0.05, 0.1) * gain
    i0 = int(start * SR)
    n_ = min(len(motor), N - i0)
    panv = np.linspace(-0.8, 0.8, n_) if start < 49 else np.linspace(-0.6, 0, n_)
    sfx[i0:i0 + n_, 0] += motor[:n_] * np.cos((panv + 1) * np.pi / 4)
    sfx[i0:i0 + n_, 1] += motor[:n_] * np.sin((panv + 1) * np.pi / 4)

# ------------------------------------------------------------------ mix
def reverb(x, seconds=2.4, wet=0.25, seed=1):
    r = np.random.default_rng(seed)
    n = int(seconds * SR)
    t = np.arange(n) / SR
    out = np.zeros_like(x)
    for ch in range(2):
        ir = r.standard_normal(n) * np.exp(-t / (seconds / 5))
        ir = sosfilt(butter(1, 5000, "low", fs=SR, output="sos"), ir)
        ir /= np.sqrt(np.sum(ir ** 2))
        out[:, ch] = fftconvolve(x[:, ch], ir)[: len(x)]
    return x * (1 - wet) + out * wet * 1.4


music = reverb(music, 2.6, 0.3, seed=1)
sfx = reverb(sfx, 1.4, 0.15, seed=2)
# hard silence before the hug lands (42.0 - 42.5)
g = np.ones(N)
a, b = int(41.95 * SR), int(42.5 * SR)
g[a:b] = 0.0
g[b:b + int(0.08 * SR)] = np.linspace(0, 1, int(0.08 * SR))
music *= g[:, None]
mix = music * 0.9 + sfx
mix[-int(1.0 * SR):] *= np.linspace(1, 0, int(1.0 * SR))[:, None]
mix /= np.max(np.abs(mix)) / 0.89
sf.write(sys.argv[1], mix.astype(np.float32), SR, subtype="PCM_24")
print("wrote", sys.argv[1])
