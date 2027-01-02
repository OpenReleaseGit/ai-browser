'use strict';
const page = location.host, main = $('#main'), q = new URLSearchParams(location.search);
let all = [], timer = 0;
const PAGES = [['settings', 'Settings', 'gear'], ['shield', 'Threat monitor', 'shield'], ['network', 'Network watch', 'net'], ['mask', 'Masked tabs', 'veil'], ['routines', 'Routines', 'loop'], ['activity', 'Assistant activity', 'chat'], ['passwords', 'Passwords', 'lock'], ['you', 'Your details', 'key'], ['history', 'History', 'clock'], ['downloads', 'Downloads', 'down'], ['bookmarks', 'Bookmarks', 'star'], ['shopping', 'Shopping', 'bag'], ['extensions', 'Extensions', 'puzzle'], ['switch', 'Move from Chrome', 'open']];
const flip = (on, f, label) => { const e = h('button.sw', { role: 'switch', 'aria-checked': String(on), 'aria-label': label, onclick: () => { on = !on; e.setAttribute('aria-checked', on); f(on); } }); return e; };
const link = (u, ...kids) => h('a.grow.cut', { href: u, title: u, onclick: (e) => { e.preventDefault(); send(e.ctrlKey ? 'open' : 'go', e.ctrlKey ? { url: u, background: true } : { text: u }); } }, ...kids);
const none = (words) => h('div.card', null, h('div.empty', null, words));
const seen = new Set();

function nav() {
  $('#nav').replaceChildren(h('h1', null, orb(30), 'Lume'), ...PAGES.map(([id, name, pic]) => h('button' + (id === page ? '.on' : ''), { onclick: () => send('go', { text: `glasstide://${id}/` }) }, icon(pic), name)), h('div.foot', null, madeBy()));
}

/** A row with words on the left and something to press on the right. */
const extra = (label, help, ...kids) => h('div.set', null, h('div.grow', null, h('div', null, label), h('div.soft', null, help)), ...kids);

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
  shopping() { shopping(); },
  you: () => YOU(),
  switch: () => moving(),
  passwords: () => PASSWORDS(),
  settings: () => SETTINGS(),
  history() {
    const box = h('input.q', { placeholder: 'Search history', 'aria-label': 'Search history', oninput: () => { clearTimeout(timer); timer = setTimeout(() => send('history', { words: box.value }), 90); } });
    main.append(head('History', h('button.btn.bad', { onclick: () => { send('history_clear'); send('history', { words: '' }); } }, 'Clear all')), box, holder);
    on('history', (m) => holder.replaceChildren(...(m.rows.length ? days(m.rows.sort((a, b) => b.at - a.at)) : [h('h3'), none(box.value ? 'Nothing matches.' : 'No pages yet.')])));
    send('history', { words: '' }); box.focus();
  },
  bookmarks() {
    const file = h('input', { type: 'file', accept: '.html,.htm', hidden: true, onchange: async () => { if (file.files[0]) send('import', { html: await file.files[0].text() }); } }), note = h('span.soft');
    main.append(head('Bookmarks', note, h('button.btn', { onclick: () => file.click(), title: 'An HTML file with bookmarks, which every browser can export' }, 'Import a file'), h('button.btn', { onclick: () => send('go', { text: 'glasstide://switch/' }) }, 'Bring from Chrome')), file, holder);
    const row = (r) => { const e = h('div.it', null, favicon(r.icon, hostOf(r.url)), link(r.url, r.title, ' ', h('span.faint', null, hostOf(r.url))), iconBtn('trash', 'Remove', () => { send('unmark', { url: r.url }); e.remove(); })); return e; };
    on('bookmarks', (m) => {
      const folders = new Map([['', []]]);
      for (const r of m.rows) { const f = r.folder || ''; if (!folders.has(f)) folders.set(f, []); folders.get(f).push(r); }
      holder.replaceChildren(...(m.rows.length ? [...folders].filter(([, rows]) => rows.length).flatMap(([name, rows]) => [name && h('h3', null, name), h('div.card', null, ...rows.map(row))].filter(Boolean)) : [none('No bookmarks yet. Press Ctrl+D on a page to keep it.')]));
    });
    on('imported', (m) => { note.textContent = `${m.count} added`; send('bookmarks'); });
    send('bookmarks');
  },
  downloads() {
    main.append(head('Downloads', h('button.btn', { onclick: () => send('download', { op: 'clear' }) }, 'Clear list')), holder);
    on('downloads', (m) => holder.replaceChildren(m.files.length ? h('div.card', null, ...m.files.map((f) => {
      const run = f.state === 'active' || f.state === 'paused', d = (op) => () => send('download', { op, id: f.id });
      const words = { active: `${size(f.got)}${f.size > 0 ? ' of ' + size(f.size) : ''}, ${size(f.speed)}/s`, paused: 'Paused', done: size(f.size) + (hostOf(f.url) ? ` from ${hostOf(f.url)}` : ''), failed: ['Failed.', ...f.why].join(' '), canceled: 'Canceled', held: f.why.join(' '), checking: 'Looking inside…' }[f.state], now = run && f.note ? f.note : words;
      const by = f.state === 'done' && [f.score >= 20 && f.why.join(' '), f.signer && `Signed by ${f.signer}.`, f.by && (f.by === 'both' ? 'Checked by Lume and your antivirus.' : 'Checked by Lume.')].filter(Boolean).join(' ');
      return h('div.it', { style: 'padding:13px 16px' }, icon(f.state === 'held' ? 'alert' : 'doc'), h('div.grow', null, h('div.cut', null, f.name), h('div.soft', { style: f.state === 'held' ? 'color:var(--bad)' : '' }, now), by && h('div.soft', { style: f.score >= 40 ? 'color:var(--warn)' : '' }, by), run && f.size > 0 && h('div.bar', null, h('i', { style: `width:${100 * f.got / f.size}%` }))),
        h('div.acts', null, ...(run ? [!f.media && h('button.btn', { onclick: d(f.state === 'paused' ? 'resume' : 'pause') }, f.state === 'paused' ? 'Resume' : 'Pause'), h('button.btn', { onclick: d('cancel') }, 'Cancel')] : f.state === 'held' ? [h('button.btn.main', { onclick: d('delete') }, 'Delete'), h('button.btn.bad', { onclick: d('keep') }, 'Keep anyway')] : f.state === 'done' ? [/\.pdf$/i.test(f.name) && h('button.btn', { onclick: () => send('pdf_file', { id: f.id }) }, 'Fill in'), h('button.btn', { onclick: d('open') }, 'Open'), h('button.btn', { onclick: d('reveal') }, 'Show in folder')] : [!f.hush && !f.made && f.state !== 'checking' && h('button.btn', { onclick: d('retry') }, 'Try again')])));
    })) : none('Files you download appear here, already checked.')));
    send('downloads');
  },
  routines() {
    let steps = [], shown = false;
    const EVERY = { daily: 'Every day', weekdays: 'Weekdays', weekly: 'Once a week' }, two = (n) => String(n).padStart(2, '0'), time = (at) => `${two(Math.floor(at / 60))}:${two(at % 60)}`;
    const form = h('div'), edit = (x) => {
      const name = h('input', { value: x.name || '', placeholder: 'Morning news', 'aria-label': 'Name' }), text = h('textarea', { value: x.text || '', placeholder: 'Open the three news sites I read and sum up what is new.', 'aria-label': 'What to do', rows: 7, style: 'width:100%' });
      const when = h('select', { 'aria-label': 'When' }, h('option', { value: '' }, 'Only when I ask'), ...Object.entries(EVERY).map(([v, n]) => h('option', { value: v }, n))), at = h('input', { type: 'time', value: x.at >= 0 ? time(x.at) : '08:00', 'aria-label': 'Time' });
      when.value = x.at >= 0 ? x.every : ''; const sync = () => { at.hidden = !when.value; }; when.onchange = sync; sync();
      const save = () => { if (!name.value.trim()) return name.focus(); if (!text.value.trim()) return text.focus(); const [hh, mm] = (at.value || '08:00').split(':').map(Number); send('routine_keep', { id: x.id || 0, name: name.value, text: text.value, at: when.value ? hh * 60 + mm : -1, every: when.value || 'daily' }); if (x.taught) send('teach', { on: false }); form.replaceChildren(); };
      form.replaceChildren(h('div.card', { style: 'margin-bottom:18px' }, h('div.set', null, h('div.grow', null, 'Name'), name), h('div.set.tall', null, h('div.grow', null, h('div', null, x.taught ? 'What you showed it' : 'What to do'), h('div.soft', null, x.taught ? 'Change or remove steps as you like. It follows the idea, not the exact clicks.' : 'In your own words.')), text), h('div.set', null, h('div.grow', null, h('div', null, 'When'), h('div.soft', null, 'It runs while Lume is open. If it was closed, it runs later the same day.')), when, at),
        h('div.set', null, h('div.grow'), h('button.btn', { onclick: () => { form.replaceChildren(); if (x.taught) send('teach', { on: false }); } }, 'Cancel'), h('button.btn.main', { onclick: save }, 'Save'))));
      name.focus();
    };
    main.append(head('Routines', h('button.btn', { onclick: () => edit({}) }, 'Write one'), h('button.btn.main', { onclick: () => { send('teach', { on: true }); send('go', { text: 'glasstide://newtab/' }); } }, 'Teach by doing')), h('p.soft', { style: 'margin-bottom:16px' }, 'Things the assistant repeats for you. It works in its own tabs and still asks before it buys, sends or deletes.'), form, holder);
    on('routines', (m) => {
      steps = m.steps;
      if (location.search === '?taught' && m.teaching && !shown) { shown = true; edit({ taught: true, text: steps.join('\n') }); }
      holder.replaceChildren(m.rows.length ? h('div.card', null, ...m.rows.map((r) => h('div.it', { style: 'padding:13px 16px' }, icon('loop'), h('div.grow', null, h('div.cut', null, r.name), h('div.soft', null, (r.at >= 0 ? `${EVERY[r.every]} at ${time(r.at)}` : 'When you ask'))), h('div.acts', null, h('button.btn.main', { onclick: () => send('routine_run', { id: r.id }) }, 'Run now'), h('button.btn', { onclick: () => edit(r) }, 'Edit'), h('button.btn.bad', { onclick: () => send('routine_forget', { id: r.id }) }, 'Delete'))))) : none('No routines yet. Write one in your own words, or do something once and let the assistant watch.'));
    });
    send('routines');
  },
  activity() {
    main.append(head('Assistant activity', h('button.btn.bad', { onclick: () => send('activity_clear') }, 'Clear all')), h('p.soft', { style: 'margin-bottom:16px' }, 'Everything the assistant looked at and did, newest request first. The list stays on this computer.'), holder);
    const SAID = { looked: ['eye', ''], did: ['check', ''], allowed: ['check', 'You allowed it'], refused: ['x', 'You said no'], stopped: ['stop', ''] };
    on('activity', (m) => {
      const jobs = [];
      for (const r of m.rows) { const no = r.job || 0; let j = r.how === 'task' ? null : jobs.findLast((x) => x.job === no); if (!j) { j = { title: r.how === 'task' ? r.what : 'Earlier', at: r.at, job: no, rows: [] }; jobs.push(j); } if (r.how !== 'task') j.rows.push(r); }
      holder.replaceChildren(...(jobs.length ? jobs.reverse().map((j) => h('div.card', { style: 'margin-bottom:14px' }, h('div.it', { style: 'padding:13px 16px' }, h('b.grow', { style: 'overflow-wrap:anywhere' }, j.title, j.job ? h('span.faint', null, '  In the background') : ''), h('span.faint', null, ago(j.at))),
        ...j.rows.map((r) => h('div.it', { style: 'align-items:flex-start' }, icon((SAID[r.how] || SAID.did)[0]), h('div.grow.soft', { style: 'overflow-wrap:anywhere' }, r.what), h('span.faint', null, (SAID[r.how] || SAID.did)[1]))))) : [none('Nothing yet. Ask the assistant to do something and every step appears here.')]));
    });
    on('ai', () => send('activity')); on('jobs', () => send('activity'));
    send('activity');
  },
  extensions() {
    main.append(head('Extensions', h('button.btn', { onclick: () => send('open', { url: 'https://chromewebstore.google.com/' }) }, 'Chrome Web Store'), h('button.btn.main', { onclick: () => send('chrome_page', { page: 'extensions' }) }, 'Add or remove')), h('p.soft', { style: 'margin-bottom:16px' }, 'Lume reads what each extension is allowed to do and tells you in plain words.'), holder);
    on('extensions', (m) => holder.replaceChildren(m.list.length ? h('div.card', null, ...m.list.map((x) => h('div.it', { style: 'padding:14px 16px;align-items:flex-start' }, icon('puzzle'), h('div.grow', null, h('div', null, x.name, ' ', h('span.faint', null, x.version)), h('div.soft', null, x.can.length ? x.can.join('. ') + '.' : 'Asks for nothing sensitive.')), h('span.pow.' + x.power, null, { low: 'Low reach', medium: 'Medium reach', high: 'High reach' }[x.power])))) : none('No extensions installed.')));
    send('extensions');
  },
  shield() {
    const b = orb(72), NAMES = { ad: 'ads', tracker: 'trackers', threat: 'malware addresses', lookalike: 'look-alike sites', miner: 'crypto miners', user: 'from your list', risk: 'risky requests', popup: 'pop-ups', detour: 'detours', fake: 'fake buttons', file: 'dangerous files', scare: 'fake virus warnings' };
    const names = [['guard.sites', 'Look-alike sites'], ['guard.clipboard', 'Planted commands'], ['guard.password', 'Password reuse'], ['guard.files', 'Downloads'], ['guard.windows', 'Second opinion'], ['guard.scares', 'Fake virus warnings'], ['guard.malware', 'Malware and miners'], ['guard.network', 'Network activity'], ['shield.on', 'Ads and trackers'], ['shield.popups', 'Pop-ups and detours'], ['shield.fakes', 'Fake download buttons'], ['voice.on', 'Spoken warnings']];
    const draw = (m) => {
      main.replaceChildren(h('h2', null, 'Threat monitor'), h('div.card.stats', null, h('div', null, h('div.big', null, count(m.total)), h('div.soft', null, 'stopped so far')), h('div.kinds', null, ...Object.entries(m.kinds).map(([k, v]) => h('span', null, h('b', null, count(v)), NAMES[k] || k))), b),
        h('h3', null, 'Virus check'), look, h('h3', null, 'Watching for'), h('div.card', null, ...names.map(([k, n]) => { const d = all.find((x) => x.key === k) || {}; return h('div.set', { style: 'min-height:46px;padding:8px 16px' }, h('div.grow', null, h('div', null, n), h('div.soft', null, d.help)), flip(d.value === 'true', (on) => { d.value = String(on); send('set', { key: k, value: String(on) }); }, n)); })),
        h('h3', null, 'What happened'), m.alerts.length ? h('div.card', null, ...m.alerts.slice().reverse().slice(0, 100).map((a) => h('div.it', { style: 'align-items:flex-start;padding:12px 16px' }, h('span.lvl.' + a.level, { style: 'margin-top:6px' }), h('div.grow', null, h('div', null, a.title), h('div.soft', { style: 'overflow-wrap:anywhere' }, a.detail)), h('span.faint', null, ago(a.at))))) : none('Nothing to report. Warnings appear here the moment they happen.'),
        m.alerts.length ? h('button.btn', { style: 'margin-top:12px', onclick: () => send('alerts_clear') }, 'Clear this list') : '',
        ...(m.trusted.length ? [h('h3', null, 'Blocking is off on'), h('div.card', null, ...m.trusted.map((t) => h('div.it', null, h('span.grow', null, t), h('button.btn', { onclick: () => { send('trust', { site: t, on: false }); send('shield'); } }, 'Turn on'))))] : []));
    };
    const look = h('div.card'), file = (op, path) => () => send('sweep_file', { op, path });
    on('sweep', ({ sweep: s }) => look.replaceChildren(h('div.set', null, h('div.grow', null, h('div', null, 'My Downloads folder'),
      h('div.soft', { role: 'status' }, s.on ? `Looking inside file ${count(s.seen + 1)} of ${count(s.total)}…` : !s.at ? 'Looks inside every file that is already there. Nothing is sent anywhere.' : `${s.total === 1 ? 'One file' : count(s.seen) + ' files'} checked ${ago(s.at).toLowerCase()}. ${s.bad.length ? (s.bad.length === 1 ? 'One needs' : count(s.bad.length) + ' need') + ' a closer look.' : 'Nothing dangerous found.'}`),
      s.on && h('div.bar', null, h('i', { style: `width:${100 * s.seen / Math.max(1, s.total)}%` }))), h('button.btn' + (s.on ? '' : '.main'), { onclick: () => send('sweep', { on: !s.on }) }, s.on ? 'Stop' : 'Check now')),
      ...s.bad.slice().sort((x, y) => y.score - x.score).map((f) => h('div.it', { style: 'align-items:flex-start;padding:12px 16px' }, h('span.lvl.' + (f.score >= 70 ? 'danger' : 'warning'), { style: 'margin-top:6px' }), h('div.grow', null, h('div', { style: 'overflow-wrap:anywhere' }, f.name), h('div.soft', { style: 'overflow-wrap:anywhere' }, f.why.join(' '))),
        h('div.acts', null, h('button.btn', { onclick: file('ignore', f.path) }, 'It is fine'), h('button.btn', { onclick: file('reveal', f.path) }, 'Show in folder'), h('button.btn.bad', { onclick: file('delete', f.path) }, 'Delete'))))));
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
      if (!m.on) return holder.replaceChildren(none('The network watch is off. Turn on "Network activity" in the threat monitor.'));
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
      const risk = q.get('why') === 'risk', scare = q.get('why') === 'scare', list = !risk && !scare && q.get('why') !== 'lookalike';
      document.title = 'Stopped';
      main.replaceChildren(h('div.stop', null, b, h('h2', null, scare ? 'That virus warning was fake' : risk ? 'This was not safe to send' : list ? 'This site is on a list of dangerous sites' : 'This looks like a fake site'), h('p', null, scare ? 'I closed ' : 'I did not open ', h('b', null, m.host), scare ? '. It tried to frighten you into calling a number.' : '. Nothing was loaded from it.'), h('ul', null, ...(scare ? ['A website cannot tell whether your computer is infected.', 'Do not call the number. Microsoft and Apple never put one in a warning.', 'If you already called, disconnect the internet, remove any program they had you install, and call your bank if you paid.'] : risk ? ['The page was about to send something private you typed to a place that cannot be trusted with it.'] : list ? ['Security researchers reported it for spreading malware.'] : m.risk.reasons).map((r) => h('li', null, r))),
        h('div.acts', null, h('button.btn.main', { onclick: () => send('leave') }, 'Go back to safety'), h('button.btn', { onclick: () => { if (m.risk.instead) send('go', { text: 'https://' + m.risk.instead }); else send('home'); } }, m.risk.instead ? 'Go to ' + m.risk.instead : 'Home')),
        h('details', null, h('summary', null, 'I know this site'), h('p', null, 'Lume will stop warning about ', h('b', null, m.host), '.'), h('button.btn.bad', { onclick: () => send('accept', { url: u }) }, 'Open it anyway'))));
    });
    send('judge', { url: u });
  },
  mask() {
    // What a website reads here is what it reads everywhere in this tab: the same engine answers.
    const to = q.get('url'), b = orb(84);
    if (to) {
      document.body.className = 'error'; b.set('think'); document.title = 'Connecting';
      on('mask', (m) => {
        const bad = m.state === 'failed' || m.state === 'missing' || m.state === 'off';
        b.set(bad ? 'ask' : 'think');
        const [title, words] = m.state === 'missing' ? ['This copy of Lume has no Tor', 'Choose your own proxy or a VPN in Settings, under Masked tabs.'] : m.route === 'proxy' && bad ? ['Your proxy address is not complete', 'Lume needs something like socks5://127.0.0.1:1080.'] : bad ? ['No hidden route yet', m.why || 'Tor is not running.'] : ['Finding a hidden route', m.why || 'Tor is passing you through three computers around the world. The first time takes longest.'];
        main.replaceChildren(h('div.stop', null, b, h('h2', null, title), h('p', null, h('b', null, hostOf(to) || to)), h('p', { role: 'status' }, words), !bad && h('div.bar', { style: 'max-width:320px;margin:18px auto' }, h('i', { style: `width:${m.percent || 2}%` })),
          h('p.faint', null, 'Nothing has been sent to the site.'), h('div.acts', null, bad && h('button.btn.main', { onclick: () => { send('mask_retry'); send('go', { text: to }); } }, 'Try again'), h('button.btn', { onclick: () => send('open', { url: 'glasstide://settings/#Masked%20tabs' }) }, 'Masked tab settings'))));
      });
      send('mask_state');
      return;
    }
    const row = (k, v) => h('div.set', { style: 'min-height:44px;padding:8px 16px' }, h('div.grow', null, k), h('div.soft', { style: 'text-align:right;overflow-wrap:anywhere;max-width:60%' }, v));
    let mine = false, last = {};
    const draw = async () => {
      const n = navigator, i = Intl.DateTimeFormat().resolvedOptions(), g = document.createElement('canvas').getContext('webgl'), x = g && g.getExtension('WEBGL_debug_renderer_info');
      const m = await n.userAgentData.getHighEntropyValues(['platformVersion', 'architecture']);
      const at = !mine ? 'The real one, if you allow it' : last.spot || 'Not available';
      // Windows 11 calls itself 13 and up here.
      const major = parseInt(m.platformVersion, 10), system = m.platform === 'Windows' ? `Windows ${major >= 13 ? 11 : 10}` : `${m.platform} ${m.platformVersion}`;
      const way = { tor: { ready: 'Through Tor', starting: `Connecting to Tor, ${last.percent}%`, missing: 'Tor is missing, so nothing loads', failed: 'Tor stopped, so nothing loads', off: 'Through Tor, once a site opens' }[last.state], proxy: 'Through your proxy', none: 'Not hidden by Lume' }[last.route];
      main.replaceChildren(h('div.head', null, h('h2', null, 'What sites see'), mine && h('button.btn', { onclick: () => send('mask_fresh') }, 'Become someone new'), h('button.btn.main', { onclick: () => send('mask_new') }, 'New masked tab')),
        h('p.soft', { style: 'margin-bottom:16px' }, mine ? 'This tab wears a mask. These are the answers websites get in it.' : 'This is an ordinary tab, so these are the real answers. Open a masked tab to compare.'),
        h('div.card', null, row('Network address', mine ? way : 'Your own'), row('Computer', `${system}, ${m.architecture}`), row('Browser', n.userAgent), row('Graphics', x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : 'None'), row('Processor and memory', `${n.hardwareConcurrency} cores, ${n.deviceMemory} GB`), row('Screen', `${screen.width} × ${screen.height}`), row('Time zone', i.timeZone), row('Languages', n.languages.join(', ')), row('Location', at)),
        h('h3', null, 'What a mask cannot do'), h('div.card', null, h('div.it', { style: 'padding:14px 16px' }, h('div.soft', null, 'If you sign in, the site knows it is you. The size of the window, your fonts and the way you write can still give hints. Video calls do not work in masked tabs, because they would show your address.'))),
        mine && h('p', { style: 'margin-top:16px' }, h('button.btn', { onclick: () => send('go', { text: 'https://check.torproject.org/' }) }, 'Check my address with the Tor Project')));
    };
    on('mask', (v) => { last = v; draw(); });
    on('state', (v) => { const was = mine; mine = !!v.tabs.find((t) => t.id === v.active && t.masked && t.url.startsWith('glasstide://mask/')); if (was !== mine || !main.children.length) draw(); });
    send('mask_state');
  },
  error() {
    const u = q.get('url') || '', code = q.get('code'), n = -Number(code), host = hostOf(u) || u;
    const cert = n >= 200 && n < 300;
    const [title, words] = code === 'crash' ? ['This page stopped working', 'The page crashed. Your other tabs are fine.'] : cert ? ['This site could not prove who it is', 'Its security certificate is not valid. Someone may be trying to read what you send, or the site is set up wrong.'] : [111, 120, 121, 130].includes(n) ? ['The hidden route did not get there', 'This tab hides your address, and the way out is closed or the site turned it away. Nothing was sent around it.'] : n === 105 ? ['There is no site at this address', 'Check the spelling of the address.'] : n === 106 ? ['You are offline', 'Check your network, then try again.'] : n === 118 || n === 7 ? ['The site took too long to answer', 'It may be busy or down.'] : ['The site did not answer', 'It may be down, or something on the network is in the way.'];
    const way = [111, 120, 121, 130].includes(n);
    const plain = u.startsWith('https://') && !way && !cert && code !== 'crash' && n !== 106 && n !== 105;
    main.append(h('div.stop', null, orb(84), h('h2', null, title), h('p', null, h('b', null, host)), h('p', null, words), h('div.acts', null, h('button.btn.main', { onclick: () => send('go', { text: u }) }, 'Try again'), h('button.btn', { onclick: () => send('leave') }, 'Go back')),
      plain && h('details', null, h('summary', null, 'The site may not support secure connections'), h('p', null, 'You can open it without encryption. Others on the network could read or change it.'), h('button.btn', { onclick: () => send('plain', { url: u }) }, 'Open without encryption')), h('p.faint', null, code === 'crash' ? '' : 'Error ' + code)));
  },
};
if (page !== 'settings') nav();
send('ready');
DRAW[page]();
