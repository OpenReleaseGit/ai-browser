'use strict';
let ai = { busy: false, key: false, models: [] }, quote = '', reply = null, text = '', last = null, rec = null;
on('state', (m) => paint(m, 'top right'));
const talk = $('#talk'), say = $('#say'), b = drop(50);
$('#who').append(b);
const mood = (m, words) => { b.set(m); $('#mood').textContent = words; };
$('#tools').append(iconBtn('plus', 'New conversation', () => { send('ai_new'); clear(); }), iconBtn('gear', 'Assistant settings', () => send('open', { url: 'glasstide://settings/#Assistant' })), iconBtn('x', 'Close (Ctrl+E)', () => send('panel')));

const model = h('select', { id: 'model', title: 'Model', onchange: () => send('set', { key: 'ai.model', value: model.value }) });
const mic = iconBtn('mic', 'Speak', listen, { id: 'mic', type: 'button' }), go = h('button.icon', { id: 'go', title: 'Send' }, icon('up'));
$('#row').append(model, h('div.grow'), mic, go);

const near = () => talk.scrollHeight - talk.scrollTop - talk.clientHeight < 80;
function add(...e) { const stick = near(); $('.hi')?.remove(); talk.append(...e); if (stick) talk.scrollTop = talk.scrollHeight; }
const settle = () => { if (last) { last.classList.remove('now'); last = null; } };

function clear() {
  reply = null; last = null; talk.replaceChildren();
  if (!ai.key) {
    const key = h('input', { type: 'password', placeholder: 'sk-…', autocomplete: 'off', 'aria-label': 'OpenAI API key' });
    const save = () => key.value.trim() && send('ai_key', { key: key.value });
    key.onkeydown = (e) => e.key === 'Enter' && save();
    talk.append(h('div.hi', null, h('h2', null, 'Connect ChatGPT'),
      h('p', null, 'Paste an OpenAI API key. It is encrypted on this computer and goes only to OpenAI. OpenAI bills API use to the key, apart from any ChatGPT plan.'),
      key, h('div.rowed', null, h('button.btn.main', { onclick: save }, 'Connect'), h('button.btn', { onclick: () => send('open', { url: 'https://platform.openai.com/api-keys' }) }, 'Get a key'))));
    return;
  }
  const tries = ['Summarize this page', 'Compare the tabs I have open', 'What was that page I read about this last week?', 'Is this site safe?', 'Make Glasstide use less memory'];
  talk.append(h('div.hi', null, h('h2', null, 'What should we do?'), h('p', null, 'I can read your tabs, downloads and settings, and work a page for you. I ask before anything risky.'),
    ...tries.map((t) => h('button.try', { onclick: () => ask(t) }, t))));
}

function ask(words) {
  if (!ai.key || ai.busy || !words.trim()) return;
  const full = quote ? `About this text:\n"""\n${quote}\n"""\n${words}` : words;
  add(h('div.me', null, quote ? `“${quote.slice(0, 140)}${quote.length > 140 ? '…' : ''}”\n${words}` : words));
  talk.scrollTop = talk.scrollHeight;
  quote = ''; $('#quote').hidden = true;
  say.value = ''; grow();
  reply = null; text = '';
  ai.busy = true;
  mood('think', 'Thinking');
  send('ai_ask', { text: full });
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
on('ai_done', () => { settle(); mood('', 'Ready'); });
on('ai_ask', (m) => {
  settle();
  const card = h('div.ask', null, h('b', null, m.what), h('p', null, m.why));
  const answer = (yes, always) => () => { card.replaceWith(h('div.step', null, icon(yes ? 'check' : 'x'), `${yes ? 'Allowed' : 'Refused'}: ${m.what}`)); mood('think', 'Thinking'); send('ai_answer', { yes, always: !!always }); };
  card.append(h('div', null, h('button.btn.main', { onclick: answer(true) }, 'Allow'), h('button.btn', { onclick: answer(false) }, 'No'), !m.must && h('button.btn', { onclick: answer(true, true) }, 'Allow all this time')));
  add(card);
  mood('ask', 'Needs your yes');
});
on('ai', (m) => {
  const had = ai.key, was = ai.busy;
  ai = m;
  if (had !== m.key || !talk.children.length) clear();
  say.disabled = !m.key; mic.disabled = !m.key;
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
b.set('hello'); setTimeout(() => b.set(''), 1100);
send('ready');
