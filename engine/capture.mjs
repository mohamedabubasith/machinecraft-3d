// Usage: node engine/capture.mjs <episode-slug> [stills|video]
// stills -> episodes/<slug>/stills.png (one frame per shot, tiled)
// qa     -> episodes/<slug>/qa/shot-NN.png (6 frames across each shot: start to end, to catch pops and gaps)
// video  -> episodes/<slug>/final.mp4
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';

const root = path.resolve(import.meta.dirname, '..');
const [ep, mode = 'stills'] = process.argv.slice(2);
if (!ep) { console.error('usage: node engine/capture.mjs <slug> [stills|video]'); process.exit(2); }
const epDir = path.join(root, 'episodes', ep);
const spec = JSON.parse(fs.readFileSync(path.join(epDir, 'spec.json'), 'utf8'));

const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
}).listen(0);
const port = server.address().port;

// Mac: real GPU through Metal. Linux runners: default (software GL).
const args = process.platform === 'darwin' ? ['--use-angle=metal', '--ignore-gpu-blocklist'] : ['--ignore-gpu-blocklist'];
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined, args });
const [W, H] = spec.size;
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.on('pageerror', e => { console.error('page error:', e); process.exit(1); });
page.on('console', m => { if (m.type() === 'error') console.error('[page]', m.text()); });
await page.goto(`http://127.0.0.1:${port}/engine/player.html?ep=${ep}`);
await page.waitForFunction('window.READY === true', null, { timeout: 120000 });
const total = await page.evaluate('window.TOTAL');

const outDir = path.join(epDir, mode === 'video' ? 'frames' : mode);
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
const QA_N = 6;
const frames = mode === 'stills'
  ? spec.shots.map(s => s.start + Math.round(s.frames * (s.still ?? 0.7)))
  : mode === 'qa'
  ? spec.shots.flatMap(s => [...Array(QA_N).keys()].map(k => s.start + (s.frames - 1) * k / (QA_N - 1)))
  : [...Array(Math.round(total * (spec.render_fps ?? spec.fps) / spec.fps)).keys()].map(i => i * spec.fps / (spec.render_fps ?? spec.fps));

const t0 = Date.now();
for (const [i, f] of frames.entries()) {
  await page.evaluate(n => window.renderAt(n), f);
  await page.screenshot({ path: path.join(outDir, `${String(i).padStart(4, '0')}.png`) });
  if (i % 120 === 0) console.log(`frame ${i + 1}/${frames.length}`);
}
console.log(`rendered ${frames.length} frames in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
await browser.close();
server.close();

const ff = (...a) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...a], { stdio: 'inherit' });
if (mode === 'stills') {
  const cols = 4, rows = Math.ceil(frames.length / cols);
  ff('-i', path.join(outDir, '%04d.png'), '-vf', `scale=540:960,tile=${cols}x${rows}:padding=12:margin=12:color=0x1a1d22`,
     '-frames:v', '1', path.join(epDir, 'stills.png'));
  console.log(path.join(epDir, 'stills.png'));
} else if (mode === 'qa') {
  spec.shots.forEach((s, i) => {
    ff('-start_number', String(i * QA_N), '-i', path.join(outDir, '%04d.png'), '-frames:v', '1',
       '-vf', `scale=270:480,tile=${QA_N}x1:padding=6:color=0x1a1d22`, path.join(outDir, `shot-${String(s.n).padStart(2, '0')}.png`));
  });
  console.log(outDir);
} else {
  ff('-framerate', String(spec.render_fps ?? spec.fps), '-i', path.join(outDir, '%04d.png'),
     '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
     path.join(epDir, 'final.mp4'));
  console.log(path.join(epDir, 'final.mp4'));
}
