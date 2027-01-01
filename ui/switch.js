'use strict';
/** Moving in from Chrome, and making Lume the default browser. */
const PARTS = [['bookmarks', 'Bookmarks', 'With their folders', 'star'], ['history', 'History', 'The pages Chrome remembers, so the address bar knows your sites from the start', 'clock'], ['tabs', 'Open tabs', 'They wait asleep and load when you open them', 'grid'], ['settings', 'Settings', 'Search engine, home page, what opens at start and the bookmarks row', 'gear'], ['address', 'Address', 'Your name and address for forms. Lume asks before it keeps them', 'key']];

function moving() {
  let m = null, from = '', list = null, asked = '', left = [];
  const pick = new Set(PARTS.map((p) => p[0]));
  const row = (pic, name, words, ...right) => h('div.set', null, icon(pic), h('div.grow', null, h('div', null, name), words && h('div.soft', null, words)), ...right);

  function bring() {
    if (!m.found) return [h('div.card', null, row('folder', 'Chrome was not found', 'Nothing of Chrome\'s is on this computer, or it is kept somewhere else.', h('button.btn', { onclick: () => send('move_look') }, 'Look again')))];
    // What came over from this profile. Something Chrome held on to can be tried again.
    const got = m.from === from ? m.got : {}, came = (id) => got[id] && !/try again/.test(got[id]), some = Object.keys(got).length > 0;
    left = PARTS.map((p) => p[0]).filter((id) => !came(id));
    const who = m.people.length > 1 && h('div.set', null, icon('people'), h('div.grow', null, h('div', null, 'Chrome profile'), h('div.soft', null, 'Everything goes to the Lume account this window belongs to.')), h('select', { 'aria-label': 'Chrome profile', disabled: m.busy, onchange: (e) => { from = e.target.value; ask(); } }, ...m.people.map((p) => h('option', { value: p.id, selected: p.id === from }, p.name))));
    return [h('div.card', null, who, ...PARTS.map(([id, name, words, pic]) => row(pic, name, got[id] || words, came(id) ? h('span.got', null, icon(/^\d|^Found/.test(got[id]) ? 'check' : 'dots')) : flip(pick.has(id), (on) => { pick[on ? 'add' : 'delete'](id); ready(); }, name))),
      h('div.set', null, h('div.grow.soft', { role: 'status' }, m.busy ? 'Reading from Chrome…' : some && !left.some((id) => got[id]) ? 'Done. Chrome keeps its own copy of everything.' : 'Nothing in Chrome changes. It can stay open, but on Windows its open tabs only come over once it is closed.'), !left.length && !m.busy ? h('button.btn', { onclick: () => send('open', { url: 'glasstide://bookmarks/' }) }, 'See bookmarks') : go))];
  }
  const go = h('button.btn.main', { onclick: () => send('move_go', { from, want: left.filter((id) => pick.has(id)).join(' ') }) }, 'Bring them over');
  const ready = () => { go.disabled = m.busy || !left.some((id) => pick.has(id)); };

  function rest() {
    const out = [];
    if (m.passwords) out.push(row('lock', 'Passwords', 'In Chrome, open Settings, Google Password Manager, Settings, then Export passwords. Then choose that file here.', h('button.btn', { onclick: () => send('open', { url: 'glasstide://passwords/?import' }) }, 'Import the file')));
    out.push(row('people', 'Website sign-ins', 'Chrome locks these to itself, so you sign in to each site once more.'));
    if (list && list.length) out.push(...list.map((x) => row('puzzle', x.name, 'Extension. Some do not work in Lume yet.', h('button.btn', { onclick: () => send('open', { url: 'https://chromewebstore.google.com/detail/' + x.id }) }, 'Get it'))));
    return out;
  }
  const DEFAULT = {
    yes: ['Lume is your default browser', 'Links from other programs open here.'],
    no: ['Make Lume the default', 'Windows opens its settings. Press Set default there, or on Windows 10 choose Lume under Web browser.'],
    missing: ['Lume is not installed', 'Windows only offers installed browsers. Run LumeSetup.exe once, then come back.'],
  };

  const ask = () => { if (from && asked !== from) { asked = from; send('move_extensions', { from }); } };
  const draw = () => {
    if (!m) return;
    const [title, words] = DEFAULT[m.standard] || [];
    main.replaceChildren(h('h2', null, 'Move to Lume'), h('h3', null, 'Bring your things from Chrome'), ...bring(), ...(m.found ? [h('h3', null, 'What you do yourself'), h('div.card', null, ...rest())] : []),
      ...(title ? [h('h3', null, 'Default browser'), h('div.card', null, row(m.standard === 'yes' ? 'check' : 'home', title, words, m.standard === 'no' && h('button.btn.main', { onclick: () => send('move_default') }, 'Open Windows settings')))] : []));
    ready();
  };
  on('move', (x) => { const was = JSON.stringify(m); m = x; if (!m.people.some((p) => p.id === from)) from = m.people.some((p) => p.id === m.from) ? m.from : (m.people[0] || {}).id || ''; if (JSON.stringify(m) !== was) draw(); ask(); });
  // Google's own helpers come with Chrome and are not something a person added.
  on('move_extensions', (x) => { list = x.list.filter((e) => !['ghbmnnjooekpmoecnnnilnnbdlolhkhi', 'nmmhkkegccagdldgiimedpiccmgmieda'].includes(e.id)); draw(); });
  // Back from Windows' settings, where the answer may have changed.
  addEventListener('focus', () => send('move'));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) send('move'); });
  send('move');
}
