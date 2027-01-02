// Saves videos from a YouTube page with the button in the address bar.
// On Linux YouTube and yt-dlp are stand-ins, so that stopping, failing and trying again can be tried too. With --live, as on
// GitHub's Windows machine, it is the real YouTube and the real tools. YouTube often turns such machines away as robots;
// then only what Lume says about it is checked.
// Usage: node tools/try-video.mjs path/to/lume [folder for pictures] [--live]
import https from 'https'; import { spawn, spawnSync, execFileSync } from 'child_process'; import fs from 'fs'; import os from 'os'; import path from 'path';
const LIVE = process.argv.includes('--live'), [exeArg, pics] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const PORT = 8521, DEBUG = 9361, exe = path.resolve(exeArg), slash = (p) => p.replaceAll('\\', '/');
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'lume-video-')), saved = path.join(prof, 'saved'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(saved);
fs.writeFileSync(path.join(prof, 'settings.json'), JSON.stringify({ 'voice.on': 'false', 'start.open': 'new', 'mask.route': LIVE ? 'tor' : 'none', 'files.folder': slash(saved) }));
const args = [`--profile=${slash(prof)}`, `--remote-debugging-port=${DEBUG}`, '--remote-allow-origins=*'];
if (process.platform === 'linux') args.push('--no-sandbox');
if (!LIVE) {
  const key = path.join(prof, 'key.pem'), cert = path.join(prof, 'cert.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '2', '-subj', '/CN=www.youtube.com'], { stdio: 'ignore' });
  https.createServer({ key: fs.readFileSync(key), cert: fs.readFileSync(cert) }, (q, s) => {
    const watch = q.url.startsWith('/watch');
    s.writeHead(200, { 'content-type': 'text/html' }); s.end(`<!doctype html><title>${watch ? '(5) Bread: how/why it rises - YouTube' : 'YouTube'}</title><body style="margin:0;background:#0f0f0f;color:#fff;font:600 22px sans-serif"><div style="margin:60px auto 20px;width:1000px;height:560px;background:linear-gradient(120deg,#7a4a22,#d9a15c)"></div><div style="width:1000px;margin:auto">${watch ? 'Bread: how/why it rises' : 'Home'}</div>`);
  }).listen(PORT, '127.0.0.1');
  args.push('--no-proxy-server', '--ignore-certificate-errors', `--host-resolver-rules=MAP * 127.0.0.1:${PORT}`);
  const tools = path.join(prof, 'video-tools'); fs.mkdirSync(tools);
  fs.writeFileSync(path.join(tools, 'yt-dlp_linux'), `#!${process.execPath}
const fs = require('fs'), a = process.argv.slice(2), after = (k, s) => a.filter((x, i) => a[i - 1] === k && x.startsWith(s || ''))[0], id = a.at(-1).slice(-11), say = (s) => fs.writeSync(1, s + '\\n');
fs.appendFileSync(${JSON.stringify(path.join(prof, 'calls'))}, a.join(' ') + '\\n');
if (id.startsWith('old')) { fs.writeSync(2, 'ERROR: [youtube] ' + id + ': Sign in to confirm your age. This video may be inappropriate for some users.\\n'); process.exit(1); }
say('LUME-IS ' + JSON.stringify({ title: 'Bread: how/why it rises', filesize_approx: 3000000.5 }));
let n = 0; const t = setInterval(() => { n++; say('LUME-AT ' + n * 300000 + ' 2500000.25'); if (n < (id.startsWith('slow') ? 600 : 10)) return; clearInterval(t);
  const ext = a.includes('mp3') ? 'mp3' : a.includes('mp4') ? 'mp4' : 'm4a', f = after('--paths', 'home:').slice(5) + '/' + after('-o').replace('%(ext)s', ext);
  fs.writeFileSync(f, Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypmp42'), Buffer.alloc(5000)])); say('LUME-AS ' + JSON.stringify({ filepath: f })); }, 120);
`);
  for (const t of ['qjs', 'ffmpeg']) fs.writeFileSync(path.join(tools, t), '');
  fs.writeFileSync(path.join(tools, 'tools.json'), JSON.stringify({ sha256: 'ab'.repeat(32), checked: Math.floor(Date.now() / 1000) }));
}
class Page {
  constructor(url) { this.n = 0; this.asked = new Map(); this.ws = new WebSocket(url); this.open = new Promise((r) => { this.ws.onopen = r; }); this.ws.onmessage = (e) => { const m = JSON.parse(e.data); this.asked.get(m.id)?.(m.result); }; }
  async call(method, params) { await this.open; const id = ++this.n; return Promise.race([new Promise((r) => { this.asked.set(id, r); this.ws.send(JSON.stringify({ id, method, params })); }), wait(5000)]); }
  async run(expression) { const r = await this.call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r?.exceptionDetails) console.log('  threw:', r.exceptionDetails.exception?.description, expression.slice(0, 90)); return r?.result?.value; }
}
const lume = spawn(exe, args, { stdio: 'ignore', env: { ...process.env, XDG_CONFIG_HOME: path.dirname(prof) } });
process.on('exit', () => lume.kill());
let bar, pop, bad = 0;
for (let i = 0; i < 120 && !(bar && pop); i++) {
  await wait(250);
  try { const all = await (await fetch(`http://127.0.0.1:${DEBUG}/json`)).json(), f = (n) => all.find((t) => t.url.startsWith('glasstide://' + n)); if (f('bar') && f('pop')) { bar = new Page(f('bar').webSocketDebuggerUrl); pop = new Page(f('pop').webSocketDebuggerUrl); } } catch {}
}
if (!bar) { console.log('FAIL Lume did not open'); process.exit(1); }
await wait(1500);
const send = (t, more = {}) => bar.run(`send(${JSON.stringify(t)},${JSON.stringify(more)})`);
async function is(what, ask, want, tries = 40) { let got; for (let i = 0; i < tries; i++) { got = await ask(); if (typeof want === 'function' ? want(got) : got === want) { console.log('ok   ' + what); return true; } await wait(250); } bad++; console.log(`FAIL ${what}: ${JSON.stringify(got)}`); return false; }
const shoot = async (name) => { if (pics && process.platform === 'linux') { await wait(500); spawnSync('import', ['-window', 'root', path.join(pics, name + '.png')]); } };
const press = async (page, code) => { const p = await page.run(`(() => { const r = ${code}.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`); for (const type of ['mousePressed', 'mouseReleased']) await page.call('Input.dispatchMouseEvent', { type, ...p, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 }); };
const shown = () => bar.run('!save.hidden && save.getBoundingClientRect().width > 0'), says = () => pop.run(`document.querySelector('#in').innerText`);
const choose = async (words) => { await press(bar, 'save'); if (!await is('the menu opens', says, (t) => t?.includes('Audio only'))) return; await wait(500); await shoot('menu-' + words); await press(pop, `[...document.querySelectorAll('.picks .btn')].find((b) => b.innerText === '${words}')`); };
// What the core wrote down, newest last.
const files = () => { try { return JSON.parse(fs.readFileSync(path.join(prof, 'downloads.json'), 'utf8')); } catch { return []; } }, last = () => files().at(-1) || {};
const visit = async (id) => { await send('go', { text: `https://www.youtube.com/watch?v=${id}` }); await is('the button shows on a video', shown, true, 80); await wait(LIVE ? 6000 : 400); };

if (LIVE) {
  await visit('jNQXAC9IVRw');  // the first video ever uploaded, 19 seconds long
  for (const [words, ending] of [['M4A', 'm4a'], ['480p', 'mp4'], ['MP3', 'mp3']]) {
    await choose(words);
    const n = files().length;
    await is(`${words}: it came to an end`, () => last().state, (s) => ['done', 'failed'].includes(s) && last().media === (words === '480p' ? '480' : ending), 720);
    const f = last(); console.log(`     ${f.state} ${f.name} ${f.size} bytes ${f.why?.join(' ')} (${n} files)`);
    if (f.state === 'failed') await is('only YouTube itself turned it away', () => f.why.join(' '), (w) => /YouTube/.test(w), 1);
    else { const b = fs.readFileSync(f.path); await is('the file is what it says', () => (ending === 'mp3' ? b.subarray(0, 3).toString() === 'ID3' : b.subarray(4, 8).toString() === 'ftyp') && f.name.endsWith('.' + ending), true, 1); }
  }
  console.log('tools:', fs.readdirSync(path.join(prof, 'video-tools')).join(' '));
} else {
  await send('go', { text: 'https://www.youtube.com/' }); await wait(1200);
  await is('no button on the front page', shown, false);
  await visit('goodgoodgo1'); await shoot('button');
  await choose('1080p'); await is('the list of downloads follows', says, (t) => /MB of/.test(t || '')); await shoot('progress');
  await is('the video is saved', () => last().state, 'done');
  await is('under its own name', () => fs.readdirSync(saved).join(), 'Bread_ how-why it rises.mp4');
  await send('pop_close'); await choose('MP3'); await is('the sound is saved', () => fs.readdirSync(saved).sort().join(), 'Bread_ how-why it rises.mp3,Bread_ how-why it rises.mp4');
  await send('pop_close'); await visit('slowslowsl1'); await choose('Best'); await is('a long one runs', says, (t) => /MB\/s/.test(t || ''));
  await send('download', { op: 'cancel', id: last().id }); await is('it can be stopped', () => last().state, 'canceled');
  await is('and its program ends', () => spawnSync('pgrep', ['-f', 'slowslowsl1']).status, 1);
  await is('leaving nothing behind', () => fs.readdirSync(saved).length + fs.readdirSync(path.join(prof, 'video')).length, 2);
  await send('pop_close'); await visit('oldoldoldo1'); await choose('720p'); await is('a refusal is explained', () => last().why?.join(), 'YouTube only shows this video to people who are signed in.');
  await send('download', { op: 'retry', id: last().id }); await is('and can be tried again', () => fs.readFileSync(path.join(prof, 'calls'), 'utf8').split('oldoldoldo1').length, 3);
  await send('pop_close'); await pop.run('send("mask_this", { id: s.active })'); await is('a masked tab opens', () => bar.run('!!here().masked'), true);
  await is('without the button', shown, false);
}
console.log(bad ? `${bad} failed` : 'all good');
process.exit(bad ? 1 : 0);
