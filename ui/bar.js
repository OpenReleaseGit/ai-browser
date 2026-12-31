'use strict';
// The strip: one row that holds the tabs. The tab you are on is the address as well, and sits in the middle of the window.
let s = { tabs: [], look: {}, marks: [] }, ai = {}, peek = 0, peeking = false;
const list = $('#tabs'), beam = $('#beam'), els = new Map(), tints = new Map();
const here = () => s.tabs.find((t) => t.id === s.active) || { url: '', title: '' };
const titled = (t) => t.title || hostOf(t.url) || 'New tab';

// ---- fixed parts ----
const pop = (kind, w, more) => (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  unpeek();
  send('pop', { kind, x: Math.round((r.left + r.right - w) / 2), w, ...more });
};
const menu = iconBtn('menu', 'Menu', pop('menu', 280));
const back = iconBtn('back', 'Back (Alt+Left)', () => send('back')), fwd = iconBtn('fwd', 'Forward (Alt+Right)', () => send('forward'));
const reload = iconBtn('reload', 'Reload (Ctrl+R)', () => send(here().loading ? 'stop' : 'reload')), home = iconBtn('home', 'Home', () => send('home'));
fwd.classList.add('extra'); home.classList.add('extra');
$('#left').append(menu, back, fwd, reload, home);
const plus = $('#plus'), more = $('#more');
plus.append(icon('plus')); plus.onclick = () => send('tab_new');
const grid = iconBtn('grid', 'All tabs (Ctrl+Shift+A)', () => { unpeek(); send('grid'); });
more.onclick = () => { unpeek(); send('grid'); };
const shieldN = h('span.n', { hidden: true }), dlN = h('span.n', { hidden: true });
const shield = iconBtn('shield', 'Protection on this page', pop('site', 330)), dl = iconBtn('down', 'Downloads (Ctrl+J)', pop('downloads', 370), { hidden: true });
const bag = iconBtn('bag', 'Shopping', (e) => s.shop ? pop('shop', 350)(e) : send('open', { url: 'glasstide://shopping/' }), { hidden: true }), bagN = h('span.n', { hidden: true });
bag.append(bagN);
const ext = iconBtn('puzzle', 'Extensions', pop('extensions', 310));
ext.classList.add('spare'); shield.append(shieldN); dl.append(dlN);
const apps = iconBtn('apps', 'Google apps', pop('apps', 372), { hidden: true });
apps.classList.add('roomy');
const who = h('button.icon', { id: 'who', onclick: pop('accounts', 320) });
const b = orb(26), bot = h('button', { id: 'bot', title: 'Assistant (Ctrl+E)', 'aria-label': 'Assistant', onclick: () => send('panel') }, b, h('span', null, 'Ask'));
const halt = h('button', { id: 'halt', title: 'Stop the assistant', 'aria-label': 'Stop the assistant', hidden: true, onclick: () => send('ai_stop') }, icon('stop'), 'Stop');
$('#right').append(bag, grid, shield, dl, ext, apps, who, halt, bot);
const max = h('button', { 'aria-label': 'Maximize', onclick: () => send('win', { op: 'max' }) }, icon('max'));
$('#win').append(h('button', { 'aria-label': 'Minimize', onclick: () => send('win', { op: 'min' }) }, icon('min')), max, h('button', { 'aria-label': 'Close', onclick: () => send('win', { op: 'close' }) }, icon('x')));

// ---- tabs ----
function make(id) {
  const x = h('button.x', { title: 'Close (Ctrl+W)', 'aria-label': 'Close tab', onpointerdown: (v) => v.stopPropagation(), onclick: (v) => { v.stopPropagation(); hold(); send('tab_close', { id }); } }, icon('x'));
  const site = h('button.site', { title: 'About this site', onpointerdown: (v) => v.stopPropagation(), onclick: (v) => { const r = v.currentTarget.getBoundingClientRect(); send('pop', { kind: 'site', x: Math.round(r.left) - 8, w: 330 }); } });
  const star = h('button.star', { onpointerdown: (v) => v.stopPropagation(), onclick: () => send('mark') }, icon('star'));
  const addr = h('button.addr.cut', { 'aria-label': 'Address and search (Ctrl+L)' });
  const e = h('div.tab', { role: 'tab' }, h('span.pic'), h('span.name.cut'), h('div.here', null, site, addr, star), x);
  Object.assign(e, { site, star, addr, x });
  e.addEventListener('pointerdown', (v) => { if (v.button === 0) grab(e, id, v); });
  e.addEventListener('mousedown', (v) => v.button === 1 && v.preventDefault());
  e.addEventListener('auxclick', (v) => { if (v.button === 1) { hold(); send('tab_close', { id }); } });
  e.addEventListener('contextmenu', (v) => { unpeek(); send('pop', { kind: 'tab', id, x: Math.round(v.clientX - 20), w: 240 }); });
  e.addEventListener('dblclick', () => 0);
  e.addEventListener('pointerenter', () => { clearTimeout(peek); if (id !== s.active) peek = setTimeout(() => showPeek(e, id), peeking ? 60 : 480); });
  e.addEventListener('pointerleave', () => { clearTimeout(peek); if (peeking) peek = setTimeout(unpeek, 120); });
  return e;
}
function showPeek(e, id) {
  if (!els.has(id) || id === s.active || e.classList.contains('drag')) return;
  const r = e.getBoundingClientRect();
  peeking = true; send('peek', { id, x: Math.round(r.left + r.width / 2 - 146), w: 292 });
}
function unpeek() { clearTimeout(peek); if (peeking) { peeking = false; send('pop_close_if', { kind: 'peek' }); } }

// ---- where each tab goes ----
const GAP = 4, WIDE = 190, SMALL = 40, ADDR = 460;
let spots = new Map(), split = { left: new Set(), w: WIDE, addr: ADDR }, held = false;
const cut = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
/** The open tab goes in the middle of the window. The others keep their order: some before it, the rest after it.
 *  They split where the names have most room, and as near as that allows to where the open tab comes in the order. */
function arrange() {
  const at = s.tabs.findIndex((t) => t.id === s.active), rest = s.tabs.filter((t) => t.id !== s.active), n = rest.length;
  const from = list.getBoundingClientRect().left, all = list.clientWidth;
  let mid = 0, addr = 0, k = 0, w = 0, skip = 0, last = n;
  // With many tabs the address gives some of its room first. If that is not enough, those furthest from the open tab wait behind a count.
  for (const [most, over] of [[ADDR, 0], [320, 0], [320, SMALL + GAP]]) {
    const tail = 34 + GAP * 2 + over, half = Math.min(innerWidth / 2 - from, all - (innerWidth / 2 - from) - tail);  // the tail is the plus, and the count
    addr = held ? split.addr : cut(2 * (half - (n ? SMALL + GAP : 0)), Math.min(220, all - tail), most);
    mid = cut(innerWidth / 2 - from, addr / 2, Math.max(addr / 2, all - tail - addr / 2));
    const L = mid - addr / 2 - GAP, R = all - mid - addr / 2 - tail, pins = (a) => a.filter((t) => t.pinned).length;
    const fit = (a, room) => { const p = pins(a), free = room - p * (SMALL + GAP); return a.length === p ? (free >= 0 ? WIDE : 0) : Math.min(WIDE, Math.floor(free / (a.length - p)) - GAP); };
    w = 0;
    for (let i = 0; i <= n; i++) { const v = Math.min(fit(rest.slice(0, i), L), fit(rest.slice(i), R)); if (v > w || (v === w && Math.abs(i - at) < Math.abs(k - at))) { w = v; k = i; } }
    skip = 0; last = n;
    if (held) { k = rest.filter((t) => split.left.has(t.id)).length; w = split.w; }
    if (w >= SMALL) break;
    if (!over) continue;
    w = SMALL;
    const l = Math.max(0, Math.floor(L / (SMALL + GAP))), r = Math.max(0, Math.floor(R / (SMALL + GAP))); let best = -1;
    for (let i = 0; i <= n; i++) { const v = Math.min(i, l) + Math.min(n - i, r); if (v > best || (v === best && Math.abs(i - at) < Math.abs(k - at))) { best = v; k = i; } }
    skip = Math.max(0, k - l); last = Math.min(n, k + r);
  }
  split = { left: new Set(rest.slice(0, k).map((t) => t.id)), w, addr };
  spots = new Map();
  const wide = (t) => (t.pinned ? SMALL : w);
  let x = mid - addr / 2;
  for (let i = k - 1; i >= skip; i--) { x -= wide(rest[i]) + GAP; spots.set(rest[i].id, { x, w: wide(rest[i]) }); }
  if (at >= 0) spots.set(s.active, { x: mid - addr / 2, w: addr });
  x = mid + addr / 2 + GAP;
  for (let i = k; i < last; i++) { spots.set(rest[i].id, { x, w: wide(rest[i]) }); x += wide(rest[i]) + GAP; }
  const out = n - (last - skip);
  more.hidden = !out; more.textContent = '+' + out; more.title = `${out} more ${out === 1 ? 'tab' : 'tabs'}. Shows all tabs`;
  if (out) { more.style.left = Math.round(x) + 'px'; x += SMALL + GAP; }
  plus.style.left = Math.round(x) + 'px';
}
let gliding = 0;
/** Puts everything in its place, moving there if `glide`. */
function lay(glide) {
  arrange();
  list.classList.toggle('go', !!glide); clearTimeout(gliding);
  if (glide) gliding = setTimeout(() => list.classList.remove('go'), 300);
  for (const [id, e] of els) {
    const p = spots.get(id);
    e.hidden = !p; if (!p) continue;
    e.style.left = Math.round(p.x) + 'px'; e.style.width = Math.round(p.w) + 'px';
    e.classList.toggle('tight', id !== s.active && !e.classList.contains('pinned') && p.w < 74);
  }
  shine();
}
// After closing with the mouse the others keep their width, so the next cross lands under the pointer.
function hold() { unpeek(); held = true; }
list.addEventListener('pointerleave', () => { if (held) { held = false; lay(true); } });

// While a tab is held down the strip stays as it is, so that the tab does not slide away from the pointer.
let pressed = false, waiting = null;
function grab(e, id, start) {
  const was = id === s.active;
  let moved = false, to = -1, all = null, from = 0, me = null;
  unpeek(); pressed = true;
  if (!was) send('tab_show', { id });  // shows on press, like every desktop browser
  const move = (v) => {
    const dx = v.clientX - start.clientX;
    if (!moved) {
      if (Math.abs(dx) < 7 || !spots.has(id)) return;
      moved = true; e.setPointerCapture(start.pointerId); e.classList.add('drag'); list.classList.add('sorting');
      all = [...spots].map(([i, p]) => ({ id: i, left: p.x, width: p.w })).sort((a, b) => a.left - b.left);
      from = all.findIndex((r) => r.id === id); me = all[from];
      start = v; return;
    }
    const a = me.left + dx, z = a + me.width;  // the leading edge decides
    to = all.filter((r, i) => i !== from && (i > from ? r.left + r.width / 2 < z && dx > 0 : r.left + r.width / 2 < a || dx > 0)).length;
    e.style.transform = `translateX(${dx}px)`;
    all.forEach((r, i) => { if (r.id !== id) els.get(r.id).style.transform = i > from && i <= to ? `translateX(${-me.width - GAP}px)` : i < from && i >= to ? `translateX(${me.width + GAP}px)` : ''; });
    beam.style.opacity = 0;
  };
  const up = () => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    pressed = false;
    const late = waiting; waiting = null;
    if (moved) {
      list.classList.remove('sorting'); e.classList.remove('drag');
      for (const n of els.values()) n.style.transform = '';
      const at = to >= 0 && to !== from ? landed(id, all.filter((r) => r.id !== id).map((r) => r.id), to) : -1, old = s.tabs.findIndex((t) => t.id === id);
      if (at >= 0 && old >= 0 && at !== old) {
        for (const tabs of new Set([s.tabs, late?.tabs])) { const i = tabs ? tabs.findIndex((t) => t.id === id) : -1; if (i >= 0) tabs.splice(at, 0, tabs.splice(i, 1)[0]); }
        send('tab_move', { id, to: at });
      }
    } else if (was && start.target.closest('.addr')) send('command', { url: true });
    if (late) update(late); else if (moved) { order(); lay(true); }
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}
/** Where a dropped tab comes in the order. The open tab sits in the middle whatever its place, so its neighbours decide. */
function landed(id, shown, to) {
  const rest = s.tabs.map((t) => t.id).filter((i) => i !== id), mid = shown.indexOf(s.active), others = shown.filter((i) => i !== s.active);
  const n = mid >= 0 && mid < to ? to - 1 : to, open = rest.indexOf(s.active);
  let at = n > 0 ? rest.indexOf(others[n - 1]) + 1 : others.length ? rest.indexOf(others[0]) : 0;
  if (open >= 0 && mid < to && open === at) at++;
  if (open >= 0 && mid >= to && open === at - 1) at--;
  return at;
}
const order = () => s.tabs.forEach((t, i) => { const e = els.get(t.id); if (list.children[i + 1] !== e) list.insertBefore(e, list.children[i + 1] || null); });

// Our error and warning pages stand in for the address that did not open.
const place = (t) => { if (t.going) return t.going; const m = /^glasstide:\/\/(error|blocked|mask)\//.test(t.url) && new URLSearchParams(t.url.split('?')[1]).get('url'); return m || t.url; };
const nice = (t) => {
  const m = /^(https?):\/\/(www\.)?([^/?#]*)(.*)$/.exec(place(t));
  if (!m) return [h('b', null, titled(t))];
  let rest = m[4] === '/' ? '' : m[4];
  try { rest = decodeURI(rest); } catch {}
  return [h('b', null, m[3]), rest];
};
function drawTab(t) {
  let e = els.get(t.id);
  if (!e) els.set(t.id, (e = make(t.id)));
  const on = t.id === s.active, at = place(t), own = at.startsWith('glasstide:');
  for (const k of ['pinned', 'asleep', 'sealed', 'masked', 'job']) e.classList.toggle(k, !!t[k] && !(on && k === 'pinned'));
  e.classList.toggle('on', on); e.classList.toggle('own', own); e.setAttribute('aria-selected', on);
  const name = titled(t);
  if (e._name !== name) { e._name = name; $('.name', e).textContent = name; e.setAttribute('aria-label', name); }
  const pic = t.loading ? 'spin' : t.live ? 'cam' : t.muted ? 'mute' : t.playing ? 'sound' : t.masked ? 'veil' : t.sealed ? 'mask' : own ? 'own' : 'f' + t.icon + hostOf(t.url);
  if (e._pic !== pic) { e._pic = pic; $('.pic', e).replaceChildren(pic === 'spin' ? h('div.spin') : ['cam', 'mute', 'sound', 'mask', 'veil'].includes(pic) ? icon(pic) : own ? orb(16, true) : favicon(t.icon, hostOf(t.url))); }
  if (!on) return;
  const http = /^http:\/\/(?!localhost|127\.)/.test(at), risk = s.risk >= 40 && !t.going;
  const lock = t.sealed && (own || !(risk || http)) ? (t.masked ? 'veil' : 'mask') : own ? 'find' : risk ? 'alert' : http ? 'open' : 'lock', key = [at, name, lock, s.risk, t.masked].join('|');
  if (e._addr !== key) {
    e._addr = key;
    e.addr.replaceChildren(...nice(t)); e.addr.title = own ? '' : at;
    e.site.className = 'site' + (s.risk >= 70 ? ' bad' : risk || http ? ' warn' : '');
    e.site.replaceChildren(icon(lock), ...(risk ? ['Be careful'] : http ? ['Not secure'] : t.masked ? ['Masked'] : []));
  }
  e.star.hidden = own; e.star.classList.toggle('on', !!s.marked); e.star.title = s.marked ? 'Remove bookmark' : 'Bookmark this page (Ctrl+D)';
}
/** Lights the open tab, and says where it is: the box to type in opens over it. */
function shine() {
  const p = spots.get(s.active);
  if (!p) { beam.style.opacity = 0; return; }
  const x = Math.round(p.x + list.getBoundingClientRect().left), w = Math.round(p.w);
  if (x !== shine.x || w !== shine.w) { shine.x = x; shine.w = w; send('capsule', { x: String(x), w: String(w) }); }
  list.style.setProperty('--tint', tints.get(s.active) || '#8fdcff');
  beam.style.opacity = '';
  beam.style.transform = `translateX(${Math.round(p.x) + 14}px) scaleX(${Math.max(p.w - 28, 10) / 100})`;
}
new ResizeObserver(() => { if (!pressed) lay(false); }).observe(list);

// ---- state ----
on('state', (m) => { if (pressed) waiting = m; else update(m); });
function update(m) {
  const old = s.active, had = new Set(els.keys());
  // Only closing keeps the widths. Anything else lays the strip out afresh.
  if (m.tabs.some((t) => !had.has(t.id)) || (old !== m.active && m.tabs.some((t) => t.id === old))) held = false;
  s = m;
  for (const [id, e] of els) if (!s.tabs.some((t) => t.id === id)) { e.remove(); els.delete(id); tints.delete(id); }
  s.tabs.forEach(drawTab); order();
  const changed = old !== s.active || had.size !== els.size;
  if (changed) unpeek();
  const t = here();
  beam.classList.toggle('load', !!t.loading);
  back.disabled = !s.back; fwd.disabled = !s.forward;
  if (reload._on !== !!t.loading) { reload._on = !!t.loading; reload.replaceChildren(icon(t.loading ? 'x' : 'reload')); reload.title = t.loading ? 'Stop' : 'Reload (Ctrl+R)'; }
  home.hidden = s.look['look.home'] !== 'true';
  apps.hidden = s.look['look.google'] !== 'true';
  bot.hidden = s.look['ai.on'] !== 'true';
  const a = s.account || { name: 'Personal', color: 'ice' }, look = a.color + a.name;
  if (who._look !== look) { who._look = look; who.replaceChildren(face(a, 24)); who.title = `Account: ${a.name} (Ctrl+Shift+M)`; who.setAttribute('aria-label', who.title); }
  bot.classList.toggle('on', s.panel); if (s.panel && fresh.size) { fresh.clear(); name(); }
  menu.classList.toggle('fresh', !!s.update); menu.title = s.update ? 'Menu (an update is ready)' : 'Menu';
  shieldN.hidden = !s.blocked; shieldN.textContent = s.blocked > 99 ? '99+' : s.blocked;
  shield.classList.toggle('hot', s.risk >= 40);
  bag.hidden = !s.shop && !s.shop_news; bag.classList.toggle('kept', s.shop === 'listed');
  bagN.hidden = !s.shop_news; bagN.textContent = s.shop_news;
  if (s.downloading) dl.hidden = false;
  dlN.hidden = !s.downloading; dlN.textContent = s.downloading;
  dl.classList.toggle('busy', !!s.downloading);
  if (max._on !== s.maximized) { max._on = s.maximized; max.replaceChildren(icon(s.maximized ? 'restore' : 'max')); }
  const bar = $('#marks');
  bar.hidden = !(s.look['look.bookmarks'] === 'true' && s.marks.length);
  if (!bar.hidden) bar.replaceChildren(...s.marks.slice(0, 40).map((k) => h('button', { title: k.url, onclick: () => send('go', { text: k.url }), onauxclick: () => send('open', { url: k.url, background: true }) }, favicon(k.icon, hostOf(k.url)), h('span.cut', null, k.title))));
  lay(changed && had.size > 0);  // last, once the buttons on either side have their size
}
on('ai', (m) => { ai = m; b.set(m.busy ? 'think' : ''); halt.hidden = !m.busy; name(); });
// How the handed-off tasks stand, also while the panel is closed.
let jobs = [], fresh = new Set();
const name = () => { const live = jobs.filter((j) => j.state === 'works').length, asks = jobs.some((j) => j.state === 'asks'); $('span', bot).textContent = asks ? 'Needs you' : ai.busy ? 'Working' : live ? (live === 1 ? '1 task' : live + ' tasks') : fresh.size ? 'Task done' : 'Ask'; };
on('jobs', (m) => {
  for (const j of m.rows) { const old = jobs.find((x) => x.id === j.id); if (old && old.state !== j.state && (j.state === 'done' || j.state === 'failed') && !s.panel) fresh.add(j.id); }
  jobs = m.rows; name(); b.set(jobs.some((j) => j.state === 'asks') ? 'ask' : ai.busy || jobs.some((j) => j.state === 'works') ? 'think' : '');
});
on('alert', () => { b.set('ask'); setTimeout(() => b.set(ai.busy ? 'think' : ''), 4000); });
on('download_started', () => { dl.hidden = false; });
on('external', (m) => send('note', { title: 'This page wants to open another app', detail: m.url }));
on('pop_closed', () => { peeking = false; });

// The engine's picture of a page arrives full size. Keep a small one, and the page's strongest color.
on('shot', async (m) => {
  const img = new Image();
  img.src = 'data:image/jpeg;base64,' + m.data;
  try { await img.decode(); } catch { return; }
  const c = h('canvas', { width: 480, height: 300 }), x = c.getContext('2d', { willReadFrequently: true }), k = Math.max(480 / img.width, 300 / img.height);
  x.imageSmoothingQuality = 'high';
  x.drawImage(img, (480 - img.width * k) / 2, 0, img.width * k, img.height * k);
  send('thumb', { id: m.id, data: c.toDataURL('image/webp', 0.72) });
  x.drawImage(c, 0, 0, 480, 300, 0, 0, 32, 20);
  const d = x.getImageData(0, 0, 32, 20).data, sum = [0, 0, 0, 0];
  for (let i = 0; i < d.length; i += 4) { const hi = Math.max(d[i], d[i + 1], d[i + 2]), w = ((hi - Math.min(d[i], d[i + 1], d[i + 2])) / 255) ** 2; sum[3] += w; for (let j = 0; j < 3; j++) sum[j] += d[i + j] * w; }
  if (sum[3] < 1.2) tints.delete(m.id);
  else { const p = sum.slice(0, 3).map((v) => v / sum[3]), up = 235 / Math.max(...p); tints.set(m.id, `rgb(${p.map((v) => Math.min(255, Math.round(v * up + 18))).join(' ')})`); }
  if (m.id === s.active) shine();
});
addEventListener('blur', unpeek);
send('ready');
const zone = () => send('clock', { zone: new Date().getTimezoneOffset() });
zone(); setInterval(zone, 1800000);
