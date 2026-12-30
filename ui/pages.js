'use strict';
const page = location.host, main = $('#main'), q = new URLSearchParams(location.search);
let all = [], ai = {}, up = {}, timer = 0;
const PAGES = [['settings', 'Settings', 'gear'], ['shield', 'Threat monitor', 'shield'], ['network', 'Network watch', 'net'], ['history', 'History', 'clock'], ['downloads', 'Downloads', 'down'], ['bookmarks', 'Bookmarks', 'star'], ['extensions', 'Extensions', 'puzzle']];
const GROUPS = { Appearance: 'brush', 'On startup': 'power', Search: 'find', 'Speed and memory': 'bolt', Shield: 'shield', 'Threat monitor': 'eye', Voice: 'sound', Assistant: 'chat', Downloads: 'down', 'Developer tools': 'code', Updates: 'reload', Privacy: 'mask' };
const flip = (on, f, label) => { const e = h('button.sw', { role: 'switch', 'aria-checked': String(on), 'aria-label': label, onclick: () => { on = !on; e.setAttribute('aria-checked', on); f(on); } }); return e; };
const link = (u, ...kids) => h('a.grow.cut', { href: u, title: u, onclick: (e) => { e.preventDefault(); send(e.ctrlKey ? 'open' : 'go', e.ctrlKey ? { url: u, background: true } : { text: u }); } }, ...kids);
const none = (words) => h('div.card', null, h('div.empty', null, words));
const seen = new Set();

function nav(extra) {
  const b = orb(30);
  $('#nav').replaceChildren(h('h1', null, b, 'Glasstide'), ...(extra || []), ...(extra ? [h('hr')] : []),
    ...PAGES.filter(([id]) => !extra || id !== 'settings').map(([id, name, pic]) => h('button' + (id === page ? '.on' : ''), { onclick: () => send('go', { text: `glasstide://${id}/` }) }, icon(pic), name)), h('div.foot', null, madeBy()));
}

// ---- settings ----
let group = decodeURIComponent(location.hash.slice(1)) || 'Appearance', wants = '';
function control(d) {
  const save = (value) => { d.value = value; send('set', { key: d.key, value }); };
  if (d.kind === 'toggle') return flip(d.value === 'true', (on) => save(String(on)), d.label);
  if (d.kind === 'choice') return h('select', { 'aria-label': d.label, onchange: (e) => save(e.target.value) }, ...d.options.split('|').map((o) => { const [v, ...n] = o.split('='); return h('option', { value: v, selected: v === d.value }, n.join('=')); }));
  if (d.kind === 'number') {
    const [min, max, step, unit] = d.options.split('|'), say = (v) => v + ' ' + (v === '1' ? unit.replace(/s$/, '') : unit), out = h('output', null, say(d.value));
    return [h('input', { type: 'range', min, max, step, value: d.value, 'aria-label': d.label, oninput: (e) => { out.textContent = say(e.target.value); }, onchange: (e) => save(e.target.value) }), out];
  }
  if (d.kind === 'lines') return h('textarea', { 'aria-label': d.label, spellcheck: false, value: d.value, onchange: (e) => save(e.target.value) });
  const i = h('input', { 'aria-label': d.label, spellcheck: false, value: d.value, onchange: (e) => save(e.target.value) });
  if (d.key === 'ai.model') { i.setAttribute('list', 'models'); return [i, h('datalist', { id: 'models' }, ...(ai.models || []).map((m) => h('option', { value: m })))]; }
  return i;
}
const setting = (d) => h('div.set' + (d.kind === 'lines' ? '.tall' : ''), null, h('div.grow', null, h('div', null, d.label), d.help && h('div.soft', null, d.help)), ...[control(d)].flat());
const extra = (label, help, ...kids) => h('div.set', null, h('div.grow', null, h('div', null, label), h('div.soft', null, help)), ...kids);
const UPDATE = {
  idle: () => 'Not checked yet.', checking: () => 'Checking…', current: () => 'This is the newest version.',
  available: () => `Version ${up.version} is out.`, loading: () => `Downloading version ${up.version}: ${up.percent}%`,
  ready: () => `Version ${up.version} is downloaded and its SHA-256 matches. It installs when you quit.`, failed: () => up.note,
};
function updates() {
  const when = up.checked ? ` Last checked ${new Date(up.checked * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` : '';
  const busy = up.state === 'checking' || up.state === 'loading';
  const b = up.state === 'ready' ? h('button.btn.main', { onclick: () => send('update_apply') }, 'Restart and update')
    : up.state === 'available' ? h('button.btn.main', { onclick: () => send('update_get') }, up.installed ? 'Update now' : 'Get it') : null;
  return h('div.set', { id: 'update' }, h('div.grow', null, h('div', null, up.mine === 'dev' ? 'Glasstide, built by hand' : `Glasstide ${up.mine || ''}`), h('div.soft', { role: 'status' }, (UPDATE[up.state] || UPDATE.idle)() + when)), b, h('button.btn', { disabled: busy, onclick: () => send('update_check') }, 'Check now'));
}
on('update', (m) => { up = m; $('#update')?.replaceWith(updates()); });
const EXTRAS = {
  Updates: () => { send('update'); return [updates()]; },
  Voice: () => [extra('Hear it', 'Plays a short sample with these settings.', h('button.btn', { onclick: () => send('say_test') }, 'Play'))],
  Assistant: () => {
    const plan = ai.plan ? extra('Signed in with ChatGPT', `${ai.who ? ai.who + '. ' : ''}The assistant runs on your ChatGPT plan.`, h('button.btn', { onclick: () => send('open', { url: 'https://chatgpt.com/settings/usage' }) }, 'Manage usage'), h('button.btn.bad', { onclick: () => send('ai_logout') }, 'Sign out'))
      : extra('ChatGPT account', ai.problem || 'Runs on your ChatGPT Plus or Pro plan. You sign in on OpenAI\'s own page.', h('button.btn.main', { onclick: () => send('ai_login') }, 'Continue with ChatGPT'));
    if (ai.own_key) return [plan, extra('API key', ai.plan ? 'Not used while you are signed in, except to understand speech.' : 'Stored encrypted on this computer.', h('button.btn.bad', { onclick: () => send('ai_key', { key: '' }) }, 'Remove'))];
    const k = h('input', { type: 'password', placeholder: 'sk-…', autocomplete: 'off', 'aria-label': 'API key' });
    return [plan, extra('API key instead', 'For people without a plan. Billed by OpenAI per use.', k, h('button.btn', { onclick: () => send('ai_key', { key: k.value }) }, 'Connect'))];
  },
  Privacy: () => [extra('History', 'Forgets every page on this computer.', h('button.btn.bad', { onclick: done('history_clear') }, 'Clear history')), extra('Cookies and cache', 'Signs you out of websites.', h('button.btn.bad', { onclick: done('clear_data') }, 'Clear cookies'))],
};
const done = (t) => (e) => { send(t); e.currentTarget.textContent = 'Cleared'; e.currentTarget.disabled = true; };
function settings() {
  nav(Object.keys(GROUPS).map((g) => h('button' + (g === group && !wants ? '.on' : ''), { onclick: () => { group = g; wants = ''; history.replaceState(null, '', '#' + encodeURIComponent(g)); settings(); } }, icon(GROUPS[g]), g)));
  const old = $('.q'), hits = all.filter((d) => wants ? (d.label + d.help + d.group).toLowerCase().includes(wants) : d.group === group);
  const search = old || h('input.q', { placeholder: 'Search settings', 'aria-label': 'Search settings', oninput: (e) => { wants = e.target.value.trim().toLowerCase(); settings(); } });
  const body = h('div.card', null, ...(group === 'Assistant' && !wants ? [...EXTRAS.Assistant(), ...hits.map(setting)] : [...hits.map(setting), ...(!wants && EXTRAS[group] ? EXTRAS[group]() : [])]));
  if (old) { while (old.nextSibling) old.nextSibling.remove(); } else main.replaceChildren(search);
  main.append(h('h2', { style: 'margin-top:24px' }, wants ? 'Results' : group), hits.length ? body : none('No setting matches.'));
}

// ---- lists ----
function days(rows) {
  const out = [];
  let day = '', card = null;
  for (const r of rows) {
    const d = new Date(r.at * 1000), name = d.toDateString() === new Date().toDateString() ? 'Today' : d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
    if (name !== day) { day = name; card = h('div.card'); out.push(h('h3', null, name), card); }
    const e = h('div.it', null, h('span.when', null, d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })), favicon('', hostOf(r.url)), link(r.url, r.title || r.url, ' ', h('span.faint', null, hostOf(r.url))), iconBtn('x', 'Forget this page', () => { send('history_forget', { url: r.url }); e.remove(); }));
    card.append(e);
  }
  return out;
}
const holder = h('div');
const head = (title, ...right) => h('div.head', null, h('h2', null, title), ...right);
const DRAW = {
  settings() { on('settings', (m) => { all = m.all; if (!main.contains(document.activeElement) || !main.children.length) settings(); }); send('settings'); },
  history() {
    const box = h('input.q', { placeholder: 'Search history', 'aria-label': 'Search history', oninput: () => { clearTimeout(timer); timer = setTimeout(() => send('history', { words: box.value }), 90); } });
    main.append(head('History', h('button.btn.bad', { onclick: () => { send('history_clear'); send('history', { words: '' }); } }, 'Clear all')), box, holder);
    on('history', (m) => holder.replaceChildren(...(m.rows.length ? days(m.rows.sort((a, b) => b.at - a.at)) : [h('h3'), none(box.value ? 'Nothing matches.' : 'No pages yet.')])));
    send('history', { words: '' }); box.focus();
  },
  bookmarks() {
    const file = h('input', { type: 'file', accept: '.html,.htm', hidden: true, onchange: async () => { if (file.files[0]) send('import', { html: await file.files[0].text() }); } }), note = h('span.soft');
    main.append(head('Bookmarks', note, h('button.btn', { onclick: () => file.click(), title: 'Export bookmarks from Chrome as an HTML file, then choose it here' }, 'Import from Chrome')), file, holder);
    on('bookmarks', (m) => holder.replaceChildren(m.rows.length ? h('div.card', null, ...m.rows.map((r) => { const e = h('div.it', null, favicon(r.icon, hostOf(r.url)), link(r.url, r.title, ' ', h('span.faint', null, hostOf(r.url))), iconBtn('trash', 'Remove', () => { send('unmark', { url: r.url }); e.remove(); })); return e; })) : none('No bookmarks yet. Press Ctrl+D on a page to keep it.')));
    on('imported', (m) => { note.textContent = `${m.count} added`; send('bookmarks'); });
    send('bookmarks');
  },
  downloads() {
    main.append(head('Downloads', h('button.btn', { onclick: () => send('download', { op: 'clear' }) }, 'Clear list')), holder);
    on('downloads', (m) => holder.replaceChildren(m.files.length ? h('div.card', null, ...m.files.map((f) => {
      const run = f.state === 'active' || f.state === 'paused', d = (op) => () => send('download', { op, id: f.id });
      const words = { active: `${size(f.got)}${f.size > 0 ? ' of ' + size(f.size) : ''}, ${size(f.speed)}/s`, paused: 'Paused', done: `${size(f.size)} from ${hostOf(f.url)}`, failed: 'Failed', canceled: 'Canceled', held: f.why.join(' ') }[f.state];
      return h('div.it', { style: 'padding:13px 16px' }, icon(f.state === 'held' ? 'alert' : 'doc'), h('div.grow', null, h('div.cut', null, f.name), h('div.soft', { style: f.state === 'held' ? 'color:var(--bad)' : '' }, words), run && f.size > 0 && h('div.bar', null, h('i', { style: `width:${100 * f.got / f.size}%` }))),
        h('div.acts', null, ...(run ? [h('button.btn', { onclick: d(f.state === 'paused' ? 'resume' : 'pause') }, f.state === 'paused' ? 'Resume' : 'Pause'), h('button.btn', { onclick: d('cancel') }, 'Cancel')] : f.state === 'held' ? [h('button.btn.main', { onclick: d('delete') }, 'Delete'), h('button.btn.bad', { onclick: d('keep') }, 'Keep anyway')] : f.state === 'done' ? [h('button.btn', { onclick: d('open') }, 'Open'), h('button.btn', { onclick: d('reveal') }, 'Show in folder')] : [h('button.btn', { onclick: d('retry') }, 'Try again')])));
    })) : none('Files you download appear here, already checked.')));
    send('downloads');
  },
  extensions() {
    main.append(head('Extensions', h('button.btn', { onclick: () => send('open', { url: 'https://chromewebstore.google.com/' }) }, 'Chrome Web Store'), h('button.btn.main', { onclick: () => send('chrome_page', { page: 'extensions' }) }, 'Add or remove')), h('p.soft', { style: 'margin-bottom:16px' }, 'Glasstide reads what each extension is allowed to do and tells you in plain words.'), holder);
    on('extensions', (m) => holder.replaceChildren(m.list.length ? h('div.card', null, ...m.list.map((x) => h('div.it', { style: 'padding:14px 16px;align-items:flex-start' }, icon('puzzle'), h('div.grow', null, h('div', null, x.name, ' ', h('span.faint', null, x.version)), h('div.soft', null, x.can.length ? x.can.join('. ') + '.' : 'Asks for nothing sensitive.')), h('span.pow.' + x.power, null, { low: 'Low reach', medium: 'Medium reach', high: 'High reach' }[x.power])))) : none('No extensions installed.')));
    send('extensions');
  },
  shield() {
    const b = orb(72), NAMES = { ad: 'ads', tracker: 'trackers', threat: 'malware addresses', lookalike: 'look-alike sites', miner: 'crypto miners', user: 'from your list', risk: 'risky requests' };
    const names = [['guard.sites', 'Look-alike sites'], ['guard.clipboard', 'Planted commands'], ['guard.password', 'Password reuse'], ['guard.files', 'Downloads'], ['guard.malware', 'Malware and miners'], ['guard.network', 'Network activity'], ['shield.on', 'Ads and trackers'], ['voice.on', 'Spoken warnings']];
    const draw = (m) => {
      main.replaceChildren(h('h2', null, 'Threat monitor'), h('div.card.stats', null, h('div', null, h('div.big', null, count(m.total)), h('div.soft', null, 'stopped so far')), h('div.kinds', null, ...Object.entries(m.kinds).map(([k, v]) => h('span', null, h('b', null, count(v)), NAMES[k] || k))), b),
        h('h3', null, 'Watching for'), h('div.card', null, ...names.map(([k, n]) => { const d = all.find((x) => x.key === k) || {}; return h('div.set', { style: 'min-height:46px;padding:8px 16px' }, h('div.grow', null, h('div', null, n), h('div.soft', null, d.help)), flip(d.value === 'true', (on) => { d.value = String(on); send('set', { key: k, value: String(on) }); }, n)); })),
        h('h3', null, 'What happened'), m.alerts.length ? h('div.card', null, ...m.alerts.slice().reverse().slice(0, 100).map((a) => h('div.it', { style: 'align-items:flex-start;padding:12px 16px' }, h('span.lvl.' + a.level, { style: 'margin-top:6px' }), h('div.grow', null, h('div', null, a.title), h('div.soft', { style: 'overflow-wrap:anywhere' }, a.detail)), h('span.faint', null, ago(a.at))))) : none('Nothing to report. Warnings appear here the moment they happen.'),
        m.alerts.length ? h('button.btn', { style: 'margin-top:12px', onclick: () => send('alerts_clear') }, 'Clear this list') : '',
        ...(m.trusted.length ? [h('h3', null, 'Blocking is off on'), h('div.card', null, ...m.trusted.map((t) => h('div.it', null, h('span.grow', null, t), h('button.btn', { onclick: () => { send('trust', { site: t, on: false }); send('shield'); } }, 'Turn on'))))] : []));
    };
    on('settings', (m) => { all = m.all; send('shield'); });
    on('shield', draw);
    on('alert', () => { b.set('ask'); setTimeout(() => b.set(''), 3000); send('shield'); });
    send('settings');
  },
  network() {
    const WHAT = { ad: 'Ad blocked', tracker: 'Tracker blocked', miner: 'Miner blocked', threat: 'Malware blocked', risk: 'Cut off', user: 'On your list' };
    let tabs = [], tab = +q.get('tab') || 0, last = '';
    const pick = h('select.pick', { 'aria-label': 'Tab', onchange: () => { tab = +pick.value; ask(); } });
    const tools = h('button.btn', { title: 'Every request, in the developer tools', onclick: () => send('dev', { id: tab, panel: 'network' }) }, 'Full log');
    main.append(head('Network watch', pick, tools), h('p.soft', { style: 'margin-bottom:16px' }, 'Every site this page talks to. This is watched while you browse, and you get a warning when something looks wrong.'), holder);
    const ask = () => { if (tab && !document.hidden) send('network', { id: tab }); };
    on('state', (m) => {
      tabs = m.tabs.filter((t) => !t.url.startsWith('glasstide:'));
      if (!tabs.some((t) => t.id === tab)) tab = tabs.length ? tabs[tabs.length - 1].id : 0;
      if (document.activeElement !== pick) pick.replaceChildren(...tabs.map((t) => h('option', { value: t.id, selected: t.id === tab }, (t.title || hostOf(t.url)).slice(0, 60))));
      pick.hidden = tools.hidden = !tabs.length;
      if (!tabs.length) holder.replaceChildren(none('Open a website and come back to see what it talks to.')); else ask();
    });
    on('network', (m) => {
      const now = JSON.stringify(m);
      if (now === last || +m.tab !== tab) return;
      last = now;
      if (!m.on) return holder.replaceChildren(none('The network watch is off. Turn on "Watch network activity" in the threat monitor.'));
      const t = tabs.find((x) => x.id === tab);
      if (!m.rows.length || !t || hostOf(t.url).replace(/:\d+$/, '') !== m.host) return holder.replaceChildren(none('Nothing seen yet. Reload the page to watch it from the start.'));
      const part = (title, rows) => rows.length ? [h('h3', null, title), h('div.card', null, ...rows.map((r) => h('div.it.net', null, h('span.lvl' + (r.level === 2 ? '.danger' : r.level === 1 ? '.warning' : r.blocked ? '.none' : '')), h('div.grow', null, h('div.cut', { title: r.host }, r.host === '…' ? 'Many more' : r.host), r.why && h('div.soft', null, r.why)),
        r.blocked ? h('span.pow.off', null, WHAT[r.what] || 'Blocked') : '', h('div.nums', null, h('div', null, r.count === 1 ? '1 request' : count(r.count) + ' requests'), r.sent ? h('div', null, size(r.sent) + ' sent') : ''))))] : [];
      const rest = m.rows.filter((r) => !r.level);
      holder.replaceChildren(...part('Worth a look', m.rows.filter((r) => r.level)), ...part('This site', rest.filter((r) => r.own)), ...part('Other sites', rest.filter((r) => !r.own && !r.blocked)), ...part('Stopped', rest.filter((r) => !r.own && r.blocked)));
    });
    setInterval(ask, 2000);
    document.addEventListener('visibilitychange', ask);
  },
  blocked() {
    const u = q.get('url') || '', b = orb(84);
    b.set('ask');
    on('judged', (m) => {
      const risk = q.get('why') === 'risk', list = !risk && q.get('why') !== 'lookalike';
      document.title = 'Stopped';
      main.replaceChildren(h('div.stop', null, b, h('h2', null, risk ? 'This was not safe to send' : list ? 'This site is on a list of dangerous sites' : 'This looks like a fake site'), h('p', null, 'I did not open ', h('b', null, m.host), '. Nothing was loaded from it.'), h('ul', null, ...(risk ? ['The page was about to send something private you typed to a place that cannot be trusted with it.'] : list ? ['Security researchers reported it for spreading malware.'] : m.risk.reasons).map((r) => h('li', null, r))),
        h('div.acts', null, h('button.btn.main', { onclick: () => send('leave') }, 'Go back to safety'), h('button.btn', { onclick: () => { if (m.risk.instead) send('go', { text: 'https://' + m.risk.instead }); else send('home'); } }, m.risk.instead ? 'Go to ' + m.risk.instead : 'Home')),
        h('details', null, h('summary', null, 'I know this site'), h('p', null, 'Glasstide will stop warning about ', h('b', null, m.host), '.'), h('button.btn.bad', { onclick: () => send('accept', { url: u }) }, 'Open it anyway'))));
    });
    send('judge', { url: u });
  },
  error() {
    const u = q.get('url') || '', code = q.get('code'), n = -Number(code), host = hostOf(u) || u;
    const cert = n >= 200 && n < 300;
    const [title, words] = code === 'crash' ? ['This page stopped working', 'The page crashed. Your other tabs are fine.'] : cert ? ['This site could not prove who it is', 'Its security certificate is not valid. Someone may be trying to read what you send, or the site is set up wrong.'] : n === 105 ? ['There is no site at this address', 'Check the spelling of the address.'] : n === 106 ? ['You are offline', 'Check your network, then try again.'] : n === 118 || n === 7 ? ['The site took too long to answer', 'It may be busy or down.'] : ['The site did not answer', 'It may be down, or something on the network is in the way.'];
    const plain = u.startsWith('https://') && !cert && code !== 'crash' && n !== 106 && n !== 105;
    main.append(h('div.stop', null, orb(84), h('h2', null, title), h('p', null, h('b', null, host)), h('p', null, words), h('div.acts', null, h('button.btn.main', { onclick: () => send('go', { text: u }) }, 'Try again'), h('button.btn', { onclick: () => send('leave') }, 'Go back')),
      plain && h('details', null, h('summary', null, 'The site may not support secure connections'), h('p', null, 'You can open it without encryption. Others on the network could read or change it.'), h('button.btn', { onclick: () => send('plain', { url: u }) }, 'Open without encryption')), h('p.faint', null, code === 'crash' ? '' : 'Error ' + code)));
  },
};
on('ai', (m) => { const k = [ai.plan, ai.own_key, ai.problem].join(); ai = m; if (page === 'settings' && k !== [m.plan, m.own_key, m.problem].join() && all.length) settings(); });
if (page !== 'settings') nav();
send('ready');
DRAW[page]();
