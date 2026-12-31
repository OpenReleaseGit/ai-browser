'use strict';
// What the pages of details and of passwords share: they are two views of one encrypted file.
function VAULT(now, redraw) {
  let recover = false;
  const guards = (lock) => {
    const hello = /hello/.test(lock), chip = /chip/.test(lock);
    if (/plain/.test(lock)) return ['open', 'Not encrypted on this system', 'This development build only keeps the file from other users of this computer.', true];
    const how = [hello && 'Windows Hello', chip && 'this PC\'s security chip', 'your Windows account'].filter(Boolean);
    return ['lock', 'Encrypted, and locked to ' + (how.length > 1 ? how.slice(0, -1).join(', ') + ' and ' + how.at(-1) : how[0]), hello ? 'Opening it takes your face, finger or PIN. Another program that reads the file gets nothing, and a changed file is refused.' : 'Windows Hello is not set up on this PC, so it opens without asking you. Set up a PIN, face or fingerprint in Windows, then erase and set this up again for the strongest protection.', !hello];
  };
  const point = (pic, words) => h('div', null, icon(pic), h('span', null, words));
  const recovery = () => {
    const i = h('input', { placeholder: 'XXXX-XXXX-XXXX-…', 'aria-label': 'Recovery code', spellcheck: false, autocomplete: 'off' }), go = () => i.value.trim() && send('you_open', { code: i.value });
    i.onkeydown = (e) => { if (e.key === 'Enter') go(); };
    return h('div.rec', null, i, h('button.btn.main', { onclick: go, disabled: now().busy }, 'Open'));
  };
  const twice = (words, sure, act) => { let on = false; const b = h('button.btn.bad', { onclick: () => { if (on) act(); else { on = true; b.textContent = sure; setTimeout(() => { on = false; b.textContent = words; }, 5000); } } }, words); return b; };
  // The one card to show while the file is not set up, locked, broken, or has a new recovery code.
  const gate = (title, words, points) => {
    const m = now(), broken = m.state === 'broken';
    if (m.state === 'open') recover = false;
    if (m.code) return [h('div.card.lockup', null, icon('key'), h('h3', null, 'Your recovery code'), h('p', null, 'Keep this somewhere other than this PC. It is the only way back in after a Windows PIN reset or on a new computer, and it is shown just this once. It opens both your passwords and your details.'), h('div.code', null, m.code), h('div.acts', null, h('button.btn', { onclick: (e) => { navigator.clipboard.writeText(m.code); e.currentTarget.textContent = 'Copied'; } }, 'Copy'), h('button.btn.main', { onclick: () => send('you_code_done') }, 'I saved it')))];
    if (m.state === 'none') return [h('div.card.lockup', null, icon('shield'), h('h3', null, title), h('p', null, words),
      h('div.points', null, point('lock', /hello/.test(m.lock) ? 'Encrypted on this PC and opened with Windows Hello' + (/chip/.test(m.lock) ? ', with a key held by the PC\'s security chip' : '') : guards(m.lock)[1]), ...points, point('chat', 'Never sent to the assistant or to anyone else')),
      h('button.btn.main', { onclick: () => send('you_make'), disabled: m.busy }, m.busy ? 'Waiting for Windows…' : 'Set it up'))];
    if (m.state === 'locked' || broken) return [h('div.card.lockup', null, icon(broken ? 'alert' : 'lock'), h('h3', null, broken ? 'I will not open this file' : 'Locked'), h('p', null, broken ? 'Something other than this browser changed it. If you have a copy, put it back. Otherwise erase it and start again.' : 'Your passwords and details are encrypted on this PC.'),
      !broken && (recover || /recovery code/.test(m.note) ? recovery() : [h('button.btn.main', { onclick: () => send('you_open', { code: '' }), disabled: m.busy }, m.busy ? 'Waiting for you…' : 'Unlock'), h('button.quiet', { onclick: () => { recover = true; redraw(); } }, 'Use a recovery code')]))];
    return [];
  };
  const safety = () => {
    const m = now();
    if (m.code || !/^(open|locked|broken)$/.test(m.state)) return [];
    return [h('h3', null, 'Safety'), h('div.card', null,
      m.state === 'open' && extra('Recovery code', 'Makes a new code. The old one stops working.', h('button.btn', { onclick: () => send('you_code'), disabled: m.busy }, 'New code')),
      extra('Erase everything', 'Deletes your saved details and passwords from this PC. This cannot be undone.', twice('Erase', 'Yes, erase it all', () => send('you_erase'))))];
  };
  return { guards, point, twice, gate, safety };
}
