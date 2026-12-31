'use strict';
/** The shopping list page. The core sends the whole list each time something changes. */
const STOCK = { in: 'In stock', low: 'Almost gone', out: 'Sold out', soon: 'Not out yet' };
const cash = (n, cur) => { if (n < 0) return ''; try { return new Intl.NumberFormat([], cur ? { style: 'currency', currency: cur } : { minimumFractionDigits: 2 }).format(n / 100); } catch { return `${(n / 100).toFixed(2)} ${cur}`; } };
const store = (u) => hostOf(u).replace(/^www\./, '');
const chip = (o) => o.stock ? h('span.stock.' + o.stock, null, o.left > 0 ? `${o.left} left` : STOCK[o.stock]) : null;

function shopping() {
  let m = { items: [], news: [] }, late = null;
  const open = new Set();
  const box = h('input.q', { placeholder: 'Add something, or paste the address of a product', 'aria-label': 'Add to the list', spellcheck: false, onkeydown: (e) => { if (e.key === 'Enter' && box.value.trim()) { send('shop_add', { text: box.value }); box.value = ''; } } });
  const clear = h('button.btn', { onclick: () => send('shop_clear') }, 'Remove bought'), undo = h('button.btn', { onclick: () => send('shop_undo') }, 'Undo');
  main.append(head('Shopping', undo, clear), h('div.add', null, box), holder);

  const set = (id, key) => (e) => send('shop_set', { id, key, value: e.target.value });
  const enter = (e) => { if (e.key === 'Enter') e.target.blur(); };
  function offer(o, it) {
    const busy = m.reading === o.id, soon = m.waiting.includes(o.id);
    const lows = o.past.filter((p) => p.price >= 0).sort((a, b) => a.price - b.price), low = lows[0];
    const say = busy ? 'Reading the page now' : soon ? 'Will be read in a moment' : o.note ? o.note : o.at ? 'Read ' + ago(o.at).toLowerCase() : o.found ? 'Found by the assistant, not read by the browser yet' : 'Not read yet';
    const facts = [say, low && low.price < o.price ? `lowest seen ${cash(low.price, o.currency)} on ${new Date(low.at * 1000).toLocaleDateString([], { month: 'short', day: 'numeric' })}` : '', o.spot && o.seen ? `the page says "${o.seen}"` : ''].filter(Boolean).join(', ');
    return h('div.offer', null, h('div.grow', null, h('div', { style: 'display:flex;gap:8px;align-items:center' }, h('a.cut', { href: o.url, title: o.url, onclick: (e) => { e.preventDefault(); send('open', { url: o.url }); } }, store(o.url)), chip(o), it.best === o.id && it.offers.length > 1 && h('span.won', null, 'Cheapest'), o.risk >= 40 && h('span.stock.out', null, 'Address looks suspicious')), h('div.soft' + (o.note && !busy && !soon ? '.warn' : ''), null, facts)),
      h('div.cost', null, cash(o.price, o.currency) || '–', o.ship >= 0 && h('small', null, o.ship ? `+ ${cash(o.ship, o.currency)} delivery` : 'free delivery')),
      iconBtn('reload', 'Read the page again', () => send('offer_check', { id: o.id }), { disabled: busy || soon }),
      h('span', { title: 'Tell me when the stock or price changes' }, flip(o.watch, (on) => send('offer_watch', { id: o.id, on }), 'Watch ' + store(o.url))),
      iconBtn('x', 'Remove this store', () => send('offer_drop', { id: o.id })));
  }
  function item(it) {
    const o = it.offers.find((x) => x.id === it.best) || it.offers[0], on = open.has(it.id), watching = it.offers.some((x) => x.watch);
    const img = it.image ? h('img.pic', { src: it.image, alt: '', referrerPolicy: 'no-referrer', onerror: (e) => e.target.replaceWith(h('span.pic.none', null, icon('bag'))) }) : h('span.pic.none', null, icon('bag'));
    const toggle = () => { if (on) open.delete(it.id); else open.add(it.id); draw(); };
    return h('div.buy' + (on ? '.open' : '') + (it.done ? '.done' : ''), null,
      h('div.top', null, h('button.tick', { role: 'checkbox', 'aria-checked': String(it.done), 'aria-label': 'Bought ' + it.name, onclick: () => send('shop_set', { id: it.id, key: 'done', value: String(!it.done) }) }, icon('check')), img,
        h('div.grow', null, h('button.name.cut', { title: it.name, 'aria-expanded': String(on), onclick: toggle }, it.many > 1 ? `${it.many} × ` : '', it.name),
          h('div.sub', null, o && o.price >= 0 && h('b', null, cash(o.price, o.currency)), o && h('span.cut', null, store(o.url)), o && chip(o), watching && !it.done && h('span', { title: 'Being watched', style: 'display:flex' }, Object.assign(icon('eye'), { style: 'width:15px;height:15px' })), o && o.price < 0 && o.note && h('span.cut', null, o.note), !o && h('span.cut', null, it.note || 'No store yet'))),
        m.ai && !it.done && h('button.btn', { onclick: () => send('shop_find', { id: it.id }) }, 'Find cheapest'),
        iconBtn('fwd', on ? 'Close' : 'Details', toggle, { className: 'icon chev' })),
      on && h('div.more', null,
        h('div.fields', null, h('label.wide', null, 'Name', h('input', { value: it.name, onchange: set(it.id, 'name'), onkeydown: enter })), h('label', null, 'How many', h('input.few', { type: 'number', min: 1, max: 999, value: it.many, onchange: set(it.id, 'many'), onkeydown: enter })),
          h('label', null, 'Tell me at or under', h('input.cash', { inputMode: 'decimal', placeholder: 'any drop', value: it.target >= 0 ? (it.target / 100).toFixed(2) : '', onchange: set(it.id, 'target'), onkeydown: enter })), h('label.wide', null, 'Note', h('input', { value: it.note, placeholder: 'Size, color, brand', onchange: set(it.id, 'note'), onkeydown: enter }))),
        it.offers.length ? h('div', null, ...it.offers.map((x) => offer(x, it))) : h('div.soft', null, 'No store yet. Open a product page and press the bag in the strip', m.ai ? ', or let the assistant look.' : '.'),
        h('div', { style: 'display:flex;gap:8px' }, h('button.btn', { onclick: () => send('open', { url: 'https://www.google.com/search?udm=28&q=' + encodeURIComponent(it.name) }) }, 'See it on Google Shopping'), h('button.btn.bad', { onclick: () => send('shop_drop', { id: it.id }) }, 'Remove'))));
  }
  function total() {
    const sums = {}; let known = 0; const want = m.items.filter((i) => !i.done);
    for (const it of want) { const o = it.offers.find((x) => x.id === it.best); if (o) { known++; sums[o.currency] = (sums[o.currency] || 0) + o.price * it.many + Math.max(o.ship, 0); } }
    const k = Object.entries(sums);
    return known > 1 && h('div.sum', null, h('span', null, `${known === want.length ? 'Everything' : `${known} of ${want.length} things`} at the cheapest price found: `, h('b', null, k.map(([c, n]) => cash(n, c)).join(' + '))));
  }
  function draw() {
    const all = [...m.items.filter((i) => !i.done), ...m.items.filter((i) => i.done)];
    undo.hidden = !m.undo; clear.hidden = !m.items.some((i) => i.done);
    holder.replaceChildren(...[all.length ? h('div.card', null, ...all.map(item)) : none('Nothing on the list. Type something above, or press the bag in the strip on any product page.'), all.length && total(),
      all.length && h('p.faint', { style: 'margin:12px 4px 0' }, `Watched pages are read every ${m.every} minutes while the browser is open.`),
      m.news.length && h('div.head', { style: 'margin:30px 0 8px' }, h('h3', { style: 'margin:0;flex:1' }, 'What changed'), h('button.btn', { onclick: () => send('news_clear') }, 'Clear')),
      m.news.length && h('div.card', null, ...m.news.slice().reverse().map((n) => h('div.it', null, h('span.lvl' + (n.kind === 'gone' ? '.danger' : n.kind === 'low' ? '.warning' : '')), h('div.grow.cut', null, n.url ? link(n.url, n.title) : n.title, h('span.soft', null, '  ' + n.detail)), h('span.faint', null, ago(n.at)))))].filter(Boolean));
  }
  // Redrawing would take away what is being typed, so it waits until that is finished.
  const typing = () => holder.contains(document.activeElement) && document.activeElement.tagName === 'INPUT';
  holder.addEventListener('focusout', () => setTimeout(() => { if (late && !typing()) { m = late; late = null; draw(); } }, 60));
  on('shop', (x) => { if (typing()) late = x; else { m = x; draw(); } if (x.news.length && document.hasFocus()) send('shop_seen'); });
  addEventListener('focus', () => send('shop_seen'));
  send('shop'); box.focus();
}
