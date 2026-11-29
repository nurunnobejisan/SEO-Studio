// Dev-only layout audit: render sampled frames with NODE_ENV != production so
// LayoutAudit logs any safe-margin or caption-zone violations to the browser
// console. Run: npm run audit:layout
import path from 'node:path';
import {bundle} from '@remotion/bundler';
import {getCompositions, openBrowser, renderStill} from '@remotion/renderer';

const root = process.cwd();
const browserExecutable = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const frames = [];
for (let frame = 0; frame <= 2700; frame += 90) frames.push(frame);
for (const frame of [40, 280, 300, 960, 1300, 1750, 2300, 2600, 2700]) {
  if (!frames.includes(frame)) frames.push(frame);
}
frames.sort((a, b) => a - b);

const serveUrl = await bundle({
  entryPoint: path.join(root, 'src', 'index.ts'),
  outDir: path.join(root, 'out', '.audit-bundle'),
  // `bundle()` normally hardcodes production mode, which tree-shakes the
  // LayoutAudit. Force development so the check is present in the bundle.
  webpackOverride: (config) => ({...config, mode: 'development'}),
});
const browser = await openBrowser({browserExecutable});
const compositions = await getCompositions(serveUrl, {browserExecutable, puppeteerInstance: browser});
const composition = compositions.find((item) => item.id === 'BanglaTauLinkedIn');

const warnings = new Set();
for (const frame of frames) {
  const logs = [];
  await renderStill({
    composition,
    serveUrl,
    frame,
    output: null,
    puppeteerInstance: browser,
    onBrowserLog: (log) => logs.push(log),
    browserExecutable,
    envVariables: {NODE_ENV: 'development'},
  });
  for (const log of logs) {
    if (log.text.includes('[layout-audit]')) warnings.add(log.text);
  }
}

await browser.close({silent: true});
console.log(`Audited ${frames.length} frames`);
const unique = [...warnings].sort();
if (unique.length === 0) {
  console.log('No safe-margin or caption-zone violations.');
} else {
  console.log(`${unique.length} violations:`);
  for (const warning of unique.slice(0, 80)) console.log(warning);
  if (unique.length > 80) console.log(`...and ${unique.length - 80} more`);
  process.exitCode = 1;
}
