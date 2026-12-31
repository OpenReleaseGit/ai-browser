'use strict';
// The strip above docked developer tools: resize, move, close, and what the network watch thinks of the page.
let dock = 'right', room = 520, tab = 0;
const top_ = $('#top'), grip = h('div', { id: 'grip', title: 'Drag to resize' }, h('span.cut', null, 'Developer tools'));
const see = h('button', { id: 'see', hidden: true, onclick: () => send('open', { url: `glasstide://network/?tab=${tab}` }) });
const spots = [['right', 'side', 'Beside the page'], ['bottom', 'under', 'Under the page'], ['window', 'apart', 'In its own window']].map(([v, pic, label]) => Object.assign(iconBtn(pic, label, () => send('set', { key: 'dev.dock', value: v })), { spot: v }));
top_.append(grip, see, ...spots, iconBtn('x', 'Close (F12)', () => send('dev', { id: tab, close: true })));

grip.onpointerdown = (e) => {
  if (e.button) return;
  const side = dock === 'right', from = side ? e.screenX : e.screenY, was = room;
  let next = 0;
  grip.setPointerCapture(e.pointerId);
  grip.onpointermove = (v) => {
    room = Math.round(Math.min(1400, Math.max(260, was + from - (side ? v.screenX : v.screenY))) / 10) * 10;
    if (!next) next = requestAnimationFrame(() => { next = 0; send('dev_size', { size: room }); });
  };
  grip.onpointerup = grip.onpointercancel = () => { grip.onpointermove = null; send('set', { key: 'dev.size', value: String(room) }); };
};
on('settings', (m) => {
  const get = (k) => m.all.find((d) => d.key === k).value;
  dock = get('dev.dock'); if (!grip.onpointermove) room = +get('dev.size');
  document.body.className = 'glass ' + dock;
  for (const b of spots) b.classList.toggle('on', b.spot === dock);
});
const ask = () => { if (tab && !document.hidden) send('network', { id: tab }); };
on('state', (m) => { if (m.active !== tab) { tab = m.active; see.hidden = true; } ask(); });
on('network', (m) => {
  if (+m.tab !== tab) return;
  const others = m.rows.filter((r) => !r.own).length, odd = m.rows.filter((r) => r.level === 1).length, bad = m.rows.filter((r) => r.level === 2).length;
  see.hidden = !m.on || !m.rows.length;
  see.className = bad ? 'bad' : odd ? 'warn' : '';
  see.textContent = bad ? `${bad} risky` : odd ? `${odd} unusual` : `${others} other ${others === 1 ? 'site' : 'sites'}`;
  see.title = 'What this page talks to';
});
setInterval(ask, 3000);
send('ready'); send('settings');
