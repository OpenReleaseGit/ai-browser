'use strict';
// Settings. The core sends one table of settings, each with its page and heading; this file draws them
// and adds the rows that do something instead of storing something. New settings need nothing here.
const SHEETS = {
  General: ['gear', 'Startup, search and downloads.'],
  Appearance: ['brush', 'Make Lume look the way you like.'],
  Accounts: ['people', 'Keep work, home and family apart. Each account has its own window, sign-ins, history and bookmarks.'],
  Assistant: ['chat', 'Choose what your AI assistant can see and do.'],
  Passwords: ['lock', 'Save, fill in and strengthen your passwords.'],
  Autofill: ['key', 'Fill in forms without typing the same things again.'],
  Privacy: ['mask', 'Control what websites learn about you and what Lume keeps.'],
  Security: ['shield', 'Protection from dangerous websites, downloads and tricks.'],
  'Masked tabs': ['veil', 'Browse without showing websites who or where you are.'],
  Shopping: ['bag', 'Follow prices and stock on the products you want.'],
  Performance: ['bolt', 'Keep your computer fast while you browse.'],
  'About Lume': ['reload', 'Your version and updates.'],
};
// Older names for these pages, still used by links and by settings that name no heading.
const MOVED = { 'On startup': 'General', Search: 'General', Downloads: 'General', 'Developer tools': 'General', 'Speed and memory': 'Performance', Mask: 'Masked tabs', Shield: 'Privacy', 'Threat monitor': 'Security', Voice: 'Security', 'Your details': 'Autofill', Updates: 'About Lume' };
const sheetOf = (name) => MOVED[name] || name;
let ai = {}, up = {}, people = null, wants = '', sheet = sheetOf(decodeURIComponent(location.hash.slice(1))) || 'General';
const unfolded = new Set();

// ---- controls ----
const keep = (d, value) => { d.value = value; send('set', { key: d.key, value }); };
const choices = (d) => d.options.split('|').map((o) => { const [v, ...n] = o.split('='); return [v, n.join('=')]; });
/** One choice out of a few, shown side by side. `look(value, label)` gives each button its class and content. */
function pickOne(d, cls, look) {
  const all = choices(d).map(([v, name]) => { const [tag, ...kids] = look(v, name); return h(tag, { type: 'button', role: 'radio', title: name, 'aria-label': name, 'aria-checked': String(v === d.value), 'data-key': d.key + '=' + v, onclick: () => { for (const b of all) b.setAttribute('aria-checked', String(b.title === name)); keep(d, v); } }, ...kids); });
  return h('div.' + cls, { role: 'radiogroup', 'aria-label': d.label }, ...all);
}
const LOOKS = {
  'look.theme': (d) => pickOne(d, 'seg', (v, name) => ['button', name]),
  'look.accent': (d) => pickOne(d, 'hues', (v) => ['button.c-' + v]),
  'look.art': (d) => pickOne(d, 'scenes', (v, name) => ['button', h('i', { style: v === 'plain' ? '' : `background-image:url(/art/${v}-small.webp)` }), name]),
};
const HINTS = { 'start.home': 'https://…', 'search.custom': 'https://…', 'mask.proxy': 'socks5://…', 'mask.spot': 'Not set', 'shop.place': 'Country, city or postal code' };
const WIDE = ['lines', 'site', 'link', 'name'];
/** Says a slider's value the way a person would. */
function say(d, v) {
  const n = +v, unit = d.options.split('|')[3], some = (k, word) => `${k} ${word}${k === 1 ? '' : 's'}`;
  if (d.key === 'voice.rate') return n < -2 ? 'Slow' : n < 0 ? 'A bit slow' : n === 0 ? 'Normal' : n < 4 ? 'A bit fast' : 'Fast';
  if (unit === '%') return n + '%';
  if (unit === 'minutes') return n === 0 ? 'Never' : [n >= 60 && some(Math.floor(n / 60), 'hour'), n % 60 && (n > 60 ? n % 60 + ' min' : some(n, 'minute'))].filter(Boolean).join(' ');
  return unit ? some(n, unit.replace(/s$/, '')) : v;
}
const modelName = (id) => id.replace(/^gpt-/, 'GPT-').replace(/-([a-z])/g, (_, c) => ' ' + c.toUpperCase());
/** A list with one entry per line in the setting, shown as tags. */
function tags(d) {
  const clean = (w) => { w = w.trim(); if (d.kind !== 'site') return w; try { if (/^https?:\/\//i.test(w)) w = new URL(w).hostname; } catch {} return w.toLowerCase().replace(/^www\./, '').replace(/^([^/|]+)\/.*$/, '$1'); };
  const box = h('div.tags'), draw = () => {
    const rows = d.value.split('\n').map((w) => w.trim()).filter(Boolean);
    box.hidden = !rows.length;
    box.replaceChildren(...rows.map((w) => h('span.tag', null, h('span.cut', { title: w }, w), h('button', { type: 'button', title: 'Remove', 'aria-label': 'Remove ' + w, onclick: () => { keep(d, rows.filter((x) => x !== w).join('\n')); draw(); } }, icon('x')))));
  };
  const add = () => {
    const rows = d.value.split('\n').map((w) => w.trim()).filter(Boolean), more = i.value.split(d.kind === 'name' ? /\n/ : /[\s,]+/).map(clean).filter(Boolean);
    i.value = ''; i.focus();
    if (more.length) { keep(d, [...new Set([...rows, ...more])].join('\n')); draw(); }
  };
  const i = h('input', { 'data-key': d.key, 'aria-label': 'Add to ' + d.label, spellcheck: false, autocomplete: 'off', placeholder: { site: 'example.com', link: 'https://…', name: 'Store name' }[d.kind], onkeydown: (e) => { if (e.key === 'Enter') add(); } });
  draw();
  return [box, h('div.adds', null, i, h('button.btn', { type: 'button', onclick: add }, 'Add'))];
}
function control(d) {
  const props = { 'aria-label': d.label, 'data-key': d.key };
  if (LOOKS[d.key]) return LOOKS[d.key](d);
  if (d.kind === 'toggle') { const e = flip(d.value === 'true', (on) => keep(d, String(on)), d.label); e.dataset.key = d.key; return e; }
  if (d.kind === 'choice') return h('select', { ...props, onchange: (e) => keep(d, e.target.value) }, ...choices(d).map(([v, name]) => h('option', { value: v, selected: v === d.value }, name)));
  if (d.kind === 'number') {
    const [min, max, step] = d.options.split('|'), out = h('output', null, say(d, d.value));
    const e = h('input', { ...props, type: 'range', min, max, step, 'aria-valuetext': say(d, d.value), oninput: () => { out.textContent = say(d, e.value); e.setAttribute('aria-valuetext', out.textContent); }, onchange: () => keep(d, e.value) });
    e.value = d.value;  // after the limits, or the engine clips it to 100
    return [e, out];
  }
  if (d.kind === 'folder') return [h('span.soft.cut', { title: d.value, style: 'max-width:240px' }, d.value || 'Your Downloads folder'), d.value && h('button.btn', { onclick: () => { keep(d, ''); settings(); } }, 'Reset'), h('button.btn', { ...props, 'aria-label': 'Choose a folder', onclick: () => send('folder') }, 'Change')];
  if (d.kind === 'lines') return h('textarea', { ...props, rows: 3, value: d.value, onchange: (e) => keep(d, e.target.value) });
  if (WIDE.includes(d.kind)) return tags(d);
  // Only OpenAI's own names are known. Another server may have any model, so there it stays a text box.
  if (d.key === 'ai.model' && ai.models?.length) return h('select', { ...props, onchange: (e) => keep(d, e.target.value) }, ...[...new Set([d.value, ...ai.models])].map((m) => h('option', { value: m, selected: m === d.value }, modelName(m))));
  return h('input', { ...props, spellcheck: false, value: d.value, placeholder: HINTS[d.key] || '', onchange: (e) => keep(d, e.target.value) });
}
const wide = (d) => WIDE.includes(d.kind) || d.key === 'look.art';
const setting = (d) => h('div.set' + (wide(d) ? '.tall' : ''), null, h('div.grow', null, h('div', null, d.label), d.help && h('div.soft', null, d.help)), ...[control(d)].flat());
/** A red button that asks once more before it acts. */
function sure(words, again, after, act) {
  let on = 0;
  const b = h('button.btn.bad', { onclick: () => {
    if (!on) { b.textContent = again; on = setTimeout(() => { on = 0; b.textContent = words; }, 5000); return; }
    clearTimeout(on); b.disabled = true; b.textContent = after; act();
  } }, words);
  return b;
}
const go = (label, help, to) => [label, help, () => h('button.btn', { 'aria-label': 'Open ' + label, onclick: () => send('open', { url: `glasstide://${to}/` }) }, 'Open')];

// ---- updates ----
const UPDATE = {
  idle: () => 'Not checked yet.', checking: () => 'Checking for updates…', current: () => 'Lume is up to date.',
  available: () => `Version ${up.version} is available.`, loading: () => `Downloading version ${up.version}: ${up.percent}%`,
  ready: () => `Version ${up.version} is ready. It installs when you close Lume.`, failed: () => up.note,
};
function updates() {
  const when = up.checked ? ` Last checked ${new Date(up.checked * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` : '';
  const busy = up.state === 'checking' || up.state === 'loading';
  const b = up.state === 'ready' ? h('button.btn.main', { onclick: () => send('update_apply') }, 'Restart to update')
    : up.state === 'available' ? h('button.btn.main', { onclick: () => send('update_get') }, up.installed ? 'Update now' : 'Get it') : null;
  return h('div.about', { id: 'update' }, h('img', { src: '/brand/lume.png', alt: '' }), h('div.grow', null, h('b', null, 'Lume'), h('div.soft', null, !up.mine ? '' : up.mine === 'dev' ? 'Test copy' : `Version ${up.mine}`), h('div.soft', { role: 'status' }, (UPDATE[up.state] || UPDATE.idle)() + when)),
    h('div.acts', null, b, h('button.btn', { disabled: busy, onclick: () => send('update_check') }, 'Check for updates')));
}
on('update', (m) => { up = m; $('#update')?.replaceWith(updates()); });

// ---- accounts ----
function account(a) {
  const mine = a.id === people.me, save = (more) => send('account_edit', { account: a.id, name: a.name, color: a.color, ...more });
  const name = h('input', { value: a.name, maxLength: 40, spellcheck: false, 'aria-label': 'Account name', onchange: () => { if (name.value.trim()) save({ name: name.value }); else name.value = a.name; } });
  const bin = sure('Remove', 'Delete all of it?', 'Removing…', () => send('account_remove', { account: a.id }));
  bin.title = 'Deletes its sign-ins, history, bookmarks and settings from this computer. Downloaded files stay.';
  return h('div.set.person', null, face(a, 34), h('div.grow', null, name), dots(a.color, (color) => save({ color })),
    h('div.does', null, mine ? h('span.soft', null, 'This window') : h('button.btn', { onclick: () => send('account_open', { account: a.id }) }, 'Open'), !mine && a.id !== 'main' && bin));
}
function newcomer() {
  const name = h('input', { placeholder: 'Name, such as Work', maxLength: 40, spellcheck: false, 'aria-label': 'New account name' });
  const add = () => { if (!name.value.trim()) return name.focus(); send('account_add', { name: name.value, color: COLORS.find((c) => !people.rows.some((a) => a.color === c)) || 'violet' }); name.value = ''; name.blur(); };
  name.onkeydown = (e) => { if (e.key === 'Enter') add(); };
  return h('div.set', null, h('div.grow', null, h('div', null, 'Add an account'), h('div.soft', null, people.note || 'It opens in its own window.')), name, h('button.btn.main', { onclick: add }, 'Add'));
}
const accounts = () => h('div', { id: 'accounts' }, ...(people ? [...people.rows.map(account), newcomer()] : []));
on('accounts', (m) => { people = m; const old = $('#accounts'); if (old && !(old.contains(document.activeElement) && document.activeElement.tagName === 'INPUT' && !m.note)) old.replaceWith(accounts()); });

// ---- rows that do something ----
// Each is page, heading, [label, help, what to press], and where it goes: first, last,
// more (under Advanced) or found (only in search, for pages that draw themselves).
// A first row can be under Advanced too, with true at the end.
function deeds() {
  const plan = ai.plan ? ['Signed in with ChatGPT', `${ai.who ? ai.who + '. ' : ''}The assistant uses your ChatGPT plan.`, () => [h('button.btn', { onclick: () => send('open', { url: 'https://chatgpt.com/settings/usage' }) }, 'See usage'), h('button.btn.bad', { onclick: () => send('ai_logout') }, 'Sign out')]]
    : ['Sign in with ChatGPT', ai.problem || 'Uses your ChatGPT Plus or Pro plan. You sign in on OpenAI\'s own page.', () => h('button.btn.main', { onclick: () => send('ai_login') }, 'Continue with ChatGPT')];
  const key = ai.own_key ? ['Your API key', ai.plan ? 'Only used to understand speech while you are signed in with ChatGPT.' : 'Stored encrypted on this computer.', () => h('button.btn.bad', { onclick: () => send('ai_key', { key: '' }) }, 'Remove')]
    : ['Use an API key instead', 'For people without a ChatGPT plan. OpenAI charges you for what you use.', () => { const k = h('input', { type: 'password', placeholder: 'sk-…', autocomplete: 'off', 'aria-label': 'API key' }); return [k, h('button.btn', { onclick: () => k.value.trim() && send('ai_key', { key: k.value }) }, 'Connect')]; }];
  return [
    ['General', 'Move to Lume', ['Default browser and moving from Chrome', 'Bring your bookmarks and more, and open links in Lume.', () => h('button.btn.main', { 'aria-label': 'Open Move to Lume', onclick: () => send('go', { text: 'glasstide://switch/' }) }, 'Open')], 'first'],
    ['General', 'Downloads', go('Downloads', 'See and open the files you downloaded.', 'downloads'), 'last'],
    ['General', 'Extensions', go('Extensions', 'Add or remove extensions, and see what each one can do.', 'extensions'), 'last'],
    ['Assistant', 'Your assistant', plan, 'first'],
    ['Assistant', 'More', go('Routines', 'Tasks the assistant repeats for you.', 'routines'), 'last'],
    ['Assistant', 'More', go('Assistant activity', 'Everything the assistant has looked at and done.', 'activity'), 'last'],
    ['Assistant', 'API key', key, 'first', true],
    ['Passwords', 'Saving and signing in', ['Saved passwords', 'See, change, import and check them.', () => h('button.btn', { 'aria-label': 'Open Saved passwords', onclick: () => send('key_page') }, 'Open')], 'first'],
    ['Autofill', 'Forms', ['Your details', 'See, change or erase what Lume fills in for you.', () => h('button.btn', { 'aria-label': 'Open Your details', onclick: () => send('you_page') }, 'Open')], 'first'],
    ['Privacy', 'Browsing data', go('History', 'See the pages you visited and remove single ones.', 'history'), 'last'],
    ['Privacy', 'Browsing data', ['Clear browsing history', 'Removes every page you visited from this computer.', () => sure('Clear history', 'Clear all of it?', 'Cleared', () => send('history_clear'))], 'last'],
    ['Privacy', 'Browsing data', ['Clear cookies and saved website files', 'Signs you out of websites.', () => sure('Clear cookies', 'Sign out everywhere?', 'Cleared', () => send('clear_data'))], 'last'],
    ['Security', 'Spoken alerts', ['Hear how it sounds', '', () => h('button.btn', { onclick: () => send('say_test') }, 'Play a sample')], 'last'],
    ['Security', 'More', go('Threat monitor', 'See what Lume has blocked for you.', 'shield'), 'last'],
    ['Security', 'More', go('Network watch', 'See which companies a page is talking to.', 'network'), 'last'],
    ['Masked tabs', 'When to use them', ['Open a masked tab', 'Or press Ctrl+Shift+K at any time.', () => h('button.btn.main', { onclick: () => send('mask_new') }, 'New masked tab')], 'first'],
    ['Masked tabs', 'What websites see', go('Check what websites see', 'Shows what this computer tells the websites you visit.', 'mask'), 'last'],
    ['Masked tabs', 'Fine tuning', ['Hide this computer from Wi-Fi networks', 'In Windows, turn on Random hardware addresses. Websites never see this address, only the network you are on.', () => h('button.btn', { onclick: () => send('system', { page: 'wifi' }) }, 'Open Wi-Fi settings')], 'more'],
    ['Accounts', '', ['Your accounts', 'Add, rename or remove an account.', () => h('button.btn', { onclick: () => show('Accounts') }, 'Open')], 'found'],
    ['About Lume', '', ['Check for updates', 'See your version and update Lume.', () => h('button.btn', { onclick: () => show('About Lume') }, 'Open')], 'found'],
    ['Shopping', 'Shopping', go('Shopping list', 'The products you are watching.', 'shopping'), 'last'],
  ];
}

// ---- the page ----
/** Everything there is, in order: { page, part, words, more, draw }. */
function rows() {
  const val = (rule) => { const [k, v] = rule.split('='); return all.find((x) => x.key === k)?.value === v; };
  const row = ([page, part, [label, help, press]], more) => ({ page, part, more, words: label + ' ' + help, draw: () => extra(label, help, ...[press()].flat()) });
  const mine = deeds(), at = (place) => mine.filter((x) => x[3] === place).map((x) => row(x, place === 'more' || !!x[4]));
  return [...at('first'), ...all.map((d) => ({ page: sheetOf(d.group), part: d.part || '', more: !!d.more, idle: !!d.when && !val(d.when), words: d.label + ' ' + d.help + ' ' + (d.kind === 'choice' ? choices(d).map((c) => c[1]).join(' ') : ''), draw: () => setting(d) })), ...at('more'), ...at('last'), ...at('found').map((r) => ({ ...r, idle: true }))];
}
function cards(list, title) {
  const by = new Map();
  for (const r of list) { const t = title(r); if (!by.has(t)) by.set(t, []); by.get(t).push(r.draw()); }
  return [...by].flatMap(([t, kids]) => [t && h('h3', null, wants ? h('button', { title: 'Go to ' + t, onclick: () => show(t) }, t) : t), h('div.card', null, ...kids)]);
}
function show(name) {
  sheet = name; wants = ''; $('.q').value = '';
  history.replaceState(null, '', '#' + encodeURIComponent(name));
  settings(); main.scrollTop = 0;
}
function settings() {
  const every = rows(), names = [...new Set([...Object.keys(SHEETS), ...every.map((r) => r.page)])];
  if (!names.includes(sheet)) sheet = 'General';
  $('#nav').replaceChildren(h('h1', null, orb(30), 'Settings'), ...names.map((n) => h('button' + (n === sheet && !wants ? '.on' : ''), { 'data-key': 'nav ' + n, 'aria-current': n === sheet && !wants ? 'page' : null, onclick: () => show(n) }, icon((SHEETS[n] || ['gear'])[0]), n)), h('div.foot', null, madeBy()));
  if (!$('.find')) main.append(h('div.find', null, icon('find'), h('input.q', { placeholder: 'Search settings', 'aria-label': 'Search settings', oninput: (e) => { wants = e.target.value.trim().toLowerCase(); settings(); } })));
  while ($('.find').nextSibling) $('.find').nextSibling.remove();
  if (wants) {
    const hits = every.filter((r) => wants.split(/\s+/).every((w) => (r.words + ' ' + r.page + ' ' + r.part).toLowerCase().includes(w)));
    main.append(h('div.title', null, h('h2', null, 'Search results')), ...(hits.length ? cards(hits, (r) => r.page) : [h('p', { style: 'margin-bottom:16px' }), none(`Nothing matches “${wants}”. Try another word.`)]));
    return;
  }
  const here = every.filter((r) => r.page === sheet && !r.idle), deep = here.filter((r) => r.more), hello = (SHEETS[sheet] || [])[1];
  main.append(h('div.title', null, h('h2', null, sheet), hello && h('p', null, hello)));
  if (sheet === 'Accounts') { send('accounts'); main.append(h('h3', null, 'Your accounts'), h('div.card', null, accounts())); }
  if (sheet === 'About Lume') { send('update'); main.append(h('h3'), h('div.card', null, updates())); }
  main.append(...cards(here.filter((r) => !r.more), (r) => r.part).filter(Boolean));
  if (deep.length) main.append(h('details.more', { open: unfolded.has(sheet), ontoggle: (e) => { if (e.target.isConnected) unfolded[e.target.open ? 'add' : 'delete'](sheet); } }, h('summary', { 'data-key': 'more' }, icon('back'), 'Advanced'), ...cards(deep, (r) => r.part).filter(Boolean)));
}
/** Draws again without losing the person's place. Text someone is typing is left alone. */
function refresh() {
  const e = document.activeElement, mine = main.contains(e) && !e.closest('.find');
  if (mine && (e.tagName === 'TEXTAREA' || e.tagName === 'INPUT' && e.type !== 'range')) return;
  const key = e?.dataset?.key, top = main.scrollTop;
  settings();
  main.scrollTop = top;
  if (key) document.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}
function SETTINGS() {
  on('settings', (m) => { all = m.all; refresh(); });
  on('ai', (m) => { const sign = (x) => JSON.stringify([x.plan, x.who, x.own_key, x.problem, x.models]), old = sign(ai); ai = m; if (old !== sign(m) && all.length) refresh(); });
  addEventListener('hashchange', () => { sheet = sheetOf(decodeURIComponent(location.hash.slice(1))) || 'General'; if (all.length) show(sheet); });
  send('settings');
}
