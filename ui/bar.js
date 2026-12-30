'use strict';
let hover = 0;
let s = { tabs: [], look: {}, marks: [] }, ai = {}, editing = false, picked = null, loading = false;
const url = $('#url'), addr = $('#addr'), shown = $('#shown');
const tab = () => s.tabs.find((t) => t.id === s.active) || { url: '', title: '' };

// ---- fixed parts ----
const back = iconBtn('back', 'Back (Alt+Left)', () => send('back')), fwd = iconBtn('fwd', 'Forward (Alt+Right)', () => send('forward'));
const reload = iconBtn('reload', 'Reload (Ctrl+R)', () => send(loading ? 'stop' : 'reload')), home = iconBtn('home', 'Home', () => send('home'));
$('#left').append(back, fwd, reload, home);
$('#more').append(icon('plus'));
$('#more').onclick = () => send('tab_new');
const pop = (kind, w, more) => (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  clearTimeout(hover);
  send('pop', { kind, x: Math.round((r.left + r.right - w) / 2), w, ...more });
};
const shieldN = h('span.n', { hidden: true }), dlN = h('span.n', { hidden: true });
const shield = iconBtn('shield', 'Protection on this page', pop('site', 320)), dl = iconBtn('down', 'Downloads (Ctrl+J)', pop('downloads', 360), { hidden: true });
const ext = iconBtn('puzzle', 'Extensions', pop('extensions', 300)), menu = iconBtn('menu', 'Menu', pop('menu', 270));
shield.append(shieldN); dl.append(dlN);
const bot = h('button.icon.bot', { title: 'Assistant (Ctrl+E)', 'aria-label': 'Assistant', onclick: () => send('panel') });
const b = drop(28);
bot.append(b);
$('#right').append(shield, dl, ext, bot, menu);
const max = h('button', { 'aria-label': 'Maximize', onclick: () => send('win', { op: 'max' }) }, icon('max'));
$('#win').append(h('button', { 'aria-label': 'Minimize', onclick: () => send('win', { op: 'min' }) }, icon('min')), max,
  h('button', { 'aria-label': 'Close', onclick: () => send('win', { op: 'close' }) }, icon('x')));
$('#site').onclick = (e) => { const r = e.currentTarget.getBoundingClientRect(); send('pop', { kind: 'site', x: Math.round(r.left), w: 320 }); };
$('#mark').append(icon('star'));
$('#mark').onclick = () => send('mark');

// ---- tabs ----
// On a website the dock is one row: a chip per tab. Resting on the chips raises the shelf of pictures.
const plus = h('button.chip', { title: 'New tab (Ctrl+T)', 'aria-label': 'New tab', onclick: () => send('tab_new') }, icon('plus'));
window.cardMenu = (id, v) => send('pop', { kind: 'tab', id, x: v.clientX - 115, w: 230 });
let shelf = false;
const chips = $('#chips');
chips.onpointerenter = () => { hover = setTimeout(() => { if (!shelf && s.tabs.length) { shelf = true; send('pop', { kind: 'shelf', x: 12, w: innerWidth - 24 }); } }, 260); };
chips.onpointerleave = () => { clearTimeout(hover); if (shelf) hover = setTimeout(() => send('shelf_left'), 350); };
on('pop_closed', () => { shelf = false; });
function drawChips() {
  chips.replaceChildren(...s.tabs.map((t) => {
    const name = t.title || hostOf(t.url) || 'New tab', on = t.id === s.active;
    const e = h('button.chip' + (on ? '.on' : '') + (t.asleep ? '.asleep' : '') + (t.sealed ? '.sealed' : ''), { role: 'tab', 'aria-selected': String(on), 'aria-label': name, onclick: () => send('tab_show', { id: t.id }), onauxclick: (v) => v.button === 1 && send('tab_close', { id: t.id }), oncontextmenu: (v) => cardMenu(t.id, v) },
      t.loading ? h('div.spin') : t.live ? icon('cam') : t.muted ? icon('mute') : t.playing ? icon('sound') : t.url.startsWith('glasstide:') ? drop(18) : favicon(t.icon, hostOf(t.url)), h('span.cut', null, name));
    return e;
  }), plus);
  chips.querySelector('.on')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
}

// ---- address ----
const nice = (u) => {
  const m = /^(https?):\/\/(www\.)?([^/?#]*)(.*)$/.exec(u);
  if (!m) return u.startsWith('glasstide://') ? [] : [h('b', null, u)];
  let rest = m[4] === '/' ? '' : m[4];
  try { rest = decodeURI(rest); } catch {}
  return [h('b', null, m[3]), rest];
};
function drawAddress() {
  const t = tab(), own = t.url.startsWith('glasstide://');
  if (!editing) url.value = own ? '' : t.url;
  shown.replaceChildren(...(editing ? [] : nice(t.url)));
  const page = own && /^glasstide:\/\/([a-z]+)/.exec(t.url)[1];
  url.placeholder = !editing && page && page !== 'newtab' ? '' : 'Search Google or type an address'.replace('Google', { google: 'Google', bing: 'Bing', duckduckgo: 'DuckDuckGo' }[s.look['search.engine']] || 'the web');
  if (page && page !== 'newtab' && !editing) shown.replaceChildren(h('b', null, t.title || page));
  const site = $('#site'), http = /^http:\/\/(?!localhost|127\.)/.test(t.url);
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
url.onblur = () => setTimeout(() => {
  if (document.activeElement === url && document.hasFocus()) return;  // the list opening can take the keyboard for a moment
  edit(false);
  setTimeout(() => !editing && send('pop_close_if', { kind: 'suggest' }), 60);
}, 60);
url.onmouseup = (e) => { if (url._fresh) { e.preventDefault(); url._fresh = false; } };
url.onmousedown = () => { url._fresh = !editing; };
url.oninput = () => {
  picked = null;
  const r = addr.getBoundingClientRect();
  send('suggest', { text: url.value, x: Math.round(r.left), w: Math.round(r.width) });
};
url.onkeydown = (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); send('suggest_key', { by: e.key === 'ArrowDown' ? -1 : 1 }); }
  else if (e.key === 'Escape') { send('pop_close'); url.value = tab().url; url.blur(); send('focus_page'); }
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
// When the window hands the keyboard to the dock, Chromium focuses its first button a moment later.
let aim = null, aimed = 0;
const take = (el) => { aim = el; aimed = performance.now(); el.focus(); };
addEventListener('focusin', (e) => { if (aim && e.target !== aim && performance.now() - aimed < 400) aim.focus(); });
addEventListener('pointerdown', () => { aim = null; }, true);
addEventListener('keydown', (e) => { if (e.key === 'Tab' || e.key === 'Escape' || e.key === 'Enter') aim = null; }, true);
on('focus_address', () => { take(url); url.select(); });
on('type', (m) => { take(url); url.value = m.text; url.setSelectionRange(9, 9); url.oninput(); });
on('tab_search', () => { const r = addr.getBoundingClientRect(); send('pop', { kind: 'tabs', x: Math.round(r.left), w: Math.round(Math.min(r.width, 620)) }); });

// ---- find ----
const words = $('#words'), find = $('#find');
const seek = (more) => send('find', { text: words.value, ...more });
const endFind = () => { find.hidden = true; addr.hidden = false; send('find', { text: '' }); send('focus_page'); };
find.append(iconBtn('up', 'Previous match', () => seek({ next: true, back: true })), h('button.icon', { title: 'Next match', onclick: () => seek({ next: true }), style: 'transform:rotate(180deg)' }, icon('up')), iconBtn('x', 'Close', endFind));
on('find', () => { find.hidden = false; addr.hidden = true; take(words); words.select(); });
words.oninput = () => seek();
words.onkeydown = (e) => { if (e.key === 'Enter') seek({ next: true, back: e.shiftKey }); if (e.key === 'Escape') endFind(); };
on('found', (m) => { $('#hits').textContent = words.value ? `${m.of ? Math.max(1, m.at) : 0} of ${m.of}` : ''; });

// ---- state ----
let was = '';
on('state', (m) => {
  const old = s.active;
  s = m;
  if (old !== s.active && !find.hidden) { find.hidden = true; addr.hidden = false; }
  const tall = s.bar_h > 150;
  document.body.className = 'glass ' + (tall ? 'tall' : 'slim');
  $('#shelf').hidden = !tall;
  paint(s, 'bottom left', !tall);
  if (tall) drawCards(s.tabs, s.active); else drawChips();
  back.disabled = !s.back; fwd.disabled = !s.forward;
  home.hidden = s.look['look.home'] !== 'true';
  bot.hidden = s.look['ai.on'] !== 'true';
  bot.classList.toggle('on', s.panel);
  menu.classList.toggle('fresh', !!s.update); menu.title = s.update ? 'Menu (an update is ready)' : 'Menu';
  shieldN.hidden = !s.blocked; shieldN.textContent = s.blocked > 99 ? '99+' : s.blocked;
  shield.classList.toggle('hot', s.risk >= 40);
  if (s.downloading) dl.hidden = false;
  dlN.hidden = !s.downloading; dlN.textContent = s.downloading;
  dl.classList.toggle('busy', !!s.downloading);
  max.replaceChildren(icon(s.maximized ? 'restore' : 'max'));
  // The keyboard can reach a new tab before its state does; do not leave the old address in the box.
  if (old !== s.active && editing && url.value === was) { url.value = tab().url.startsWith('glasstide://') ? '' : tab().url; url.select(); }
  was = tab().url;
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
// The engine's picture of a page arrives full size. Keep a small one.
on('shot', async (m) => {
  const img = new Image();
  img.src = 'data:image/jpeg;base64,' + m.data;
  try { await img.decode(); } catch { return; }
  const c = h('canvas', { width: 400, height: 226 }), x = c.getContext('2d'), k = Math.max(400 / img.width, 226 / img.height);
  x.imageSmoothingQuality = 'high';
  x.drawImage(img, (400 - img.width * k) / 2, 0, img.width * k, img.height * k);
  const data = c.toDataURL('image/webp', 0.72);
  pictures.set(m.id, data); picture(m.id);
  send('thumb', { id: m.id, data });
});
send('ready');
