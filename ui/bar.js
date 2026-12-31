'use strict';
// The strip: one row that holds the tabs. The tab you are on opens up and is the address as well.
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
$('#plus').append(icon('plus')); $('#plus').onclick = () => send('tab_new');
const grid = iconBtn('grid', 'All tabs (Ctrl+Shift+A)', () => { unpeek(); send('grid'); });
const shieldN = h('span.n', { hidden: true }), dlN = h('span.n', { hidden: true });
const shield = iconBtn('shield', 'Protection on this page', pop('site', 330)), dl = iconBtn('down', 'Downloads (Ctrl+J)', pop('downloads', 370), { hidden: true });
const bag = iconBtn('bag', 'Shopping', (e) => s.shop ? pop('shop', 350)(e) : send('open', { url: 'glasstide://shopping/' }), { hidden: true }), bagN = h('span.n', { hidden: true });
bag.append(bagN);
const ext = iconBtn('puzzle', 'Extensions', pop('extensions', 310));
ext.classList.add('extra'); shield.append(shieldN); dl.append(dlN);
const who = h('button.icon', { id: 'who', onclick: pop('accounts', 320) });
const b = orb(26), bot = h('button', { id: 'bot', title: 'Assistant (Ctrl+E)', 'aria-label': 'Assistant', onclick: () => send('panel') }, b, h('span', null, 'Ask'));
const halt = h('button', { id: 'halt', title: 'Stop the assistant', 'aria-label': 'Stop the assistant', hidden: true, onclick: () => send('ai_stop') }, icon('stop'), 'Stop');
$('#right').append(bag, grid, shield, dl, ext, who, halt, bot);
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

// After closing with the mouse the others keep their width, so the next cross lands under the pointer.
let held = 0;
function hold() {
  unpeek(); held = els.get(s.active)?.offsetWidth || 1;
  for (const e of els.values()) e.style.flex = `0 0 ${e.offsetWidth}px`;
}
list.addEventListener('pointerleave', () => { if (!held) return; held = 0; for (const e of els.values()) e.style.flex = ''; fitted(); });
list.addEventListener('wheel', (v) => { list.scrollLeft += v.deltaY || v.deltaX; }, { passive: true });
list.addEventListener('scroll', () => shine(false));

function grab(e, id, start) {
  let moved = false, to = -1;
  unpeek();
  if (id !== s.active) send('tab_show', { id });  // shows on press, like every desktop browser
  const from = s.tabs.findIndex((t) => t.id === id), was = id === s.active;
  let all = null, left = 0;
  const move = (v) => {
    const dx = v.clientX - start.clientX;
    if (!moved) {
      if (Math.abs(dx) < 7) return;
      moved = true; e.setPointerCapture(start.pointerId); e.classList.add('drag'); list.classList.add('sorting');
      all = s.tabs.map((t) => { const r = els.get(t.id).getBoundingClientRect(); return { id: t.id, left: r.left, width: r.width }; });
      left = all[from].left;
      start = v; return;
    }
    const me = all[from], a = left + dx, z = a + me.width;  // the leading edge decides
    to = all.filter((r, i) => i !== from && (i > from ? r.left + r.width / 2 < z && dx > 0 : r.left + r.width / 2 < a || dx > 0)).length;
    e.style.transform = `translateX(${dx}px)`;
    all.forEach((r, i) => { if (r.id !== id) els.get(r.id).style.transform = i > from && i <= to ? `translateX(${-me.width - 4}px)` : i < from && i >= to ? `translateX(${me.width + 4}px)` : ''; });
    beam.classList.remove('go'); beam.style.opacity = 0;
  };
  const up = () => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    if (!moved) { if (was && start.target.closest('.addr')) send('command', { url: true }); return; }
    list.classList.remove('sorting'); e.classList.remove('drag');
    for (const n of els.values()) n.style.transform = '';
    beam.style.opacity = '';
    if (to >= 0 && to !== from) { const t = s.tabs.splice(from, 1)[0]; s.tabs.splice(to, 0, t); order(); send('tab_move', { id, to }); }
    shine(false);
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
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
  if (on) e.style.flex = held > 1 ? `0 0 ${held}px` : '';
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
const fitted = () => { for (const [id, e] of els) if (id !== s.active && !e.classList.contains('pinned')) e.classList.toggle('tight', e.offsetWidth < 74); shine(false); };
/** Puts the beam under the open tab. */
function shine(slide) {
  const e = els.get(s.active);
  beam.classList.toggle('go', slide);
  if (!e) { beam.style.opacity = 0; return; }
  const x = Math.round(e.getBoundingClientRect().left), w = e.offsetWidth;
  if (x !== shine.x || w !== shine.w) { shine.x = x; shine.w = w; send('capsule', { x: String(x), w: String(w) }); }
  const c = tints.get(s.active) || '#8fdcff';
  list.style.setProperty('--tint', c);
  beam.style.opacity = '';
  beam.style.transform = `translateX(${e.offsetLeft + 14}px) scaleX(${Math.max(e.offsetWidth - 28, 10) / 100})`;
}
new ResizeObserver(fitted).observe(list);

// ---- state ----
on('state', (m) => {
  const old = s.active, had = els.size;
  if (list.classList.contains('sorting')) { s = { ...m, tabs: s.tabs.length === m.tabs.length ? s.tabs : m.tabs }; if (s.tabs !== m.tabs) return; }
  s = m;
  for (const [id, e] of els) if (!s.tabs.some((t) => t.id === id)) { e.remove(); els.delete(id); tints.delete(id); }
  s.tabs.forEach(drawTab); order();
  fitted(); if (old !== s.active) shine(true);
  if (old !== s.active || had !== els.size) { unpeek(); els.get(s.active)?.scrollIntoView({ inline: 'nearest', block: 'nearest' }); }
  const t = here();
  beam.classList.toggle('load', !!t.loading);
  back.disabled = !s.back; fwd.disabled = !s.forward;
  if (reload._on !== !!t.loading) { reload._on = !!t.loading; reload.replaceChildren(icon(t.loading ? 'x' : 'reload')); reload.title = t.loading ? 'Stop' : 'Reload (Ctrl+R)'; }
  home.hidden = s.look['look.home'] !== 'true';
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
});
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
  if (m.id === s.active) shine(false);
});
addEventListener('blur', unpeek);
send('ready');
const zone = () => send('clock', { zone: new Date().getTimezoneOffset() });
zone(); setInterval(zone, 1800000);
