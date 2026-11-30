#!/usr/bin/env python3
"""Generate a royalty-free minimal ambient electronic bed (96 BPM, no vocals).

This is a placeholder for public/audio/bg-music.mp3. Replace the file with the
supplied track and re-render; no source changes are needed.
"""
import math
import os
import wave

import numpy as np

SR = 44100
DURATION = 92.0
BPM = 96.0
BEAT = 60.0 / BPM
BAR = BEAT * 4

rng = np.random.default_rng(7)
n = int(SR * DURATION)
t = np.arange(n, dtype=np.float64) / SR

# Am7 -> Fmaj7 -> Cmaj7 -> G6, two bars per chord.
CHORDS = [
    (110.00, [220.00, 261.63, 329.63, 392.00]),  # Am7
    (87.31, [174.61, 220.00, 261.63, 329.63]),   # Fmaj7
    (130.81, [261.63, 329.63, 392.00, 493.88]),  # Cmaj7
    (98.00, [196.00, 246.94, 293.66, 329.63]),   # G6
]
CHORD_LEN = BAR * 2

pad = np.zeros(n)
bass = np.zeros(n)
arp = np.zeros(n)

for chord_index, chord in enumerate(CHORDS):
    start = chord_index * CHORD_LEN
    while start < DURATION:
        end = min(start + CHORD_LEN, DURATION)
        i0, i1 = int(start * SR), int(end * SR)
        local_t = t[i0:i1] - start
        env = np.minimum(1.0, local_t / 0.7) * np.minimum(1.0, (end - start - local_t) / 1.4)
        env = np.clip(env, 0, 1)
        signal = np.zeros_like(local_t)
        for freq in chord[1]:
            for detune, weight in ((-0.6, 0.5), (0.0, 0.8), (0.7, 0.45)):
                signal += weight * np.sin(2 * np.pi * (freq + detune) * local_t + chord_index)
        signal /= 12.0
        pad[i0:i1] += signal * env

        # Sub-bass pulse on beats 1 and 3.
        for beat_offset in (0.0, 2 * BEAT):
            beat_start = start + beat_offset
            if beat_start >= end:
                continue
            b0 = int(beat_start * SR)
            b1 = min(n, b0 + int(0.9 * SR))
            bt = t[b0:b1] - beat_start
            benv = np.exp(-bt * 3.2)
            bass[b0:b1] += 0.16 * np.sin(2 * np.pi * chord[0] * bt) * benv

        # Sparse 8th-note arpeggio.
        for step in range(int((end - start) / (BEAT / 2))):
            note_start = start + step * (BEAT / 2)
            if note_start >= end - 0.2 or step % 2 == 1:
                continue
            freq = chord[1][(step // 2) % len(chord[1])] * 2
            a0 = int(note_start * SR)
            a1 = min(n, a0 + int(0.45 * SR))
            at = t[a0:a1] - note_start
            aenv = np.exp(-at * 7.0) * np.minimum(1.0, at / 0.008)
            arp[a0:a1] += 0.055 * np.sin(2 * np.pi * freq * at) * aenv
        start += CHORD_LEN

# Soft filtered air bed.
noise = rng.normal(0, 1, n)
air = np.empty(n)
state = 0.0
alpha = 0.02
for k in range(n):
    state += alpha * (noise[k] - state)
    air[k] = state

# Gentle breathing pulse (96 BPM bar-level swell).
pulse = 1.0 + 0.06 * np.sin(2 * np.pi * t / BAR)

mono = (pad + bass + arp) * pulse + air * 0.12
mono /= np.max(np.abs(mono)) + 1e-9

# Slight stereo width: 12ms Haas on the pad/arp, centred bass.
delay = int(0.012 * SR)
left = mono.copy()
right = np.zeros(n)
right[delay:] = mono[:-delay]
right[:delay] = 0
left = 0.72 * left + 0.28 * right
right = 0.72 * right + 0.28 * mono

stereo = np.stack([left, right], axis=1)
pcm = (np.clip(stereo, -1, 1) * 32767).astype(np.int16)

out_dir = os.path.join(os.path.dirname(__file__), '..', 'public', 'audio')
os.makedirs(out_dir, exist_ok=True)
wav_path = os.path.join(out_dir, 'bg-music.raw.wav')
with wave.open(wav_path, 'wb') as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(pcm.tobytes())
print(wav_path)
