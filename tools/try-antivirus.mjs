// Downloads good and bad files, opens fake virus warnings and looks through a folder, all on a made-up site, and
// fails if something dangerous gets through or something harmless is held back.
// Usage: node tools/try-antivirus.mjs path/to/lume [folder for pictures]
import http from 'http'; import { spawn, spawnSync } from 'child_process'; import fs from 'fs'; import os from 'os'; import path from 'path'; import zlib from 'zlib';
const exe = path.resolve(process.argv[2]), shots = process.argv[3], windows = process.platform === 'win32', PORT = 8471, DEBUG = 9371;
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'lume-antivirus-')), files = path.join(prof, 'files');
fs.mkdirSync(files);
fs.writeFileSync(path.join(prof, 'settings.json'), JSON.stringify({ 'shield.https': 'false', 'voice.on': 'false', 'files.folder': files }));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function zip(entries) {
  const parts = [], list = []; let at = 0;
  for (const [name, body, locked] of entries) {
    const n = Buffer.from(name), raw = Buffer.from(body), z = zlib.deflateRawSync(raw), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(locked ? 1 : 0, 6); h.writeUInt16LE(8, 8); h.writeUInt32LE(zlib.crc32(raw), 14); h.writeUInt32LE(z.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); h.copy(c, 6, 4, 28); c.writeUInt32LE(at, 42);
    parts.push(h, n, z); list.push(c, n); at += 30 + n.length + z.length;
  }
  const dir = Buffer.concat(list), e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(entries.length, 8); e.writeUInt16LE(entries.length, 10); e.writeUInt32LE(dir.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dir, e]);
}
const program = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(4000)]);
// In two halves, so that no antivirus takes this script for the test virus.
const testVirus = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$' + 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';
// Name, content, what must happen.
const FILES = [
  ['notes.zip', zip([['a/notes.txt', 'words '.repeat(500)], ['a/photo.jpg', 'x']]), 'done'],
  ['paper.docx', zip([['word/document.xml', '<w/>']]), 'done'],
  ['tool.zip', zip([['tool.exe', program], ['readme.txt', 'hi']]), 'done'],
  ['install.ps1.txt', 'Invoke-WebRequest https://example.com/x.zip', 'done'],
  ['big.pdf', Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.alloc(9e6, 'abc ')]), 'done'],
  ['invoice.zip', zip([['invoice.pdf.exe', program]]), 'held'],
  ['photos.zip', zip([['holiday.jpg', program], ['b.jpg', 'x']]), 'held'],
  ['report.docx', zip([['word/document.xml', '<w/>'], ['word/vbaProject.bin', 'x']]), 'held'],
  ['fix.bat', 'powershell -w hidden -enc SQBFAFgA', 'held'],
  ['deep.zip', zip([['go.bat', 'vssadmin delete shadows /all /quiet']]), 'held'],
  ['test.zip', zip([['test.com', testVirus]]), 'held'],
  ['statement.html', '<html><script>const b=new Blob([atob(d)]);a.href=URL.createObjectURL(b);a.click()</script>', 'held'],
];
if (windows) {
  // Node's own program is signed by its makers. One changed byte must show.
  const good = fs.readFileSync(process.execPath), changed = Buffer.from(good);
  changed[Math.floor(good.length / 2)] ^= 1;
  FILES.push(['signed.exe', good, 'done'], ['changed.exe', changed, 'held']);
}
// Set when the computer's antivirus is known to be on. This text is Microsoft's own test for it, and nothing in Lume knows it.
const guarded = process.env.LUME_ANTIVIRUS === '1';
if (guarded) FILES.push(['sample.txt', 'AMSI Test Sample: ' + '7e72c3ce-861b-4339-' + '8740-0ac1484c1386', 'held']);
const SCARE = '<h1>Windows Defender Security Center</h1><p>Your computer is infected with a Trojan virus. Access to this PC has been blocked. Call Microsoft Support now: +1 (888) 555-0142</p>';
const full = `<script>document.addEventListener('click', () => document.documentElement.requestFullscreen())</script>`;
const wav = () => { const n = 8000, b = Buffer.alloc(44 + n, 128); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); return b; };
const PAGES = {
  '/scare-full': [SCARE + full, true],
  '/scare-loud': [SCARE + `<audio id=a src=/beep.wav loop></audio><script>document.addEventListener('click', () => a.play())</script>`, true],
  '/game': ['<h1>Space game</h1><p>Press to start</p>' + full, false],
  '/news': [SCARE + '<p>' + 'How this scam works and how to report it. '.repeat(200) + '</p>' + full, false],
  '/quiet': [SCARE, false],
};
const site = http.createServer((q, s) => {
  const at = decodeURIComponent(q.url.slice(1)), f = FILES.find((x) => x[0] === at);
  if (f) { s.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': `attachment; filename="${f[0]}"` }); return s.end(f[1]); }
  if (q.url === '/beep.wav') { s.writeHead(200, { 'content-type': 'audio/wav' }); return s.end(wav()); }
  s.writeHead(200, { 'content-type': 'text/html' });
  s.end('<!doctype html><title>t</title>' + (PAGES[q.url]?.[0] || `<button id=made onclick="const a=document.createElement('a');a.href=window.URL.createObjectURL(new Blob([new Uint8Array([77,90,...Array(4000).fill(0)])]));a.download='made.exe';a.click()">made</button>` + FILES.map((x, i) => `<p><a id=f${i} href="/${x[0]}">${x[0]}</a>`).join('')));
}).listen(PORT, '127.0.0.1');

const args = [`--profile=${prof.replaceAll('\\', '/')}`, `--remote-debugging-port=${DEBUG}`, '--remote-allow-origins=*', '--no-proxy-server', '--host-resolver-rules=MAP *.example 127.0.0.1', `http://files.example:${PORT}/`];
if (!windows) args.unshift('--no-sandbox');
const lume = spawn(exe, args, { stdio: 'ignore', env: { ...process.env, XDG_CONFIG_HOME: path.dirname(prof) } });
class Page {
  constructor(url) { this.n = 0; this.asked = new Map(); this.ws = new WebSocket(url); this.open = new Promise((r) => { this.ws.onopen = r; }); this.ws.onmessage = (e) => { const m = JSON.parse(e.data); this.asked.get(m.id)?.(m.result); }; }
  async call(method, params = {}) { await this.open; const id = ++this.n; return Promise.race([new Promise((r) => { this.asked.set(id, r); this.ws.send(JSON.stringify({ id, method, params })); }), wait(6000)]); }
  async run(expression) { return (await this.call('Runtime.evaluate', { expression, returnByValue: true }))?.result?.value; }
  async click(id) {
    const [x, y] = await this.run(`(() => { const e = document.getElementById('${id}') || document.body; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.x + Math.min(r.width / 2, 30), r.y + Math.min(r.height / 2, 30)] })()`);
    for (const type of ['mousePressed', 'mouseReleased']) await this.call('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  }
  async shot(name) { if (!shots) return; const d = await this.call('Page.captureScreenshot', { format: 'png' }); if (d) fs.writeFileSync(path.join(shots, name), Buffer.from(d.data, 'base64')); }
}
const find = async (test) => { for (let i = 0; i < 60; i++) { try { const t = (await (await fetch(`http://127.0.0.1:${DEBUG}/json`)).json()).find((x) => x.type === 'page' && test(x.url)); if (t) return new Page(t.webSocketDebuggerUrl); } catch {} await wait(250); } throw new Error('a page did not open'); };
const known = () => { try { return JSON.parse(fs.readFileSync(path.join(prof, 'downloads.json'), 'utf8')); } catch { return []; } };
const settled = async (name) => { for (let i = 0; i < 80; i++) { const f = known().find((x) => x.name === name); if (f && !/active|paused|checking/.test(f.state)) return f; await wait(150); } return known().find((x) => x.name === name); };
let bad = 0;
const say = (ok, what, more = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what} ${more}`); if (!ok) bad++; };
try {
  const bar = await find((u) => u.startsWith('glasstide://bar')), go = (u) => bar.run(`send('go', { text: ${JSON.stringify(u)} })`);
  const page = await find((u) => u.includes('files.example'));
  // A page takes no clicks before it has been drawn once.
  for (let i = 0; i < 40 && !(await page.run(`document.readyState === 'complete' && !!document.getElementById('made')`)); i++) await wait(250);
  await page.call('Page.captureScreenshot', { format: 'png' });
  await wait(1200);
  for (let i = 0; i < FILES.length; i++) {
    const [name, , want] = FILES[i];
    await page.click('f' + i);
    const f = await settled(name), there = fs.existsSync(path.join(files, name)), kept = fs.existsSync(path.join(files, name + '.held'));
    // An antivirus that watches the disk may be faster, which is just as good.
    say(f && (want === 'done' ? f.state === 'done' && there && f.score < 40 : (f.state === 'held' && kept && !there) || (f.state === 'failed' && !there)), name, `${f?.state} ${f?.score} by=${f?.by} signer=${f?.signer} ${f?.why.join(' ')}`);
    if (guarded && name === 'notes.zip') say(f?.by === 'both', 'the computer\'s antivirus answered', f?.by);
    if (name === 'signed.exe') say(!!f?.signer, 'names who signed it', f?.signer);
  }
  await page.click('made');
  const m = await settled('made.exe');
  say(m?.state === 'done' && m.score >= 40, 'a program the page made itself', `${m?.state} ${m?.score} ${m?.why.join(' ')}`);

  await go('glasstide://downloads/'); await wait(900);
  const lists = await find((u) => u.startsWith('glasstide://downloads'));
  say(/Looking inside|Checked by Lume/.test(await lists.run('document.body.innerText')), 'the list says it was checked');
  await lists.shot('antivirus-downloads.png');

  // Files that were there before Lume.
  fs.writeFileSync(path.join(files, 'old.zip'), FILES.find((x) => x[0] === 'invoice.zip')[1]);
  await go('glasstide://shield/'); await wait(900);
  const shield = await find((u) => u.startsWith('glasstide://shield'));
  await shield.run(`[...document.querySelectorAll('button')].find((b) => b.textContent === 'Check now').click()`);
  let text = '';
  for (let i = 0; i < 60 && !/files checked/.test(text); i++) { await wait(200); text = await shield.run('document.body.innerText'); }
  say(/files checked/.test(text) && text.includes('old.zip') && !text.includes('notes.zip'), 'looks through the folder', text.match(/.*files checked.*/)?.[0]);
  await shield.shot('antivirus-shield.png');
  await shield.run(`[...[...document.querySelectorAll('.it')].find((e) => e.textContent.includes('old.zip')).querySelectorAll('button')].find((b) => b.textContent === 'Delete').click()`);
  await wait(500);
  say(!fs.existsSync(path.join(files, 'old.zip')), 'deletes what it found');

  for (const [at, [, want]] of Object.entries(PAGES)) {
    await go(`http://help.example:${PORT}${at}`);
    const p = await find((u) => u.endsWith(at));
    await wait(700); await p.click('none'); await wait(1300);
    const urls = (await (await fetch(`http://127.0.0.1:${DEBUG}/json`)).json()).map((t) => t.url), closed = urls.some((u) => u.includes('why=scare'));
    say(closed === want, at, closed ? 'closed' : 'left alone');
    if (closed && at === '/scare-full') await (await find((u) => u.includes('why=scare'))).shot('antivirus-scare.png');
    if (!closed) await p.call('Runtime.evaluate', { expression: 'document.fullscreenElement && document.exitFullscreen()' });
    await go('glasstide://newtab/'); await wait(500);
  }
} catch (e) { say(false, 'ran to the end', e.stack); }
if (windows) spawnSync('taskkill', ['/pid', lume.pid, '/t', '/f']); else lume.kill('SIGKILL');
site.close();
console.log(bad ? `${bad} went wrong` : 'all good');
process.exit(bad ? 1 : 0);
