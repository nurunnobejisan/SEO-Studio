# Pinned Bengali measurement font

`NotoSansBengali-Variable.ttf` is used **only offline** by
`scripts/generate-bengali-widths.ts` to measure SERP glyph widths with canvas
`measureText`. It is not shipped to browsers and is not training data.

- Font: **Noto Sans Bengali**, variable (wght/wdth), Regular instance.
- Licence: **SIL Open Font License 1.1** — full text in `OFL.txt`.
- Source: Google Fonts, `ofl/notosansbengali/NotoSansBengali[wdth,wght].ttf`
  (<https://github.com/google/fonts/tree/main/ofl/notosansbengali>).
- SHA-256: `dcd42978094e584a849c84a51450eeac40c8826057d566ea6d4b9627a403a05a`.
- OFL.txt SHA-256: `754f0e221aa7d5a915489f3bf1f20fe53ddc35ab2834a4d91656d78f9622de70`.

The digest is embedded in `src/engine/bengali-widths.generated.ts` and the
extension copy, and `npm run widths:check` verifies both generated modules.
No client data is present in the font or in the generated width table.
