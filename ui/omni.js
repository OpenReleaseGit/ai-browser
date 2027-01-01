'use strict';
/** The one box you type into: addresses, searches, open tabs, pages you visited, and things to do.
 *  Lives in the command bar and on the new tab page. */
const DO = [
  ['New tab', 'plus', 'tab_new', {}, 'Ctrl+T'], ['New sealed tab', 'mask', 'tab_new', { sealed: true }, 'Ctrl+Shift+N'], ['New masked tab', 'veil', 'mask_new', {}, 'Ctrl+Shift+K'], ['Reopen closed tab', 'reload', 'tab_reopen', {}, 'Ctrl+Shift+T'], ['Show all tabs', 'grid', 'grid', {}, 'Ctrl+Shift+A'],
  ['Settings', 'gear', 'open', { url: 'glasstide://settings/' }, 'Ctrl+,'], ['Downloads', 'down', 'open', { url: 'glasstide://downloads/' }, 'Ctrl+J'], ['History', 'clock', 'open', { url: 'glasstide://history/' }, 'Ctrl+H'], ['Bookmarks', 'star', 'open', { url: 'glasstide://bookmarks/' }, 'Ctrl+Shift+O'],
  ['Google apps', 'apps', 'pop', { kind: 'apps', x: 99999, w: 372 }], ['Shopping list', 'bag', 'open', { url: 'glasstide://shopping/' }],
  ['Switch account', 'people', 'key', { key: 'CS+M' }, 'Ctrl+Shift+M'], ['Extensions', 'puzzle', 'open', { url: 'glasstide://extensions/' }], ['Threat monitor', 'shield', 'open', { url: 'glasstide://shield/' }], ['Bookmark this page', 'star', 'mark', {}, 'Ctrl+D'], ['Find in page', 'find', 'key', { key: 'C+F' }, 'Ctrl+F'],
  ['Print', 'print', 'key', { key: 'C+P' }, 'Ctrl+P'], ['Full screen', 'max', 'win', { op: 'full' }, 'F11'], ['Check for updates', 'reload', 'update_check', {}], ['Developer tools', 'code', 'key', { key: 'F12' }, 'F12'],
];
function omni(input, list, { done = () => {}, resized = () => {}, idle = () => [], held = () => null } = {}) {
  let rows = [], at = 0, asked = '', aiOn = true, spot = '';
  const short = (u) => u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
  const pick = (r, e = {}) => {
    if (!r) return;
    done();
    if (r.kind === 'tab') send('tab_show', { id: r.id });
    else if (r.kind === 'do') send(r.t, r.more);
    else if (r.kind === 'ask') send('ask_ai', { text: r.text });
    else if (e.altKey || e.ctrlKey || e.button === 1) send('open', { url: r.url });
    else send('go', { text: r.url });
  };
  const draw = () => {
    at = Math.min(at, Math.max(0, rows.length - 1));
    list.replaceChildren(...rows.map((r, i) => {
      const pic = r.kind === 'tab' || r.kind === 'mark' ? favicon(r.icon, hostOf(r.url)) : r.kind === 'ask' ? orb(18, true) : icon({ search: 'find', history: 'clock', do: r.pic, go: 'fwd' }[r.kind] || 'find');
      const side = r.kind === 'do' ? r.keys && h('kbd', null, r.keys) : r.kind === 'tab' ? h('span.tag', null, 'Open tab') : r.kind === 'go' ? h('span.tag', null, 'Go') : r.kind === 'ask' ? h('span.tag', null, 'Ask ChatGPT') : r.kind === 'search' ? null : h('span.soft.cut.from', null, short(r.url));
      return h('button.o' + (i === at ? '.at' : ''), { tabIndex: -1, onpointermove: (e) => { const p = e.screenX + ',' + e.screenY, moved = spot && spot !== p; spot = p; if (moved && at !== i) { at = i; mark(); } }, onmousedown: (e) => e.preventDefault(), onclick: (e) => pick(r, e), onauxclick: (e) => pick(r, e) }, h('span.oi', null, pic), h('span.cut.ot', null, r.title || short(r.url)), h('span.grow'), side);
    }));
    list.hidden = !rows.length;
    resized();
  };
  const mark = () => [...list.children].forEach((e, i) => e.classList.toggle('at', i === at));
  // Moving through the list puts each row in the box, ready to edit. The first row is what was typed.
  const step = (by) => {
    if (!rows.length) return;
    at = (at + by + rows.length) % rows.length; mark();
    const r = rows[at];
    input.value = at === 0 ? asked || r.url : r.kind === 'search' || r.kind === 'ask' ? r.title : r.kind === 'do' ? asked : short(r.url);
    input.setSelectionRange(9999, 9999);
  };
  const build = (m) => {
    const w = (asked || input.value).trim(), low = w.toLowerCase();
    const as = held();
    if (!w || as) { rows = [...(as || []), ...idle()]; draw(); return; }
    const acts = DO.filter(([n]) => low.length > 1 && n.toLowerCase().split(' ').some((p) => p.startsWith(low)) || (low.length > 2 && n.toLowerCase().startsWith(low))).slice(0, 2).map(([title, pic, t, more, keys]) => ({ kind: 'do', title, pic, t, more, keys }));
    const [first, ...rest] = m || [{ kind: 'search', title: w, url: w }];
    const ask = aiOn && w.length > 3 && !/^\S+\.\S+$/.test(w) ? [{ kind: 'ask', title: w, text: w }] : [];
    // A question is for the assistant first; anything else can still be asked from the end of the list.
    const wonder = /\?$|^(how|what|why|when|who|where|which|can|should|is|are|does|do|explain|summari[sz]e|compare)\s.+\s/i.test(w);
    rows = wonder ? [first, ...ask, ...acts, ...rest].slice(0, 9) : [first, ...acts, ...rest.slice(0, 8 - acts.length - ask.length), ...ask];
    draw();
  };
  input.addEventListener('input', (e) => { const back = /^delete/.test(e.inputType || '') || input.selectionEnd < input.value.length; at = 0; asked = input.value; if (asked.trim()) send('suggest', { text: asked, back }); build(); });
  input.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey && rows.length)) { e.preventDefault(); step(1); }
    else if (e.key === 'ArrowUp' || e.key === 'Tab') { e.preventDefault(); step(-1); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      const w = input.value.trim();
      if (e.ctrlKey && /^[\w-]+$/.test(asked.trim())) { done(); send('go', { text: `www.${asked.trim()}.com` }); } else if (rows.length) pick(rows[at], e); else if (w) { done(); send('go', { text: w }); }
    }
  });
  on('rows', (m) => {
    if (m.text !== asked || at || !asked.trim()) return;
    const plain = input.value === asked, end = input.selectionEnd === input.value.length;
    if (!plain && !(m.fill && input.selectionStart === asked.length)) return;
    build(m.rows);
    // Finishes the address and selects what it added, so the next letter simply replaces it.
    const from = asked.replace(/^https?:\/\//i, '').replace(/^www\./i, '');
    if (plain && end && m.fill && m.fill.length > from.length && m.fill.toLowerCase().startsWith(from.toLowerCase())) { input.value = asked + m.fill.slice(from.length); input.setSelectionRange(asked.length, input.value.length); }
  });
  on('state', (m) => { aiOn = m.look['ai.on'] === 'true'; });
  return { draw: () => build(), reset: () => { at = 0; spot = ''; asked = ''; build(); } };
}
