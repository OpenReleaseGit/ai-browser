// The small toolkit every surface uses: messages to the core, drawing, icons, the orb.
'use strict';
const $ = (s, r = document) => r.querySelector(s);

// Requests go out one after the other so that keystrokes arrive in the order typed.
let line = Promise.resolve();
const send = (t, more) => {
  const body = JSON.stringify({ t, ...more });
  line = line.then(async () => {
    // The first call can come before the engine has settled the page's address.
    for (let i = 0; i < 25 && !(await fetch('/_core', { method: 'POST', body })).ok; i++) await new Promise((r) => setTimeout(r, 40));
  }).catch(() => {});
};
const heard = {};
const on = (t, f) => { (heard[t] ||= []).push(f); };
window.__core = (m) => { for (const f of heard[m.t] || []) f(m); };

/** Builds an element. Text always goes in as text, so nothing a website says can become markup. */
function h(tag, props, ...kids) {
  const [name, ...cls] = tag.split('.');
  const e = document.createElement(name || 'div');
  if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== 'list') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter((k) => k != null && k !== false));
  return e;
}

const ICONS = {
  globe: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM4 12h16M12 4c5 5 5 11 0 16M12 4c-5 5-5 11 0 16',
  back: 'M15 5l-7 7 7 7', fwd: 'M9 5l7 7-7 7', reload: 'M19.5 12a7.5 7.5 0 1 1-2.3-5.4M19.5 4v4h-4', x: 'M6 6l12 12M18 6L6 18',
  home: 'M4 11l8-7 8 7v8.5a.5.5 0 0 1-.5.5H15v-6H9v6H4.500a.5.5 0 0 1-.5-.5z', plus: 'M12 5v14M5 12h14',
  star: 'M12 4l2.500 5.100 5.500.8-4 3.900 1 5.500-5-2.600-5 2.600 1-5.500-4-3.900 5.500-.8z',
  shield: 'M12 3.500l7 2.500v5.500c0 4.500-3 7.700-7 9-4-1.300-7-4.500-7-9V6z', puzzle: 'M9 5.500a2 2 0 1 1 4 0V7h4v4h1.500a2 2 0 1 1 0 4H17v4.500H6V7h3z',
  down: 'M12 4v11M7 10.500l5 5 5-5M5 20h14', menu: 'M5 7h14M5 12h14M5 17h14', lock: 'M7 11h10v8.500H7zM9 11V8a3 3 0 0 1 6 0v3',
  open: 'M7 11h10v8.500H7zM9 11V8a3 3 0 0 1 5.700-1.300', alert: 'M12 4l9 16H3zM12 10v4.500M12 17.300v.1', find: 'M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13zM15.300 15.300L20 20',
  copy: 'M9 9h10.500v10.500H9zM15 9V4.500H4.500V15H9', dots: 'M5 12a.6.6 0 1 0 1.200 0 .6.6 0 1 0-1.200 0M11.400 12a.6.6 0 1 0 1.200 0 .6.6 0 1 0-1.200 0M17.800 12a.6.6 0 1 0 1.200 0 .6.6 0 1 0-1.200 0',
  bag: 'M5.500 8.500h13l1 11.500h-15zM9 11V7.500a3 3 0 0 1 6 0V11',
  clock: 'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM12 8v4.300l3 1.700', gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 3v2.500M12 18.500V21M3 12h2.500M18.500 12H21M5.600 5.600l1.800 1.800M16.600 16.600l1.800 1.800M18.400 5.600l-1.800 1.800M7.400 16.600l-1.800 1.800',
  mask: 'M4 8.500c5-2 11-2 16 0 0 5-2 8-4.500 8-2 0-2-2-3.500-2s-1.500 2-3.500 2C6 16.500 4 13.500 4 8.500zM8 11.500h2M14 11.500h2', sound: 'M5 9.500v5h3l4 3.500V6L8 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11',
  mute: 'M5 9.500v5h3l4 3.500V6L8 9.500zM16 10l4 4M20 10l-4 4', pin: 'M9 4h6l-1 6 3 3H7l3-3zM12 13v7', print: 'M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z', code: 'M9 7l-5 5 5 5M15 7l5 5-5 5',
  mail: 'M4 6h16v12H4zM4 7l8 6 8-6', folder: 'M4 6h5.500l2 2H20v11H4z', doc: 'M7 3.500h7l4 4V20.500H7zM10 11h5M10 14.500h5', sheet: 'M5 5h14v14H5zM5 10h14M5 14.500h14M10.500 5v14', cal: 'M5 6h14v14H5zM5 10h14M9 4v3M15 4v3',
  play: 'M4 7.500C4 6 5 5.500 6.500 5.500h11C19 5.500 20 6 20 7.500v9c0 1.500-1 2-2.500 2h-11C5 18.500 4 18 4 16.500zM10.300 9.300v5.400l4.500-2.700z', cam: 'M4 7h11v10H4zM15 11l5-3v8l-5-3', photo: 'M4 5h16v14H4zM4 16l5-5 4 4 2.500-2.500L20 17M15.500 9v.1',
  map: 'M12 21s6.500-6 6.500-11a6.500 6.500 0 0 0-13 0c0 5 6.500 11 6.500 11zM12 12.300a2.300 2.300 0 1 0 0-4.600 2.300 2.300 0 0 0 0 4.600z', mic: 'M12 14.500a3 3 0 0 0 3-3v-4a3 3 0 0 0-6 0v4a3 3 0 0 0 3 3zM6 11.500a6 6 0 0 0 12 0M12 17.500V21',
  up: 'M12 19V5M6 11l6-6 6 6', stop: 'M7.500 7.500h9v9h-9z', check: 'M5 12.500l4.500 4.500L19 7.500', trash: 'M5 7h14M9.500 7V4.500h5V7M7 7l1 13h8l1-13', min: 'M6 12h12', max: 'M7 7h10v10H7z', restore: 'M7 9.500h7.500V17H7zM9.500 9.500V7H17v7.500h-2.500',
  veil: 'M6 20V11a6 6 0 0 1 12 0v9l-3-2-3 2-3-2zM10 11v.1M14 11v.1',
  drag: 'M12 4v16M4 12h16', shelf: 'M4 6h16v8H4zM7 18h10',
  net: 'M12 8.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM6 20.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM18 20.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM10.800 8.300L7.200 15.700M13.200 8.300l3.600 7.400', side: 'M4 5h16v14H4zM14 5v14', under: 'M4 5h16v14H4zM4 13.500h16', apart: 'M4 8h11v11H4zM9 8V5h11v11h-5',
  apps: 'M5.3 6a.7.7 0 1 0 1.4 0 .7.7 0 1 0-1.4 0M11.3 6a.7.7 0 1 0 1.4 0 .7.7 0 1 0-1.4 0M17.3 6a.7.7 0 1 0 1.4 0 .7.7 0 1 0-1.4 0M5.3 12a.7.7 0 1 0 1.4 0 .7.7 0 1 0-1.4 0M11.3 12a.7.7 0 1 0 1.4 0 .7.7 0 1 0-1.4 0M17.3 12a.7.7 0 1 0 1.4 0 .7.7 0 1 0-1.4 0M5.3 18a.7.7 0 1 0 1.4 0 .7.7 0 1 0-1.4 0M11.3 18a.7.7 0 1 0 1.4 0 .7.7 0 1 0-1.4 0M17.3 18a.7.7 0 1 0 1.4 0 .7.7 0 1 0-1.4 0',
  grid: 'M4.500 5h6v6h-6zM13.500 5h6v6h-6zM4.500 14h6v5.500h-6zM13.500 14h6v5.500h-6z', enter: 'M19 6v6a2 2 0 0 1-2 2H6M10 10l-4 4 4 4', moon: 'M19 14.500A8 8 0 0 1 9.500 5a7.500 7.500 0 1 0 9.500 9.500z',
  people: 'M9 11.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM3 19.500c0-3.300 2.700-5.500 6-5.500s6 2.200 6 5.500M15.500 4.900a3.500 3.500 0 0 1 0 6.300M17.500 14.500c2.100.8 3.500 2.600 3.500 5',
  chat: 'M5 5.500h14v10H11l-4 4v-4H5z', brush: 'M14 4l6 6-8 8H6v-6zM12 6l6 6', loop: 'M5 11a7 7 0 0 1 12-4l2 2M19 5v4h-4M19 13a7 7 0 0 1-12 4l-2-2M5 19v-4h4', bolt: 'M13 3L5 13.500h6L10 21l8-10.500h-6z', key: 'M8 15.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM11.500 12H20v3.500M16.500 12v2.500', eye: 'M3 12c2.500-4 5.500-6 9-6s6.500 2 9 6c-2.500 4-5.500 6-9 6s-6.500-2-9-6zM12 14.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z', power: 'M12 4v8M7.500 6.500a7 7 0 1 0 9 0',
};
function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i'); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = `<path d="${ICONS[name]}"/>`;
  return s;
}
/** Puts text on the clipboard, and leaves the keyboard where it was. */
function copy(text) { const was = document.activeElement, c = h('input', { value: text, style: 'position:fixed;left:-999px' }); document.body.append(c); c.select(); document.execCommand('copy'); c.remove(); was?.focus?.(); }
const iconBtn = (name, label, act, more) => h('button.icon', { title: label, 'aria-label': label, onclick: act, ...more }, icon(name));

/** The assistant: a small world with daylight on its edge. `set('think')` and friends pick what it does. */
let orbs = 0;
function orb(size, plain) {
  const t = document.createElement('div'), n = 'o' + orbs++;
  t.innerHTML = `<svg class="orb" viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true"><defs>
    <radialGradient id="${n}b" cx=".5" cy=".5" r=".5"><stop stop-color="#0a0c12"/><stop offset=".8" stop-color="#0d1017"/><stop offset="1" stop-color="#1d2433"/></radialGradient>
    <linearGradient id="${n}l" x1="0" y1=".3" x2="1" y2=".7"><stop stop-color="#36b6ff"/><stop offset=".42" stop-color="#d9f4ff"/><stop offset=".55" stop-color="#fff"/><stop offset=".72" stop-color="#ffb08e"/><stop offset="1" stop-color="#ff4d1a"/></linearGradient>
    <radialGradient id="${n}h" cx=".5" cy=".5" r=".5"><stop offset=".72" stop-color="#bfeaff" stop-opacity=".5"/><stop offset="1" stop-color="#bfeaff" stop-opacity="0"/></radialGradient>
    <mask id="${n}m"><rect width="64" height="64" fill="#fff"/><circle cx="32" cy="38.500" r="24.500" fill="#000"/></mask></defs>
    <circle class="ring" cx="32" cy="32" r="26" fill="none" stroke="#8fdcff" stroke-width="2"/>
    <g class="day"><circle class="halo" cx="32" cy="30" r="31" fill="url(#${n}h)" opacity=".5" mask="url(#${n}m)"/></g>
    <circle cx="32" cy="32" r="25" fill="url(#${n}b)"/>
    <g class="day"><circle cx="32" cy="32" r="26" fill="url(#${n}l)" mask="url(#${n}m)"/></g>
    ${plain ? '' : '<g class="eyes"><g class="eye"><rect x="23" y="27" width="5.500" height="11" rx="2.750" fill="#fff"/><rect x="35.500" y="27" width="5.500" height="11" rx="2.750" fill="#fff"/></g></g>'}</svg>`;
  const e = t.firstChild;
  let mood = '';
  e.set = (m) => { if (m === mood) return; mood = m; e.setAttribute('class', 'orb ' + m); };
  const blink = () => {
    if (!document.hidden && document.documentElement.classList.contains('moves')) {
      e.classList.add('blink'); setTimeout(() => e.classList.remove('blink'), 130);
    }
    setTimeout(blink, 4000 + Math.random() * 5000);
  };
  if (!plain) setTimeout(blink, 2500);
  return e;
}

/** An account's picture: its first letter on its color. */
const COLORS = ['ice', 'ember', 'green', 'violet', 'rose', 'gold'];
const face = (a, size = 22) => h('span.face.c-' + (COLORS.includes(a.color) ? a.color : 'ice'), { style: `width:${size}px;height:${size}px;font-size:${Math.round(size * .5)}px`, 'aria-hidden': 'true' }, ([...a.name.trim()][0] || '?').toUpperCase());
/** Six dots to pick a color from. */
function dots(now, pick) {
  const all = COLORS.map((c) => h('button.dot.c-' + c, { type: 'button', role: 'radio', title: c[0].toUpperCase() + c.slice(1), 'aria-label': c, 'aria-checked': String(c === now), onclick: () => { all.forEach((e, i) => e.setAttribute('aria-checked', String(COLORS[i] === c))); pick(c); } }));
  return h('div.dots', { role: 'radiogroup', 'aria-label': 'Color' }, ...all);
}

const broken = new Set();
function favicon(url, title) {
  const letter = () => h('span.fav.letter', null, (title || '').replace(/^www\./, '').trim()[0] || '·');
  if (!url || broken.has(url) || !/^(https:|data:image)/.test(url)) return letter();
  const i = h('img.fav', { src: url, alt: '', draggable: false });
  i.onerror = () => { broken.add(url); i.replaceWith(letter()); };
  return i;
}
const hostOf = (u) => { try { return new URL(u).host; } catch { return ''; } };
const size = (n) => n < 0 ? '' : n < 1000 ? n + ' B' : n < 1e6 ? (n / 1e3).toFixed(0) + ' KB' : n < 1e9 ? (n / 1e6).toFixed(1) + ' MB' : (n / 1e9).toFixed(2) + ' GB';
const count = (n) => n.toLocaleString();
const ago = (s) => {
  const d = Date.now() / 1000 - s;
  return d < 60 ? 'Just now' : d < 3600 ? Math.floor(d / 60) + ' min ago' : new Date(s * 1000).toLocaleString([], d < 86400 ? { hour: 'numeric', minute: '2-digit' } : { month: 'short', day: 'numeric' });
};

const dark = matchMedia('(prefers-color-scheme: dark)');
let look = {};
function dress() {
  const r = document.documentElement, t = look['look.theme'];
  r.dataset.theme = t === 'dark' || (t !== 'light' && dark.matches) ? 'dark' : 'light';
  r.dataset.accent = look['look.accent'] || 'ice';
  r.classList.toggle('moves', look['look.motion'] !== 'false' && !matchMedia('(prefers-reduced-motion: reduce)').matches);
}
dark.addEventListener('change', dress);
dress();
on('state', (m) => { look = m.look; dress(); });
addEventListener('contextmenu', (e) => { if (!/INPUT|TEXTAREA/.test(e.target.tagName) && !getSelection().toString()) e.preventDefault(); });

// Who made it: a small mark on the new tab page and under the settings menu.
const madeBy = () => h('button.made', { title: 'github.com/OpenReleaseGit', onclick: () => send('open', { url: 'https://github.com/OpenReleaseGit' }) }, 'Made by', h('img', { src: '/brand/openrelease.png', alt: 'OpenRelease', draggable: false }));
