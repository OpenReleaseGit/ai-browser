'use strict';
// Saved passwords: find, copy, change, check and import them. A password comes here only when asked for.
function PASSWORDS() {
  let m = { state: '' }, k = { rows: [], never: [], checking: 0 }, words = '', only = '', edit = -1, drawn = '', bring = new URLSearchParams(location.search).has('import'), said = '', picked = false;
  const open = new Map();  // passwords on show: login to password
  const { guards, point, twice, gate, safety } = VAULT(() => m, () => draw(true));
  const TEST = { leaked: (r) => r.leaks > 0, shared: (r) => r.shared > 1, weak: (r) => r.weak };
  const wrong = (r) => (r.leaks > 0 ? ['high', 'Leaked', `Seen ${count(r.leaks)} times in known leaks. Change it.`] : r.shared > 1 ? ['medium', 'Reused', `Used on ${r.shared} sites. If one leaks it, all are open.`] : r.weak ? ['medium', 'Weak', 'Easy to guess. Let me make you a better one.'] : null);

  const file = h('input', { type: 'file', accept: '.csv,text/csv', hidden: true, onchange: async () => { if (file.files[0]) { picked = true; send('key_import', { text: await file.files[0].text() }); file.value = ''; } } });
  const importer = () => h('div.card.bring', null, h('b', null, 'Bring your passwords from another browser'),
    h('ol', null, h('li', null, 'In Chrome, open ', h('b', null, 'Settings, Google Password Manager, Settings'), ' and choose ', h('b', null, 'Export passwords'), '. Edge, Firefox and Bitwarden have the same under their password settings.'), h('li', null, 'Choose the CSV file here.'), h('li', null, 'Delete that file afterwards and empty the Recycle Bin. Anyone who opens it can read every password.')),
    said && h('p.said', { role: 'status' }, said),
    h('div.acts', null, h('button.btn.main', { onclick: () => file.click() }, picked ? 'Choose another file' : 'Choose the file'), h('button.btn', { onclick: () => { bring = false; said = ''; picked = false; draw(true); } }, picked ? 'Done' : 'Cancel')));

  const form = (r) => {
    const box = (label, value, more) => h('input', { value, 'aria-label': label, placeholder: label, autocomplete: 'off', spellcheck: false, ...more });
    const host = box('Website', r.host || ''), user = box('Name or email', r.user || ''), note = box('Note', r.note || ''), pass = box(r.id ? 'New password, or leave empty' : 'Password', '', { className: 'mono' });
    const save = () => { if (!host.value.trim()) return host.focus(); if (!r.id && !pass.value) return pass.focus(); send('key_set', { id: r.id || 0, host: host.value, user: user.value, note: note.value, pass: pass.value }); open.delete(r.id); edit = -1; draw(true); };
    fresh = (v) => { pass.value = v; };
    for (const i of [host, user, note, pass]) i.onkeydown = (e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') { edit = -1; draw(true); } };
    return h('div.edit', null, host, user, h('div.two', null, pass, h('button.btn', { onclick: () => send('key_invent') }, 'Make one')), note,
      h('div.acts', null, h('button.btn.main', { onclick: save }, 'Save'), h('button.btn', { onclick: () => { edit = -1; draw(true); } }, 'Cancel'), r.id && h('span.grow'), r.id && r.before && h('button.btn', { title: 'The password before the last change', onclick: () => send('key_show', { id: r.id, before: true }) }, 'Show the old one'), r.id && twice('Forget', 'Yes, forget it', () => { send('key_forget', { id: r.id }); edit = -1; })));
  };
  let fresh = () => {};
  const copy = (r, what) => (e) => { const b = e.currentTarget; send('key_copy', { id: r.id, what }); b.replaceChildren(icon('check')); setTimeout(() => b.replaceChildren(icon(what === 'user' ? 'people' : 'copy')), 1400); };
  const row = (r) => {
    const w = wrong(r), on = open.get(r.id);
    return h('div.key', null, h('div.line', null, favicon('', r.host.replace(/^www\./, '')), h('div.grow', null, h('button.name.cut', { title: 'Open ' + r.host, onclick: () => send('open', { url: 'https://' + r.host + '/' }) }, r.host.replace(/^www\./, '')), h('div.soft.cut', null, r.user || 'No name', r.note && h('span.faint', null, '  ' + r.note))),
      on !== undefined && h('span.mono.pass', null, on), w && h('span.pow.' + w[0], { title: w[2] }, w[1]),
      h('div.side', null, iconBtn('eye', on === undefined ? 'Show password' : 'Hide password', () => { if (on === undefined) send('key_show', { id: r.id }); else { open.delete(r.id); draw(true); } }),
        r.user && iconBtn('people', 'Copy name', copy(r, 'user')), iconBtn('copy', 'Copy password. It leaves the clipboard after a minute', copy(r, 'pass')), iconBtn('dots', 'Change', () => { edit = edit === r.id ? -1 : r.id; draw(true); }))), edit === r.id && form(r));
  };
  const list = h('div');
  const fillList = () => {
    const hits = k.rows.filter((r) => (r.host + ' ' + r.user + ' ' + r.note).toLowerCase().includes(words) && (!only || TEST[only](r))).sort((a, b) => a.host.replace(/^www\./, '').localeCompare(b.host.replace(/^www\./, '')) || a.user.localeCompare(b.user));
    list.replaceChildren(hits.length ? h('div.card', null, ...hits.slice(0, 400).map(row), hits.length > 400 && h('div.empty', null, `${hits.length - 400} more. Search to find them.`)) : none(k.rows.length ? 'Nothing matches.' : 'No passwords yet. Sign in somewhere and I will offer to keep it, or import them from your old browser.'));
  };
  const search = h('input.q', { placeholder: 'Search passwords', 'aria-label': 'Search passwords', oninput: () => { words = search.value.trim().toLowerCase(); fillList(); } });
  const health = () => {
    const n = (t) => k.rows.filter(TEST[t]).length, never = k.rows.some((r) => r.leaks < 0), bad = k.rows.filter(wrong).length;
    const chip = (t, name) => n(t) > 0 && h('button.chip' + (only === t ? '.on' : ''), { 'aria-pressed': String(only === t), onclick: () => { only = only === t ? '' : t; draw(true); } }, h('b', null, n(t)), ' ' + name);
    return h('div.card.guard' + (bad ? '.off' : ''), null, icon(bad ? 'alert' : 'check'), h('div.grow', null, h('b', null, bad ? `${bad} of ${k.rows.length} need a better password` : never ? 'No weak or reused passwords' : 'All of them look good'),
      h('div.soft', { role: 'status' }, k.failed ? 'The leak check did not get an answer. Try again later.' : k.checking ? 'Checking known leaks…' : never ? 'Not all are checked against known leaks. Only five letters of a scrambled print are sent, never a password.' : 'Checked against known leaks.'), bad > 0 && h('div.chips', null, chip('leaked', 'leaked'), chip('shared', 'reused'), chip('weak', 'weak'))),
      h('button.btn', { disabled: !!k.checking, onclick: () => send('key_leaks') }, 'Check for leaks'));
  };
  function draw(force) {
    const sign = JSON.stringify([m, k]);
    if (!force && (sign === drawn || (edit >= 0 && drawn && m.state === 'open'))) return;
    drawn = sign;
    const at = main.scrollTop, [pic, title, text, off] = guards(m.lock || ''), usable = m.state === 'open' && !m.code, was = document.activeElement === search;
    const out = [head('Passwords', usable && h('button.btn', { onclick: () => { edit = edit === 0 ? -1 : 0; draw(true); } }, 'Add'), usable && !bring && h('button.btn', { onclick: () => { bring = true; draw(true); } }, 'Import'), usable && h('button.btn', { onclick: () => send('you_lock') }, 'Lock now'))];
    if (m.note) out.push(h('div.say', { role: 'status' }, m.note));
    out.push(...gate('Your passwords, kept by you', 'I save them when you say so, sign you in with a click, and make up strong ones for new sites.', [point('eye', 'A password is only ever typed on the site it belongs to, and only when you say so'), point('shield', 'Tells you which ones are weak, reused or leaked')]));
    if (usable) {
      if (bring) out.push(importer());
      if (edit === 0) out.push(h('div.card.key', { style: 'margin-bottom:14px' }, form({})));
      if (k.rows.length) out.push(health(), search);
      fillList();
      out.push(list, h('h3', null, 'How they are kept'), h('div.card.guard' + (off ? '.off' : ''), null, icon(pic), h('div.grow', null, h('b', null, title), h('div.soft', null, text))));
    }
    if (k.never.length && m.state !== 'none') out.push(h('h3', null, 'Never offered on'), h('div.card', null, ...k.never.map((x) => h('div.it', null, h('span.grow.cut', null, x), h('button.btn', { onclick: () => send('key_allow', { host: x }) }, 'Offer again')))));
    out.push(...safety());
    main.replaceChildren(file, ...out.filter(Boolean));
    main.scrollTop = at;
    if (was) search.focus();
  }
  on('you', (x) => { if (x.state !== 'open') { open.clear(); edit = -1; } m = x; draw(); });
  on('keys', (x) => { k = x; if (only && !k.rows.some(TEST[only])) only = ''; draw(); });
  on('key_shown', (x) => { open.set(x.id, x.value); if (edit === x.id) edit = -1; draw(true); setTimeout(() => { if (open.delete(x.id) && edit < 0) draw(true); }, 30000); });
  on('key_fresh', (x) => fresh(x.value));
  on('key_imported', (x) => {
    const n = (c, one, many) => `${count(c)} ${c === 1 ? one : many}`;
    said = x.bad ? 'That is not a password list I can read. It should be a CSV file with columns for the address, name and password.' : [n(x.added, 'password added.', 'passwords added.'), x.same && `${count(x.same)} were already here.`, x.kept && `${n(x.kept, 'was', 'were')} here with a different password, so I kept yours.`, 'Now delete the file.'].filter(Boolean).join(' ');
    bring = picked = true; draw(true);
  });
  send('you'); send('keys');
}
