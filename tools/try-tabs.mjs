// Works the row of tabs with a real mouse in the running browser: switching, closing, dragging, picking several, groups,
// scrolling, sound, and getting closed tabs back. Fails if the row or the browser behind it ends up wrong.
// Usage: node tools/try-tabs.mjs path/to/lume [folder for pictures, Linux only]
import http from 'http'; import { spawn, spawnSync } from 'child_process'; import fs from 'fs'; import os from 'os'; import path from 'path';
const PORT = 8511, DEBUG = 9351, exe = path.resolve(process.argv[2]), pics = process.argv[3];
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'lume-tabs-')), wait = (ms) => new Promise((r) => setTimeout(r, ms));
fs.writeFileSync(path.join(prof, 'settings.json'), JSON.stringify({ 'shield.https': 'false', 'voice.on': 'false', 'start.open': 'restore' }));
const NAMES = { a: 'Morning news', b: 'Flights to Lisbon', c: 'Hotel deals', d: 'Weather this week', e: 'Bread recipe', f: 'Team notes', g: 'Garden plans', h: 'Train times' };
const site = http.createServer((q, s) => { const k = q.headers.host[0]; s.writeHead(200, { 'content-type': 'text/html' }); s.end(`<!doctype html><title>${NAMES[k] || k}</title><body style="margin:0;font:28px sans-serif;background:hsl(${k.charCodeAt(0) * 47} 60% 88%)"><h1 style="padding:60px">${NAMES[k] || q.headers.host}</h1>`); }).listen(PORT, '127.0.0.1');
const args = [`--profile=${prof.replaceAll('\\', '/')}`, `--remote-debugging-port=${DEBUG}`, '--remote-allow-origins=*', '--no-proxy-server', `--host-resolver-rules=MAP * 127.0.0.1:${PORT}`];
if (process.platform === 'linux') args.push('--no-sandbox');
class Page {
  constructor(url) { this.n = 0; this.asked = new Map(); this.ws = new WebSocket(url); this.open = new Promise((r) => { this.ws.onopen = r; }); this.ws.onmessage = (e) => { const m = JSON.parse(e.data); this.asked.get(m.id)?.(m.result); }; }
  async call(method, params) { await this.open; const id = ++this.n; return Promise.race([new Promise((r) => { this.asked.set(id, r); this.ws.send(JSON.stringify({ id, method, params })); }), wait(5000)]); }
  async run(expression) { const r = await this.call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); if (r?.exceptionDetails) console.log('  threw:', r.exceptionDetails.exception?.description, expression.slice(0, 90)); return r?.result?.value; }
}
let lume, bar, pop, bad = 0;
async function start() {
  lume = spawn(exe, args, { stdio: 'ignore', env: { ...process.env, XDG_CONFIG_HOME: path.dirname(prof) } }); bar = pop = null;
  for (let i = 0; i < 120 && !(bar && pop); i++) {
    await wait(250);
    try { const all = await (await fetch(`http://127.0.0.1:${DEBUG}/json`)).json(), f = (n) => all.find((t) => t.url.startsWith('glasstide://' + n)); if (f('bar') && f('pop')) { bar = new Page(f('bar').webSocketDebuggerUrl); pop = new Page(f('pop').webSocketDebuggerUrl); } } catch {}
  }
  if (!bar) { console.log('FAIL Lume did not open'); process.exit(1); }
  await wait(1500);
}
const send = (t, more = {}) => bar.run(`send(${JSON.stringify(t)},${JSON.stringify(more)})`);
/** The row as letters: a tab is the first letter of its site, "." a page of ours, * the open one, ^ a pinned one, (..) a group. */
const row = () => bar.run(`(() => { let o = '', g = 0; for (const t of s.tabs) { if ((t.group || 0) !== g) { if (g) o += ')'; g = t.group || 0; if (g) o += '('; } o += (t.pinned ? '^' : '') + (/^http/.test(t.url) ? new URL(t.url).host[0] : '.') + (t.id === s.active ? '*' : ''); } return o + (g ? ')' : ''); })()`);
async function is(what, ask, want) { let got; for (let i = 0; i < 24; i++) { got = await ask(); if (typeof want === 'function' ? want(got) : got === want) { console.log('ok   ' + what); return; } await wait(125); } bad++; console.log(`FAIL ${what}: ${JSON.stringify(got)}, not ${typeof want === 'function' ? 'right' : JSON.stringify(want)}`); }
const spot = (code) => bar.run(`(() => { const e = ${code}; if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, l: r.left, w: r.width }; })()`);
const tab = (k, inner = '') => `(() => { const t = s.tabs.find((t) => /^http/.test(t.url) && new URL(t.url).host[0] === '${k}'); const e = t && els.get(t.id); return ${inner ? `e?.querySelector('${inner}')` : 'e'}; })()`;
const mouse = (type, x, y, more = {}) => bar.call('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...more });
async function click(code, more = {}) { await wait(300); const p = await spot(code); if (!p) { console.log('  nothing to click: ' + code.slice(0, 80)); return; } await mouse('mouseMoved', p.x, p.y, { button: 'none', buttons: 0 }); await wait(30); await mouse('mousePressed', p.x, p.y, more); await wait(40); await mouse('mouseReleased', p.x, p.y, more); await wait(250); }
async function drag(from, by, then) { await wait(300); const p = await spot(from); await mouse('mouseMoved', p.x, p.y, { button: 'none', buttons: 0 }); await mouse('mousePressed', p.x, p.y); await wait(200); for (let i = 1; i <= 8; i++) { await mouse('mouseMoved', p.x + by * i / 8, p.y); await wait(25); } if (then) await then(); await mouse('mouseReleased', p.x + by, p.y); await wait(350); }
const menu = async (words) => { for (let i = 0; i < 20; i++) { if (await pop.run(`(() => { const b = [...document.querySelectorAll('#in .r')].find((b) => b.innerText.trim().startsWith(${JSON.stringify(words)})); b?.click(); return !!b; })()`)) return wait(300); await wait(100); } bad++; console.log(`FAIL no "${words}" in the menu: ${await pop.run(`document.querySelector('#in').innerText`)}`); };
const hover = async (code) => { const p = await spot(code); await mouse('mouseMoved', p.x, p.y, { button: 'none', buttons: 0 }); await wait(60); };
const right = (code) => click(code, { button: 'right', buttons: 2 });
const shoot = async (name) => { if (pics) { await wait(400); spawnSync('import', ['-window', 'root', path.join(pics, name + '.png')]); } };
const lefts = () => bar.run(`s.tabs.map((t) => Math.round(spots.get(t.id)?.x ?? -1)).join()`);

process.on('exit', () => lume?.kill());
await start();
for (const k of 'abcdef') { await send('open', { url: `http://${k}.example/` }); await wait(250); }
await is('six pages open', row, '.abcdef*');
await wait(700);
const was = await lefts();
await click(tab('b')); await is('a press shows a tab', row, '.ab*cdef');
await is('and no tab moves', lefts, was);
await is('the address is in the middle', async () => Math.round((await spot('capsule')).x - await bar.run('innerWidth') / 2), (x) => Math.abs(x) <= 1);
await shoot('row');
await drag(tab('b'), (await spot(tab('b'))).w * 2.1); await is('dragging moves it', row, '.acdb*ef');
await hover(tab('d')); await click(tab('d', '.x')); await is('the cross closes one', row, '.acb*ef');
await send('key', { key: 'CS+T' }); await is('and it comes back in its place', row, '.acd*bef');
await click(tab('e', '.name'), { button: 'middle', buttons: 4 }); await is('the middle button closes', row, '.acd*bf');
await send('key', { key: 'CS+T' }); await is('back again', row, '.acdbe*f');
await send('key', { key: 'CS+PageUp' }); await is('Ctrl+Shift+PageUp moves a tab', row, '.acde*bf');

await click(tab('c')); await click(tab('b'), { modifiers: 2 }); await is('Ctrl picks another', () => bar.run('sel.size'), 2);
await right(tab('b')); await shoot('menu-several'); await menu('New group with 2 tabs'); await is('both are grouped', row, '.a(c*b)def');
await is('and it asks for a name', () => pop.run(`document.activeElement.placeholder`), 'Name this group');
await pop.call('Input.insertText', { text: 'Trip' }); await wait(200); await shoot('group-name'); await is('the name shows', () => bar.run(`[...chips.values()].map((e) => e.innerText).join()`), 'Trip');
await send('pop_close'); await wait(200);
const chip = `[...chips.values()][0]`;
await drag(tab('b'), -(await spot(tab('b'))).w * 1.1); await is('tabs move inside a group', row, '.a(b*c)def');
await drag(tab('d'), -((await spot(tab('d'))).w * 1.2)); await is('dropped between two of them, a tab joins', row, '.a(bd*c)ef');
await drag(chip, (await spot(tab('e'))).w * 1.3, () => shoot('group-drag')); await is('its name drags the whole group', row, '.ae(bd*c)f');
await click(chip); await is('a press folds it, and another tab shows', row, '.ae(bdc)f*');
await is('folded tabs are out of sight', () => bar.run(`[...els.values()].filter((e) => e.hidden).length`), 3);
await shoot('folded');
await send('key', { key: 'C+Tab' }); await is('Ctrl+Tab goes round', row, '.*ae(bdc)f'); await send('key', { key: 'CS+Tab' });
await click(chip); await is('and opens', () => bar.run(`[...els.values()].filter((e) => e.hidden).length`), 0);
await right(tab('d')); await menu('Take out of Trip'); await is('a tab leaves the group', row, '.ae(bc)df*');
await click(tab('b')); await send('open', { url: 'http://g.example/' }); await is('an address opens at the end', row, '.ae(bc)dfg*');
await right(tab('a')); await menu('Pin'); await is('a pinned tab goes first', row, '^a.e(bc)dfg*');
await drag(tab('a'), 400); await is('and stays there', row, '^a*.e(bc)dfg');
await right(tab('e')); await menu('Close 5 to the right'); await is('all to the right close', row, '^a*.e');
await send('tab_reopen'); await send('tab_reopen'); await send('tab_reopen'); await send('tab_reopen'); await send('tab_reopen');
await is('five times back, in the group too', row, (r) => /^\^a\.e\(b\*?c\*?\)d\*?f\*?g?\*?$/.test(r) && r.includes('g'));
await click(tab('e')); await click(tab('f'), { modifiers: 8 }); await is('Shift picks all between', () => bar.run('sel.size'), 5);
await right(tab('f')); await menu('Close 5 tabs'); await is('and they close as one', row, '^a.g*');
await send('grid'); await is('closed ones are listed with all tabs', () => pop.run(`document.querySelectorAll('.old').length`), (n) => n >= 5); await shoot('all-tabs');
await pop.run(`[...document.querySelectorAll('.old')].find((b) => b.innerText.includes('Hotel')).click()`); await is('and open from there', row, (r) => /c\*/.test(r));

// The search bar.
const press = async (key, code, more = {}) => { for (const type of ['rawKeyDown', 'keyUp']) await pop.call('Input.dispatchKeyEvent', { type, key, windowsVirtualKeyCode: code, ...more }); await wait(120); };
const type = async (text) => { await pop.run(`url.value = ''`); await pop.call('Input.insertText', { text }); await wait(450); };
const rows = () => pop.run(`[...document.querySelectorAll('#list .pick')].map((e) => e.innerText.replace(/\\s+/g, ' ').trim()).join(' | ')`);
await click('addr'); await is('a press opens it over the address', () => pop.run('url.value'), (u) => u.startsWith('http://c.example'));
await is('its middle is that of the window', async () => Math.abs((await pop.run('innerWidth')) - 744), (x) => x <= 1);
await is('the tabs used last are offered', () => pop.run(`document.querySelectorAll('.card').length`), (n) => n >= 2); await shoot('search-idle');
await press('ArrowDown', 40); await is('the arrow picks the first', () => pop.run(`document.querySelector('.card.at') !== null`), true);
await press('ArrowUp', 38); await type('garden'); await is('typing finds the open tab', rows, (r) => /^garden Search \| (G )?Garden plans/.test(r)); await shoot('search-typed');
await press('Tab', 9); await is('Tab sends the words to YouTube', () => pop.run(`document.querySelector('.place.on').innerText + ' ' + document.querySelector('.o.at').innerText.replace(/\\s+/g, ' ')`), (t) => /^YouTube garden Search YouTube/.test(t)); await shoot('search-youtube');
await press('Tab', 9, { modifiers: 8 }); await is('and Shift+Tab back', () => pop.run(`document.querySelector('.place.on').innerText`), 'Web');
await type('15% of 80 + 3'); await is('it does sums', () => pop.run(`document.querySelector('.sum span').innerText`), '15'); await shoot('search-sum');
for (const [q, a] of [['10 km in miles', '6.21371 mi'], ['72 f to c', '22.2222 °C'], ['2^3^2', '512'], ['(4+6)*2.5', '25'], ['1/3', '0.3333333333'], ['555-123-4567', null], ['2026-12-31', null], ['192.168.1.1/24', null], ['iphone 15', null], ['12', null], ['5/0', null], ['-3+5', '2'], ['3 x 4', '12'], ['5 kg in km', null]]) await is(`${q} is ${a}`, () => pop.run(`answer(${JSON.stringify(q)})`), a);
await send('pop_close'); await wait(300); await click('addr'); await press('Enter', 13); await is('Enter on the address stays on the page', row, (r) => /c\*/.test(r)); await is('and closes the box', () => pop.run('kind'), '');
await click('addr'); await type('http://h.example/'); await press('Enter', 13); await is('an address opens in the same tab', row, (r) => /h\*/.test(r)); await send('back'); await is('and back', row, (r) => /c\*/.test(r));

for (let i = 0; i < 30; i++) await send('open', { url: `http://${'dfgh'[i % 4]}${i}.example/`, background: true });
await is('thirty more open behind', () => bar.run('s.tabs.length'), (n) => n >= 33);
await wait(500);
await is('names stay readable', () => bar.run(`Math.min(...s.tabs.filter((t) => !t.pinned).map((t) => spots.get(t.id).w))`), (w) => w >= 116);
await send('key', { key: 'C+9' }); await wait(900); await is('the last one scrolls into view', () => bar.run(`(() => { const a = els.get(s.active).getBoundingClientRect(), b = list.getBoundingClientRect(); return a.right <= b.right + 1 && a.left >= b.left; })()`), true);
await shoot('many');
const p = await spot('list'), at = await bar.run('list.scrollLeft');
await bar.call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: p.x, y: p.y, deltaX: 0, deltaY: -600 }); await is('the wheel scrolls', () => bar.run('list.scrollLeft'), (x) => x < at - 200);
await send('tab_twins'); await is('duplicates: none here', () => bar.run('s.tabs.length'), (n) => n >= 33);
await send('open', { url: 'http://h3.example/', background: true }); await wait(1200); const n = await bar.run('s.tabs.length'); await send('tab_twins'); await is('one duplicate closes', () => bar.run('s.tabs.length'), n - 1);
await is('nothing of the row is lost', () => bar.run(`document.querySelectorAll('#tabs .tab').length === s.tabs.length`), true);

// The row is the same after a restart.
const c = tab('c'); await send('tab_show', { id: await bar.run(`s.tabs.find((t) => t.url.startsWith('http://c')).id`) }); await wait(700); await right(c); await menu('New group with this tab'); await pop.call('Input.insertText', { text: 'Keep' }); await wait(5200);
const before = (await row()).replace(/\*/g, '');
const gone = new Promise((r) => lume.once('exit', r)); await send('win', { op: 'close' }); await Promise.race([gone, wait(8000)]); await start();
await is('a restart keeps order, pins and groups', async () => (await row()).replace(/\*/g, ''), before);
await is('and the name', () => bar.run(`(s.groups || []).map((g) => g.name).join()`), (g) => g.includes('Keep'));
console.log(bad ? `${bad} went wrong` : 'all fine');
if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(lume.pid), '/t', '/f']); else lume.kill();
site.close(); setTimeout(() => process.exit(bad ? 1 : 0), 500);
