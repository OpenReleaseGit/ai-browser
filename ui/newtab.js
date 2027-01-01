'use strict';
const open = (u) => (e) => { const to = 'https://' + u.replace(/^https:\/\//, ''); if (e.button === 1 || e.ctrlKey) send('open', { url: to, background: true }); else send('go', { text: to }); };
let shown = '';
function drawApps(order) {
  if (shown === 'x' + order) return;
  shown = 'x' + order;
  $('#apps').replaceChildren(...googleApps(order).slice(0, FIRST).map((a) => h('button', { onclick: open(a.url), onauxclick: open(a.url) }, appPic(a.id), a.name)));
}
drawApps('');
$('#made').append(madeBy());
const url = $('#url'), list = $('#list');
$('#box').prepend(icon('find'));
omni(url, list, { resized: () => { $('#ask').classList.toggle('full', !list.hidden); document.body.classList.toggle('typing', !list.hidden); } });
const time = $('#time');
function tick() {
  const d = new Date();
  time.replaceChildren(h('span', null, d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })), h('span', null, d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })));
  setTimeout(tick, (60 - d.getSeconds()) * 1000 + 50);
}
tick();
on('state', (m) => {
  drawApps(m.look['look.apps'] || '');
  const art = m.look['look.art'] || 'dawn', want = art === 'plain' ? 'none' : `url(/art/${art}.webp)`;
  if ($('#art')._u !== want) $('#art').style.backgroundImage = $('#art')._u = want;
  time.hidden = m.look['look.greeting'] !== 'true';
  const engine = { google: 'Google', bing: 'Bing', duckduckgo: 'DuckDuckGo' }[m.look['search.engine']] || 'the web';
  url.placeholder = m.look['ai.on'] === 'true' ? `Search ${engine}, open a site, or ask` : `Search ${engine} or open a site`;
  $('#mine').replaceChildren(...m.marks.slice(0, 8).map((k) => h('button', { title: k.url, onclick: open(k.url), onauxclick: open(k.url) }, favicon(k.icon, hostOf(k.url)), h('span.cut', null, k.title))));
  $('#links').replaceChildren(h('button', { onclick: () => send('open', { url: 'glasstide://shield/' }) }, icon('shield'), m.total ? `${count(m.total)} threats and trackers stopped` : 'Threat monitor is on'));
});
// One quiet offer, until it is taken or turned down.
const OFFER = { bring: ['Coming from Chrome? Bring your bookmarks, history and open tabs.', 'Bring them over'], default: ['Open links from other programs in Lume.', 'Make it the default'] };
on('move', (m) => {
  $('#offer')?.remove();
  const o = OFFER[m.offer];
  if (o) document.body.append(h('aside', { id: 'offer' }, h('span', null, o[0]), h('button.btn.main', { onclick: () => send('go', { text: 'glasstide://switch/' }) }, o[1]), iconBtn('x', 'Do not offer this again', () => send('move_not'))));
});
// A tab opened from the keyboard is typed into through the command bar, which sits exactly over this box.
on('lent', () => { if (!document.hasFocus()) document.body.classList.add('lent'); });
addEventListener('focus', () => { document.body.classList.remove('lent'); url.focus(); });
addEventListener('keydown', (e) => { if (document.activeElement !== url && e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) url.focus(); if (e.key === 'Escape') { url.value = ''; url.dispatchEvent(new Event('input')); } });
url.focus();
send('ready');
send('move');
