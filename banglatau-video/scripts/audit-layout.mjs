// Dev-only layout audit. Mounts the composition in a real browser via the
// Player harness, steps through frames, and checks every `data-audit` element
// against the 64px safe area and the fixed caption strip.
// Run: npm run audit:layout
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync, spawn} from 'node:child_process';
import {openBrowser} from '@remotion/renderer';

const root = process.cwd();
const browserExecutable = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const outDir = path.join(root, 'out', '.audit-player');
fs.mkdirSync(outDir, {recursive: true});

// Bundle the harness with a development NODE_ENV so dev-only code stays in.
execFileSync(
  path.join(root, 'node_modules', '.bin', 'esbuild'),
  [
    path.join(root, 'scripts', 'audit-player.tsx'),
    '--bundle',
    `--outfile=${path.join(outDir, 'player.js')}`,
    '--loader:.json=json',
    '--jsx=automatic',
    '--format=iife',
    '--define:process.env.NODE_ENV="development"',
  ],
  {cwd: root, stdio: 'inherit'},
);
fs.cpSync(path.join(root, 'public'), outDir, {recursive: true});
fs.writeFileSync(
  path.join(outDir, 'index.html'),
  '<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#070b14}#player{width:1080px;height:1350px}</style><div id="player"></div><script src="player.js"></script>',
);

const server = spawn('python3', ['-m', 'http.server', '4321', '--directory', outDir], {
  stdio: 'ignore',
});
const browser = await openBrowser({browserExecutable});
const pages = await browser.pages();
const page =
  pages[0] ??
  (await browser.newPage({
    context: {originalPositionFor: () => null},
    logLevel: 'error',
    indent: false,
    onBrowserLog: null,
    onLog: () => {},
  }));
await page.goto({url: 'http://localhost:4321/index.html', timeout: 30000});
let ready = false;
for (let attempt = 0; attempt < 60 && !ready; attempt++) {
  ready = await page.evaluate(() => typeof window.__seek === 'function');
  if (!ready) await new Promise((resolve) => setTimeout(resolve, 500));
}
if (!ready) throw new Error('audit player did not mount');

const frames = [];
for (let frame = 0; frame <= 2700; frame += 90) frames.push(frame);
for (const frame of [40, 280, 300, 960, 1300, 1750, 2300, 2600, 2700]) {
  if (!frames.includes(frame)) frames.push(frame);
}
frames.sort((a, b) => a - b);

const violations = new Set();
for (const frame of frames) {
  const found = await page.evaluate(async (frameToAudit) => {
    window.__seek(frameToAudit);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const rootEl = document.getElementById('player');
    const rootRect = rootEl?.getBoundingClientRect();
    if (!rootRect || !rootRect.width) return [`frame ${frameToAudit}: player not mounted`];
    const scale = rootRect.width / 1080;
    const captionTop = 1350 - 300;
    const issues = [];
    document.querySelectorAll('[data-audit]').forEach((el) => {
      const rect = el.getBoundingClientRect();
      const x = (rect.left - rootRect.left) / scale;
      const y = (rect.top - rootRect.top) / scale;
      const w = rect.width / scale;
      const h = rect.height / scale;
      const label = el.getAttribute('data-audit') ?? 'element';
      if (x < 63 || y < 63 || x + w > 1080 - 63 || y + h > 1350 - 63) {
        issues.push(
          `[layout-audit] frame ${frameToAudit}: "${label}" outside safe area ` +
            `(${Math.round(x)},${Math.round(y)} ${Math.round(w)}x${Math.round(h)})`,
        );
      }
      if (label !== 'caption' && y + h > captionTop + 1) {
        issues.push(
          `[layout-audit] frame ${frameToAudit}: "${label}" intersects caption zone ` +
            `(bottom ${Math.round(y + h)} > ${captionTop})`,
        );
      }
    });
    return issues;
  }, frame);
  for (const issue of found) violations.add(issue);
}

await browser.close({silent: true});
server.kill('SIGTERM');

console.log(`Audited ${frames.length} frames`);
const unique = [...violations].sort();
if (unique.length === 0) {
  console.log('No safe-margin or caption-zone violations.');
} else {
  console.log(`${unique.length} violations:`);
  for (const issue of unique.slice(0, 100)) console.log(issue);
  if (unique.length > 100) console.log(`...and ${unique.length - 100} more`);
  process.exitCode = 1;
}
