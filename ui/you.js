'use strict';
// The person's own details: what is known, how it is guarded, and the switch to erase it all.
const GROUPED = [['Name', /^name\./], ['Contact', /^(email|phone|fax|website|linkedin)/], ['Address', /^address\./], ['About you', /^(birthday|gender|nationality|work\.)/], ['Private', null], ['Learned from forms', /./]];
const START = [['name.first', 'First name'], ['name.middle', 'Middle name'], ['name.last', 'Last name'], ['email', 'Email'], ['phone', 'Phone'], ['address.line1', 'Address'], ['address.line2', 'Apartment or suite'], ['address.city', 'City'], ['address.state', 'State or province'], ['address.zip', 'ZIP or postal code'], ['address.country', 'Country'], ['birthday', 'Date of birth'], ['work.company', 'Company'], ['work.title', 'Job title']];
function YOU() {
  let m = { state: '', facts: [] }, recover = false, drawn = '';
  const bare = new Set();  // private values the person asked to see
  const guards = (lock) => {
    const hello = /hello/.test(lock), chip = /chip/.test(lock);
    if (/plain/.test(lock)) return ['open', 'Not encrypted on this system', 'This development build only keeps the file from other users of this computer.', true];
    const how = [hello && 'Windows Hello', chip && 'this PC\'s security chip', 'your Windows account'].filter(Boolean);
    return ['lock', 'Encrypted, and locked to ' + (how.length > 1 ? how.slice(0, -1).join(', ') + ' and ' + how.at(-1) : how[0]), hello ? 'Opening it takes your face, finger or PIN. Another program that reads the file gets nothing, and a changed file is refused.' : 'Windows Hello is not set up on this PC, so it opens without asking you. Set up a PIN, face or fingerprint in Windows, then erase and set this up again for the strongest protection.', !hello];
  };
  const point = (pic, words) => h('div', null, icon(pic), h('span', null, words));
  const row = (key, label, f) => {
    const vals = f ? f.values : [''], secret = f && f.secret && !bare.has(key);
    const box = (v, i) => {
      const e = h('input', { value: v, type: secret ? 'password' : 'text', placeholder: 'Add', autocomplete: 'off', spellcheck: false, 'aria-label': label, readOnly: !!secret,
        onchange: () => { if (e.value.trim() !== v) send('you_set', { key, label, value: e.value, old: v }); }, onkeydown: (k) => k.key === 'Enter' && e.blur() });
      return h('div.val', null, e, vals.length > 1 && (i ? h('button.use', { onclick: () => send('you_first', { key, value: v }), title: 'Fill this one in from now on' }, 'Use this') : h('span.use', null, 'Filled in')));
    };
    return h('div.fact', null, h('span', { title: f && f.site ? 'Learned on ' + f.site : '' }, label), h('div.vals', null, ...vals.map(box)),
      h('div.side', null, f && f.secret && iconBtn('eye', secret ? 'Show' : 'Hide', () => { secret ? bare.add(key) : bare.delete(key); draw(true); }), f && iconBtn('trash', 'Forget', () => { for (const v of f.values) send('you_set', { key, label, value: '', old: v }); })));
  };
  const adder = () => {
    const what = h('input', { placeholder: 'What is it', 'aria-label': 'What is it' }), v = h('input', { placeholder: 'Your answer', 'aria-label': 'Your answer', autocomplete: 'off' });
    const add = () => { if (what.value.trim() && v.value.trim()) { send('you_set', { key: '', label: what.value, value: v.value }); what.value = v.value = ''; what.focus(); } };
    what.onkeydown = v.onkeydown = (e) => { if (e.key === 'Enter') add(); };
    return h('div.adder', null, what, v, h('button.btn', { onclick: add }, 'Add'));
  };
  const recovery = () => {
    const i = h('input', { placeholder: 'XXXX-XXXX-XXXX-…', 'aria-label': 'Recovery code', spellcheck: false, autocomplete: 'off' }), go = () => i.value.trim() && send('you_open', { code: i.value });
    i.onkeydown = (e) => { if (e.key === 'Enter') go(); };
    return h('div.rec', null, i, h('button.btn.main', { onclick: go, disabled: m.busy }, 'Open'));
  };
  const twice = (words, sure, act) => { let on = false; const b = h('button.btn.bad', { onclick: () => { if (on) act(); else { on = true; b.textContent = sure; setTimeout(() => { on = false; b.textContent = words; }, 5000); } } }, words); return b; };
  const pdf = () => h('button.btn', { onclick: () => send('open', { url: 'glasstide://pdf/' }) }, 'Fill in a PDF');
  function draw(force) {
    const sign = JSON.stringify(m);
    if (!force && (sign === drawn || (main.contains(document.activeElement) && document.activeElement.tagName === 'INPUT' && m.state === 'open' && document.activeElement.value && drawn && document.activeElement.closest('.adder')))) return;
    const at = main.scrollTop;
    drawn = sign;
    const [pic, title, words, off] = guards(m.lock), out = [head('Your details', m.state === 'open' && pdf(), m.state === 'open' && h('button.btn', { onclick: () => send('you_lock') }, 'Lock now'))];
    if (m.note) out.push(h('div.say', { role: 'status' }, m.note));
    if (m.code) out.push(h('div.card.lockup', null, icon('key'), h('h3', null, 'Your recovery code'), h('p', null, 'Keep this somewhere other than this PC. It is the only way back in after a Windows PIN reset or on a new computer, and it is shown just this once.'), h('div.code', null, m.code), h('div.acts', null, h('button.btn', { onclick: (e) => { navigator.clipboard.writeText(m.code); e.currentTarget.textContent = 'Copied'; } }, 'Copy'), h('button.btn.main', { onclick: () => send('you_code_done') }, 'I saved it'))));
    else if (m.state === 'none') out.push(h('div.card.lockup', null, icon('shield'), h('h3', null, 'Type it once, never again'), h('p', null, 'I remember what you put in forms and fill in the next one for you, on websites and in PDFs.'),
      h('div.points', null, point('lock', /hello/.test(m.lock) ? 'Encrypted on this PC and opened with Windows Hello' + (/chip/.test(m.lock) ? ', with a key held by the PC\'s security chip' : '') : title), point('eye', 'You see every field before I fill it in. Boxes a page hides are left alone'), point('mask', 'Passwords, card security codes and one-time codes are never kept'), point('chat', 'Never sent to the assistant or to anyone else')),
      h('button.btn.main', { onclick: () => send('you_make'), disabled: m.busy }, m.busy ? 'Waiting for Windows…' : 'Set it up')));
    else if (m.state !== 'open') out.push(h('div.card.lockup', null, icon(m.state === 'broken' ? 'alert' : 'lock'), h('h3', null, m.state === 'broken' ? 'I will not open this file' : 'Locked'), h('p', null, m.state === 'broken' ? 'Something other than this browser changed it. If you have a copy, put it back. Otherwise erase it and start again.' : 'Your details are encrypted on this PC.'),
      m.state !== 'broken' && (recover || /recovery code/.test(m.note) ? recovery() : [h('button.btn.main', { onclick: () => send('you_open', { code: '' }), disabled: m.busy }, m.busy ? 'Waiting for you…' : 'Unlock'), h('button.quiet', { onclick: () => { recover = true; draw(true); } }, 'Use a recovery code')])));
    if (m.state === 'open' && !m.code) {
      out.push(h('div.card.guard' + (off ? '.off' : ''), null, icon(pic), h('div.grow', null, h('b', null, title), h('div.soft', null, words))));
      const left = new Map(m.facts.map((f) => [f.key, f]));
      for (const [name, match] of GROUPED) {
        const rows = [];
        for (const [k, l] of START) if (match && !name.startsWith('Learned') && match.test(k)) { rows.push(row(k, l, left.get(k))); left.delete(k); }
        for (const [k, f] of [...left]) if (match ? match.test(k) && !f.secret : f.secret) { rows.push(row(k, f.label, f)); left.delete(k); }
        const last = name.startsWith('Learned');
        if (rows.length || last) out.push(h('h3', null, last ? 'Everything else' : name), h('div.card', null, ...rows, last && adder()));
      }
    }
    if (m.state === 'open' || m.state === 'locked' || m.state === 'broken') if (!m.code) out.push(h('h3', null, 'Safety'), h('div.card', null,
      m.state === 'open' && extra('Recovery code', 'Makes a new code. The old one stops working.', h('button.btn', { onclick: () => send('you_code'), disabled: m.busy }, 'New code')),
      extra('Erase everything', 'Deletes the file from this PC. This cannot be undone.', twice('Erase', 'Yes, erase it', () => send('you_erase')))));
    main.replaceChildren(...out.filter(Boolean));
    main.scrollTop = at;
  }
  on('you', (x) => { if (x.state === 'open') recover = false; else bare.clear(); m = x; draw(); });
  send('you');
}
