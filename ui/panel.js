'use strict';
let ai = { busy: false, key: false, models: [] }, quote = '', reply = null, text = '', turn = null, trail = null, asked = null, page = null, rec = null;
const talk = $('#talk'), say = $('#say'), b = orb(36);
$('#who').append(b);
const mood = (m, words) => { b.set(m); $('#mood').textContent = words; };
// Copies without asking the page for permission to use the clipboard.
const copier = (words, label) => { const c = iconBtn('copy', label, () => { const a = h('textarea', { value: words(), style: 'position:fixed;opacity:0' }); document.body.append(a); a.select(); document.execCommand('copy'); a.remove(); c.replaceChildren(icon('check')); setTimeout(() => c.replaceChildren(icon('copy')), 1400); }); return c; };
const extra = $('#extra'), dots3 = iconBtn('dots', 'More', () => { extra.hidden = !extra.hidden; if (!extra.hidden) extra.firstChild.focus({ focusVisible: false }); }, { 'aria-haspopup': 'true' });
extra.append(...[['loop', 'Routines', 'routines/'], ['clock', 'Everything it did', 'activity/'], ['gear', 'Assistant settings', 'settings/#Assistant']].map(([pic, words, to]) => h('button', { onclick: () => { extra.hidden = true; send('open', { url: 'glasstide://' + to }); } }, icon(pic), words)));
addEventListener('pointerdown', (e) => { if (!extra.contains(e.target) && !dots3.contains(e.target)) extra.hidden = true; });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !extra.hidden) { extra.hidden = true; dots3.focus(); } });
addEventListener('blur', () => { extra.hidden = true; });
$('#tools').append(iconBtn('plus', 'New conversation', () => { send('ai_new'); clear(); }), dots3, iconBtn('x', 'Close (Ctrl+E)', () => send('panel')));

const model = h('select', { id: 'model', title: 'Model', onchange: () => send('set', { key: 'ai.model', value: model.value }) });
const mic = iconBtn('mic', 'Speak', listen, { id: 'mic', type: 'button' }), go = h('button.icon', { id: 'go', title: 'Send' }, icon('up'));
const away = iconBtn('bolt', 'Do this in the background, in its own tabs', () => { if (!say.value.trim()) { say.focus(); return; } send('job', { text: withQuote(say.value), when: clock() }); said(); }, { id: 'away', type: 'button' });
$('#row').append(model, h('div.grow'), away, mic, go);
const clock = () => new Date().toString();
const withQuote = (words) => (quote ? `About this text:\n"""\n${quote}\n"""\n${words}` : words);
const said = () => { quote = ''; $('#quote').hidden = true; say.value = ''; grow(); };

const near = () => talk.scrollHeight - talk.scrollTop - talk.clientHeight < 80;
const latest = $('#latest'), down = () => { talk.scrollTop = talk.scrollHeight; };
latest.prepend(icon('up')); latest.onclick = down;
let stuck = true;  // at the end, and to be kept there when the space around it changes
talk.addEventListener('scroll', () => { stuck = latest.hidden = near(); }, { passive: true });
new ResizeObserver(() => { if (stuck) down(); }).observe(talk);
/** Adds to the section of the current request. */
function add(...e) {
  const stick = near();
  $('.hi')?.remove();
  if (!turn) talk.append(turn = h('div.turn'));
  turn.append(...e);
  if (stick) down();
}
/** Starts a section, headed by what was asked. */
function begin(words, about) {
  settle();
  asked = { words, quote }; turn = null; reply = null; text = '';
  const p = h('p', null, words), me = h('div.me', null, about && h('p.about', null, about), p);
  add(me);
  if (p.scrollHeight > p.clientHeight + 2) { me.classList.add('long'); me.title = 'Show all of it'; me.onclick = () => { if (!getSelection().toString()) me.title = me.classList.toggle('full') ? 'Show less' : 'Show all of it'; }; }
  down(); waits();
}
let wait = null;
/** Says that it is at work, where the answer will appear. */
const waits = () => { wait?.remove(); wait = h('div.wait', null, h('div.spin'), 'Thinking'); add(wait); };
/** Steps in a row share one line. It shows the current one, and how many there were once they are done. */
function step(words) {
  wait?.remove();
  if (!trail) { trail = h('details.trail', null, h('summary'), h('ol')); trail.said = []; add(trail); trail.firstChild.onclick = (e) => { if (!e.currentTarget.parentNode.classList.contains('many')) e.preventDefault(); }; }
  const stick = near();
  trail.said.push(words); trail.lastChild.append(h('li', null, words));
  trail.classList.add('now'); trail.classList.toggle('many', trail.said.length > 1);
  trail.firstChild.replaceChildren(h('div.spin'), h('span.cut', { title: words }, words), icon('fwd'));
  trail.firstChild.lastChild.classList.add('turned');
  if (stick) down();
}
function settle() {
  wait?.remove(); wait = null;
  if (!trail) return;
  const n = trail.said.length;
  trail.classList.remove('now');
  trail.firstChild.replaceChildren(icon('check'), h('span.cut', { title: n > 1 ? '' : trail.said[0] }, n > 1 ? `Did ${n} steps` : trail.said[0]), icon('fwd'));
  trail.firstChild.lastChild.classList.add('turned');
  trail = null;
}
/** Draws the answer as it arrives, at most once a frame. */
let drawing = 0;
function draw() {
  drawing = 0;
  if (!reply) return;
  const stick = near();
  reply.replaceChildren(...rich(text));
  if (stick) down();
}
function finish() {
  if (drawing) { cancelAnimationFrame(drawing); draw(); }
  if (reply && text.trim()) { const words = text; add(h('div.after', null, copier(() => words, 'Copy the answer'))); }
  reply = null; text = '';
}
const wrong = (words, again) => h('div.err', { role: 'alert' }, icon('alert'), h('div.grow', null, h('b', null, 'That did not work'), h('p', null, words), again && h('button.btn', { onclick: (e) => { if (!ai.busy) { e.currentTarget.remove(); quote = again.quote; ask(again.words); } } }, 'Try again')));

function clear() {
  reply = null; turn = null; trail = null; wait = null; asked = null; talk.replaceChildren(); latest.hidden = true; $('#todo').hidden = true;
  if (!ai.key) {
    talk.append(h('div.hi', null, orb(72), h('h2', null, 'Bring your ChatGPT along'),
      h('p', null, 'Sign in and I run on your own ChatGPT plan. I can read your tabs, work pages for you and find what you saw last week.'),
      ai.problem && wrong(ai.problem),
      h('button.btn.main.gpt', { onclick: () => send('ai_login') }, ai.signing ? 'Finish signing in, in the tab' : 'Continue with ChatGPT'),
      h('p.small', null, 'You sign in on OpenAI\'s own page. Lume never sees your password. Needs ChatGPT Plus or Pro.'),
      h('button.link', { onclick: byKey }, 'Use an API key instead')));
    return;
  }
  talk.append(h('div.hi', null, h('h2', null, 'What should we do?'), h('p', null, 'Give me a task and I do it. I ask before anything risky.'), h('div', { id: 'tries' })));
  offer();
}
/** Things to try. The first ones are about the page that is open. */
function offer() {
  const box = $('#tries');
  if (!box) return;
  const web = page && /^https?:/.test(page.url) && !page.sealed;
  const rows = [...(web ? [[favicon(page.icon, hostOf(page.url)), 'Summarize this page', page.title || hostOf(page.url)], [icon('shield'), 'Is this site safe?']] : []), [icon('grid'), 'Compare the tabs I have open'], [icon('clock'), 'Find that page I read yesterday about…'], [icon('x'), 'Close the tabs I am done with']];
  box.replaceChildren(...rows.map(([pic, words, under]) => h('button.try', { onclick: () => { if (words.endsWith('…')) { say.value = words.slice(0, -1) + ' '; say.focus(); } else ask(words); } }, pic, h('div.grow', null, h('div.cut', null, words), under && h('small.cut', null, under)))));
}
// The open tab's name and address go along with every message, so say so where the message is written.
on('state', (m) => {
  const t = m.tabs.find((x) => x.id === m.active), web = t && /^https?:/.test(t.url), key = t && [t.url, t.title, t.icon, t.sealed].join('|');
  if (key === (page && page.key)) return;
  page = t && { ...t, key };
  const seen = $('#seen');
  seen.hidden = !web;
  if (web) { seen.replaceChildren(t.sealed ? icon('mask') : favicon(t.icon, hostOf(t.url)), h('span.cut', null, t.sealed ? 'Sealed tab, not shared' : t.title || hostOf(t.url))); seen.title = t.sealed ? 'Its name and address are left out of your messages.' : 'Its name and address go along with your message. The page is read only if the task needs it.'; }
  offer();
});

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
  begin(words, quote && `“${quote.slice(0, 200)}${quote.length > 200 ? '…' : ''}”`);
  said();
  $('#todo').hidden = true;
  ai.busy = true;
  mood('think', 'Thinking');
  send('ai_ask', { text: full, when: clock() });
}
$('#box').onsubmit = (e) => { e.preventDefault(); if (ai.busy) send('ai_stop'); else ask(say.value); };
say.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!ai.busy) ask(say.value); } };
const grow = () => { say.style.height = 'auto'; say.style.height = say.scrollHeight + 'px'; };
say.oninput = grow;

on('ai_said', (m) => { begin(m.text); mood('think', 'Thinking'); });
on('ai_text', (m) => {
  settle();
  if (!reply) { reply = h('div.it'); text = ''; add(reply); }
  text += m.text;
  drawing ||= requestAnimationFrame(draw);
  mood('speak', 'Answering');
});
on('ai_step', (m) => { if (drawing) { cancelAnimationFrame(drawing); draw(); } reply = null; step(m.text); mood('act', m.text); });
on('ai_error', (m) => { settle(); finish(); add(wrong(m.text, asked)); asked = null; mood('', 'Ready'); });
on('ai_stopped', () => { asked = null; settle(); finish(); for (const c of talk.querySelectorAll('.ask')) c.remove(); add(h('div.wait', null, icon('stop'), 'Stopped')); mood('', 'Ready'); });
on('ai_done', () => { asked = null; $('#todo').hidden = true; settle(); finish(); mood('', 'Ready'); });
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
  const answer = (yes, always) => () => { card.replaceWith(h('div.wait', null, icon(yes ? 'check' : 'x'), h('span.cut', { title: m.what }, `${yes ? 'Allowed' : 'Refused'}: ${m.what}`))); waits(); mood('think', 'Thinking'); send('ai_answer', { yes, always: !!always }); };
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
  if (m.plan && !had.plan && !localStorage.told) { const n = h('div.notice', null, h('div', null, h('b', null, 'You\'re using your ChatGPT plan'), h('p', null, 'What the assistant does counts toward your plan\'s usage.')), h('button.btn', { onclick: () => { localStorage.told = 1; n.remove(); } }, 'Got it')); talk.prepend(n); down(); }
  go.replaceChildren(icon(m.busy ? 'stop' : 'up')); go.title = m.busy ? 'Stop' : 'Send';
  if (was && !m.busy && !talk.querySelector('.ask')) mood('', 'Ready');
  model.replaceChildren(...[...new Set([m.model, ...m.models])].map((x) => h('option', { value: x }, x)));
  model.value = m.model; model.hidden = !m.key;
  b.parentElement.title = m.hidden ? `${m.hidden} secrets hidden before sending` : '';
});
on('quote', (m) => { quote = m.text; const q = $('#quote'); q.hidden = false; q.textContent = quote; say.focus(); });

// Markdown, built as elements so that nothing in an answer can become live markup.
const ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/, cells = (l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
function rich(src) {
  const out = [], lines = src.split('\n');
  const special = (i) => { const l = lines[i]; return !l.trim() || /^\s*```|^#{1,6}\s|^\s*>|^\s*([-*_])(\s*\1){2,}\s*$/.test(l) || ITEM.test(l) || table(i); };
  const table = (i) => lines[i].includes('|') && /^[\s|:-]*-[\s|:-]*$/.test(lines[i + 1] || '') && lines[i + 1].includes('|');
  /** One list, with the lists inside it. */
  const items = (i, deep) => {
    const first = ITEM.exec(lines[i]), list = h(/\d/.test(first[2]) ? 'ol' : 'ul');
    if (list.tagName === 'OL') list.start = parseInt(first[2]);
    while (i < lines.length) {
      const m = ITEM.exec(lines[i]);
      if (!m) {
        // A gap between items, or a line that carries the last one on.
        if (!lines[i].trim() && ITEM.test(lines[i + 1] || '')) { i++; continue; }
        if (lines[i].trim() && /^\s{2,}/.test(lines[i]) && list.lastChild && !/^\s*```/.test(lines[i])) { list.lastChild.append(h('br'), ...inline(lines[i++].trim())); continue; }
        break;
      }
      const by = m[1].replace(/\t/g, '    ').length;
      if (by < deep) break;
      if (by > deep + 1 && list.lastChild) { const [inner, next] = items(i, by); list.lastChild.append(inner); i = next; continue; }
      if (/\d/.test(m[2]) !== (list.tagName === 'OL')) break;
      list.append(h('li', null, ...inline(m[3]))); i++;
    }
    return [list, i];
  };
  for (let i = 0; i < lines.length;) {
    const l = lines[i], head = /^(#{1,6})\s+(.*)$/.exec(l);
    if (/^\s*```/.test(l)) {
      const c = []; i++;
      while (i < lines.length && !/^\s*```/.test(lines[i])) c.push(lines[i++]);
      i++; const code = c.join('\n');
      out.push(h('div.code', null, h('pre', null, h('code', null, code)), copier(() => code, 'Copy')));
    } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { out.push(h('hr')); i++; }
    else if (ITEM.test(l)) { const [list, next] = items(i, ITEM.exec(l)[1].replace(/\t/g, '    ').length); out.push(list); i = next; }
    else if (head) { out.push(h('h4' + (head[1].length > 2 ? '.sub' : ''), null, ...inline(head[2]))); i++; }
    else if (/^\s*>/.test(l)) { const q = []; while (i < lines.length && /^\s*>/.test(lines[i])) q.push(lines[i++].replace(/^\s*>\s?/, '')); out.push(h('blockquote', null, ...rich(q.join('\n')))); }
    else if (table(i)) {
      const row = (tag, line) => h('tr', null, ...cells(line).map((c) => h(tag, null, ...inline(c)))), top = row('th', l), body = h('tbody');
      for (i += 2; i < lines.length && lines[i].includes('|'); i++) body.append(row('td', lines[i]));
      out.push(h('div.wide', null, h('table', null, h('thead', null, top), body)));
    } else if (!l.trim()) i++;
    else { const p = h('p', null, ...inline(l)); i++; while (i < lines.length && !special(i)) p.append(h('br'), ...inline(lines[i++])); out.push(p); }
  }
  return out;
}
function inline(s) {
  const out = [];
  let at = 0;
  for (const m of s.matchAll(/`([^`]+)`|\*\*(.+?)\*\*|\[([^\]]+)\]\((https?:[^)\s]+)\)|(https?:\/\/[^\s)<>]+[^\s)<>.,;:!?'"])|(?<![*\w])\*(?=\S)([^*]+?)(?<=\S)\*(?![*\w])/g)) {
    out.push(s.slice(at, m.index));
    at = m.index + m[0].length;
    const url = m[4] || m[5];
    // The real address shows on hover, so that a link cannot pretend to go elsewhere.
    out.push(m[1] ? h('code', null, m[1]) : m[2] ? h('strong', null, ...inline(m[2])) : m[6] ? h('em', null, m[6]) : h('a', { href: url, title: url, onclick: (e) => { e.preventDefault(); send('open', { url }); } }, m[3] || url));
  }
  out.push(s.slice(at));
  return out;
}

async function listen() {
  if (rec) { rec.stop(); return; }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { add(wrong('No microphone is available.')); return; }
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
on('ai_heard', (m) => { if (m.ok && m.text) ask(m.text); else { mood('', 'Ready'); add(wrong('I could not make out any speech.')); } });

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
