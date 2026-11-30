#!/usr/bin/env python3
"""Generate the four tiny, royalty-free SFX used in the video."""
import os
import wave

import numpy as np

SR = 48000
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'audio', 'sfx')
os.makedirs(OUT, exist_ok=True)


def write(name: str, samples: np.ndarray) -> None:
    pcm = (np.clip(samples, -1, 1) * 32767).astype(np.int16)
    with wave.open(os.path.join(OUT, name), 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


rng = np.random.default_rng(11)

# Soft whoosh: decaying band-limited noise with a rising then falling filter.
duration = 0.42
t = np.arange(int(SR * duration)) / SR
noise = rng.normal(0, 1, len(t))
state = 0.0
filtered = np.empty(len(t))
cutoff = np.linspace(0.015, 0.28, len(t))
for k in range(len(t)):
    state += cutoff[k] * (noise[k] - state)
    filtered[k] = state
env = np.sin(np.pi * t / duration) ** 2
write('whoosh.wav', filtered * env / (np.max(np.abs(filtered)) + 1e-9) * 0.8)

# Light tick: two very short high sines.
duration = 0.06
t = np.arange(int(SR * duration)) / SR
tick = (np.sin(2 * np.pi * 2100 * t) + 0.5 * np.sin(2 * np.pi * 3100 * t)) * np.exp(-t * 90)
write('tick.wav', tick * 0.5)

# Soft chime: two tuned tones with a slow decay.
duration = 0.7
t = np.arange(int(SR * duration)) / SR
chime = (np.sin(2 * np.pi * 880 * t) + 0.6 * np.sin(2 * np.pi * 1320 * t)) * np.exp(-t * 6)
write('chime.wav', chime * 0.32)

# Low blip for the ✗ marker.
duration = 0.18
t = np.arange(int(SR * duration)) / SR
blip = np.sin(2 * np.pi * (300 - 120 * t / duration) * t) * np.exp(-t * 16)
write('blip.wav', blip * 0.4)

print(OUT)
