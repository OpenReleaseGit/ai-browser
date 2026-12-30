'use strict';
const APPS = [['Gmail', 'gmail', 'mail.google.com'], ['Drive', 'drive', 'drive.google.com'], ['Docs', 'docs', 'docs.google.com/document/'], ['Sheets', 'sheets', 'docs.google.com/spreadsheets/'], ['Slides', 'slides', 'docs.google.com/presentation/'], ['Calendar', 'calendar', 'calendar.google.com'], ['Meet', 'meet', 'meet.google.com'], ['Chat', 'chat', 'chat.google.com'], ['Photos', 'photos', 'photos.google.com'], ['YouTube', 'youtube', 'www.youtube.com'], ['Maps', 'maps', 'www.google.com/maps'], ['Keep', 'keep', 'keep.google.com']];
const open = (u) => (e) => { const to = 'https://' + u.replace(/^https:\/\//, ''); if (e.button === 1 || e.ctrlKey) send('open', { url: to, background: true }); else send('go', { text: to }); };
$('#apps').append(...APPS.map(([name, pic, u]) => h('button', { onclick: open(u), onauxclick: open(u) }, h('img', { src: `/google/${pic}.svg`, alt: '', draggable: false }), name)));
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
  const art = m.look['look.art'] || 'dawn', want = art === 'plain' ? 'none' : `url(/art/${art}.webp)`;
  if ($('#art')._u !== want) $('#art').style.backgroundImage = $('#art')._u = want;
  time.hidden = m.look['look.greeting'] !== 'true';
  const engine = { google: 'Google', bing: 'Bing', duckduckgo: 'DuckDuckGo' }[m.look['search.engine']] || 'the web';
  url.placeholder = m.look['ai.on'] === 'true' ? `Search ${engine}, open a site, or ask` : `Search ${engine} or open a site`;
  $('#mine').replaceChildren(...m.marks.slice(0, 8).map((k) => h('button', { title: k.url, onclick: open(k.url), onauxclick: open(k.url) }, favicon(k.icon, hostOf(k.url)), h('span.cut', null, k.title))));
  $('#links').replaceChildren(h('button', { onclick: () => send('open', { url: 'glasstide://shield/' }) }, icon('shield'), m.total ? `${count(m.total)} threats and trackers stopped` : 'Threat monitor is on'));
});
// Keys pressed while the page was still opening, and typing with nothing selected, land in the box.
let got = 0;
on('caught', (m) => { url.focus(); if (m.text) { url.value = url.value.slice(0, got) + m.text + url.value.slice(got); got += m.text.length; url.setSelectionRange(9999, 9999); url.dispatchEvent(new Event('input')); } });
addEventListener('keydown', (e) => { if (document.activeElement !== url && e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) url.focus(); if (e.key === 'Escape') { url.value = ''; url.dispatchEvent(new Event('input')); } });
url.focus();
send('ready');
