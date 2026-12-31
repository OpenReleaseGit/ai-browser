'use strict';
let ai = { busy: false, key: false, models: [] }, quote = '', reply = null, text = '', last = null, rec = null;
const talk = $('#talk'), say = $('#say'), b = orb(44);
$('#who').append(b);
const mood = (m, words) => { b.set(m); $('#mood').textContent = words; };
$('#tools').append(iconBtn('loop', 'Routines', () => send('open', { url: 'glasstide://routines/' })), iconBtn('clock', 'Everything the assistant did', () => send('open', { url: 'glasstide://activity/' })), iconBtn('plus', 'New conversation', () => { send('ai_new'); clear(); }), iconBtn('gear', 'Assistant settings', () => send('open', { url: 'glasstide://settings/#Assistant' })), iconBtn('x', 'Close (Ctrl+E)', () => send('panel')));

const model = h('select', { id: 'model', title: 'Model', onchange: () => send('set', { key: 'ai.model', value: model.value }) });
const mic = iconBtn('mic', 'Speak', listen, { id: 'mic', type: 'button' }), go = h('button.icon', { id: 'go', title: 'Send' }, icon('up'));
const away = iconBtn('bolt', 'Do this in the background, in its own tabs', () => { if (!say.value.trim()) { say.focus(); return; } send('job', { text: withQuote(say.value), when: clock() }); $('.hi')?.remove(); said(); }, { id: 'away', type: 'button' });
$('#row').append(model, h('div.grow'), away, mic, go);
const clock = () => new Date().toString();
const withQuote = (words) => (quote ? `About this text:\n"""\n${quote}\n"""\n${words}` : words);
const said = () => { quote = ''; $('#quote').hidden = true; say.value = ''; grow(); };

const near = () => talk.scrollHeight - talk.scrollTop - talk.clientHeight < 80;
function add(...e) { const stick = near(); $('.hi')?.remove(); talk.append(...e); if (stick) talk.scrollTop = talk.scrollHeight; }
const settle = () => { if (last) { last.classList.remove('now'); last = null; } };

function clear() {
  reply = null; last = null; talk.replaceChildren(); $('#todo').hidden = true;
  if (!ai.key) {
    talk.append(h('div.hi', null, orb(72), h('h2', null, 'Bring your ChatGPT along'),
      h('p', null, 'Sign in and I run on your own ChatGPT plan. I can read your tabs, work pages for you and find what you saw last week.'),
      ai.problem && h('div.err', null, ai.problem),
      h('button.btn.main.gpt', { onclick: () => send('ai_login') }, ai.signing ? 'Finish signing in, in the tab' : 'Continue with ChatGPT'),
      h('p.small', null, 'You sign in on OpenAI\'s own page. Lume never sees your password. Needs ChatGPT Plus or Pro.'),
      h('button.link', { onclick: byKey }, 'Use an API key instead')));
    return;
  }
  const tries = ['Summarize this page', 'Compare the tabs I have open', 'Find that page I read yesterday about…', 'Close the tabs I am done with', 'Is this site safe?'];
  talk.append(h('div.hi', null, h('h2', null, 'What should we do?'), h('p', null, 'Give me a task and I do it: open pages, click, type, and run tabs, downloads and settings. I ask before anything risky.'),
    ...tries.map((t) => h('button.try', { onclick: () => { if (t.endsWith('…')) { say.value = t.slice(0, -1) + ' '; say.focus(); } else ask(t); } }, t))));
}

function byKey() {
  const key = h('input', { type: 'password', placeholder: 'sk-…', autocomplete: 'off', 'aria-label': 'OpenAI API key' });
  const save = () => key.value.trim() && send('ai_key', { key: key.value });
  key.onkeydown = (e) => e.key === 'Enter' && save();
  talk.replaceChildren(h('div.hi', null, h('h2', null, 'Use an API key'), h('p', null, 'It is encrypted on this computer and goes only to OpenAI, which bills it apart from any ChatGPT plan.'), key,
    h('div.rowed', null, h('button.btn.main', { onclick: save }, 'Connect'), h('button.btn', { onclick: () => send('open', { url: 'https://platform.openai.com/api-keys' }) }, 'Get a key')), h('button.link', { onclick: clear }, 'Back')));
  key.focus();
}
const usage = () => send('open', { url: 'https://chatgpt.com/settings/usage' });

function ask(words) {
  if (!ai.key || ai.busy || !words.trim()) return;
  const full = withQuote(words);
  add(h('div.me', null, quote ? `“${quote.slice(0, 140)}${quote.length > 140 ? '…' : ''}”\n${words}` : words));
  talk.scrollTop = talk.scrollHeight;
  said();
  reply = null; text = ''; $('#todo').hidden = true;
  ai.busy = true;
  mood('think', 'Thinking');
  send('ai_ask', { text: full, when: clock() });
}
$('#box').onsubmit = (e) => { e.preventDefault(); if (ai.busy) send('ai_stop'); else ask(say.value); };
say.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!ai.busy) ask(say.value); } };
const grow = () => { say.style.height = 'auto'; say.style.height = say.scrollHeight + 'px'; };
say.oninput = grow;

on('ai_said', (m) => { add(h('div.me', null, m.text)); talk.scrollTop = talk.scrollHeight; reply = null; text = ''; mood('think', 'Thinking'); });
on('ai_text', (m) => {
  settle();
  if (!reply) { reply = h('div.it'); add(reply); text = ''; }
  const stick = near();
  text += m.text;
  reply.replaceChildren(...rich(text));
  if (stick) talk.scrollTop = talk.scrollHeight;
  mood('speak', 'Answering');
});
on('ai_step', (m) => { settle(); reply = null; last = h('div.step.now', null, icon('check'), h('span.cut', { title: m.text }, m.text)); add(last); mood('act', m.text); });
on('ai_error', (m) => { settle(); add(h('div.err', null, m.text)); mood('', 'Ready'); });
on('ai_stopped', () => { settle(); for (const c of talk.querySelectorAll('.ask')) c.remove(); add(h('div.step', null, icon('stop'), 'Stopped')); mood('', 'Ready'); });
on('ai_done', () => { settle(); mood('', 'Ready'); });
// Its own checklist for a longer task, kept in view above the conversation.
const steps = (m) => {
  const n = m.steps.length, at = Math.min(Math.max(m.current, 1), n + 1);
  return !n ? [] : [h('b', null, at > n ? 'All steps done' : `Step ${at} of ${n}`), h('ol', null, ...m.steps.map((t, i) => h('li' + (i + 1 < at ? '.done' : i + 1 === at ? '.now' : ''), null, i + 1 < at ? icon('check') : h('i'), h('span', null, t))))];
};
on('ai_plan', (m) => {
  const box = $('#todo'), kids = steps(m);
  box.hidden = !kids.length; box.replaceChildren(...kids);
  box.querySelector('.now')?.scrollIntoView({ block: 'nearest' });
});
// Showing it something once.
on('routines', (m) => {
  const box = $('#lesson'); box.hidden = !m.teaching;
  if (m.teaching) box.replaceChildren(h('b', null, 'Watching what you do'), h('p.soft', null, m.steps.length ? m.steps[m.steps.length - 1] : 'Go ahead and do it once, in this window.'), h('p.faint', null, `${m.steps.length} ${m.steps.length === 1 ? 'step' : 'steps'} so far. Passwords and sealed tabs are left out.`),
    h('div.rowed', null, h('button.btn.main', { onclick: () => send('open', { url: 'glasstide://routines/?taught' }) }, 'Done'), h('button.btn', { onclick: () => send('teach', { on: false }) }, 'Cancel')));
});
// Tasks handed off: one card each, folded to a line until opened.
const open = new Set();
on('jobs', (m) => {
  const box = $('#jobs'), at = box.scrollTop;
  box.hidden = !m.rows.length;
  box.replaceChildren(...m.rows.slice().reverse().map((j) => {
    const live = j.state === 'works', big = open.has(j.id) || j.state === 'asks';
    const words = { works: j.now || 'Starting', asks: 'Needs your yes', done: 'Done', failed: j.answer || 'Failed' }[j.state];
    const top = h('button.top', { 'aria-expanded': String(big), onclick: () => { open.has(j.id) ? open.delete(j.id) : open.add(j.id); heard.jobs[0](m); } }, live ? h('div.spin') : icon({ asks: 'alert', done: 'check', failed: 'x' }[j.state]), h('div.grow', null, h('b.cut', null, j.label), h('div.soft.cut', null, words)));
    const card = h('div.job.' + j.state, null, h('div.line', null, top, iconBtn(live || j.state === 'asks' ? 'stop' : 'x', live || j.state === 'asks' ? 'Stop this task' : 'Remove from the list', () => send(live || j.state === 'asks' ? 'job_stop' : 'job_dismiss', { id: j.id }))));
    if (j.ask) card.append(question(j.ask, j.id));
    if (big && j.plan && live) card.append(h('div.todo', null, ...steps(j.plan)));
    if (big && j.state === 'done') card.append(h('div.it', null, ...rich(j.answer)));
    if (big && j.tabs.length) card.append(h('button.btn', { onclick: () => send('tab_show', { id: j.tabs[j.tabs.length - 1] }) }, live ? 'Watch it work' : 'Show its last tab'));
    return card;
  }));
  box.scrollTop = at;
});
function question(m, job) {
  const answer = (yes, always) => () => send('ai_answer', { job, yes, always: !!always });
  return h('div.ask', null, h('b', null, m.what), h('p', null, m.why), h('div', null, h('button.btn.main', { onclick: answer(true) }, 'Allow'), h('button.btn', { onclick: answer(false) }, 'No'), !m.must && h('button.btn', { onclick: answer(true, true) }, 'Allow all this time')));
}
on('ai_ask', (m) => {
  settle();
  const card = h('div.ask', null, h('b', null, m.what), h('p', null, m.why));
  const answer = (yes, always) => () => { card.replaceWith(h('div.step', null, icon(yes ? 'check' : 'x'), `${yes ? 'Allowed' : 'Refused'}: ${m.what}`)); mood('think', 'Thinking'); send('ai_answer', { yes, always: !!always }); };
  card.append(h('div', null, h('button.btn.main', { onclick: answer(true) }, 'Allow'), h('button.btn', { onclick: answer(false) }, 'No'), !m.must && h('button.btn', { onclick: answer(true, true) }, 'Allow all this time')));
  add(card);
  mood('ask', 'Needs your yes');
});
on('ai', (m) => {
  const had = ai, was = ai.busy;
  ai = m;
  if (had.key !== m.key || !talk.children.length || (!m.key && (had.signing !== m.signing || had.problem !== m.problem))) clear();
  $('#box').hidden = !m.key; mic.hidden = !m.own_key;  // a plan does not cover turning speech into text
  const plan = $('#plan');
  plan.hidden = !m.plan;
  if (m.plan && !plan.children.length) plan.append('Using ChatGPT plan', h('button', { onclick: usage }, 'Manage usage'));
  if (m.plan && !had.plan && !localStorage.told) { const n = h('div.notice', null, h('div', null, h('b', null, 'You\'re using your ChatGPT plan'), h('p', null, 'What the assistant does counts toward your plan\'s usage.')), h('button.btn', { onclick: () => { localStorage.told = 1; n.remove(); } }, 'Got it')); talk.prepend(n); }
  go.replaceChildren(icon(m.busy ? 'stop' : 'up')); go.title = m.busy ? 'Stop' : 'Send';
  if (was && !m.busy && !talk.querySelector('.ask')) mood('', 'Ready');
  model.replaceChildren(...[...new Set([m.model, ...m.models])].map((x) => h('option', { value: x }, x)));
  model.value = m.model; model.hidden = !m.key;
  b.parentElement.title = m.hidden ? `${m.hidden} secrets hidden before sending` : '';
});
on('quote', (m) => { quote = m.text; const q = $('#quote'); q.hidden = false; q.textContent = quote; say.focus(); });

// Markdown, built as elements so that nothing in an answer can become live markup.
function rich(src) {
  const out = [], lines = src.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.startsWith('```')) { const c = []; while (++i < lines.length && !lines[i].startsWith('```')) c.push(lines[i]); out.push(h('pre', null, h('code', null, c.join('\n')))); }
    else if (/^\s*([-*]|\d+[.)])\s/.test(l)) {
      const list = h(/^\s*\d/.test(l) ? 'ol' : 'ul');
      while (i < lines.length && /^\s*([-*]|\d+[.)])\s/.test(lines[i])) list.append(h('li', null, ...inline(lines[i++].replace(/^\s*([-*]|\d+[.)])\s+/, ''))));
      i--; out.push(list);
    } else if (/^#{1,4}\s/.test(l)) out.push(h('h4', null, ...inline(l.replace(/^#+\s/, ''))));
    else if (l.trim()) out.push(h('p', null, ...inline(l)));
  }
  return out;
}
function inline(s) {
  const out = [];
  let at = 0;
  for (const m of s.matchAll(/`([^`]+)`|\*\*(.+?)\*\*|\[([^\]]+)\]\((https?:[^)\s]+)\)|(https?:\/\/[^\s)<>]+)/g)) {
    out.push(s.slice(at, m.index));
    at = m.index + m[0].length;
    const url = m[4] || m[5];
    // The real address shows on hover, so that a link cannot pretend to go elsewhere.
    out.push(m[1] ? h('code', null, m[1]) : m[2] ? h('strong', null, m[2]) : h('a', { href: url, title: url, onclick: (e) => { e.preventDefault(); send('open', { url }); } }, m[3] || url));
  }
  out.push(s.slice(at));
  return out;
}

async function listen() {
  if (rec) { rec.stop(); return; }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { add(h('div.err', null, 'No microphone is available.')); return; }
  const parts = [];
  rec = new MediaRecorder(stream);
  rec.ondataavailable = (e) => parts.push(e.data);
  rec.onstop = async () => {
    stream.getTracks().forEach((t) => t.stop());
    mic.classList.remove('on');
    const type = rec.mimeType; rec = null;
    mood('think', 'Writing down what you said');
    const r = new FileReader();
    r.onload = () => send('ai_listen', { audio: r.result.slice(r.result.indexOf(',') + 1), type });
    r.readAsDataURL(new Blob(parts, { type }));
  };
  rec.start();
  mic.classList.add('on');
  send('hush');
  mood('listen', 'Listening. Press the microphone to finish');
}
on('ai_heard', (m) => { if (m.ok && m.text) ask(m.text); else { mood('', 'Ready'); add(h('div.err', null, 'I could not make out any speech.')); } });

$('#edge').onpointerdown = (e) => {
  const x = e.screenX, w = innerWidth;
  e.target.setPointerCapture(e.pointerId);
  let next = 0;
  e.target.onpointermove = (v) => { if (!next) next = requestAnimationFrame(() => { next = 0; send('panel_width', { w: w + x - v.screenX }); }); };
  e.target.onpointerup = () => { e.target.onpointermove = null; };
};
document.addEventListener('visibilitychange', () => { if (!document.hidden) say.focus(); });
b.set('hello'); setTimeout(() => ai.busy || b.set(''), 1100);
send('ready');
