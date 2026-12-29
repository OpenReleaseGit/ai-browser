'use strict';
let s = { tabs: [], look: {}, marks: [] }, ai = {}, editing = false, picked = null, loading = false;
const url = $('#url'), addr = $('#addr'), shown = $('#shown'), nodes = new Map();
const tab = () => s.tabs.find((t) => t.id === s.active) || { url: '', title: '' };

// ---- fixed parts ----
const back = iconBtn('back', 'Back (Alt+Left)', () => send('back')), fwd = iconBtn('fwd', 'Forward (Alt+Right)', () => send('forward'));
const reload = iconBtn('reload', 'Reload (Ctrl+R)', () => send(loading ? 'stop' : 'reload')), home = iconBtn('home', 'Home', () => send('home'));
$('#left').append(back, fwd, reload, home);
$('#new').append(icon('plus'));
$('#new').onclick = () => send('tab_new');
$('#new').onauxclick = () => send('tab_new', { sealed: true });
const pop = (kind, w, more) => (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  send('pop', { kind, x: Math.round(r.right - w), y: 86, w, ...more });
};
const shieldN = h('span.n', { hidden: true }), dlN = h('span.n', { hidden: true });
const shield = iconBtn('shield', 'Protection on this page', pop('site', 320)), dl = iconBtn('down', 'Downloads (Ctrl+J)', pop('downloads', 360), { hidden: true });
const ext = iconBtn('puzzle', 'Extensions', pop('extensions', 300)), menu = iconBtn('menu', 'Menu', pop('menu', 270));
shield.append(shieldN); dl.append(dlN);
const bot = h('button.icon.bot', { title: 'Assistant (Ctrl+E)', 'aria-label': 'Assistant', onclick: () => send('panel') });
const b = bird(27);
bot.append(b);
$('#right').append(shield, dl, ext, bot, menu);
const max = h('button', { 'aria-label': 'Maximize', onclick: () => send('win', { op: 'max' }) }, icon('max'));
$('#win').append(h('button', { 'aria-label': 'Minimize', onclick: () => send('win', { op: 'min' }) }, icon('min')), max,
  h('button', { 'aria-label': 'Close', onclick: () => send('win', { op: 'close' }) }, icon('x')));
$('#site').onclick = (e) => { const r = e.currentTarget.getBoundingClientRect(); send('pop', { kind: 'site', x: Math.round(r.left), y: 86, w: 320 }); };
$('#mark').append(icon('star'));
$('#mark').onclick = () => send('mark');

// ---- tabs ----
function makeTab(t) {
  const e = h('div.tab.born', { role: 'tab', tabIndex: -1 }, h('span.pic'), h('span.cut'), h('button.snd', { hidden: true, 'aria-label': 'Mute tab' }), h('button.x', { 'aria-label': 'Close tab' }, icon('x')));
  e.addEventListener('pointerdown', (ev) => {
    if (ev.button || ev.target.closest('button')) return;
    send('tab_show', { id: t.id });
    drag(e, t.id, ev);
  });
  e.addEventListener('auxclick', (ev) => ev.button === 1 && send('tab_close', { id: t.id }));
  e.addEventListener('contextmenu', (ev) => send('pop', { kind: 'tab', id: t.id, x: ev.clientX, y: 40, w: 230 }));
  $('.x', e).onclick = () => send('tab_close', { id: t.id });
  $('.snd', e).onclick = () => send('tab_mute', { id: t.id });
  requestAnimationFrame(() => e.classList.remove('born'));
  return e;
}
function drag(e, id, start) {
  let moved = false;
  const w = e.offsetWidth, from = s.tabs.findIndex((t) => t.id === id);
  let to = from;
  e.setPointerCapture(start.pointerId);
  const move = (ev) => {
    const dx = ev.clientX - start.clientX;
    if (!moved && Math.abs(dx) < 6) return;
    moved = true;
    e.classList.add('drag');
    e.style.transform = `translateX(${dx}px)`;
    to = Math.max(0, Math.min(s.tabs.length - 1, from + Math.round(dx / w)));
    s.tabs.forEach((t, i) => {
      if (t.id === id) return;
      const by = i > from && i <= to ? -w : i < from && i >= to ? w : 0;
      nodes.get(t.id).style.transform = by ? `translateX(${by}px)` : '';
    });
  };
  const up = () => {
    e.removeEventListener('pointermove', move);
    e.classList.remove('drag');
    for (const n of nodes.values()) n.style.transform = '';
    if (moved && to !== from) send('tab_move', { id, to });
  };
  e.addEventListener('pointermove', move);
  e.addEventListener('pointerup', up, { once: true });
  e.addEventListener('pointercancel', up, { once: true });
}
function drawTabs() {
  const list = $('#tabs');
  for (const [id, n] of nodes) if (!s.tabs.some((t) => t.id === id)) { n.remove(); nodes.delete(id); }
  s.tabs.forEach((t, i) => {
    let e = nodes.get(t.id);
    if (!e) nodes.set(t.id, (e = makeTab(t)));
    if (list.children[i] !== e) list.insertBefore(e, list.children[i] || null);
    for (const k of ['sealed', 'pinned', 'asleep', 'live']) e.classList.toggle(k, !!t[k]);
    e.classList.toggle('on', t.id === s.active);
    e.setAttribute('aria-selected', t.id === s.active);
    const name = t.title || hostOf(t.url) || 'New tab';
    if (e._name !== name) { $('.cut', e).textContent = e._name = name; }
    e.title = name + (t.asleep ? '\nAsleep. Uses no memory.' : t.live ? '\nUsing your camera or microphone' : '');
    const pic = t.loading ? 'spin' : t.sealed && !t.icon ? 'mask' : t.icon || name;
    if (e._pic !== pic) {
      e._pic = pic;
      $('.pic', e).replaceChildren(t.loading ? h('div.spin') : pic === 'mask' ? icon('mask') : t.url.startsWith('kinglet:') ? tiny() : favicon(t.icon, hostOf(t.url)));
    }
    const snd = $('.snd', e), what = t.live ? 'cam' : t.muted ? 'mute' : t.playing ? 'sound' : '';
    if (snd._what !== what) { snd._what = what; snd.hidden = !what; snd.replaceChildren(...(what ? [icon(what)] : [])); }
  });
}
const tiny = () => { const x = bird(17); x.style.margin = '-1px'; return x; };

// ---- address ----
const nice = (u) => {
  const m = /^(https?):\/\/(www\.)?([^/?#]*)(.*)$/.exec(u);
  if (!m) return u.startsWith('kinglet://') ? [] : [h('b', null, u)];
  let rest = m[4] === '/' ? '' : m[4];
  try { rest = decodeURI(rest); } catch {}
  return [h('b', null, m[3]), rest];
};
function drawAddress() {
  const t = tab(), own = t.url.startsWith('kinglet://');
  if (!editing) url.value = own ? '' : t.url;
  shown.replaceChildren(...(editing ? [] : nice(t.url)));
  const page = own && /^kinglet:\/\/([a-z]+)/.exec(t.url)[1];
  url.placeholder = !editing && page && page !== 'newtab' ? '' : 'Search Google or type an address'.replace('Google', { google: 'Google', bing: 'Bing', duckduckgo: 'DuckDuckGo' }[s.look['search.engine']] || 'the web');
  if (page && page !== 'newtab' && !editing) shown.replaceChildren(h('b', null, t.title || page));
  const site = $('#site'), http = t.url.startsWith('http://');
  site.className = s.risk >= 70 ? 'bad' : s.risk >= 40 || http ? 'warn' : '';
  site.replaceChildren(icon(own || editing ? 'find' : s.risk >= 40 ? 'alert' : http ? 'open' : 'lock'), ...(s.risk >= 40 ? ['Be careful'] : http ? ['Not secure'] : []));
  shown.style.left = site.offsetWidth + 14 + 'px';
  $('#mark').hidden = own;
  $('#mark').classList.toggle('on', !!s.marked);
  $('#mark').title = s.marked ? 'Remove bookmark' : 'Bookmark this page (Ctrl+D)';
}
function edit(on) {
  editing = on; picked = null;
  addr.classList.toggle('edit', on);
  drawAddress();
  if (on) url.select();
}
url.onfocus = () => { if (!editing) edit(true); };
url.onblur = () => { edit(false); setTimeout(() => !editing && send('pop_close_if', { kind: 'suggest' }), 120); };
url.onmouseup = (e) => { if (url._fresh) { e.preventDefault(); url._fresh = false; } };
url.onmousedown = () => { url._fresh = !editing; };
url.oninput = () => {
  picked = null;
  const r = addr.getBoundingClientRect();
  send('suggest', { text: url.value, x: Math.round(r.left), y: 86, w: Math.round(r.width) });
};
url.onkeydown = (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); send('suggest_key', { by: e.key === 'ArrowDown' ? 1 : -1 }); }
  else if (e.key === 'Escape') { send('pop_close'); url.value = tab().url; url.blur(); }
  else if (e.key === 'Enter' && url.value.trim()) {
    let text = picked ? picked.url : url.value.trim();
    if (e.ctrlKey && /^[\w-]+$/.test(text)) text = `www.${text}.com`;
    if (picked && picked.kind === 'tab') { send('pop_close'); send('tab_show', { id: picked.id }); }
    else if (e.altKey) { send('pop_close'); send('open', { url: text }); }
    else send('go', { text });
    url.blur();
  }
};
on('suggest_pick', (m) => { if (!editing) return; picked = m; url.value = m.kind === 'search' ? m.title : m.url; });
on('focus_address', () => { url.focus(); url.select(); });
on('tab_search', () => { const r = addr.getBoundingClientRect(); send('pop', { kind: 'tabs', x: Math.round(r.left), y: 86, w: Math.round(Math.min(r.width, 620)) }); });

// ---- find ----
const words = $('#words'), find = $('#find');
const seek = (more) => send('find', { text: words.value, ...more });
const endFind = () => { find.hidden = true; addr.hidden = false; send('find', { text: '' }); };
find.append(iconBtn('up', 'Previous match', () => seek({ next: true, back: true })), h('button.icon', { title: 'Next match', onclick: () => seek({ next: true }), style: 'transform:rotate(180deg)' }, icon('up')), iconBtn('x', 'Close', endFind));
on('find', () => { find.hidden = false; addr.hidden = true; words.focus(); words.select(); });
words.oninput = () => seek();
words.onkeydown = (e) => { if (e.key === 'Enter') seek({ next: true, back: e.shiftKey }); if (e.key === 'Escape') endFind(); };
on('found', (m) => { $('#hits').textContent = words.value ? `${m.at} of ${m.of}` : ''; });

// ---- state ----
on('state', (m) => {
  const old = s.active;
  s = m;
  if (old !== s.active && !find.hidden) { find.hidden = true; addr.hidden = false; }
  drawTabs();
  back.disabled = !s.back; fwd.disabled = !s.forward;
  home.hidden = s.look['look.home'] !== 'true';
  bot.hidden = s.look['ai.on'] !== 'true';
  bot.classList.toggle('on', s.panel);
  shieldN.hidden = !s.blocked; shieldN.textContent = s.blocked > 99 ? '99+' : s.blocked;
  shield.classList.toggle('hot', s.risk >= 40);
  if (s.downloading) dl.hidden = false;
  dlN.hidden = !s.downloading; dlN.textContent = s.downloading;
  dl.classList.toggle('busy', !!s.downloading);
  max.replaceChildren(icon(s.maximized ? 'restore' : 'max'));
  const now = !!tab().loading;
  if (now !== loading || old !== s.active) {
    loading = now;
    reload.replaceChildren(icon(now ? 'x' : 'reload'));
    reload.title = now ? 'Stop' : 'Reload (Ctrl+R)';
    $('#load').className = now ? 'go' : 'end';
  }
  drawAddress();
  const bar = $('#marks');
  bar.hidden = !(s.look['look.bookmarks'] === 'true' && s.marks.length);
  if (!bar.hidden) bar.replaceChildren(...s.marks.slice(0, 40).map((k) => h('button', { title: k.url, onclick: () => send('go', { text: k.url }), onauxclick: () => send('open', { url: k.url, background: true }) }, favicon(k.icon, hostOf(k.url)), h('span.cut', null, k.title))));
});
on('ai', (m) => { ai = m; b.set(m.busy ? 'think' : ''); });
on('alert', () => { b.set('ask'); setTimeout(() => b.set(ai.busy ? 'think' : ''), 4000); });
on('download_started', () => { dl.hidden = false; });
on('external', (m) => send('note', { title: 'This page wants to open another app', detail: m.url }));
send('ready');
