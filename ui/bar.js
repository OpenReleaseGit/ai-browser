'use strict';
// Two rows. The address sits in the middle of the window, between the buttons. Under it every tab has a place of its own.
let s = { tabs: [], look: {}, marks: [] }, ai = {}, peek = 0, peeking = false;
const list = $('#tabs'), beam = $('#beam'), els = new Map(), chips = new Map(), lines = new Map(), tints = new Map();
const here = () => s.tabs.find((t) => t.id === s.active) || { url: '', title: '' };
const titled = (t) => t.title || hostOf(t.url) || 'New tab';

// ---- fixed parts ----
const ROW = 50;  // the height of the address row
const pop = (kind, w, more) => (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  unpeek();
  send('pop', { kind, x: Math.round((r.left + r.right - w) / 2), y: ROW, w, ...more });
};
const menu = iconBtn('menu', 'Menu', pop('menu', 280));
const back = iconBtn('back', 'Back (Alt+Left)', () => send('back')), fwd = iconBtn('fwd', 'Forward (Alt+Right)', () => send('forward'));
const reload = iconBtn('reload', 'Reload (Ctrl+R)', () => send(here().loading ? 'stop' : 'reload')), home = iconBtn('home', 'Home', () => send('home'));
fwd.classList.add('extra'); home.classList.add('extra');
$('#left').append(menu, back, fwd, reload, home);
const plus = $('#plus'), all = $('#count');
plus.append(icon('plus')); plus.onclick = () => send('tab_new');
all.append(icon('grid'), h('span')); all.onclick = () => { unpeek(); send('grid'); };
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
$('#right').append(bag, shield, dl, ext, apps, who, halt, bot);
const max = h('button', { 'aria-label': 'Maximize', onclick: () => send('win', { op: 'max' }) }, icon('max'));
$('#win').append(h('button', { 'aria-label': 'Minimize', onclick: () => send('win', { op: 'min' }) }, icon('min')), max, h('button', { 'aria-label': 'Close', onclick: () => send('win', { op: 'close' }) }, icon('x')));

// ---- the address ----
const site = h('button.site', { title: 'About this site', onclick: pop('site', 330) });
const star = h('button.star', { onclick: () => send('mark') }, icon('star'));
const link = h('button.star.link', { title: 'Copy link', onclick: () => { copy(place(here())); link.replaceChildren(icon('check')); setTimeout(() => link.replaceChildren(icon('copy')), 1400); } }, icon('copy'));
const save = h('button.save', { title: 'Save this video or its sound', hidden: true, onclick: pop('media', 330) }, icon('down'), h('span', null, 'Download'));
const addr = h('button.addr.cut', { 'aria-label': 'Address and search (Ctrl+L)', onclick: () => { unpeek(); send('command', { url: true }); } });
const capsule = $('#capsule');
capsule.append(site, addr, link, star, save);
/** In the exact middle of the window, as wide as the buttons on either side allow. */
function seat() {
  const l = $('#left').getBoundingClientRect().right + 10, r = $('#right').getBoundingClientRect().left - 10, mid = innerWidth / 2;
  let w = Math.min(ADDR, 2 * Math.min(mid - l, r - mid)), x = mid - w / 2;
  if (w < 260) { w = Math.max(120, Math.min(ADDR, r - l)); x = l + (r - l - w) / 2; }  // no room in the middle: all there is
  x = Math.round(x); w = Math.round(w);
  capsule.style.left = x + 'px'; capsule.style.width = w + 'px';
  if (x !== seat.x || w !== seat.w) { seat.x = x; seat.w = w; send('capsule', { x: String(x), w: String(w) }); }
}

// ---- tabs ----
// Each tab keeps its place, whichever one is open. `sel` holds the ones picked with Ctrl or Shift, the open one among them.
let sel = new Set();
const groupOf = (id) => (s.groups || []).find((g) => g.id === id);
const picked = (id) => (sel.has(id) ? s.tabs.filter((t) => sel.has(t.id)).map((t) => t.id) : [id]);
const list_ = (ids) => ids.join(',');
const selKind = () => s.tabs.filter((t) => sel.has(t.id)).map((t) => [t.group, t.pinned, t.muted]).join();
function choose(ids) { sel = new Set(ids.length > 1 ? ids : []); choose.kind = selKind(); for (const [id, e] of els) e.classList.toggle('sel', sel.has(id)); }
function make(id) {
  const x = h('button.x', { title: 'Close (Ctrl+W)', 'aria-label': 'Close tab', onpointerdown: (v) => v.stopPropagation(), onclick: (v) => { v.stopPropagation(); hold(); send('tab_close', { id }); } }, icon('x'));
  const pic = h('span.pic', { onpointerdown: (v) => { if (v.button === 0 && e._loud) { v.stopPropagation(); unpeek(); send('tab_mute', { id }); } } });
  const e = h('div.tab', { role: 'tab' }, pic, h('span.name.cut'), x);
  e.addEventListener('pointerdown', (v) => {
    if (v.button !== 0) return;
    if (v.ctrlKey || v.metaKey) { const now = new Set(sel.size ? sel : [s.active]); if (now.has(id) && id !== s.active) now.delete(id); else now.add(id); return choose([...now]); }
    if (v.shiftKey) { const row = s.tabs.filter((t) => spots.has(t.id)).map((t) => t.id), a = row.indexOf(s.active), b = row.indexOf(id); return choose(a < 0 ? [] : row.slice(Math.min(a, b), Math.max(a, b) + 1)); }
    grab(e, id, v);
  });
  e.addEventListener('mousedown', (v) => v.button === 1 && v.preventDefault());
  e.addEventListener('auxclick', (v) => { if (v.button === 1) { hold(); send('tab_close', { id }); } });
  e.addEventListener('contextmenu', (v) => { unpeek(); if (!sel.has(id)) choose([]); send('pop', { kind: 'tab', id, ids: list_(picked(id)), x: Math.round(v.clientX - 20), y: under(), w: 270 }); });
  e.addEventListener('pointerenter', () => { clearTimeout(peek); if (id !== s.active) peek = setTimeout(() => showPeek(e, id), peeking ? 60 : 480); });
  e.addEventListener('pointerleave', () => { clearTimeout(peek); if (peeking) peek = setTimeout(unpeek, 120); });
  return e;
}
const under = () => Math.round($('#shelf').getBoundingClientRect().bottom);
function showPeek(e, id) {
  if (!els.has(id) || id === s.active || dragging) return;
  const r = e.getBoundingClientRect();
  peeking = true; send('peek', { id, x: Math.round(r.left + r.width / 2 - 146), y: under(), w: 292 });
}
function unpeek() { clearTimeout(peek); if (peeking) { peeking = false; send('pop_close_if', { kind: 'peek' }); } }

// The name of a group stands before its tabs. Press it to fold them away, right-click it for more.
function makeChip(id) {
  const e = h('button.chip', { onpointerdown: (v) => { if (v.button === 0) grab(e, 'g' + id, v); }, onclick: (v) => { if (!v.detail) send('group_fold', { id }); }, oncontextmenu: () => groupMenu(id) });
  return e;
}
function groupMenu(id) { const r = chips.get(id).getBoundingClientRect(); unpeek(); send('pop', { kind: 'group', id, x: Math.round(r.left - 14), y: under(), w: 270 }); }
function drawChip(g) {
  let e = chips.get(g.id);
  if (!e) { chips.set(g.id, (e = makeChip(g.id))); list.append(e); }
  const n = s.tabs.filter((t) => t.group === g.id).length, key = [g.name, g.color, g.folded, n].join('|');
  if (e._key === key) return;
  e._key = key;
  e.className = `chip c-${g.color}` + (g.folded ? ' folded' : '') + (g.name ? '' : ' plain');
  e.replaceChildren(h('span.cut', null, g.name), g.folded ? h('b', null, String(n)) : '');
  e.title = `${g.name || 'Group'}, ${n} ${n === 1 ? 'tab' : 'tabs'}. ${g.folded ? 'Press to open' : 'Press to fold'}`;
  e.setAttribute('aria-label', e.title); e.setAttribute('aria-expanded', String(!g.folded));
  e._w = 0;
}

// ---- where each tab goes ----
const GAP = 3, WIDE = 220, LEAST = 116, PIN = 38, ADDR = 480;
let spots = new Map(), wide = WIDE, held = false, room = 0;
/** What the row shows, in order: tabs, and before the first tab of a group its name. */
function row() {
  const out = [];
  let g = 0;
  for (const t of s.tabs) {
    const mine = t.group ? groupOf(t.group) : null;
    if (mine && mine.id !== g) { const e = chips.get(mine.id); e.hidden = false; out.push({ id: 'g' + mine.id, chip: mine, group: mine.id, w: (e._w ||= e.offsetWidth) }); }
    g = mine ? mine.id : 0;
    if (!mine || !mine.folded) out.push({ id: t.id, tab: t, group: g, w: t.pinned ? PIN : 0 });
  }
  return out;
}
function arrange() {
  const items = row(), n = items.filter((i) => !i.w).length, taken = items.reduce((a, i) => a + i.w + GAP, 0);
  room = $('#shelf').clientWidth - 16 - 36 - $('#count').offsetWidth - 24;  // the plus, the count, and a place to hold the window by
  // Tabs share the row until their names would be lost. From there on the row scrolls.
  if (!held) wide = n ? Math.max(LEAST, Math.min(WIDE, Math.floor((room - taken) / n) - GAP)) : WIDE;
  for (const i of items) i.w ||= wide;
  return items;
}
/** Gives `items` their places from left to right. A dragged piece leaves a gap `space` wide before number `at`. */
function set(items, at = -1, space = 0) {
  let x = 0;
  spots = new Map();
  items.forEach((i, k) => { if (k === at) x += space + GAP; spots.set(i.id, { x, w: i.w }); x += i.w + GAP; });
  if (at >= items.length) x += space + GAP;
  return Math.max(0, x - GAP);
}
const elOf = (id) => (typeof id === 'string' ? chips.get(+id.slice(1)) : els.get(id));
function paint(total) {
  for (const [id, e] of [...els, ...[...chips].map(([k, e]) => ['g' + k, e])]) {
    const p = spots.get(id);
    if (e.classList.contains('drag')) continue;
    e.hidden = !p; if (!p) continue;
    e.style.left = Math.round(p.x) + 'px'; if (typeof id === 'number') e.style.width = Math.round(p.w) + 'px';
  }
  list.style.width = Math.max(0, Math.min(total, room)) + 'px';
  $('#size').style.width = total + 'px';
  // A line in the group's color runs under its tabs.
  for (const [id, e] of chips) {
    const mine = s.tabs.filter((t) => t.group === id && spots.has(t.id)), a = spots.get('g' + id), z = mine.length && spots.get(mine[mine.length - 1].id);
    let l = lines.get(id); if (!l) { lines.set(id, (l = h('i.line'))); list.append(l); }
    l.className = 'line ' + [...e.classList].find((c) => c.startsWith('c-'));
    l.hidden = !z || !a || !!dragging; if (!l.hidden) { l.style.left = Math.round(a.x + 6) + 'px'; l.style.width = Math.round(z.x + z.w - a.x - 12) + 'px'; }
  }
  edges();
}
let gliding = 0;
/** Puts everything in its place, moving there if `glide`. */
function lay(glide) {
  seat();
  if (dragging) return;
  list.classList.toggle('go', !!glide); clearTimeout(gliding);
  if (glide) gliding = setTimeout(() => list.classList.remove('go'), 300);
  paint(set(arrange()));
  shine();
}
const edges = () => { list.classList.toggle('l', list.scrollLeft > 2); list.classList.toggle('r', list.scrollLeft < $('#size').offsetWidth - list.clientWidth - 2); };
list.addEventListener('scroll', () => { unpeek(); edges(); });
$('#shelf').addEventListener('wheel', (v) => { v.preventDefault(); list.scrollLeft += v.deltaY || v.deltaX; }, { passive: false });
/** Scrolls until the open tab can be seen whole. */
function reveal(smooth) {
  const p = spots.get(s.active);
  if (!p || $('#size').offsetWidth <= list.clientWidth) return;
  const to = p.x < list.scrollLeft + 24 ? p.x - 40 : p.x + p.w > list.scrollLeft + list.clientWidth - 24 ? p.x + p.w + 40 - list.clientWidth : -1;
  if (to !== -1) list.scrollTo({ left: Math.max(0, to), behavior: smooth && s.look['look.motion'] === 'true' ? 'smooth' : 'instant' });
}
// After closing with the mouse the others keep their width, so the next cross lands under the pointer.
function hold() { unpeek(); held = true; }
$('#shelf').addEventListener('pointerleave', () => { if (held && !dragging) { held = false; lay(true); } });

// Dragging moves a tab, all the picked ones, or a whole group. The rest make room as it passes.
let dragging = null, waiting = null;
function grab(e, id, start) {
  const chip = typeof id === 'string' ? +id.slice(1) : 0;
  unpeek();
  if (!chip) { if (!sel.has(id)) choose([]); if (id !== s.active) send('tab_show', { id }); }  // shows on press, like every desktop browser
  let d = null, last = start, tick = 0;
  const begin = () => {
    const items = arrange(), me = s.tabs.find((t) => t.id === id);
    set(items);
    const ids = chip ? s.tabs.filter((t) => t.group === chip).map((t) => t.id) : picked(id).filter((i) => !!s.tabs.find((t) => t.id === i).pinned === !!me.pinned && spots.has(i));
    const mine = (i) => (chip ? i.group === chip : ids.includes(i.id)), block = items.filter(mine), rest = items.filter((i) => !mine(i));
    let off = start.clientX - list.getBoundingClientRect().left + list.scrollLeft - spots.get(id).x;
    for (const i of block) { if (i.id === id) break; off += i.w + GAP; }
    const pins = rest.filter((i) => i.tab?.pinned).length;
    d = dragging = { ids, block, rest, off, w: block.reduce((a, i) => a + i.w + GAP, -GAP), lo: me?.pinned ? 0 : pins, hi: me?.pinned ? pins : rest.length, own: me?.group || 0, k: 0, x: 0 };
    e.setPointerCapture(start.pointerId);
    list.classList.add('go', 'sorting');
    for (const i of block) elOf(i.id).classList.add('drag');
    beam.style.opacity = 0;
  };
  const place = () => {
    const box = list.getBoundingClientRect(), most = set(d.rest) + d.w + GAP;
    d.x = Math.max(0, Math.min(last.clientX - box.left + list.scrollLeft - d.off, most + 40 - d.w));
    let k = 0;
    for (const i of d.rest) { const p = spots.get(i.id); if (p.x + p.w / 2 < d.x) k++; }
    k = Math.max(d.lo, Math.min(k, d.hi));
    // A group is never dropped inside another one.
    if (chip) while (k > 0 && k < d.rest.length && d.rest[k].tab && d.rest[k].group && d.rest[k].group === d.rest[k - 1].group) k++;
    d.k = k;
    paint(Math.max(set(d.rest, k, d.w), d.x + d.w));
    let x = d.x;
    for (const i of d.block) { const el = elOf(i.id); el.hidden = false; el.style.left = Math.round(x) + 'px'; if (i.tab) el.style.width = Math.round(i.w) + 'px'; x += i.w + GAP; }
  };
  // Held near an end of a long row, it scrolls on.
  const roll = () => {
    const box = list.getBoundingClientRect(), by = last.clientX < box.left + 34 ? -9 : last.clientX > box.right - 34 ? 9 : 0, was = list.scrollLeft;
    if (by) { list.scrollLeft += by; if (list.scrollLeft !== was) place(); }
    tick = requestAnimationFrame(roll);
  };
  const move = (v) => {
    last = v;
    if (!d) { if (Math.abs(v.clientX - start.clientX) < 7 || !spots.has(id)) return; begin(); tick = requestAnimationFrame(roll); }
    place();
  };
  const up = (v) => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    cancelAnimationFrame(tick);
    if (!d) { if (v.type === 'pointerup') { if (chip) send('group_fold', { id: chip }); else choose([]); } return; }
    dragging = null; list.classList.remove('sorting');
    for (const i of d.block) elOf(i.id)?.classList.remove('drag');
    if (v.type === 'pointerup') drop(d, chip);
    const late = waiting; waiting = null;
    if (late) update(late); else lay(true);
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}
function drop(d, chip) {
  const stay = s.tabs.filter((t) => !d.ids.includes(t.id)), prev = d.rest[d.k - 1], next = d.rest[d.k];
  const first = (i) => stay.findIndex((t) => (i.tab ? t.id === i.id : t.group === i.group)), past = (i) => stay.findLastIndex((t) => (i.tab ? t.id === i.id : t.group === i.group)) + 1;
  let to = next ? first(next) : stay.length;
  if (to < 0) to = prev ? past(prev) : 0;
  // Behind a group's name, or between two of its tabs, is inside it. At its end a tab from elsewhere stays out.
  const l = prev && !(prev.chip && prev.chip.folded) ? prev.group : 0, r = next && next.tab ? next.group : 0, p = prev && spots.get(prev.id);
  const near = next || d.x < p?.x + p?.w + GAP + 26;  // with nothing behind the group, pulling a tab clear of it takes it out
  const group = chip || (!l || d.block[0].tab?.pinned ? 0 : prev.chip || l === r || (l === d.own && near) ? l : 0);
  // Shown at once; the core says the same a moment later.
  for (const tabs of new Set([s.tabs, waiting?.tabs])) if (tabs && d.ids.every((id) => tabs.some((t) => t.id === id)) && tabs.length === s.tabs.length) { const kept = tabs.filter((t) => !d.ids.includes(t.id)), mine = tabs.filter((t) => d.ids.includes(t.id)); for (const t of mine) t.group = group; tabs.splice(0, tabs.length, ...kept.slice(0, to), ...mine, ...kept.slice(to)); }
  send('tab_move', { ids: list_(d.ids), to, group });
}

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
  if (!e) { els.set(t.id, (e = make(t.id))); list.append(e); }
  const on = t.id === s.active, own = place(t).startsWith('glasstide:');
  for (const k of ['pinned', 'asleep', 'sealed', 'masked', 'job']) e.classList.toggle(k, !!t[k]);
  e.classList.toggle('on', on); e.setAttribute('aria-selected', on);
  const name = titled(t);
  if (e._name !== name) { e._name = name; $('.name', e).textContent = name; e.setAttribute('aria-label', name); }
  const pic = t.live ? 'cam' : t.muted ? 'mute' : t.playing ? 'sound' : t.loading ? 'spin' : t.masked ? 'veil' : t.sealed ? 'mask' : own ? 'own' : 'f' + t.icon + hostOf(t.url), box = $('.pic', e);
  e._loud = pic === 'mute' || pic === 'sound'; box.classList.toggle('loud', e._loud);
  box.title = e._loud ? (t.muted ? 'Unmute this tab' : 'Mute this tab') : '';
  if (e._pic !== pic) { e._pic = pic; box.replaceChildren(pic === 'spin' ? h('div.spin') : ['cam', 'mute', 'sound', 'mask', 'veil'].includes(pic) ? icon(pic) : own ? orb(16, true) : favicon(t.icon, hostOf(t.url))); }
}
function drawAddress(t) {
  const at = place(t), own = at.startsWith('glasstide:') || !at, name = titled(t);
  const http = /^http:\/\/(?!localhost|127\.)/.test(at), risk = s.risk >= 40 && !t.going;
  const lock = t.sealed && (own || !(risk || http)) ? (t.masked ? 'veil' : 'mask') : own ? 'find' : risk ? 'alert' : http ? 'open' : 'lock', key = [at, name, lock, s.risk, t.masked].join('|');
  capsule.classList.toggle('own', own); capsule.classList.toggle('masked', !!t.masked);
  if (capsule._key !== key) {
    capsule._key = key;
    const words = nice(t); addr.replaceChildren(...(at.startsWith('glasstide://newtab') || !at ? [h('span', null, 'Search or type an address')] : words.length > 1 && words[1] ? [words[0], h('span.path', null, words[1])] : words)); addr.title = own ? '' : at;
    site.className = 'site' + (s.risk >= 70 ? ' bad' : risk || http ? ' warn' : '');
    site.replaceChildren(icon(lock), ...(risk ? ['Be careful'] : http ? ['Not secure'] : t.masked ? ['Masked'] : []));
  }
  link.hidden = star.hidden = own; save.hidden = !s.video || !!t.going; star.classList.toggle('on', !!s.marked); star.title = s.marked ? 'Remove bookmark' : 'Bookmark this page (Ctrl+D)';
}
/** Lights the open tab. */
function shine() {
  const p = spots.get(s.active);
  if (!p) { beam.style.opacity = 0; return; }
  list.style.setProperty('--tint', tints.get(s.active) || '#8fdcff');
  beam.style.opacity = '';
  beam.style.transform = `translateX(${Math.round(p.x) + 10}px) scaleX(${Math.max(p.w - 20, 10) / 100})`;
}
// A new group asks for its name as soon as it is on the row.
on('name_group', (m) => { let n = 20; const go = () => { if (chips.has(+m.id)) groupMenu(+m.id); else if (n--) setTimeout(go, 50); }; setTimeout(go, 50); });
document.fonts.ready.then(() => { for (const e of chips.values()) e._w = 0; lay(false); });
new ResizeObserver(() => lay(false)).observe($('#shelf'));

// ---- state ----
on('state', (m) => { if (dragging) waiting = m; else update(m); });
function update(m) {
  const old = s.active, had = new Set(els.keys());
  // Only closing keeps the widths. Anything else lays the strip out afresh.
  if (m.tabs.some((t) => !had.has(t.id)) || (old !== m.active && m.tabs.some((t) => t.id === old))) held = false;
  s = m;
  for (const [id, e] of els) if (!s.tabs.some((t) => t.id === id)) { e.remove(); els.delete(id); tints.delete(id); }
  for (const [id, e] of chips) if (!groupOf(id)) { e.remove(); chips.delete(id); lines.get(id)?.remove(); lines.delete(id); }
  for (const g of s.groups || []) drawChip(g);
  s.tabs.forEach(drawTab); drawAddress(here());
  if (sel.size && (!sel.has(s.active) || [...sel].some((id) => !els.has(id)) || selKind() !== choose.kind)) choose([]);  // done with once something was done to them
  all.lastChild.textContent = s.tabs.length; all.title = `All ${s.tabs.length} tabs, and closed ones (Ctrl+Shift+A)`; all.setAttribute('aria-label', all.title);
  const shape = s.tabs.map((t) => [t.id, t.group, t.pinned]).join() + JSON.stringify(s.groups || []), changed = old !== s.active || had.size !== els.size || shape !== update.shape;
  update.shape = shape;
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
  if (changed) reveal(had.size > 0);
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
