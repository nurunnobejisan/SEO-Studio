import path from 'node:path';
import {bundle} from '@remotion/bundler';
import {getCompositions, openBrowser, renderStill} from '@remotion/renderer';

const root = process.cwd();
const browserExecutable = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const serveUrl = await bundle({
  entryPoint: path.join(root, 'src', 'index.ts'),
  outDir: path.join(root, 'out', '.audit-bundle'),
  webpackOverride: (config) => ({...config, mode: 'development'}),
});
const browser = await openBrowser({browserExecutable});
const compositions = await getCompositions(serveUrl, {browserExecutable, puppeteerInstance: browser});
const composition = compositions.find((item) => item.id === 'BanglaTauLinkedIn');
const logs = [];
await renderStill({
  composition,
  serveUrl,
  frame: 60,
  output: path.join(root, 'out', '.audit-bundle', 'probe.png'),
  puppeteerInstance: browser,
  onBrowserLog: (log) => logs.push(log),
  browserExecutable,
  envVariables: {NODE_ENV: 'development'},
});
await browser.close({silent: true});
console.log('logs', logs.length);
for (const log of logs.slice(0, 20)) console.log(log.type, JSON.stringify(log.text.slice(0, 300)));
