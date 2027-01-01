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
/** Where the same words can be sent. Tab goes from one to the next. The first is the person's own search engine. */
const PLACES = [
  { id: 'web', name: 'Web', pic: 'find' }, { id: 'youtube', name: 'YouTube', img: 'youtube', url: 'https://www.youtube.com/results?search_query=%s' }, { id: 'images', name: 'Images', pic: 'photo', url: 'https://www.google.com/search?udm=2&q=%s' },
  { id: 'maps', name: 'Maps', img: 'maps', url: 'https://www.google.com/maps/search/%s' }, { id: 'drive', name: 'Drive', img: 'drive', url: 'https://drive.google.com/drive/search?q=%s' }, { id: 'gmail', name: 'Gmail', img: 'gmail', url: 'https://mail.google.com/mail/u/0/#search/%s' },
  { id: 'ask', name: 'ChatGPT', ask: true },
];
const UNITS = (() => {
  const u = {}, add = (kind, more) => { for (const [names, n] of more) for (const w of names.split(' ')) u[w] = { kind, n, name: names.split(' ')[0] }; };
  add('length', [['mm', .001], ['cm', .01], ['m meter meters metre metres', 1], ['km kilometer kilometers kilometre kilometres', 1000], ['in inch inches', .0254], ['ft foot feet', .3048], ['yd yard yards', .9144], ['mi mile miles', 1609.344]]);
  add('weight', [['mg', 1e-6], ['g gram grams', .001], ['kg kilo kilos kilogram kilograms', 1], ['oz ounce ounces', .028349523125], ['lb lbs pound pounds', .45359237]]);
  add('volume', [['ml', .001], ['l liter liters litre litres', 1], ['cup cups', .2365882365], ['pt pint pints', .473176473], ['gal gallon gallons', 3.785411784]]);
  add('speed', [['km/h kmh kph', 1 / 3.6], ['mph', .44704], ['m/s', 1]]);
  add('heat', [['\u00b0C c celsius', 0], ['\u00b0F f fahrenheit', 0]]);
  return u;
})();
/** Sums and units, worked out here without asking anyone. Null when `text` is neither. */
function answer(text) {
  const t = text.trim().toLowerCase().replace(/,(?=\d{3}(\D|$))/g, '').replace(/=$/, '').trim(), say = (n) => Number.isFinite(n) ? n.toLocaleString([], { maximumSignificantDigits: 10 }) : null;
  const c = /^(-?[\d.]+)\s*([a-z°/]+)\s+(?:in|to|as)\s+([a-z°/]+)$/.exec(t);
  if (c) {
    const a = UNITS[c[2]] || UNITS[c[2].replace('°', '')], b = UNITS[c[3]] || UNITS[c[3].replace('°', '')], n = +c[1];
    if (!a || !b || a.kind !== b.kind || a === b || Number.isNaN(n)) return null;
    const v = a.kind !== 'heat' ? n * a.n / b.n : a.name === b.name ? n : a.name.endsWith('C') ? n * 9 / 5 + 32 : (n - 32) * 5 / 9;
    return `${(+v.toPrecision(6)).toLocaleString([], { maximumFractionDigits: 6 })} ${b.name}`;
  }
  const m = t.replace(/\s*%\s*of\s+/g, '/100*').replace(/[×x](?=[\s\d(.-])/g, '*').replace(/÷/g, '/').replace(/\s+/g, '');
  // Only what is plainly a sum: not a date, a phone number, a version or a network address.
  if (m.length > 80 || !/^[\d.+\-*/^()%]+$/.test(m) || !/\d[)%]*[+\-*/^]+[(\-]*[\d.]/.test(m) || /\d\.\d+\.|^\d+[-/]\d+[-/]\d+$|^\+?\d{3,}-\d{3,}/.test(m)) return null;
  let i = 0;
  const atom = () => { if (m[i] === '-') { i++; return -power(); } if (m[i] === '(') { i++; const v = sum(); if (m[i++] !== ')') throw 0; return v; } const n = /^(\d+\.?\d*|\.\d+)/.exec(m.slice(i)); if (!n) throw 0; i += n[0].length; return +n[0]; };
  const cent = () => { let v = atom(); while (m[i] === '%') { i++; v /= 100; } return v; };
  const power = () => { const v = cent(); if (m[i] !== '^') return v; i++; return v ** power(); };
  const times = () => { let v = power(); for (;;) { if (m[i] === '*') { i++; v *= power(); } else if (m[i] === '/') { i++; v /= power(); } else return v; } };
  const sum = () => { let v = times(); for (;;) { if (m[i] === '+') { i++; v += times(); } else if (m[i] === '-') { i++; v -= times(); } else return v; } };
  try { const v = sum(); return i === m.length ? say(+v.toPrecision(12)) : null; } catch { return null; }
}
/** `idle` gives the rows for an empty box, `about` the buttons for the page that is open, `picture` a tab's picture. */
function omni(input, list, { done = () => {}, resized = () => {}, idle = () => [], held = () => null, about = () => [], picture = () => '' } = {}) {
  let rows = [], at = 0, kept = '', asked = '', aiOn = true, spot = '', place = PLACES[0], got = null;
  const short = (u) => u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
  const places = () => PLACES.filter((p) => !p.ask || aiOn);
  const pick = (r, e = {}) => {
    if (!r) return;
    if (r.kind === 'sum') { copy(r.title); input.focus(); r.note = 'Copied'; draw(); return; }
    done();
    if (r.kind === 'tab') send('tab_show', { id: r.id });
    else if (r.kind === 'do') send(r.t, r.more);
    else if (r.kind === 'ask') send('ask_ai', { text: r.text });
    else if (e.altKey || e.ctrlKey || e.button === 1) send('open', { url: r.url });
    else send('go', { text: r.url });
  };
  // What was typed stands back, what it leads to stands out.
  const marked = (title) => {
    const words = asked.trim().toLowerCase().split(/\s+/).filter((w) => w.length > 1).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    if (!words.length) return title;
    return title.split(new RegExp(`(${words.join('|')})`, 'gi')).map((p, i) => (i % 2 ? h('b', null, p) : p));
  };
  const hover = (i) => (e) => { const p = e.screenX + ',' + e.screenY, moved = spot && spot !== p; spot = p; if (moved && at !== i) { at = i; mark(); } };
  const draw = () => {
    at = Math.min(at, Math.max(0, rows.length - 1));
    const out = [], idly = !asked.trim() || !!held(), pills = idly ? about() : [];
    if (pills.length) out.push(h('div.pills', null, ...pills.map((p) => h('button.pill', { tabIndex: -1, onmousedown: (e) => e.preventDefault(), onclick: () => { if (!p.stay) done(); p.f(); } }, icon(p.pic), p.title))));
    let part = '', box = null;
    rows.forEach((r, i) => {
      const how = { tabIndex: -1, 'data-i': i, onpointermove: hover(i), onmousedown: (e) => e.preventDefault(), onclick: (e) => pick(r, e), onauxclick: (e) => pick(r, e) }, cls = (i === at ? '.at' : '');
      if ((r.part || '') !== part) { part = r.part || ''; box = null; if (part) out.push(h('div.part', null, part)); }
      if (r.card) {
        if (!box) out.push(box = h('div.cards'));
        const pic = picture(r.id);
        box.append(h('button.card.pick' + cls, how, h('span.shot', { style: pic ? `background-image:url(${pic})` : '' }, !pic && (r.url.startsWith('glasstide:') ? orb(30, true) : favicon(r.icon, hostOf(r.url)))), h('span.cut', null, r.title || short(r.url))));
        return;
      }
      if (r.kind === 'sum') { out.push(h('button.sum.pick' + cls, how, h('span.cut', null, r.title), h('span.tag', null, r.note || 'Press to copy'))); return; }
      const pic = r.kind === 'tab' || r.kind === 'mark' ? favicon(r.icon, hostOf(r.url)) : r.kind === 'ask' ? orb(18, true) : r.img ? h('img.mini', { src: `/google/${r.img}.svg`, alt: '' }) : icon({ search: r.pic || 'find', history: 'clock', do: r.pic, go: 'globe' }[r.kind] || 'find');
      const side = r.side ? h('span.tag', null, r.side) : r.kind === 'do' ? r.keys && h('kbd', null, r.keys) : r.kind === 'tab' ? h('span.tag', null, 'Switch to tab') : r.kind === 'ask' ? h('span.tag', null, 'Ask ChatGPT') : r.kind === 'search' || r.kind === 'go' ? null : h('span.soft.cut.from', null, short(r.url));
      out.push(h('button.o.pick' + cls, how, h('span.oi', null, pic), h('span.cut.ot', null, r.kind === 'ask' || i === 0 ? r.title || short(r.url) : marked(r.title || short(r.url))), h('span.grow'), side, h('span.enter', null, icon('enter'))));
    });
    if (!idly) out.push(h('div.places', null, ...places().map((p) => h('button.place' + (p === place ? '.on' : ''), { tabIndex: -1, title: `Search ${p.name}`, onmousedown: (e) => e.preventDefault(), onclick: () => { place = p; at = 0; input.value = asked; build(got); } }, p.img ? h('img.mini', { src: `/google/${p.img}.svg`, alt: '' }) : p.ask ? orb(16, true) : icon(p.pic), h('span', null, p.name))), h('span.grow'), h('kbd', null, 'Tab')));
    list.replaceChildren(...out);
    list.hidden = !out.length;
    resized();
  };
  const mark = () => { for (const e of list.querySelectorAll('.pick')) e.classList.toggle('at', +e.dataset.i === at); };
  // Moving through the list puts each row in the box, ready to edit. The first row is what was typed.
  const step = (by) => {
    if (!rows.length) return;
    at = at < 0 ? (by > 0 ? 0 : rows.length - 1) : (at + by + rows.length) % rows.length; mark();
    const r = rows[at];
    input.value = !asked.trim() ? (r.kind === 'tab' || r.kind === 'do' ? kept : short(r.url)) : at === 0 ? asked : r.kind === 'search' || r.kind === 'ask' ? r.title : r.kind === 'do' || r.kind === 'sum' ? asked : short(r.url);
    input.setSelectionRange(9999, 9999);
  };
  const build = (m) => {
    got = m;
    const w = (asked || input.value).trim(), low = w.toLowerCase();
    const as = held();
    if (!w || as) { rows = [...(as || []), ...idle()]; at = -1; kept = input.value; draw(); return; }  // nothing is chosen yet: Enter loads the address in the box
    if (place.ask) { rows = [{ kind: 'ask', title: w, text: w }]; draw(); return; }
    if (place.url) {
      const to = (t) => ({ kind: 'search', title: t, url: place.url.replace('%s', encodeURIComponent(t)), img: place.img, pic: place.pic });
      const more = (m || []).filter((r) => r.kind === 'search' && r.title.toLowerCase() !== low).slice(0, 6);
      rows = [{ ...to(w), side: `Search ${place.name}` }, ...more.map((r) => to(r.title))]; draw(); return;
    }
    const acts = DO.filter(([n]) => low.length > 1 && n.toLowerCase().split(' ').some((p) => p.startsWith(low)) || (low.length > 2 && n.toLowerCase().startsWith(low))).slice(0, 2).map(([title, pic, t, more, keys]) => ({ kind: 'do', title, pic, t, more, keys, part: 'Do' }));
    const [first, ...rest] = m || [{ kind: 'search', title: w, url: w }], sum = answer(w);
    const ask = aiOn && w.length > 3 && !/^\S+\.\S+$/.test(w) && !sum ? [{ kind: 'ask', title: w, text: w }] : [];
    // A question is for the assistant first; anything else can still be asked from the end of the list.
    const wonder = /\?$|^(how|what|why|when|who|where|which|can|should|is|are|does|do|explain|summari[sz]e|compare)\s.+\s/i.test(w);
    // What this person knows already comes before what strangers search for.
    const mine = rest.filter((r) => r.kind !== 'search').slice(0, 4).map((r) => ({ ...r, part: 'Yours' })), web = rest.filter((r) => r.kind === 'search').slice(0, Math.max(2, 6 - mine.length - acts.length)).map((r) => ({ ...r, part: 'Suggestions' }));
    rows = [{ ...first, side: first.kind === 'go' ? 'Open' : 'Search' }, ...(sum ? [{ kind: 'sum', title: sum }] : []), ...(wonder ? ask : []), ...mine, ...web, ...acts, ...(wonder ? [] : ask.map((r) => ({ ...r, part: 'Do' })))];
    draw();
  };
  input.addEventListener('input', (e) => { const back = /^delete/.test(e.inputType || '') || input.selectionEnd < input.value.length; at = 0; asked = input.value; if (!asked.trim()) place = PLACES[0]; if (asked.trim()) send('suggest', { text: asked, back }); build(place.url ? got : null); });
  input.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'Tab' && asked.trim()) { e.preventDefault(); const all = places(), n = all.indexOf(place); place = all[(n + (e.shiftKey ? -1 : 1) + all.length) % all.length]; at = 0; input.value = asked; build(got); }
    else if (e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey && rows.length)) { e.preventDefault(); step(1); }
    else if (e.key === 'ArrowUp' || e.key === 'Tab') { e.preventDefault(); step(-1); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      const w = input.value.trim();
      if (e.ctrlKey && place === PLACES[0] && /^[\w-]+$/.test(asked.trim())) { done(); send('go', { text: `www.${asked.trim()}.com` }); } else if (rows[at]) pick(rows[at], e); else if (w) { done(); send('go', { text: w }); }
    }
  });
  on('rows', (m) => {
    if (m.text !== asked || at || !asked.trim()) return;
    const plain = input.value === asked, end = input.selectionEnd === input.value.length;
    if (!plain && !(m.fill && input.selectionStart === asked.length)) return;
    build(m.rows);
    // Finishes the address and selects what it added, so the next letter simply replaces it.
    const from = asked.replace(/^https?:\/\//i, '').replace(/^www\./i, '');
    if (place === PLACES[0] && plain && end && m.fill && m.fill.length > from.length && m.fill.toLowerCase().startsWith(from.toLowerCase())) { input.value = asked + m.fill.slice(from.length); input.setSelectionRange(asked.length, input.value.length); }
  });
  on('state', (m) => { aiOn = m.look['ai.on'] === 'true'; });
  return { draw: () => build(), reset: () => { at = 0; spot = ''; asked = ''; place = PLACES[0]; got = null; build(); }, again: draw };
}
