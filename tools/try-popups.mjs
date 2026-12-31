// Opens Lume on made-up sites with the usual pop-up tricks, clicks them for real, and fails if one gets through
// or if something wanted, such as a sign-in window or a file from another site, does not. The ad sites sit on a
// port of their own that counts connections, so a site that was only touched counts as a failure too.
// Usage: node tools/try-popups.mjs path/to/lume [1/3]   (a part of the list, to run parts side by side)
import http from 'http'; import net from 'net'; import { spawn, spawnSync } from 'child_process'; import fs from 'fs'; import os from 'os'; import path from 'path';
const [PART, PARTS] = (process.argv[3] || '1/1').split('/').map(Number);
const PORT = 8398 + PART * 10, ADS = PORT + 1, DEBUG = 9334 + PART, exe = path.resolve(process.argv[2]);
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'lume-popups-')), files = path.join(prof, 'files');
fs.mkdirSync(files);
fs.writeFileSync(path.join(prof, 'settings.json'), JSON.stringify({ 'shield.https': 'false', 'voice.on': 'false', 'files.folder': files }));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const AD = 'http://prizes.example/win', FILE = 'http://store.example/get?id=5', SIGN_IN = 'http://accounts.google.com/o/oauth2/auth?client_id=1';
const js = (s) => s.replace(/"/g, '&quot;');
const button = (code, words = 'Go') => `<button id=l onclick="${js(code)}">${words}</button>`;
const everywhere = (code) => `<script>document.addEventListener('click', () => { ${code} })</script>`;
const cover = (tag, more) => `<button id=l onclick="document.title='real'" style="margin:50px;width:200px;height:50px">Download</button><${tag} ${more} style="position:fixed;inset:0;z-index:9"></${tag}>`;
const heard = `window.addEventListener('message', (e) => { document.title = 'signed ' + e.data });`;
const PAGES = {
  '/dead': `<p id=l>Words to read</p>` + everywhere(`open('${AD}')`),
  '/cover': cover('div', `onclick="window.open('${AD}')"`),
  '/coverlink': cover('a', `target=_blank href="${AD}"`),
  '/swap': `<a id=l href="http://maker.example/app" onclick="event.preventDefault();window.open('${AD}')">Maker</a>`,
  '/under': button(`window.open(location.href);location='${AD}'`),
  '/adhost': button(`window.open('http://go.popads.net/x')`),
  '/hop': button(`window.open('http://relay.example/to-ad')`),
  '/blankad': button(`const w=window.open('about:blank');setTimeout(()=>w.location='http://go.popads.net/x',100)`),
  '/auto': `<p id=l>x</p><script>setTimeout(()=>location='http://go.popads.net/z',600)</script>`,
  '/fake': `<a href="/own.zip">Download PhotoTool.zip</a><br><div class="ad-banner"><a id=l href="${AD}?clickid=9">DOWNLOAD NOW</a></div>`,
  '/signin': button(`window.open('${SIGN_IN}','s','width=500,height=600');${heard}`),
  '/signinblank': button(`const w=window.open('','s','width=500,height=600');setTimeout(()=>w.location='${SIGN_IN}',150);${heard}`),
  '/partner': button(`window.open('http://friend.example/portal')`),
  '/newtab': `<a id=l target=_blank href="http://maker.example/app">Maker</a>`,
  '/named': `<a id=l target=_blank style="background:#393;padding:9px" href="http://maker.example/app">Download Maker</a>`,
  '/unnamed': `<a id=l target=_blank style="background:#393;padding:9px" href="${AD}">Download</a>`,
  '/bait': button(`setTimeout(()=>location='${AD}',300)`, 'Download now'),
  '/baitwindow': button(`window.open('${AD}')`, 'Download now'),
  '/bounce': `<a id=l href="/to-prize">Download</a>`,
  '/bouncetab': `<a id=l target=_blank href="/to-prize">Download</a>`,
  '/warm': `<link rel=preconnect href="${AD}"><link rel=dns-prefetch href="${AD}"><script type=speculationrules>{"prerender":[{"urls":["${AD}"]}]}</script><p id=l>x</p>`,
  '/framecover': cover('iframe', 'src="http://banner.example/ad-window" class=faint').replace('position:fixed', 'opacity:0;border:0;width:100%;height:100%;position:fixed'),
  '/slowframe': cover('iframe', 'src="http://banner.example/slow-window" class=faint').replace('position:fixed', 'opacity:0;border:0;width:100%;height:100%;position:fixed'),
  '/framewindow': `<iframe id=l src="http://banner.example/ad-window" width=300 height=200></iframe>`,
  '/frametop': `<iframe id=l src="http://banner.example/ad-top" width=300 height=200></iframe>`,
  '/ad-window': everywhere(`open('${AD}')`),
  '/ad-top': everywhere(`top.location='${AD}'`),
  '/menu': cover('div', `onclick="this.remove();document.title='closed'"`),
  '/checkout': button(`location='http://bank.example/3ds'`),
  // Files from another site.
  '/file-open': button(`window.open('${FILE}')`),
  '/file-late': button(`setTimeout(()=>location='${FILE}',1600)`),
  '/file-hop': `<p id=l onclick="window.open('http://store.example/to-file')">Get</p>`,
  '/file-tab': `<a id=l target=_blank href="${FILE}">Get</a>`,
  '/file-post': `<form method=post target=_blank action="${FILE}"><button id=l>Get</button></form>`,
  '/file-frame': button(`const f=document.createElement('iframe');f.hidden=true;f.src='${FILE}';document.body.append(f)`),
  '/file-and-ad': `<a id=l href="${FILE}" onclick="window.open('${AD}')">Get</a>`,
};
let hits = [], touched = 0;
const ads = net.createServer((c) => { touched++; c.on('error', () => {}); const to = net.connect(PORT, '127.0.0.1'); to.on('error', () => c.destroy()); c.pipe(to).pipe(c); }).listen(ADS, '127.0.0.1');
const site = http.createServer((q, s) => {
  const host = q.headers.host.split(':')[0], at = q.url.split('?')[0];
  hits.push(host + at);
  const go = { '/to-ad': 'http://go.popads.net/x', '/to-prize': AD, '/to-file': 'http://store2.example/get' }[at];
  if (go) { s.writeHead(302, { location: go }); return s.end(); }
  if (at === '/get') { s.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="got.zip"' }); return s.end('PK here'); }
  s.writeHead(200, { 'content-type': 'text/html' });
  if (host === 'accounts.google.com') return s.end('<title>g</title><script>opener && opener.postMessage("in", "*")</script>');
  if (at === '/slow-window') return setTimeout(() => s.end('<!doctype html>' + PAGES['/ad-window']), 2500);
  // Every other page tells us that it ran.
  s.end(`<!doctype html><title>t</title><body style="margin:0;font:16px sans-serif">${PAGES[at] || 'site<script>fetch("/ran")</script>'}`);
}).listen(PORT, '127.0.0.1');

const args = [`--profile=${prof.replaceAll('\\', '/')}`, `--remote-debugging-port=${DEBUG}`, '--remote-allow-origins=*', '--no-proxy-server', `--host-resolver-rules=MAP prizes.example 127.0.0.1:${ADS}, MAP go.popads.net 127.0.0.1:${ADS}, MAP * 127.0.0.1:${PORT}`];
if (process.platform === 'linux') args.push('--no-sandbox');
const lume = spawn(exe, args, { stdio: 'ignore', env: { ...process.env, XDG_CONFIG_HOME: path.dirname(prof) } });
class Page {
  constructor(url) { this.n = 0; this.asked = new Map(); this.ws = new WebSocket(url); this.open = new Promise((r) => { this.ws.onopen = r; }); this.ws.onmessage = (e) => { const m = JSON.parse(e.data); this.asked.get(m.id)?.(m.result); }; }
  async call(method, params) { await this.open; const id = ++this.n; return Promise.race([new Promise((r) => { this.asked.set(id, r); this.ws.send(JSON.stringify({ id, method, params })); }), wait(5000)]); }
  async run(expression) { return (await this.call('Runtime.evaluate', { expression, returnByValue: true }))?.result?.value; }
}
const targets = async () => { try { return await (await fetch(`http://127.0.0.1:${DEBUG}/json`)).json(); } catch { return []; } };
let bar, pop;
for (let i = 0; i < 120 && !(bar && pop); i++) {
  await wait(250);
  const all = await targets(), b = all.find((t) => t.url.startsWith('glasstide://bar')), p = all.find((t) => t.url.startsWith('glasstide://pop'));
  if (b && p) { bar = new Page(b.webSocketDebuggerUrl); pop = new Page(p.webSocketDebuggerUrl); }
}
let bad = 0;
const end = (code) => { if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(lume.pid), '/t', '/f']); else lume.kill(); site.close(); ads.close(); setTimeout(() => process.exit(code), 500); };
if (!bar) { console.log('FAIL Lume did not open'); end(1); await wait(5000); }
await wait(2000);
const send = (t, more = {}) => bar.run(`send(${JSON.stringify(t)},${JSON.stringify(more)})`);
const tabs = async () => JSON.parse(await bar.run('JSON.stringify(s.tabs.map((t) => ({ id: t.id, url: t.url })))') || '[]');
const have = () => fs.readdirSync(files).filter((f) => f.endsWith('.zip')).length;

async function visit(at, host, ok) {
  const url = `http://${host}${at}`, before = await tabs();
  hits = []; touched = 0;
  await send('open', { url });
  let t;
  for (let i = 0; i < 60 && !t; i++) { await wait(100); t = (await targets()).find((x) => x.url === url); }
  let seen = { opened: 'no' };
  if (t) {
    const page = new Page(t.webSocketDebuggerUrl);
    await wait(500);
    const mine = await tabs(), had = have();
    const spot = JSON.parse(await page.run(`(() => { const r = document.querySelector('#l').getBoundingClientRect(); return JSON.stringify({ x: r.left + Math.min(r.width / 2, 40), y: r.top + r.height / 2 }) })()`));
    // Hovering gives the page's guard a second look, so the slow frame has to do without.
    const click = async () => { for (const [type, ms] of [...(at === '/slowframe' ? [] : [['mouseMoved', 40]]), ['mousePressed', 60], ['mouseReleased', 0]]) { await page.call('Input.dispatchMouseEvent', { type, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1, ...spot }); await wait(ms); } };
    const look = async () => {
      const now = await tabs();
      return { now: now.map((x) => x.url), extra: now.filter((x) => !mine.some((m) => m.id === x.id)).map((x) => x.url), ad: touched > 0, store: hits.some((x) => x.startsWith('store')), hits, file: have() > had, title: await page.run('document.title'), card: await pop.run(`document.querySelector('#in').innerText.replace(/\\s+/g, ' ')`) };
    };
    await click();
    // Good news may take a moment. Bad news needs one to show up, so there is always a wait.
    await wait(1200);
    for (let i = 0; i < 20; i++) { seen = await look(); if (await ok(seen, click, look) === true) { seen = null; break; } await wait(250); }
    page.ws.close();
  }
  console.log(`${seen ? 'FAIL' : 'ok  '} ${url} ${seen ? JSON.stringify(seen) : ''}`);
  if (seen) bad++;
  for (const x of await tabs()) if (!before.some((b) => b.id === x.id)) await send('tab_close', { id: x.id });
  await wait(200);
}
const stopped = (a) => !a.ad && !a.extra.length && /pop-up|kept you|is an ad/.test(a.card);
const real = (a) => a.title === 'real' && !a.ad && !a.extra.length;
const blocked = (a) => stopped(a) && !a.now.some((u) => u.startsWith(AD));
const untold = (a) => stopped(a) && !a.store && !a.file;
// The card's own button still gets there.
const anyway = (then) => async (a, click, look) => { if (!untold(a)) return false; await pop.run(`[...document.querySelectorAll('#in button')].find((b) => b.textContent === 'Open anyway').click()`); for (let i = 0; i < 16; i++) { await wait(250); if (then(await look())) return true; } return false; };
const opened = (u) => (a) => a.extra.length === 1 && a.extra[0].startsWith(u) && !a.ad;
const signed = (a) => a.title === 'signed in' && opened('http://accounts.google.com/')(a);
const got = (a) => a.file && !a.ad && !a.extra.length;
let turn = 0;
const mine = () => turn++ % PARTS === PART - 1;
const WANT = {
  '/warm': (a) => !a.ad, '/dead': stopped, '/cover': real, '/coverlink': real, '/framecover': real, '/slowframe': real, '/menu': (a) => a.title === 'closed', '/swap': stopped, '/under': blocked,
  '/adhost': stopped, '/hop': (a) => stopped(a) && !hits.some((x) => x.startsWith('relay')), '/blankad': stopped, '/auto': stopped, '/fake': blocked,
  '/unnamed': blocked, '/bait': blocked, '/baitwindow': blocked, '/bounce': blocked, '/bouncetab': (a) => !a.ad && !a.extra.length && /stopped|ad/.test(a.card), '/framewindow': blocked, '/frametop': blocked,
  '/signin': signed, '/signinblank': signed, '/partner': anyway((a) => a.now.some((u) => u.startsWith('http://friend.example/'))), '/named': opened('http://maker.example/'), '/newtab': opened('http://maker.example/'), '/checkout': (a) => a.now.includes('http://bank.example/3ds'),
};
for (const [at, ok] of Object.entries(WANT)) if (mine()) await visit(at, at.slice(1) + '.example', ok);
// Files, first on sites that did nothing wrong, then on one that was caught.
const FILES = Object.keys(PAGES).filter((p) => p.startsWith('/file-'));
for (const at of FILES) if (mine()) await visit(at, at.slice(1) + '.example', /open|hop/.test(at) ? anyway((a) => a.file) : got);
await visit('/dead', 'caught.example', stopped);
for (const at of FILES) if (mine()) await visit(at, 'caught.example', /open|hop|late|post/.test(at) ? untold : got);
const stuck = fs.readdirSync(files).filter((f) => f.endsWith('.checking'));
if (stuck.length) { console.log('FAIL files left unfinished:', stuck.join(', ')); bad++; }
console.log(bad ? `${bad} went wrong` : 'all fine');
end(bad ? 1 : 0);
