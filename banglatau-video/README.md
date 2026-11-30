# BanglaTau v2.0.0 — LinkedIn launch video

Remotion project for the two LinkedIn launch cuts. All visuals are code; the only media input is the narration.

## Layout

- `BanglaTauLinkedIn` — 1080×1350, 30 fps, 2583 frames (~86.1 s)
- `BanglaTauSquare` — 1080×1080, same scenes and timing

## Inputs

- `public/voice.m4a` — original narration (copied from the attached file)
- `public/voice-clean.m4a` — cleaned narration (highpass 80 Hz, afftdn -25, loudnorm -14 LUFS)
- `public/music.mp3` — optional. If present, `npm run sync:music` enables it at 0.12 volume, ducked to 0.05 during speech, with a 1 s fade in and 2 s fade out.

## Pipeline

```bash
npm install
npm run sync:music
npx remotion studio
npm run render
npm run render:square
npm run still
npx tsx scripts/export-srt.ts
```

Transcription (already run with Whisper.cpp 1.5.5 + `large-v3`):

```bash
npx tsx scripts/transcribe.ts          # initial pass, token-level timestamps
npx tsx scripts/transcribe-refine.ts   # vocabulary-hinted pass + phrase grouping
```

Both passes use `toCaptions()` from `@remotion/install-whisper-cpp` and auto-detect the language. `public/captions.json` contains the phrase-level captions with word-level timestamp tokens used by `src/Captions.tsx`.

## Facts policy

Only project facts supplied by the owner are shown: 192 scenarios, 192/192 oracle replay, 286 tests passing, 92.85% coverage, 4 domains × 4 conditions, MIT code / CC BY 4.0 data. The four domains are explicitly labelled fictional. No model scores or leaderboard results are invented.
