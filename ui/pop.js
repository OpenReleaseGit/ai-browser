'use strict';
let s = { tabs: [] }, at = 0, timer = 0, kind = '';
const box = $('#in');
const cash = (n, cur) => { try { return new Intl.NumberFormat([], cur ? { style: 'currency', currency: cur } : { minimumFractionDigits: 2 }).format(n / 100); } catch { return `${(n / 100).toFixed(2)} ${cur}`; } };
const groupOf = (id) => (s.groups || []).find((g) => g.id === id);
const close = () => send('pop_close');
const act = (t, more) => () => { close(); send(t, more); };
const go = (page) => act('open', { url: `glasstide://${page}/` });
const row = (pic, words, f, extra) => h('button.r', { onclick: f }, typeof pic === 'string' ? icon(pic) : pic, h('span.grow.cut', null, words), extra && (typeof extra === 'string' ? h('kbd', null, extra) : extra));
const sep = () => h('div.sep');
const flip = (on, f) => { const e = h('button.sw', { role: 'switch', 'aria-checked': String(on), onclick: () => { on = !on; e.setAttribute('aria-checked', on); f(on); } }); return e; };
function show(cls, ...kids) {
    box.className = 'sheet ' + cls; box.replaceChildren(...kids.filter(Boolean));
  fit();
}
let tall = 0;
const fit = () => requestAnimationFrame(() => { tall = Math.min(Math.ceil(box.getBoundingClientRect().height) + 24, 900); if (kind) send('pop_size', { h: String(tall) }); });

const DRAW = {
  command(m) {
    first = m.url && !url.value && !typing ? m.address : '';
    if (first) { url.value = first; url.select(); }
    recent = m.recent || [];
    unhold(); url.focus();
    document.body.classList.toggle('slim', !!m.slim);
    if (url.value && !first) url.dispatchEvent(new Event('input')); else bar.draw();
  },
  find() {
    const w = h('input', { placeholder: 'Find in page', spellcheck: false, 'aria-label': 'Find in page', value: sought }), seek = (more) => { sought = w.value; send('find', { text: w.value, ...more }); };
    w.oninput = () => seek();
    w.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); seek({ next: true, back: e.shiftKey }); } };
    show('find', w, h('span', { id: 'hits' }), iconBtn('up', 'Previous match', () => seek({ next: true, back: true })), h('button.icon', { title: 'Next match', onclick: () => seek({ next: true }), style: 'transform:rotate(180deg)' }, icon('up')), iconBtn('x', 'Close (Esc)', close));
    w.focus(); w.select(); if (sought) seek();
  },
  peek(m) {
    const t = s.tabs.find((x) => x.id === m.id);
    if (!t) return close();
    const pic = pictures.get(t.id);
    show('peek', h('div.shot', { style: pic ? `background-image:url(${pic})` : '' }, !pic && (t.url.startsWith('glasstide:') ? orb(44, true) : favicon(t.icon, hostOf(t.url)))), h('b', null, t.title || hostOf(t.url)), h('div.soft.cut', null, t.asleep ? 'Asleep, using no memory' : t.masked ? 'Masked tab' : t.sealed ? 'Sealed tab' : hostOf(t.url)));
  },
  grid() { gridQ = ''; drawAll(true); },
  menu() {
    const z = s.zoom || 0, pct = Math.round(Math.pow(1.2, z * 0.5) * 100);
    show('', ...(s.update ? [row('reload', s.update === 'ready' ? `Restart to update to ${s.update_to}` : `Get version ${s.update_to}`, act(s.update === 'ready' ? 'update_apply' : 'update_get')), sep()] : []), row('plus', 'New tab', act('tab_new'), 'Ctrl+T'), row('mask', 'New sealed tab', act('tab_new', { sealed: true }), 'Ctrl+Shift+N'), row('veil', 'New masked tab', act('mask_new'), 'Ctrl+Shift+K'), row('reload', 'Reopen closed tab', act('tab_reopen'), 'Ctrl+Shift+T'), sep(),
      h('div.zoom', null, h('span.grow', null, 'Zoom'), iconBtn('min', 'Smaller', () => send('zoom', { by: -1 })), h('b', null, pct + '%'), iconBtn('plus', 'Larger', () => send('zoom', { by: 1 })), iconBtn('max', 'Full screen', act('win', { op: 'full' }))),
      row('grid', 'All tabs', act('grid'), 'Ctrl+Shift+A'), row('find', 'Find in page', act('key', { key: 'C+F' }), 'Ctrl+F'), row('key', 'Fill in this page', act('you_fill'), 'Ctrl+Shift+F'), row('print', 'Print', act('key', { key: 'C+P' }), 'Ctrl+P'), sep(),
      row('clock', 'History', go('history'), 'Ctrl+H'), row('down', 'Downloads', go('downloads'), 'Ctrl+J'), row('star', 'Bookmarks', go('bookmarks'), 'Ctrl+Shift+O'), row('bag', 'Shopping list', go('shopping'), s.shop_news ? h('span.pow', null, s.shop_news + ' new') : null), row('apps', 'Google apps', act('pop', { kind: 'apps', x: 99999, w: 372 })), row('puzzle', 'Extensions', go('extensions')), row('shield', 'Threat monitor', go('shield')), row('lock', 'Passwords', act('key_page')), row('key', 'Your details', act('you_page')), sep(),
      row('people', 'Accounts', act('key', { key: 'CS+M' }), 'Ctrl+Shift+M'), row('gear', 'Settings', go('settings'), 'Ctrl+,'), row('code', 'Developer tools', act('key', { key: 'F12' }), 'F12'), row('power', 'Quit', act('win', { op: 'close' })));
  },
  tab(m) {
    const t = s.tabs.find((x) => x.id === m.id), ids = String(m.ids || m.id), all = ids.split(',').map((i) => s.tabs.find((x) => x.id === +i)).filter(Boolean), many = all.length > 1;
    if (!t) return close();
    const web = /^https?:/.test(t.url), them = { ids }, group = groupOf(t.group), at = s.tabs.indexOf(t), last = Math.max(...all.map((x) => s.tabs.indexOf(x)));
    const others = s.tabs.filter((x) => !x.pinned && !all.includes(x)), right = s.tabs.slice(last + 1).filter((x) => !x.pinned && !all.includes(x));
    const rest = all.filter((x) => x.restful), silent = all.every((x) => x.muted), pinned = all.every((x) => x.pinned), into = (s.groups || []).filter((g) => all.some((x) => x.group !== g.id));
    const what = (one) => (many ? `${one} ${all.length} tabs` : one);
    show('', ...[
      !many && row('plus', 'New tab beside this one', act('tab_beside', { id: t.id })),
      !many && row('reload', 'Reload', act('reload', { id: t.id })),
      !many && web && row('doc', 'Copy address', () => { copy(t.url); close(); }),
      !many && row('copy', 'Duplicate', act('tab_copy', { id: t.id })),
      !many && (t.masked ? row('veil', 'Reload as someone new', act('mask_fresh', { id: t.id })) : web && row('veil', 'Open in a masked tab', act('mask_this', { id: t.id }))),
      row('pin', what(pinned ? 'Unpin' : 'Pin'), act('tab_pin', them)), row(silent ? 'sound' : 'mute', what(silent ? 'Unmute' : 'Mute'), act('tab_mute', them)),
      rest.length > 0 && row('moon', rest.length > 1 ? `Put ${rest.length} tabs to sleep` : 'Put to sleep', act('tab_sleep', them)), sep(),
      row('shelf', what('New group with') + (many ? '' : ' this tab'), act('tab_group', them)), ...into.map((g) => row(h('i.spot.c-' + g.color), `Move to ${g.name || 'the unnamed group'}`, act('tab_group', { ...them, group: g.id }))),
      all.some((x) => x.group) && row('enter', !many && group?.name ? `Take out of ${group.name}` : 'Take out of the group', act('tab_group', { ...them, group: 0 })), sep(),
      row('x', what('Close'), act('tab_close', them), 'Ctrl+W'), right.length > 0 && row('x', `Close ${right.length} to the right`, act('tab_right', them)), others.length > right.length && row('x', `Close the other ${others.length}`, act('tab_others', them)),
      m.twins > 0 && row('x', m.twins === 1 ? 'Close 1 duplicate' : `Close ${m.twins} duplicates`, act('tab_twins')), m.shut > 0 && row('reload', 'Reopen closed tab', act('tab_reopen'), 'Ctrl+Shift+T')].filter(Boolean));
  },
  group(m) {
    const g = groupOf(m.id);
    if (!g) return close();
    const n = s.tabs.filter((t) => t.group === g.id).length;
    const name = h('input.field', { value: g.name, placeholder: 'Name this group', maxLength: 40, spellcheck: false, 'aria-label': 'Group name', oninput: () => send('group_set', { id: g.id, name: name.value }), onkeydown: (e) => { if (e.key === 'Enter') close(); } });
    show('', h('div.p', null, name, dots(g.color, (color) => send('group_set', { id: g.id, color }))), sep(),
      row('plus', 'New tab in this group', act('group_new', { id: g.id })), row(g.folded ? 'grid' : 'min', g.folded ? 'Open the group' : 'Fold the group', act('group_fold', { id: g.id })), row('enter', 'Ungroup', act('group_free', { id: g.id })), row('x', n === 1 ? 'Close its tab' : `Close all ${n} tabs`, act('group_close', { id: g.id })));
    name.focus(); name.select();
  },
  site(m) {
    if (!m.host) return show('', h('div.p', null, h('h3', null, 'A Lume page'), h('p', null, 'It is part of the browser and never leaves this computer.')));
    const bad = m.risk.score >= 70, warn = m.risk.score >= 40, fact = (pic, words, cls) => h('div' + (cls ? '.' + cls : ''), null, icon(pic), h('span', null, words));
    show('', h('div.p', null, h('h3', null, m.host), h('div.facts', null,
      m.secure ? fact('lock', 'The connection is encrypted') : fact('open', 'Not encrypted. Others on the network can read this page', 'warn'),
      warn ? m.risk.reasons.map((r) => fact('alert', r, bad ? 'bad' : 'warn')) : fact('check', 'The address has no signs of a fake site'),
      m.masked && fact('veil', 'Masked: separate cookies, a disguised machine and address'),
      m.google ? fact('shield', 'A Google site, so nothing is filtered') : fact('shield', m.trusted ? 'Blocking is off here' : `${m.blocked} ads and trackers stopped here`, m.trusted ? 'warn' : ''),
      m.stops > 0 && fact('check', m.stops === 1 ? 'One pop-up, detour or fake button stopped' : `${m.stops} pop-ups, detours and fake buttons stopped`)),
      !m.google && h('div.r', { style: 'padding:4px 0;margin-top:8px' }, h('span.grow', null, 'Block ads and trackers here'), flip(!m.trusted, (on) => { send('trust', { site: m.site, on: !on }); close(); }))),
      !m.google && h('div.r', { style: 'padding:4px 12px' }, h('span.grow', null, 'Stop pop-ups and detours here'), flip(!m.windows, (on) => { send('windows', { site: m.site, on: !on }); close(); })),
      h('div.r', { style: 'padding:4px 12px' }, h('span.grow', null, 'Always wear a mask here'), flip(m.listed, (on) => { send('mask_site', { site: m.site, on }); close(); })),
      sep(), ...(m.masked ? [row('reload', 'Reload as someone new', act('mask_fresh', { id: s.active })), row('eye', 'See what sites see', act('go', { text: 'glasstide://mask/' }))] : []), row('net', 'See what this page talks to', act('open', { url: `glasstide://network/?tab=${s.active}` })), row('eye', 'Open the threat monitor', go('shield')), row('bolt', 'Ask the assistant about this site', () => send('ask_site')));
  },
  permission(m) {
    const say = (ok) => () => send('permission', { id: m.id, ok });
    show('', h('div.p', null, h('h3', null, `${m.site} wants to ${m.what}`), h('p', null, 'Say yes only if you expected this.'), h('div.acts', null, h('button.btn.main', { onclick: say(true) }, 'Allow'), h('button.btn', { onclick: say(false) }, 'Block'))));
  },
  alert(m) {
    const b = orb(44), a = m.alert;
    b.set('ask');
    show(a.level, h('div.al', null, b, h('div.grow', null, h('h3', null, a.title), h('p', null, a.detail)), iconBtn('x', 'Dismiss', () => { send('hush'); close(); })));
    timer = setTimeout(close, a.level === 'danger' ? 14000 : 8000);
  },
  // Something a click was not meant for. Says so without taking the keyboard, and goes away by itself.
  stopped(m) {
    const head = m.what === 'fake' ? 'That button is an ad' : m.what === 'detour' ? 'I kept you on this page' : 'I stopped a pop-up';
    const where = m.host ? h('b', null, m.host) : 'an empty window';
    const words = m.what === 'fake' ? ['It looks like a download, but it leads to ', where, '.'] : m.what === 'detour' ? ['It tried to send you to ', where, '.'] : ['It wanted to open ', where, '.'];
    const web = /^https?:/.test(m.url);
    show('', h('div.al', null, icon('shield'), h('div.grow', null, h('h3', null, head), h('p', { style: 'overflow-wrap:anywhere' }, ...words),
      h('div.acts', null, web && h('button.btn', { onclick: () => send('open_anyway', { url: m.url, id: m.tab }) }, 'Open anyway'), m.site && h('button.btn', { onclick: () => { close(); send('windows', { site: m.site, on: true }); } }, 'Always allow here'))), iconBtn('x', 'Dismiss', close)));
    timer = setTimeout(close, 9000);
  },
  shop(m) {
    const list = row('bag', 'Open the shopping list', go('shopping'));
    if (!m.web) return show('', h('div.p', null, h('h3', null, 'Shopping'), h('p', null, m.sealed ? 'Sealed tabs leave no trace, so nothing here can go on the list.' : 'Open a product page to put it on your list or watch its stock.')), sep(), list);
    if (!m.page && !m.offer) return show('', h('div.p', null, h('h3', null, 'Reading the page')), sep(), list);
    const o = m.offer, p = m.page || { name: o.title, price: o.price, currency: o.currency, stock: o.stock, left: o.left, image: '' };
    const money = p.price >= 0 ? cash(p.price, p.currency) : 'I could not find a price here';
    const under = h('input', { value: m.target >= 0 ? (m.target / 100).toFixed(2) : '', placeholder: 'any drop', inputMode: 'decimal', 'aria-label': 'Tell me at or under this price', onchange: (e) => send('shop_set', { id: m.item, key: 'target', value: e.target.value }), onkeydown: (e) => e.key === 'Enter' && e.target.blur() });
    show('shop', ...[h('div.p', null, h('div.what', null, p.image && h('img', { src: p.image, alt: '', onerror: (e) => e.target.remove(), onload: fit }), h('div.grow', null, h('h3', null, p.name), h('p', null, money, p.stock && h('span.pow.' + { in: 'low', low: 'medium', soon: 'medium', out: 'high' }[p.stock], { style: 'margin-left:8px' }, p.left > 0 ? `${p.left} left` : { in: 'In stock', low: 'Almost gone', soon: 'Not out yet', out: 'Sold out' }[p.stock])))),
      o ? null : h('div.acts', null, h('button.btn.main', { onclick: () => send('shop_save') }, 'Add to my list'))),
      h('div.r', null, icon('eye'), h('span.grow', null, 'Tell me when stock or price changes'), flip(!!(o && o.watch), (on) => send('shop_watch', { on }))),
      o && o.watch && h('div.r', null, icon('down'), h('span.grow', null, 'Only when the price is at or under'), under),
      row('drag', o && o.spot ? `Watching "${o.seen || 'the place you picked'}"` : 'Point at the stock level on the page', () => send('shop_pick')),
      m.ai && row(orb(18, true), 'Find it cheaper', () => send('shop_find_page')), sep(), list].filter(Boolean));
  },
  deal(m) {
    const n = m.news, b = orb(44);
    b.set(n.kind === 'stock' || n.kind === 'price' ? 'hello' : 'ask');
    show('', h('div.al', null, b, h('div.grow', null, h('h3', null, n.title), h('p', null, n.detail), n.url && h('div.acts', null, h('button.btn.main', { onclick: () => { close(); send('open', { url: n.url }); } }, 'Open the page'))), iconBtn('x', 'Dismiss', () => { send('hush'); close(); })));
    timer = setTimeout(close, n.url ? 14000 : 7000);
  },
  terms(m) {
    const b = orb(44), yes = (mark) => () => send('terms_read', { mark });
    b.set('ask');
    show('', h('div.al', null, b, h('div.grow', null, h('h3', null, m.link ? 'Before you agree, want me to read it?' : 'Want me to read this for you?'),
      h('p', null, m.link ? `This page asks you to accept the ${m.name} of ${m.site}. ` : `This is the ${m.name} of ${m.site}. `, 'I can point out anything worrying, in plain words.'),
      h('div.acts', null, h('button.btn.main', { onclick: yes(true) }, 'Look it over'), h('button.btn', { onclick: yes(false) }, 'Just summarize')),
      h('button.quiet', { onclick: () => send('terms_never') }, 'Never on this site')), iconBtn('x', 'Not now', close)));
    timer = setTimeout(close, 30000);
  },
  // Everything about the person's own details: offers, results and what was learned.
  you(m) {
    const list = (a) => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1), few = (a) => list(a.length > 7 ? [...a.slice(0, 6), `${a.length - 6} more`] : a);
    const pic = (name) => h('div.badge', null, icon(name)), lines = (icn, title, words, ...more) => show('', h('div.al', null, pic(icn), h('div.grow', null, h('h3', null, title), words && h('p', null, words), ...more), iconBtn('x', 'Dismiss', m.card === 'learned' ? () => send(m.ask || !n ? 'you_undo' : 'you_keep') : close)));
    const n = (m.names || []).length, say = (t, more) => () => send(t, more), acts = (...b) => h('div.acts', null, ...b), main = (w, t) => h('button.btn.main', { onclick: say(t) }, w), btn = (w, t) => h('button.btn', { onclick: say(t) }, w);
    let stay = 15000;
    if (m.card === 'offer') { lines('key', 'Want me to fill this in?', `${few(m.names)}.${m.locked && m.hello ? ' Windows will ask that it is you.' : ''}`, acts(main(m.locked ? 'Unlock and fill in' : 'Fill it in', 'you_go'), btn('Not now', 'pop_close'))); stay = 20000; }
    else if (m.card === 'pdf') { lines('doc', 'Is this a form?', 'I can open it so that you can type into it, and fill in what I know about you.', acts(main('Fill it in', 'you_pdf'), btn('Not now', 'pop_close'))); stay = 20000; }
    else if (m.card === 'filled') {
      lines('check', m.count ? `Filled in ${m.count} ${m.count === 1 ? 'field' : 'fields'}` : 'The rest is private', 'Look it over before you send it.', ...(m.left.length && !m.plain ? [h('p', null, `I also have your ${few(m.left).toLowerCase()}, and left ${m.left.length === 1 ? 'it' : 'them'} out.`), acts(btn('Fill in the private ones too', 'you_secrets'))] : []));
      stay = m.left.length ? 20000 : 6000;
    } else if (m.card === 'first') { lines('key', 'Want me to remember this for next time?', `${few(m.names)}. I keep it encrypted on this PC${m.hello ? ', opened with Windows Hello' : ''}, and fill in the next form for you.`, acts(main('Remember it', 'you_make'), btn('Not now', 'you_later')), h('button.quiet', { onclick: say('you_no') }, 'Never')); stay = 30000; }
    else if (m.card === 'learned') {
      const s = m.secrets.length;
      lines('key', n ? (m.ask ? 'Remember this?' : 'I will remember this') : 'Keep this too?', n ? `${few(m.names)}.` : `${few(m.secrets)}. This is private, so I only keep it if you say so.`, n > 0 && s > 0 && h('p', null, `${few(m.secrets)} ${s === 1 ? 'is' : 'are'} private, so I left ${s === 1 ? 'it' : 'them'} out.`),
        acts(...(n ? (m.ask ? [main('Remember', 'you_keep'), btn('No', 'you_undo')] : [btn('Undo', 'you_undo')]) : []), s > 0 && btn(n ? 'Keep the private ones too' : 'Keep it', 'you_keep_secret'), !n && btn('No', 'you_undo')));
      stay = m.ask || s ? 20000 : 11000;
    } else lines('key', m.text, '');
    timer = setTimeout(close, stay);
  },
  // Passwords: the card names the site and the person, never a password. The one exception is a new one it made up.
  keys(m) {
    const say = (t, more) => () => send(t, more), site = m.host.replace(/^www\./, '');
    const lines = (icn, title, words, ...more) => show('', h('div.al', null, h('div.badge', null, icon(icn)), h('div.grow', null, h('h3', null, title), words && h('p', null, ...[words].flat()), ...more), iconBtn('x', 'Dismiss', m.card === 'save' || m.card === 'make' ? say('key_no') : close)));
    const acts = (...b) => h('div.acts', null, ...b), main = (w, t) => h('button.btn.main', { onclick: say(t) }, w), btn = (w, t) => h('button.btn', { onclick: say(t) }, w);
    const who = () => h('div.logins', null, ...m.people.map((p) => h('button.r', { onclick: say('key_use', { id: p.id }) }, icon('people'), h('span.grow.cut', null, p.user || 'No name', p.host !== m.host && h('span.faint', null, '  ' + p.host)))));
    let stay = 20000;
    if (m.card === 'offer') {
      if (m.locked) lines('key', `Sign in to ${site}?`, m.hello ? 'I have your password. Windows will ask that it is you.' : 'I have your password for this site.', acts(main('Unlock and fill in', 'key_go'), btn('Not now', 'pop_close')));
      else lines('key', `Sign in to ${site} as`, '', who());
    } else if (m.card === 'pick') lines('key', 'Which one?', '', who());
    else if (m.card === 'make') { lines('key', 'Use a strong password?', 'I made this one up. It is saved the moment you use it.', h('div.fresh', null, m.fresh), acts(main('Use it', 'key_make'), btn('No thanks', 'key_no'))); stay = 40000; }
    else if (m.card === 'save') {
      lines('key', m.update ? `Update the password for ${site}?` : `Save this password for ${site}?`, [m.user && h('b', null, m.user), m.user && '. ', m.first ? `I keep it encrypted on this PC${m.hello ? ', opened with Windows Hello' : ''}, and type it for you next time.` : m.update ? 'It replaces the one I have.' : 'I will type it for you next time.'].filter(Boolean),
        acts(main(m.update ? 'Update' : 'Save', 'key_save'), btn('Not now', 'key_no')), !m.update && h('button.quiet', { onclick: say('key_never') }, 'Never on this site'));
      stay = 45000;
    } else { lines('key', m.text, ''); stay = 7000; }
    timer = setTimeout(m.card === 'save' || m.card === 'make' ? say('key_no') : close, stay);
  },
  // The video on the page, as a file. One press starts it, and the list of downloads takes this card's place.
  media(m) {
    const pick = (as, words, title) => h('button.btn', { title, onclick: () => send('media_get', { as }) }, words), mb = m.video_mb || m.audio_mb;
    show('media', h('div.p', null, h('h3', null, m.title || 'This video'),
      h('h4', null, icon('play'), 'Video'), h('div.picks', null, pick('best', 'Best', 'The highest quality there is'), pick('1080', '1080p', 'Up to 1080p'), pick('720', '720p', 'Up to 720p'), pick('480', '480p', 'Up to 480p, a small file')),
      h('h4', null, icon('sound'), 'Audio only'), h('div.picks', null, pick('mp3', 'MP3', 'Plays everywhere'), pick('m4a', 'M4A', 'The original sound, and the quickest')),
      mb > 0 && h('p.faint', null, m.audio_mb ? `The first time, I also fetch the tools for this: ${m.video_mb} MB, or ${m.audio_mb} MB for M4A.` : `The first video or MP3 also fetches a ${m.video_mb} MB tool.`)));
  },
  downloads(m) {
    const live = m.files.slice(0, 6);
    show('', ...(live.length ? live.map((f) => {
      const run = f.state === 'active' || f.state === 'paused';
      const words = run && f.note ? f.note : f.state === 'checking' ? 'Looking inside…' : f.state === 'held' ? 'Held back: ' + f.why.join(' ') : f.state === 'done' ? size(f.size) : run ? `${size(f.got)}${f.size > 0 ? ' of ' + size(f.size) : ''}${f.speed ? ', ' + size(f.speed) + '/s' : ''}` : { failed: ['Failed.', ...f.why].join(' '), canceled: 'Canceled' }[f.state];
      return h('div.f', { title: f.name, ondblclick: () => send('download', { op: 'open', id: f.id }) }, icon(f.state === 'held' ? 'alert' : 'doc'), h('div.grow', null, h('div.cut', null, f.name), h('div.soft.cut', { style: f.state === 'held' ? 'color:var(--bad)' : '' }, words), run && f.size > 0 && h('div.bar', null, h('i', { style: `width:${100 * f.got / f.size}%` }))),
        run ? iconBtn('x', 'Cancel', () => send('download', { op: 'cancel', id: f.id })) : f.state === 'done' ? iconBtn('folder', 'Show in folder', () => send('download', { op: 'reveal', id: f.id })) : null);
    }) : [h('div.p', null, h('p', null, 'Nothing downloaded yet.'))]), sep(), row('down', 'All downloads', go('downloads')));
  },
  accounts(m) {
    const me = m.rows.find((a) => a.id === m.me) || m.rows[0], rest = m.rows.filter((a) => a !== me);
    show('', h('div.p.who', null, face(me, 40), h('div.grow', null, h('h3.cut', null, me.name), h('p', null, 'This window'))), sep(),
      ...rest.map((a) => row(face(a, 24), a.name, () => send('account_open', { account: a.id }))), rest.length > 0 && sep(),
      row('plus', 'Add an account', () => DRAW.newAccount(m)), row('gear', 'Manage accounts', act('open', { url: 'glasstide://settings/#Accounts' })));
  },
  newAccount(m) {
    let color = COLORS.find((c) => !m.rows.some((a) => a.color === c)) || 'violet';
    const name = h('input.field', { placeholder: 'Name, such as Work', maxLength: 40, spellcheck: false, 'aria-label': 'Account name' });
    const add = () => (name.value.trim() ? send('account_add', { name: name.value, color }) : name.focus());
    name.onkeydown = (e) => { if (e.key === 'Enter') add(); };
    show('', h('div.p', null, h('h3', null, 'Add an account'), h('p', null, 'It opens in its own window, with its own sign-ins, history, bookmarks and settings.'), name, dots(color, (c) => { color = c; }), h('div.acts', null, h('button.btn.main', { onclick: add }, 'Add'), h('button.btn', { onclick: () => DRAW.accounts(m) }, 'Back')), m.note && h('p', { style: 'color:var(--bad)' }, m.note)));
    name.focus();
  },
  apps() { drawApps(true); },
  extensions(m) {
    show('', ...(m.list.length ? m.list.map((x) => row('puzzle', x.name, x.popup ? act('extension_open', { ext: x.id, page: x.popup }) : go('extensions'), h('span.pow.' + x.power, null, { low: 'Sees little', medium: 'Sees some', high: 'Sees a lot' }[x.power]))) : [h('div.p', null, h('p', null, 'No extensions installed.'))]), sep(), row('puzzle', 'Manage extensions', go('extensions')));
  },
};
// ---- the command bar: its box is always there, so no key is lost while it opens ----
const url = $('#url'); let recent = [], typing = false, first = '', sought = '';
$('#box').prepend(icon('find'));
const bar = omni(url, $('#list'), {
  done: () => close(),
  resized: () => { if (kind === 'command') requestAnimationFrame(() => send('pop_size', { h: String(Math.ceil($('#cmd').getBoundingClientRect().height) + 24) })); },
  // The address as it stands is the first row, though it need not be shown: Enter loads it again.
  held: () => (kind === 'command' && first && url.value === first ? [] : null),
  picture: (id) => pictures.get(id),
  about: () => {
    const t = s.tabs.find((x) => x.id === s.active), web = t && /^https?:/.test(t.url), ai = s.look?.['ai.on'] === 'true';
    if (!web || !document.body.classList.contains('slim')) return [];
    return [{ pic: 'copy', title: 'Copy link', stay: true, f: () => { copy(t.url); close(); } }, { pic: 'star', title: s.marked ? 'Remove bookmark' : 'Bookmark', f: () => send('mark') }, { pic: 'find', title: 'Find in page', f: () => send('key', { key: 'C+F' }) },
      ai && !t.sealed && { pic: 'chat', title: 'Ask about this page', f: () => send('ask_ai', { text: 'Summarize the page I am on.' }) }, !t.masked && { pic: 'veil', title: 'Open masked', f: () => send('mask_this', { id: t.id }) }].filter(Boolean);
  },
  idle: () => {
    const open = recent.map((id) => s.tabs.find((t) => t.id === id)).filter((t) => t && t.id !== s.active).slice(0, 4).map((t) => ({ kind: 'tab', card: true, part: 'Jump back to', id: t.id, title: t.title, url: t.url, icon: t.icon }));
    return [...open, ...DO.slice(0, open.length ? 3 : 5).map(([title, pic, t, more, keys]) => ({ kind: 'do', part: 'Do', title, pic, t, more, keys }))];
  },
});
url.addEventListener('input', () => {
  if (!kind && !catching && !holding) { setTimeout(() => { if (!kind && !catching && !holding) url.value = ''; }, 400); return; }  // the shortcut's own message may still be on its way
  typing = true;
  if (catching && ready) open();
});
let catching = false, ready = false, holding = 0;
// The host gives this page the keyboard the moment a shortcut is pressed; what follows says what it was for.
on('hold', () => { if (kind) return; holding = setTimeout(() => { holding = 0; url.value = ''; typing = false; }, 3000); url.focus(); });
const unhold = () => { clearTimeout(holding); holding = 0; };
on('catch', () => { catching = true; ready = false; unhold(); url.focus(); });
// Handing the keyboard to the page mid-word loses letters. So this box keeps it, unseen, and appears
// over the new tab page's own box with the first letter.
const open = () => { catching = false; send('command', { keep: true }); };
on('let_go', () => { ready = true; if (url.value) open(); });

// ---- every tab at once ----
let gridQ = '';
function drawAll(fresh) {
  const all = $('#all');
  if (fresh) {
    const q = h('input', { placeholder: 'Find a tab', spellcheck: false, 'aria-label': 'Find a tab' });
    q.oninput = () => { gridQ = q.value.toLowerCase(); drawAll(); drawShut(); };
    q.onkeydown = (e) => { if (e.key === 'Enter') $('.pane', all)?.click(); };
    all.replaceChildren(h('header', null, icon('find'), q, h('span.soft', { id: 'much' }), iconBtn('x', 'Close (Esc)', close)), h('div', { id: 'panes' }), h('div', { id: 'shut' })); drawShut();
    all.onclick = (e) => { if (e.target === all || e.target.id === 'panes' || e.target.id === 'shut') close(); };
    setTimeout(() => q.focus(), 30);
  }
  const hits = s.tabs.filter((t) => (t.title + ' ' + t.url).toLowerCase().includes(gridQ));
  $('#much').textContent = s.tabs.length === 1 ? '1 tab' : s.tabs.length + ' tabs';
  $('#panes').replaceChildren(...hits.map((t) => {
    const pic = pictures.get(t.id), own = t.url.startsWith('glasstide:');
    const e = h('div.pane' + (t.id === s.active ? '.on' : ''), { tabIndex: 0, role: 'button', title: t.title, onclick: () => { close(); send('tab_show', { id: t.id }); }, onkeydown: (v) => v.key === 'Enter' && e.click(), onauxclick: (v) => v.button === 1 && send('tab_close', { id: t.id }), draggable: !gridQ },
      h('div.shot', { style: pic ? `background-image:url(${pic})` : '' }, !pic && (own ? orb(52, true) : favicon(t.icon, hostOf(t.url)))),
      h('div.name', null, t.group && h('i.spot.c-' + (groupOf(t.group)?.color || 'ice'), { title: groupOf(t.group)?.name || 'Group' }), t.pinned ? icon('pin') : own ? orb(16, true) : favicon(t.icon, hostOf(t.url)), h('span.cut.grow', null, t.title || hostOf(t.url)), h('button.icon', { title: 'Close tab', onclick: (v) => { v.stopPropagation(); send('tab_close', { id: t.id }); } }, icon('x'))));
    e.ondragstart = (v) => { v.dataTransfer.setData('text/plain', t.id); v.dataTransfer.effectAllowed = 'move'; };
    e.ondragover = (v) => { v.preventDefault(); e.classList.add('drop'); };
    e.ondragleave = () => e.classList.remove('drop');
    e.ondrop = (v) => { v.preventDefault(); const id = +v.dataTransfer.getData('text/plain'); if (id && id !== t.id) send('tab_move', { id, to: s.tabs.findIndex((x) => x.id === t.id) }); };
    return e;
  }), h('button.pane.add', { onclick: () => { close(); send('tab_new'); } }, icon('plus'), 'New tab'));
}

// The ones closed last, under the open ones.
let shut = [];
on('shut', (m) => { shut = m.rows; if (kind === 'grid') drawShut(); });
function drawShut() {
  const hits = shut.map((t, back) => ({ ...t, back })).filter((t) => (t.title + ' ' + t.url).toLowerCase().includes(gridQ));
  $('#shut')?.replaceChildren(...(hits.length ? [h('h3', null, 'Recently closed'), h('div', null, ...hits.map((t) => h('button.old', { title: t.url, onclick: () => { close(); send('tab_reopen', { back: t.back }); } }, favicon(t.icon, hostOf(t.url)), h('span.cut', null, t.title || hostOf(t.url)))))] : []));
}
// ---- Google's apps ----
// Asked for by name, these start something new in one press.
const NEW = [['gmail', 'Email', 'mail.google.com/mail/?view=cm&fs=1'], ['docs', 'Doc', 'docs.google.com/document/create'], ['sheets', 'Sheet', 'docs.google.com/spreadsheets/create'], ['slides', 'Slides', 'docs.google.com/presentation/create'], ['calendar', 'Event', 'calendar.google.com/calendar/r/eventedit'], ['meet', 'Meeting', 'meet.google.com/new']];
let allApps = false, appsLook = '', carried = '';
function drawApps(fresh) {
  const now = s.tabs.find((t) => t.id === s.active) || {}, apps = googleApps(s.look?.['look.apps']);
  // From a sealed or masked tab the app opens the same way, so nothing leads back to a signed-in tab.
  const same = (t) => !t.job && !t.masked && !now.masked && !!t.sealed === !!now.sealed;
  const found = (a) => a.one && s.tabs.find((t) => same(t) && a.one.test(t.url.replace(/^https:\/\//, '')));
  const key = [allApps, now.sealed, now.masked, ...apps.map((a) => a.id + (found(a)?.id || ''))].join();
  if (carried || (!fresh && key === appsLook)) return;
  appsLook = key;
  const held = box.contains(document.activeElement) && document.activeElement.dataset.app;
  const start = (url, a) => (e) => {
    if (e.type === 'auxclick' && e.button !== 1) return;
    const quiet = e.button === 1 || e.ctrlKey, tab = a && !quiet && found(a);
    if (!quiet) close();
    if (tab) send('tab_show', { id: tab.id }); else send('open', { url, sealed: !!now.sealed, background: quiet });
  };
  /** Puts one app in the place of another; the rest move up or down. */
  const move = (id, to) => {
    const ids = apps.map((a) => a.id), from = ids.indexOf(id);
    if (from < 0 || to < 0 || to >= ids.length || from === to) return;
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    s.look['look.apps'] = ids.join(); send('set', { key: 'look.apps', value: ids.join() }); drawApps(true);
    $(`[data-app=${id}]`, box)?.focus({ preventScroll: true });
  };
  const tile = (a) => {
    const at = found(a), i = apps.indexOf(a);
    const e = h('button.app' + (at ? '.live' : ''), { title: at ? `Go to your ${a.name} tab` : '', draggable: true, onclick: start(a.url, a), onauxclick: start(a.url, a) }, appPic(a.id), h('span', null, a.name));
    e.dataset.app = a.id;
    e.onkeydown = (v) => {
      const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4 }[v.key];
      if (!by) return;
      v.preventDefault(); v.stopPropagation();
      const last = allApps ? apps.length : FIRST, to = i + by;
      if (to < 0 || to >= last) return;
      if (v.ctrlKey) move(a.id, to); else $(`[data-app=${apps[to].id}]`, box).focus();
    };
    e.ondragstart = (v) => { carried = a.id; v.dataTransfer.setData('text/plain', a.name); v.dataTransfer.effectAllowed = 'move'; e.classList.add('gone'); };
    e.ondragover = (v) => { if (carried) { v.preventDefault(); e.classList.add('drop'); } };
    e.ondragleave = () => e.classList.remove('drop');
    e.ondrop = (v) => { v.preventDefault(); const id = carried; carried = ''; move(id, i); };
    e.ondragend = () => { carried = ''; e.classList.remove('gone'); drawApps(); };
    return e;
  };
  show('apps', h('div.top', null, h('h3.grow', null, 'Google apps'), h('span.soft', null, now.masked ? 'Opens masked' : now.sealed ? 'Opens sealed' : 'Drag to arrange')),
    h('div.tiles', null, ...apps.slice(0, FIRST).map(tile)),
    allApps && sep(), allApps && h('div.tiles', null, ...apps.slice(FIRST).map(tile)),
    h('button.btn.more', { 'aria-expanded': String(allApps), onclick: () => { allApps = !allApps; drawApps(true); $('.more', box).focus({ preventScroll: true }); } }, allApps ? 'Show fewer' : 'More apps'), sep(),
    h('div.top', null, h('h3.grow', null, 'Start something new')),
    h('div.news', null, ...NEW.map(([id, name, u]) => h('button', { onclick: start('https://' + u), onauxclick: start('https://' + u), 'aria-label': 'New ' + name.toLowerCase() }, appPic(id), h('span', null, name)))), sep(),
    row(appPic('google'), 'Your Google Account', start('https://myaccount.google.com/')));
  if (held) $(`[data-app=${held}]`, box)?.focus({ preventScroll: true });
}

const pictures = new Map();
on('thumb', (m) => { pictures.set(m.id, m.data); if (kind === 'command') bar.again(); if (kind === 'grid') drawAll(); if (kind === 'peek') { const e = $('.shot', box); if (e && at === m.id) e.style.backgroundImage = `url(${m.data})`; } });
on('state', (m) => { s = m; if (kind === 'menu') DRAW.menu(); if (kind === 'apps') drawApps(); if (kind === 'grid' && $('#panes')) drawAll(); });
on('pop', (m) => {
  clearTimeout(timer); if (m.kind !== 'alert' && m.kind !== 'deal' && m.kind !== 'terms' && m.kind !== 'you' && m.kind !== 'keys' && m.kind !== 'peek') catching = false;
  if (kind === 'find' && m.kind !== 'find') send('find', { text: '' });
  at = m.id || 0; kind = m.kind;
  document.body.className = 'glass ' + (kind === 'command' ? 'command' : kind === 'grid' ? 'grid' : 'menu');
  DRAW[kind]?.(m);
});
on('found', (m) => { const e = $('#hits'); if (e) { e.textContent = sought ? `${m.of ? Math.max(1, m.at) : 0} of ${m.of}` : ''; } });
on('accounts', (m) => { if (kind === 'accounts') { if (m.note) DRAW.newAccount(m); else if (!$('.field', box)) DRAW.accounts(m); } });
on('downloads', (m) => { if (kind === 'downloads') DRAW.downloads(m); });
on('pop_closed', () => {
  if (kind === 'find') send('find', { text: '' });
  kind = ''; carried = ''; clearTimeout(timer); box.replaceChildren(); $('#all').replaceChildren(); document.body.className = 'glass';
  if (!catching && !holding) { url.value = ''; typing = false; bar.reset(); }
});
addEventListener('blur', () => { if (catching) setTimeout(() => { if (catching && !document.hasFocus()) { catching = false; url.value = ''; typing = false; } }, 250); else if (!holding) send('pop_blur'); });
addEventListener('keydown', (e) => { if (kind === 'apps' && /^Arrow/.test(e.key)) { e.preventDefault(); $('.app', box)?.focus(); } if (e.key === 'Escape') { close(); send('focus_page'); } });
url.focus();
send('ready');
