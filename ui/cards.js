'use strict';
// One picture per tab, turned a little toward the middle like panes around a table.
const cards = new Map(), pictures = new Map();
function makeCard(t) {
  const e = h('div.card.born', { role: 'tab' }, h('div.shot'), h('div.name', null, h('span.pic'), h('span.cut')), h('button.x', { 'aria-label': 'Close tab', onclick: (v) => { v.stopPropagation(); send('tab_close', { id: t.id }); } }, icon('x')));
  e.addEventListener('pointerdown', (v) => { if (!v.button && !v.target.closest('button')) grab(e, t.id, v); });
  e.addEventListener('auxclick', (v) => v.button === 1 && send('tab_close', { id: t.id }));
  e.addEventListener('contextmenu', (v) => window.cardMenu && cardMenu(t.id, v));
  requestAnimationFrame(() => requestAnimationFrame(() => e.classList.remove('born')));
  return e;
}
function grab(e, id, start) {
  let moved = false, to = -1;
  const all = [...cards.entries()].map(([k, n]) => [k, n.getBoundingClientRect()]), from = tabsNow.findIndex((t) => t.id === id);
  e.setPointerCapture(start.pointerId);
  const move = (v) => {
    const dx = v.clientX - start.clientX;
    if (!moved && Math.abs(dx) < 8) return;
    moved = true; e.classList.add('drag'); e.style.transform = `translate(${dx}px, -6px) scale(1.05)`;
    to = tabsNow.filter((t) => { const r = all.find(([k]) => k === t.id)?.[1]; return r && t.id !== id && r.left + r.width / 2 < v.clientX; }).length;
  };
  const up = () => {
    e.removeEventListener('pointermove', move); e.classList.remove('drag'); e.style.transform = '';
    if (!moved) { send('tab_show', { id }); window.picked && picked(); } else if (to >= 0 && to !== from) send('tab_move', { id, to });
  };
  e.addEventListener('pointermove', move);
  e.addEventListener('pointerup', up, { once: true });
  e.addEventListener('pointercancel', up, { once: true });
}
let tabsNow = [];
function drawCards(tabs, active) {
  const list = $('#cards');
  tabsNow = tabs;
  for (const [id, n] of cards) if (!tabs.some((t) => t.id === id)) { n.remove(); cards.delete(id); }
  const mid = (tabs.length - 1) / 2;
  tabs.forEach((t, i) => {
    let e = cards.get(t.id);
    if (!e) cards.set(t.id, (e = makeCard(t)));
    if (list.children[i] !== e) list.insertBefore(e, list.children[i] || null);
    const off = tabs.length > 1 ? (i - mid) / Math.max(mid, 1.5) : 0;
    e.style.setProperty('--turn', (-off * 21).toFixed(1) + 'deg');
    e.style.setProperty('--deep', (Math.abs(off) * 14 - 14).toFixed(0) + 'px');
    for (const k of ['sealed', 'asleep']) e.classList.toggle(k, !!t[k]);
    e.classList.toggle('on', t.id === active);
    const own = t.url.startsWith('glasstide:'), name = t.title || hostOf(t.url) || 'New tab', pic = t.loading ? 'spin' : t.live ? 'cam' : t.muted ? 'mute' : t.playing ? 'sound' : t.sealed ? 'mask' : own ? 'own' : t.icon || name;
    $('.name .cut', e).textContent = name; e.title = t.asleep ? name + '\nAsleep. Uses no memory.' : name;
    if (e._pic !== pic) {
      e._pic = pic;
      $('.pic', e).replaceChildren(pic === 'spin' ? h('div.spin') : ['cam', 'mute', 'sound', 'mask'].includes(pic) ? icon(pic) : own ? '' : favicon(t.icon, hostOf(t.url)));
      if (pic !== 'spin') $('.shot', e).replaceChildren(own ? drop(38) : favicon(t.icon, hostOf(t.url)));
    }
    picture(t.id);
  });
  const now = cards.get(active);
  if (now && list.scrollWidth > list.clientWidth) now.scrollIntoView({ inline: 'center', block: 'nearest' });
}
function picture(id) {
  const e = cards.get(id), data = pictures.get(id);
  if (!e || !data || e._data === data) return;
  e._data = data;
  const s = $('.shot', e); s.style.backgroundImage = `url(${data})`; s.classList.add('has');
}
on('thumb', (m) => { pictures.set(m.id, m.data); picture(m.id); });
