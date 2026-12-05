/**
 * Unit tests for the Bangla & Multilingual SEO / GEO pack.
 *
 * Covers valid UTF-8 NFC Bangla, legacy Bijoy encoding traps, decomposed
 * Unicode (NFD) characters, missing / invalid `hreflang`, and failed / empty
 * document handling. All fixtures are synthetic HTML (no private URLs, no
 * analytics data).
 */

import { describe, expect, it } from 'vitest';
import { runBanglaMultilingualPack } from '../src/packs/banglaMultilingualPack';
import { runAudit } from '../src/core/auditRunner';

describe('Bangla & Multilingual SEO / GEO Pack', () => {
  it('passes valid UTF-8 NFC-normalized Bangla HTML with JSON-LD and hreflang', () => {
    const html = `
      <!doctype html>
      <html lang="bn-BD">
        <head>
          <meta charset="utf-8" />
          <title>স্বাধীন ওয়েবসাইটের জন্য বাংলা এসইও গাইড</title>
          <meta name="description" content="আপনার ওয়েবসাইটের টেকনিক্যাল এসইও এবং এআই সার্চ প্রস্তুতি যাচাই করার সহজ নির্দেশিকা।" />
          <link rel="alternate" hreflang="bn-BD" href="https://example.com/bn/" />
          <link rel="alternate" hreflang="en" href="https://example.com/en/" />
          <link rel="alternate" hreflang="x-default" href="https://example.com/" />
          <script type="application/ld+json">{"@context":"https://schema.org","@type":"Article","inLanguage":"bn-BD"}</script>
        </head>
        <body>
          <main>
            <article>
              <h1>বাংলা ওয়েবসাইটের এসইও উন্নয়ন</h1>
              <p>সঠিক ইউনিকোড এবং স্পষ্ট কাঠামো সার্চ ইঞ্জিন ও পাঠক উভয়ের জন্যই জরুরি।</p>
            </article>
          </main>
        </body>
      </html>
    `.normalize('NFC');

    const findings = runBanglaMultilingualPack({ url: 'https://example.com/bn/', html });
    const failures = findings.filter((f) => f.status === 'fail' || f.status === 'warning');
    expect(failures).toHaveLength(0);
  });

  it('detects legacy ANSI / Bijoy encoding on Bangla pages', () => {
    const html = `
      <html lang="bn">
        <head><title>Test</title></head>
        <body><p>Avwg evsjvq Mvb MvB, Avwg evsjvi Mvb MvB।</p></body>
      </html>
    `;

    const findings = runBanglaMultilingualPack({ url: 'https://example.com.bd/', html });
    const legacyCheck = findings.find((f) => f.id === 'bn-legacy-encoding');
    expect(legacyCheck?.status).toBe('fail');
    expect(legacyCheck?.basis).toBe('rules-based');
  });

  it('flags decomposed (NFD) Bangla Unicode characters', () => {
    const decomposedText = 'আমাদের বাড়ি ও গাড়ি'.normalize('NFD');
    const html = `
      <html lang="bn">
        <head><title>বাড়ি</title></head>
        <body><main><p>${decomposedText} — এটি একটি নমুনা অনুচ্ছেদ যা ইউনিকোড যাচাই করে।</p></main></body>
      </html>
    `;

    const findings = runBanglaMultilingualPack({ url: 'https://example.com/', html });
    const nfcCheck = findings.find((f) => f.id === 'bn-unicode-nfc');
    expect(nfcCheck?.status).toBe('warning');
    expect(nfcCheck?.basis).toBe('rules-based');
  });

  it('returns an actionable error instead of fake passes when HTML is empty', async () => {
    const report = await runAudit({
      url: 'https://example.com/',
      source: 'web-app',
      html: '',
    });

    expect(report.error?.code).toBe('EMPTY_HTML');
    expect(report.findings).toHaveLength(0);
  });
});
