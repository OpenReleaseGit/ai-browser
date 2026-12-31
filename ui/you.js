'use strict';
// The person's own details: what is known, how it is guarded, and the switch to erase it all.
const GROUPED = [['Name', /^name\./], ['Contact', /^(email|phone|fax|website|linkedin)/], ['Address', /^address\./], ['About you', /^(birthday|gender|nationality|work\.)/], ['Private', null], ['Learned from forms', /./]];
const START = [['name.first', 'First name'], ['name.middle', 'Middle name'], ['name.last', 'Last name'], ['email', 'Email'], ['phone', 'Phone'], ['address.line1', 'Address'], ['address.line2', 'Apartment or suite'], ['address.city', 'City'], ['address.state', 'State or province'], ['address.zip', 'ZIP or postal code'], ['address.country', 'Country'], ['birthday', 'Date of birth'], ['work.company', 'Company'], ['work.title', 'Job title']];
function YOU() {
  let m = { state: '', facts: [] }, drawn = '';
  const { guards, point, twice, gate, safety } = VAULT(() => m, () => draw(true));
  const bare = new Set();  // private values the person asked to see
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
  const pdf = () => h('button.btn', { onclick: () => send('open', { url: 'glasstide://pdf/' }) }, 'Fill in a PDF');
  function draw(force) {
    const sign = JSON.stringify(m);
    if (!force && (sign === drawn || (main.contains(document.activeElement) && document.activeElement.tagName === 'INPUT' && m.state === 'open' && document.activeElement.value && drawn && document.activeElement.closest('.adder')))) return;
    const at = main.scrollTop;
    drawn = sign;
    const [pic, title, words, off] = guards(m.lock), out = [head('Your details', m.state === 'open' && pdf(), m.state === 'open' && h('button.btn', { onclick: () => send('you_lock') }, 'Lock now'))];
    if (m.note) out.push(h('div.say', { role: 'status' }, m.note));
    out.push(...gate('Type it once, never again', 'I remember what you put in forms and fill in the next one for you, on websites and in PDFs.', [point('eye', 'You see every field before I fill it in. Boxes a page hides are left alone'), point('mask', 'Card security codes and one-time codes are never kept')]));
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
    out.push(...safety());
    main.replaceChildren(...out.filter(Boolean));
    main.scrollTop = at;
  }
  on('you', (x) => { if (x.state !== 'open') bare.clear(); m = x; draw(); });
  send('you');
}
