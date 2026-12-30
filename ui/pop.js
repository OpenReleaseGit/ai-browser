'use strict';
let s = { tabs: [] }, at = -1, rows = [], timer = 0, kind = '';
const box = $('#in');
const close = () => send('pop_close');
const act = (t, more) => () => { close(); send(t, more); };
const go = (page) => act('open', { url: `glasstide://${page}/` });
const row = (pic, words, f, extra) => h('button.r', { onclick: f }, typeof pic === 'string' ? icon(pic) : pic, h('span.grow.cut', null, words), extra && (typeof extra === 'string' ? h('kbd', null, extra) : extra));
const sep = () => h('div.sep');
const flip = (on, f) => { const e = h('button.sw', { role: 'switch', 'aria-checked': String(on), onclick: () => { on = !on; e.setAttribute('aria-checked', on); f(on); } }); return e; };
function show(cls, ...kids) {
  document.documentElement.className = document.documentElement.className.replace(/danger|warning/g, '').trim();
  if (cls === 'danger' || cls === 'warning') document.documentElement.classList.add(cls);
  box.className = 'lens ' + cls; box.replaceChildren(...kids);
  fit();
}
let tall = 0;
const fit = () => requestAnimationFrame(() => { tall = Math.min(Math.ceil(box.getBoundingClientRect().height) + 12, 700); if (kind) send('pop_size', { h: String(tall) }); });

const DRAW = {
  suggest(m) {
    rows = m.rows; if (at >= rows.length) at = 0;
    if (at < 0) at = 0;
    show('s', ...rows.map((r, i) => {
      const e = h('button.r' + (i === at ? '.at' : ''), { onmousedown: (ev) => ev.preventDefault(), onclick: () => { close(); if (r.kind === 'tab') send('tab_show', { id: r.id }); else send('go', { text: r.url }); } },
        r.kind === 'search' ? icon('find') : r.kind === 'history' ? icon('clock') : r.kind === 'mark' ? icon('star') : r.icon ? favicon(r.icon, r.title) : icon('eye'),
        h('span.cut.a', null, r.title || r.url), r.kind !== 'search' && r.title !== r.url && h('span.soft.cut', null, r.url.replace(/^https?:\/\/(www\.)?/, '')), h('span.grow'), r.kind === 'tab' && h('span.tag', null, 'Switch to tab'));
      return e;
    }));
  },
  menu() {
    const z = s.zoom || 0, pct = Math.round(Math.pow(1.2, z * 0.5) * 100);
    show('', ...(s.update ? [row('reload', s.update === 'ready' ? `Restart to update to ${s.update_to}` : `Get version ${s.update_to}`, act(s.update === 'ready' ? 'update_apply' : 'update_get')), sep()] : []), row('plus', 'New tab', act('tab_new'), 'Ctrl+T'), row('mask', 'New sealed tab', act('tab_new', { sealed: true }), 'Ctrl+Shift+N'), row('reload', 'Reopen closed tab', act('tab_reopen'), 'Ctrl+Shift+T'), sep(),
      h('div.zoom', null, h('span.grow', null, 'Zoom'), iconBtn('min', 'Smaller', () => send('zoom', { by: -1 })), h('b', null, pct + '%'), iconBtn('plus', 'Larger', () => send('zoom', { by: 1 })), iconBtn('max', 'Full screen', act('win', { op: 'full' }))),
      row('find', 'Find in page', act('key', { key: 'C+F' }), 'Ctrl+F'), row('print', 'Print', act('key', { key: 'C+P' }), 'Ctrl+P'), sep(),
      row('clock', 'History', go('history'), 'Ctrl+H'), row('down', 'Downloads', go('downloads'), 'Ctrl+J'), row('star', 'Bookmarks', go('bookmarks'), 'Ctrl+Shift+O'), row('puzzle', 'Extensions', go('extensions')), row('shield', 'Threat monitor', go('shield')), sep(),
      row('gear', 'Settings', go('settings'), 'Ctrl+,'), row('code', 'Developer tools', act('key', { key: 'F12' }), 'F12'), row('power', 'Quit', act('win', { op: 'close' })));
  },
  tab(m) {
    const t = s.tabs.find((x) => x.id === m.id);
    if (!t) return close();
    show('', row('reload', 'Reload', act('reload', { id: t.id })), row('plus', 'Duplicate', act('tab_copy', { id: t.id })), row('pin', t.pinned ? 'Unpin' : 'Pin', act('tab_pin', { id: t.id })), row(t.muted ? 'sound' : 'mute', t.muted ? 'Unmute' : 'Mute', act('tab_mute', { id: t.id })), sep(),
      row('x', 'Close', act('tab_close', { id: t.id }), 'Ctrl+W'), row('x', 'Close the others', act('tab_others', { id: t.id })), row('reload', 'Reopen closed tab', act('tab_reopen')));
  },
  shelf() { if (!$('#cards')) show('shelf', h('div', { id: 'cards', role: 'tablist' })); drawCards(s.tabs, s.active); },
  tabs() {
    const q = h('input', { placeholder: 'Find an open tab', style: 'width:100%;height:36px;border:0;background:none;padding:0 10px;font-size:14px', 'aria-label': 'Find an open tab' }), list = h('div.s');
    let hits = [], n = 0;
    const draw = () => {
      const w = q.value.toLowerCase();
      hits = s.tabs.filter((t) => (t.title + ' ' + t.url).toLowerCase().includes(w)).slice(0, 12);
      n = Math.min(n, Math.max(0, hits.length - 1));
      list.replaceChildren(...hits.map((t, i) => h('button.r' + (i === n ? '.at' : ''), { onclick: act('tab_show', { id: t.id }) }, favicon(t.icon, hostOf(t.url)), h('span.cut.a', null, t.title || t.url), h('span.soft.cut', null, hostOf(t.url)))));
      fit();
    };
    q.oninput = () => { n = 0; draw(); };
    q.onkeydown = (e) => { if (e.key === 'ArrowDown') { n = Math.min(n + 1, hits.length - 1); draw(); } else if (e.key === 'ArrowUp') { n = Math.max(0, n - 1); draw(); } else if (e.key === 'Enter' && hits[n]) act('tab_show', { id: hits[n].id })(); };
    show('', q, sep(), list); draw(); setTimeout(() => q.focus(), 30);
  },
  site(m) {
    if (!m.host) return show('', h('div.p', null, h('h3', null, 'A Glasstide page'), h('p', null, 'It is part of the browser and never leaves this computer.')));
    const bad = m.risk.score >= 70, warn = m.risk.score >= 40, fact = (pic, words, cls) => h('div' + (cls ? '.' + cls : ''), null, icon(pic), h('span', null, words));
    show('', h('div.p', null, h('h3', null, m.host), h('div.facts', null,
      m.secure ? fact('lock', 'The connection is encrypted') : fact('open', 'Not encrypted. Others on the network can read this page', 'warn'),
      warn ? m.risk.reasons.map((r) => fact('alert', r, bad ? 'bad' : 'warn')) : fact('check', 'The address has no signs of a fake site'),
      m.google ? fact('shield', 'A Google site, so nothing is filtered') : fact('shield', m.trusted ? 'Blocking is off here' : `${m.blocked} ads and trackers stopped here`, m.trusted ? 'warn' : '')),
      !m.google && h('div.r', { style: 'padding:4px 0;margin-top:8px' }, h('span.grow', null, 'Block ads and trackers here'), flip(!m.trusted, (on) => { send('trust', { site: m.site, on: !on }); close(); }))),
      sep(), row('eye', 'Open the threat monitor', go('shield')), row('bolt', 'Ask the assistant about this site', () => send('ask_site')));
  },
  permission(m) {
    const say = (ok) => () => send('permission', { id: m.id, ok });
    show('', h('div.p', null, h('h3', null, `${m.site} wants to ${m.what}`), h('p', null, 'Say yes only if you expected this.'), h('div.acts', null, h('button.btn.main', { onclick: say(true) }, 'Allow'), h('button.btn', { onclick: say(false) }, 'Block'))));
  },
  alert(m) {
    const b = drop(46), a = m.alert;
    b.set('ask');
    show(a.level, h('div.al', null, b, h('div.grow', null, h('h3', null, a.title), h('p', null, a.detail)), iconBtn('x', 'Dismiss', () => { send('hush'); close(); })));
    timer = setTimeout(close, a.level === 'danger' ? 14000 : 8000);
  },
  terms(m) {
    const b = drop(46), yes = (mark) => () => send('terms_read', { mark });
    b.set('ask');
    show('', h('div.al', null, b, h('div.grow', null, h('h3', null, m.link ? 'Before you agree, want me to read it?' : 'Want me to read this for you?'),
      h('p', null, m.link ? `This page asks you to accept the ${m.name} of ${m.site}. ` : `This is the ${m.name} of ${m.site}. `, 'I can point out anything worrying, in plain words.'),
      h('div.acts', null, h('button.btn.main', { onclick: yes(true) }, 'Look it over'), h('button.btn', { onclick: yes(false) }, 'Just summarize')),
      h('button.quiet', { onclick: () => send('terms_never') }, 'Never on this site')), iconBtn('x', 'Not now', close)));
    timer = setTimeout(close, 30000);
  },
  downloads(m) {
    const live = m.files.slice(0, 6);
    show('', ...(live.length ? live.map((f) => {
      const run = f.state === 'active' || f.state === 'paused';
      const words = f.state === 'held' ? 'Held back: ' + f.why.join(' ') : f.state === 'done' ? size(f.size) : run ? `${size(f.got)}${f.size > 0 ? ' of ' + size(f.size) : ''}${f.speed ? ', ' + size(f.speed) + '/s' : ''}` : { failed: 'Failed', canceled: 'Canceled' }[f.state];
      return h('div.f', { title: f.name, ondblclick: () => send('download', { op: 'open', id: f.id }) }, icon(f.state === 'held' ? 'alert' : 'doc'), h('div.grow', null, h('div.cut', null, f.name), h('div.soft.cut', { style: f.state === 'held' ? 'color:var(--bad)' : '' }, words), run && f.size > 0 && h('div.bar', null, h('i', { style: `width:${100 * f.got / f.size}%` }))),
        run ? iconBtn('x', 'Cancel', () => send('download', { op: 'cancel', id: f.id })) : f.state === 'done' ? iconBtn('folder', 'Show in folder', () => send('download', { op: 'reveal', id: f.id })) : null);
    }) : [h('div.p', null, h('p', null, 'Nothing downloaded yet.'))]), sep(), row('down', 'All downloads', go('downloads')));
  },
  extensions(m) {
    show('', ...(m.list.length ? m.list.map((x) => row('puzzle', x.name, x.popup ? act('extension_open', { ext: x.id, page: x.popup }) : go('extensions'), h('span.pow.' + x.power, null, { low: 'Sees little', medium: 'Sees some', high: 'Sees a lot' }[x.power]))) : [h('div.p', null, h('p', null, 'No extensions installed.'))]), sep(), row('puzzle', 'Manage extensions', go('extensions')));
  },
};
on('state', (m) => { s = m; if (kind === 'menu') DRAW.menu(); if (kind === 'shelf') DRAW.shelf(); });
let away = 0;
document.documentElement.addEventListener('pointerenter', () => { clearTimeout(away); if (kind === 'shelf') send('shelf_in'); });
document.documentElement.addEventListener('pointerleave', () => { if (kind === 'shelf') away = setTimeout(() => send('shelf_out'), 280); });
window.picked = () => send('shelf_out');
on('pop', (m) => { clearTimeout(timer); if (kind === 'shelf' && m.kind !== 'shelf') cards.clear(); if (m.kind !== kind) at = -1; kind = m.kind; DRAW[kind]?.(m); });
on('downloads', (m) => { if (kind === 'downloads') DRAW.downloads(m); });
on('pop_closed', () => { kind = ''; at = -1; clearTimeout(timer); cards.clear(); box.replaceChildren(); });
on('suggest_key', (m) => {
  if (kind !== 'suggest' || !rows.length) return;
  at = (at + +m.by + rows.length) % rows.length;
  [...box.children].forEach((e, i) => e.classList.toggle('at', i === at));
  const r = rows[at];
  send('suggest_pick', { kind: r.kind, id: r.id || 0, url: r.url, title: r.title });
});
addEventListener('blur', () => send('pop_blur'));
addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
send('ready');
