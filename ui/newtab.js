'use strict';
const APPS = [['Gmail', 'mail', 'mail.google.com'], ['Drive', 'folder', 'drive.google.com'], ['Docs', 'doc', 'docs.google.com'], ['Sheets', 'sheet', 'sheets.google.com'], ['Calendar', 'cal', 'calendar.google.com'], ['YouTube', 'play', 'www.youtube.com'], ['Meet', 'cam', 'meet.google.com'], ['Maps', 'map', 'maps.google.com']];
const open = (u) => (e) => e.button === 1 || e.ctrlKey ? send('open', { url: 'https://' + u.replace(/^https:\/\//, ''), background: true }) : send('go', { text: u });
$('#apps').append(...APPS.map(([name, pic, u]) => h('button', { onclick: open(u), onauxclick: open(u) }, icon(pic), name)));
$('#search').prepend(icon('find'));
$('#search').onsubmit = (e) => { e.preventDefault(); if ($('#q').value.trim()) send('go', { text: $('#q').value }); };
const b = bird(66), time = h('time'), day = h('p');
b.addEventListener('click', () => { b.set('hello'); setTimeout(() => b.set(''), 1200); });
$('#top').append(time, day, b);
function tick() {
  const d = new Date();
  time.textContent = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }).replace(/\s?[AP]M/i, '');
  day.textContent = d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
  setTimeout(tick, (60 - d.getSeconds()) * 1000 + 50);
}
tick();
on('state', (m) => {
  time.hidden = day.hidden = m.look['look.greeting'] !== 'true';
  $('#q').placeholder = 'Search ' + ({ google: 'Google', bing: 'Bing', duckduckgo: 'DuckDuckGo' }[m.look['search.engine']] || 'the web') + ' or type an address';
  $('#mine').replaceChildren(...m.marks.slice(0, 8).map((k) => h('button', { title: k.url, onclick: open(k.url), onauxclick: open(k.url) }, favicon(k.icon, hostOf(k.url)), h('span.cut', null, k.title))));
  $('#foot').replaceChildren(h('button', { onclick: () => send('open', { url: 'kinglet://shield/' }) }, icon('shield'), m.total ? `${count(m.total)} ads, trackers and threats stopped` : 'Threat monitor is on'));
});
$('#q').focus();
send('ready');
