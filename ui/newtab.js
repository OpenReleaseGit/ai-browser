'use strict';
const APPS = [['Gmail', 'gmail', 'mail.google.com'], ['Drive', 'drive', 'drive.google.com'], ['Docs', 'docs', 'docs.google.com/document/'], ['Sheets', 'sheets', 'docs.google.com/spreadsheets/'], ['Slides', 'slides', 'docs.google.com/presentation/'], ['Calendar', 'calendar', 'calendar.google.com'], ['Meet', 'meet', 'meet.google.com'], ['Chat', 'chat', 'chat.google.com'], ['Photos', 'photos', 'photos.google.com'], ['YouTube', 'youtube', 'www.youtube.com'], ['Maps', 'maps', 'www.google.com/maps'], ['Keep', 'keep', 'keep.google.com']];
const open = (u) => (e) => { u = 'https://' + u.replace(/^https:\/\//, ''); if (e.button === 1 || e.ctrlKey) send('open', { url: u, background: true }); else send('go', { text: u }); };
$('#apps').append(...APPS.map(([name, pic, u]) => h('button', { onclick: open(u), onauxclick: open(u) }, h('img', { src: `/google/${pic}.svg`, alt: '', draggable: false }), name)));
$('#made').append(madeBy());
const time = $('#time'), day = $('#day');
function tick() {
  const d = new Date();
  time.textContent = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M/i, '');
  day.textContent = d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
  setTimeout(tick, (60 - d.getSeconds()) * 1000 + 50);
}
tick();
on('state', (m) => {
  paint(m, 'top left');
  time.hidden = day.hidden = m.look['look.greeting'] !== 'true';
  $('#mine').replaceChildren(...m.marks.slice(0, 8).map((k) => h('button', { title: k.url, onclick: open(k.url), onauxclick: open(k.url) }, favicon(k.icon, hostOf(k.url)), h('span.cut', null, k.title))));
  $('#links').replaceChildren(h('button', { onclick: () => send('open', { url: 'glasstide://shield/' }) }, icon('shield'), m.total ? `${count(m.total)} threats and trackers stopped` : 'Threat monitor is on'));
});
// Typing anywhere goes to the address bar, which is the only place to type.
addEventListener('keydown', (e) => { if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); send('type', { text: e.key }); } });
send('ready');
