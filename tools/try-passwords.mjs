// Opens Lume on made-up sites and goes through a life with passwords: save one, sign in with it, let it make one up,
// change one, lock, unlock and import. Fails as well when a password is offered or saved where it must not be.
// Usage: node tools/try-passwords.mjs path/to/lume [folder for pictures]
import http from 'http'; import { spawn, spawnSync } from 'child_process'; import fs from 'fs'; import os from 'os'; import path from 'path';
const PORT = 8461, DEBUG = 9361, exe = path.resolve(process.argv[2]), shots = process.argv[3];
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'lume-passwords-'));
fs.writeFileSync(path.join(prof, 'settings.json'), JSON.stringify({ 'shield.https': 'false', 'voice.on': 'false', 'you.learn': 'off' }));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const form = (inner, to = '/home', words = 'Sign in') => `<form method=post action="${to}" style="padding:60px;display:grid;gap:12px;width:320px">${inner}<button id=go>${words}</button></form>`;
const USER = '<label>Email <input id=u name=email type=email></label>', PASS = '<label>Password <input id=p name=password type=password></label>';
const PAGES = {
  '/login': form(USER + PASS), '/wrong': form(USER + PASS, '/wrong'), '/home': '<h1>Welcome</h1>',
  '/join': form(USER + '<label>Password <input id=p name=pw type=password maxlength=16></label><label>Repeat password <input id=p2 name=pw2 type=password></label>', '/home', 'Create account'),
  '/name': form('<label>Email <input id=u name=identifier type=email autocomplete=username></label>', '/word', 'Next'), '/word': form('<input type=hidden name=x>' + PASS),
  '/change': form('<label>Current password <input id=o type=password></label><label>New password <input id=p type=password></label><label>Confirm new password <input id=p2 type=password></label>', '/home', 'Change password'),
  // Not things a person did or can see.
  '/stuffed': form(USER + PASS) + '<script>u.value="planted@x.y";p.value="planted-Word-99";setTimeout(()=>document.forms[0].requestSubmit(),700)</script>',
  '/hidden': `<div style="opacity:0">${form(USER + PASS)}</div>`,
};
const site = http.createServer((q, s) => { q.resume(); s.writeHead(200, { 'content-type': 'text/html' }); s.end(`<!doctype html><title>t</title><body style="font:16px sans-serif;background:#fff">${PAGES[q.url.split('?')[0]] || ''}`); }).listen(PORT, '127.0.0.1');
const args = [`--profile=${prof.replaceAll('\\', '/')}`, `--remote-debugging-port=${DEBUG}`, '--remote-allow-origins=*', '--no-proxy-server', `--host-resolver-rules=MAP * 127.0.0.1:${PORT}`];
if (process.platform === 'linux') args.push('--no-sandbox');
const lume = spawn(exe, args, { stdio: 'ignore', env: { ...process.env, LUME_TEST_HELLO: 'yes', XDG_CONFIG_HOME: path.dirname(prof) } });
class Page {
  constructor(url) { this.n = 0; this.asked = new Map(); this.ws = new WebSocket(url); this.open = new Promise((r) => { this.ws.onopen = r; }); this.ws.onmessage = (e) => { const m = JSON.parse(e.data); this.asked.get(m.id)?.(m.result); }; }
  async call(method, params) { await this.open; const id = ++this.n; return Promise.race([new Promise((r) => { this.asked.set(id, r); this.ws.send(JSON.stringify({ id, method, params })); }), wait(5000)]); }
  async run(expression) { return (await this.call('Runtime.evaluate', { expression, returnByValue: true }))?.result?.value; }
  async click(what) {
    const spot = JSON.parse(await this.run(`(() => { const r = document.querySelector('${what}').getBoundingClientRect(); return JSON.stringify({ x: r.left + r.width / 2, y: r.top + r.height / 2 }) })()`));
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await this.call('Input.dispatchMouseEvent', { type, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1, ...spot });
  }
  async type(what, text) { await this.click(what); await wait(60); await this.run(`document.querySelector('${what}').select()`); await this.call('Input.insertText', { text }); await wait(60); }
}
const targets = async () => { try { return await (await fetch(`http://127.0.0.1:${DEBUG}/json`)).json(); } catch { return []; } };
const page = async (like) => { for (let i = 0; i < 40; i++) { const t = (await targets()).find((x) => x.url.startsWith(like)); if (t) return new Page(t.webSocketDebuggerUrl); await wait(150); } };
let bad = 0, bar, pop;
const end = (code) => { if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(lume.pid), '/t', '/f']); else lume.kill(); site.close(); setTimeout(() => process.exit(code), 500); };
for (let i = 0; i < 120 && !(bar && pop); i++) { await wait(250); const all = await targets(), b = all.find((t) => t.url.startsWith('glasstide://bar')), p = all.find((t) => t.url.startsWith('glasstide://pop')); if (b && p) { bar = new Page(b.webSocketDebuggerUrl); pop = new Page(p.webSocketDebuggerUrl); } }
if (!bar) { console.log('FAIL Lume did not open'); end(1); await wait(5000); }
await wait(1500);
const check = (what, ok, more = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what} ${ok ? '' : JSON.stringify(more)}`); if (!ok) bad++; };
const send = (t, more = {}) => bar.run(`send(${JSON.stringify(t)},${JSON.stringify(more)})`);
const card = () => pop.run(`kind + ': ' + document.querySelector('#in').innerText.replace(/\\s+/g, ' ')`);
const until = async (re, ms = 5000) => { let c; for (let i = 0; i < ms / 150; i++) { c = await card(); if (re.test(c)) return c; await wait(150); } return ''; };
const press = async (words) => { await pop.run(`[...document.querySelectorAll('#in button')].find((b) => b.innerText.includes(${JSON.stringify(words)}))?.click()`); await wait(500); };
const quiet = async (what, ms = 2600) => { await wait(ms); const c = await card(); check(what, !/^keys/.test(c), c); };
let last = 0;
const visit = async (url, more = {}) => {
  if (last) { await send('tab_close', { id: last }); await wait(250); }
  await send('open', { url, ...more });
  const p = await page(url);
  await wait(400);
  last = JSON.parse(await bar.run('JSON.stringify(s.active)'));
  return p;
};
const held = (p) => p.run(`[...document.querySelectorAll('input')].map((i) => i.value).join('|')`);
const filled = async (p, want) => { let v; for (let i = 0; i < 20; i++) { v = await held(p); if (v === want) break; await wait(150); } return v; };
const picture = async (p, name) => { if (!shots) return; const r = await p.call('Page.captureScreenshot', { format: 'png' }); if (r) fs.writeFileSync(path.join(shots, name + '.png'), Buffer.from(r.data, 'base64')); };
const at = (host, where) => `http://${host}.localhost:${PORT}${where}`;
const keys = async () => { await send('key_page'); const p = await page('glasstide://passwords'); await wait(700); return p; };
const text = (p) => p.run(`document.body.innerText.replace(/\\s+/g, ' ')`);
const ONE = 'Quill-feather-77', TWO = 'Other-feather-88';

try {
  let p = await visit(at('bank', '/wrong'));
  await p.type('#u', 'me@bank.x'); await p.type('#p', 'Typo-feather-11'); await p.click('#go');
  await quiet('a sign-in that failed is not saved', 3500);
  p = await visit(at('bank', '/login'));
  await p.type('#u', 'me@bank.x'); await p.type('#p', ONE); await p.click('#go');
  let c = await until(/Save this password for bank/);
  check('offers to save after signing in', c.includes('me@bank.x') && !c.includes(ONE), await card());
  await picture(pop, 'save'); await press('Save');
  let v = await page('glasstide://passwords'); await wait(900);
  check('sets the vault up and shows the recovery code', /recovery code/i.test(await text(v || p)), v && await text(v));
  await v.run(`send('you_code_done')`); await wait(600);
  const list = await text(v);
  check('lists it without the password', list.includes('bank.localhost') && list.includes('me@bank.x') && !(await v.run('document.documentElement.outerHTML')).includes(ONE), list);
  await v.run(`document.querySelector('[title="Show password"]').click()`); await wait(400);
  check('shows it when asked', (await text(v)).includes(ONE));
  const clip = () => spawnSync('powershell', ['-NoProfile', '-Command', 'Get-Clipboard']).stdout.toString().trim();
  await v.run(`send('key_copy', { id: 1, what: 'pass' })`); await wait(400);
  const copied = Date.now();
  if (process.platform === 'win32') check('copies it', clip() === ONE);

  p = await visit(at('bank', '/login'));
  c = await until(/Sign in to bank/); check('offers to sign in', c.includes('me@bank.x') && !c.includes(ONE), await card());
  check('fills nothing before the click', await held(p) === '|', await held(p));
  await picture(pop, 'offer'); await press('me@bank.x');
  check('fills in name and password', await filled(p, `me@bank.x|${ONE}`) === `me@bank.x|${ONE}`, await held(p));
  await p.click('#go'); await quiet('does not ask again about the same password');
  await visit(at('evil', '/login')); await quiet('no offer on another site', 1500);
  await visit(at('bank', '/hidden')); await quiet('no offer for a form nobody can see', 1500);
  await visit(at('odd', '/stuffed')); await quiet('a page cannot plant a password', 3500);
  p = await visit(`http://plain.example/login`);
  await p.type('#u', 'me'); await p.type('#p', TWO); await p.click('#go'); await quiet('nothing on a page that is not encrypted', 2500);
  p = await visit(at('seal', '/login'), { sealed: true });
  await p.type('#u', 'me'); await p.type('#p', TWO); await p.click('#go'); await quiet('nothing in a sealed tab', 2500);

  p = await visit(at('join', '/join'));
  c = await until(/strong password/); check('offers a strong password', !!c, await card());
  await picture(pop, 'make');
  await pop.run('0'); await p.type('#u', 'new@join.x'); await press('Use it'); await wait(500);
  const made = (await held(p)).split('|');
  check('puts the same one in both boxes, no longer than fits', made[1].length === 16 && made[1] === made[2], made);
  await p.click('#go'); await wait(2500);
  v = await keys(); c = await text(v);
  check('and saves it with the name', c.includes('join.localhost') && c.includes('new@join.x'), c);
  await send('pop_close');

  p = await visit(at('bank', '/change'));
  await until(/strong password/); await press('No thanks');
  await p.type('#o', ONE); await p.type('#p', TWO); await p.type('#p2', TWO); await p.click('#go');
  c = await until(/Update the password/); check('offers to update a changed password', c.includes('me@bank.x'), await card());
  await press('Update');

  await send('you_lock'); await wait(400);
  check('a locked page shows nothing', !(await text(await keys())).includes('me@bank.x'));
  p = await visit(at('two', '/login'));
  await p.type('#u', 'me@two.x'); await p.type('#p', ONE); await p.click('#go');
  await until(/Save this password for two/); await press('Save'); await wait(500);
  p = await visit(at('two', '/name'));
  c = await until(/Sign in to two/); check('offers while locked', /Unlock/.test(c), await card());
  await press('Unlock');
  check('unlocks and fills in the name', await filled(p, 'me@two.x') === 'me@two.x', await held(p));
  await p.click('#go'); await wait(500);
  check('then the password on the next page', await filled(p, `|${ONE}`) === `|${ONE}`, await held(p));
  p = await visit(at('bank', '/login')); await until(/Sign in to bank/); await press('me@bank.x');
  check('the updated password is the one used', await filled(p, `me@bank.x|${TWO}`) === `me@bank.x|${TWO}`, await held(p));

  v = await keys();
  await v.run(`send('key_import', { text: 'name,url,username,password,note\\nA,https://www.alpha.com/x,ann,"pass,word1",\\nB,https://bank.localhost/,me@bank.x,older,\\nC,https://beta.org/,ann,"pass,word1",\\n' })`); await wait(900);
  c = await text(v);
  check('imports a list from Chrome and keeps what is newer', c.includes('2 passwords added') && c.includes('kept yours') && c.includes('alpha.com'), c);
  check('points out reused ones', /reused/i.test(c), c);
  await picture(v, 'import'); await v.run(`[...document.querySelectorAll('button')].find((b) => b.innerText === 'Done').click()`); await wait(300); await picture(v, 'page');
  const file = fs.readFileSync(path.join(prof, 'keys.json'), 'utf8') + fs.readFileSync(path.join(prof, 'session.json'), 'utf8');
  check('nothing readable outside the vault', !/me@|feather|"bank/.test(fs.readFileSync(path.join(prof, 'keys.json'), 'utf8')) && !/feather/.test(file));
  if (process.platform === 'win32') check('nor in it', !fs.readFileSync(path.join(prof, 'you.lume'), 'latin1').includes('feather'));
  if (process.platform === 'win32') { await wait(Math.max(0, copied + 63000 - Date.now())); check('the clipboard forgets it after a minute', clip() === ''); }
  await v.run(`send('you_erase')`); await wait(700);
  check('erasing forgets every site', JSON.parse(fs.readFileSync(path.join(prof, 'keys.json'))).index.length === 0);
} catch (e) { console.log('FAIL', e); bad++; }
console.log(bad ? `${bad} went wrong` : 'all fine');
end(bad ? 1 : 0);
