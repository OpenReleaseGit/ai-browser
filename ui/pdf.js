// Opens a PDF, lets the person type into it, and fills in what the core knows about them. Works on PDFs
// with real form fields and on flat ones, where the blanks are found from the lines and labels on the page.
import * as L from '/pdf/pdf.min.mjs';
L.GlobalWorkerOptions.workerSrc = '/pdf/pdf.worker.min.mjs';

const top = $('#top'), main = $('#main'), clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
const LINE = 1.35;  // line height the PDF writer uses for added text
let pdf = null, name = '', pages = [], fields = [], flat = false, adding = false, dirty = false, ready = false, asked = false, saving = false;

// ---- the bar ----
function bar(...say) {
  document.body.classList.toggle('adding', adding);
  document.title = name || 'Fill in a PDF';
  if (!pdf) { top.hidden = true; return; }
  top.hidden = false;
  top.replaceChildren(icon('doc'), h('b.cut', { title: name }, name), h('div', { id: 'say', className: 'grow', role: 'status' }, ...say),
    h('button.btn', { onclick: () => ask(false) }, 'Fill it in'),
    h('button.btn', { 'aria-pressed': String(adding), title: 'Click anywhere on the page and type', onclick: () => { adding = !adding; bar(...$('#say').childNodes); } }, 'Add text'),
    h('button.btn.main', { onclick: save, disabled: !dirty || saving }, saving ? 'Saving…' : 'Save a copy'));
}
const touched = () => { if (!dirty) { dirty = true; bar(...$('#say').childNodes); } };

function opener(words, more) {
  pdf = null; bar();
  const pick = h('input', { type: 'file', accept: '.pdf,application/pdf', hidden: true, onchange: () => take(pick.files[0]) });
  main.replaceChildren(h('div.drop', null, icon('doc'), h('h2', null, more ? 'This PDF is locked' : 'Fill in a PDF'), h('p', { role: 'status' }, words || 'Drop a form here or choose one. It stays on this PC, and I fill in what I know about you.'), more || h('button.btn.main', { onclick: () => pick.click() }, 'Choose a PDF'), pick));
}
async function take(file) {
  if (!file) return;
  if (file.size > 26214400) return opener('That PDF is larger than 25 MB, which is more than I can fill in.');
  name = file.name; load(new Uint8Array(await file.arrayBuffer()));
}
addEventListener('dragover', (e) => { e.preventDefault(); $('.drop')?.classList.add('over'); });
addEventListener('dragleave', () => $('.drop')?.classList.remove('over'));
addEventListener('drop', (e) => { e.preventDefault(); $('.drop')?.classList.remove('over'); if (!dirty) take(e.dataTransfer.files[0]); });

// ---- reading the page ----
const seen = new IntersectionObserver((list) => { for (const e of list) if (e.isIntersecting) paint(e.target.page); }, { root: main, rootMargin: '600px' });
async function paint(p) {
  const w = Math.round(p.box.clientWidth * devicePixelRatio);
  if (p.drawn === w) return;
  p.drawn = w; p.job?.cancel();
  const c = h('canvas'), v = p.page.getViewport({ scale: w / p.v.width });
  c.width = w; c.height = Math.round(v.height);
  p.job = p.page.render({ canvas: c, viewport: v, annotationMode: L.AnnotationMode.ENABLE_FORMS, annotationStorage: pdf.annotationStorage });
  try { await p.job.promise; p.box.querySelector('canvas')?.remove(); p.box.prepend(c); } catch (e) { if (e.name !== 'RenderingCancelledException') console.error(e); }
}
let wait = 0;
function fit() {
  for (const p of pages) { const w = Math.min(main.clientWidth - 48, p.v.width * 1.55); p.box.style.width = w + 'px'; p.box.style.height = w * p.v.height / p.v.width + 'px'; p.box.style.setProperty('--s', w / p.v.width); }
}
addEventListener('resize', () => { fit(); clearTimeout(wait); wait = setTimeout(() => { for (const p of pages) if (p.drawn) { seen.unobserve(p.box); seen.observe(p.box); } }, 200); });

async function load(data) {
  main.replaceChildren(h('div.drop', null, icon('doc'), h('p', { role: 'status' }, 'Opening it…')));
  pages = []; fields = []; dirty = false; flat = false; adding = false; seen.disconnect();
  const task = L.getDocument({ data, cMapUrl: '/pdf/cmaps/', cMapPacked: true, standardFontDataUrl: '/pdf/standard_fonts/', wasmUrl: '/pdf/wasm/', useWasm: false, useWorkerFetch: false, isEvalSupported: false, enableXfa: false });
  task.onPassword = (again, why) => {
    const i = h('input', { type: 'password', placeholder: 'Password', 'aria-label': 'Password', autocomplete: 'off', onkeydown: (e) => { if (e.key === 'Enter') again(i.value); } });
    opener(why === 2 ? 'That was not the password.' : 'It opens with a password. I do not keep it.', [i, h('button.btn.main', { onclick: () => again(i.value) }, 'Open')]); i.focus();
  };
  let doc;
  try { doc = await task.promise; } catch (e) { console.error(e); return opener('I could not read that PDF. It may be damaged.'); }
  pdf = doc; adding = false;
  const all = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n), v = page.getViewport({ scale: 1 });
    const box = h('section.sheet1', { 'aria-label': `Page ${n}` }), p = { page, v, box, n: n - 1, runs: null };
    box.page = p; box.onclick = (e) => { if (adding && e.target.tagName === 'CANVAS') write(p, e); };
    pages.push(p); all.push(box);
  }
  main.replaceChildren(...all); fit(); bar(h('span', null, 'Looking for the fields…'));
  for (const p of pages) seen.observe(p.box);
  const rows = await Promise.all(pages.map((p) => p.page.getAnnotations({ intent: 'display' })));
  if (doc !== pdf) return;
  const isField = (a) => a.subtype === 'Widget' && !a.readOnly && !a.hidden && !a.noView && ['Tx', 'Btn', 'Ch'].includes(a.fieldType) && !a.pushButton;
  flat = !rows.some((r) => r.some(isField));
  for (const [i, p] of pages.entries()) {
    if (flat && fields.length > 600) break;
    p.runs = await words(p);
    if (!flat) widgets(p, rows[i].filter(isField)); else for (const b of await blanks(p)) free(p, b, false);
  }
  if (doc !== pdf) return;
  const info = await doc.getMetadata().catch(() => null);
  if (flat && info?.info.IsXFAPresent) return opener('This is an old kind of form that only Adobe Reader can open. Ask for a normal PDF of it, or print it to PDF there first.');
  adding = flat;
  if (ready && fields.length) return ask(false);
  bar(h('span', null, !fields.length ? 'I found no blanks. Click anywhere and type.' : flat ? 'Click anywhere to type.' : ''));
}

/** The words on a page as runs: one stretch of text on one line. Coordinates count down from the top left. */
const meter = document.createElement('canvas').getContext('2d'); meter.font = '100px Helvetica, Arial, sans-serif';
async function words(p) {
  const out = [];
  for (const t of (await p.page.getTextContent()).items) {
    if (!t.str?.trim()) continue;
    const m = L.Util.transform(p.v.transform, t.transform), hgt = Math.hypot(m[2], m[3]);
    if (Math.abs(m[1]) > .01 * hgt) continue;
    const full = meter.measureText(t.str).width || 1;
    // "Name: ________ Date: ______" can be one piece of text. The underscores are the blanks.
    for (const x of t.str.matchAll(/_{3,}|\.{8,}|(?:(?!_{3,}|\.{8,}).)+/g)) {
      if (!x[0].trim()) continue;
      const lead = x[0].length - x[0].trimStart().length, a = m[4] + t.width * meter.measureText(t.str.slice(0, x.index + lead)).width / full, b = m[4] + t.width * meter.measureText(t.str.slice(0, x.index) + x[0].trimEnd()).width / full;
      out.push({ s: clean(x[0]), x: a, r: b, y: m[5], h: hgt, line: /^(_{3,}|\.{8,})$/.test(x[0].trim()) });
    }
  }
  out.sort((a, b) => Math.abs(a.y - b.y) > 2 ? a.y - b.y : a.x - b.x);
  const runs = [];
  for (const t of out) {
    const l = runs.at(-1);
    if (l && !l.line && !t.line && Math.abs(l.y - t.y) <= 2 && t.x - l.r < Math.max(l.h, t.h) * .7 && t.x - l.r > -2) { l.s = clean(l.s + (t.x - l.r > t.h * .15 ? ' ' : '') + t.s); l.r = Math.max(l.r, t.r); l.h = Math.max(l.h, t.h); }
    else if (l && l.line && t.line && Math.abs(l.y - t.y) <= 2 && t.x - l.r < 6) l.r = t.r;
    else runs.push(t);
  }
  return runs;
}
/** What a reader would take as the label of a box: the words to its left, inside its top, above, or under it. */
function labelFor(runs, b, tick) {
  const text = runs.filter((r) => !r.line && /[\p{L}\d]/u.test(r.s)), over = (r) => Math.min(r.r, b.r) - Math.max(r.x, b.x);
  const level = (r) => r.y > b.y - 1 && r.y - r.h * .4 < b.b + 2;
  const best = (list, f) => list.sort((x, y) => f(x) - f(y))[0]?.s || '';
  const right = () => best(text.filter((r) => level(r) && r.x > b.r - 3 && r.x - b.r < 16), (r) => r.x - b.r);
  const left = (far) => best(text.filter((r) => level(r) && r.r < b.x + 4 && b.x - r.r < far), (r) => b.x - r.r);
  if (tick) return right() || left(16);
  return left(16) || best(text.filter((r) => over(r) > 4 && r.y > b.y && r.y < b.y + (b.b - b.y) * .55 && r.h < 10), (r) => r.x) || best(text.filter((r) => over(r) > 4 && r.y <= b.y + 2 && b.y - r.y < 13 && r.x < b.x + (b.r - b.x) * .6), (r) => b.y - r.y) ||
    best(text.filter((r) => over(r) > 4 && r.y - r.h * .8 >= b.b - 2 && r.y - r.h - b.b < 8 && r.h < 11), (r) => r.y) || left(130);
}

/** Blanks of a flat PDF: drawn lines and boxes with nothing on them, runs of underscores, and gaps after a colon. */
async function blanks(p) {
  const ops = await p.page.getOperatorList(), lines = [], boxes = [], O = L.OPS, runs = p.runs, out = [];
  let m = p.v.transform; const stack = [];
  const seg = (x1, y1, x2, y2) => { if (Math.abs(y1 - y2) < 1.2 && Math.abs(x2 - x1) >= 34) lines.push({ x: Math.min(x1, x2), r: Math.max(x1, x2), y: (y1 + y2) / 2 }); };
  const at = (x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  for (let i = 0; i < ops.fnArray.length; i++) {
    const f = ops.fnArray[i], a = ops.argsArray[i];
    if (f === O.save) stack.push(m); else if (f === O.restore) m = stack.pop() || m;
    else if (f === O.transform) m = L.Util.transform(m, a);
    else if (f === O.paintFormXObjectBegin) { stack.push(m); if (a[0]) m = L.Util.transform(m, a[0]); } else if (f === O.paintFormXObjectEnd) m = stack.pop() || m;
    else if (f === O.constructPath && a[1]?.[0] && a[0] !== O.endPath && lines.length < 3000) {
      const d = a[1][0]; let c = [0, 0], first = c, pts = [], curve = false;
      const done = () => {
        if (!curve && pts.length >= 4) {
          const x = Math.min(...pts.map((q) => q[0])), r = Math.max(...pts.map((q) => q[0])), y = Math.min(...pts.map((q) => q[1])), b = Math.max(...pts.map((q) => q[1]));
          if (b - y < 1.6) seg(x, y, r, b); else if (b - y >= 11 && r - x >= 34) boxes.push({ x, r, y, b });
        } else if (!curve) for (let k = 1; k < pts.length; k++) seg(...pts[k - 1], ...pts[k]);
        pts = []; curve = false;
      };
      for (let k = 0; k < d.length;) {
        const op = d[k++];
        if (op === 0) { done(); c = first = at(d[k++], d[k++]); pts.push(c); }
        else if (op === 1) { c = at(d[k++], d[k++]); pts.push(c); }
        else if (op === 2) { curve = true; k += 6; } else if (op === 3) { curve = true; k += 4; } else if (op !== 4) break;
      }
      done();
    }
  }
  const taken = (b) => out.some((o) => Math.min(o.r, b.r) - Math.max(o.x, b.x) > 6 && Math.min(o.b, b.b) - Math.max(o.y, b.y) > 3);
  const add = (b, tight) => {
    const label = b.label || labelFor(runs, b);
    if (b.r - b.x < 30 || taken(b) || !label || (tight && label.split(' ').length > 8) || out.length > 200) return;
    out.push({ ...b, label });
  };
  /** The widest stretch of a line that no words stand on. */
  const clear = (l) => {
    let x = l.x, best = [0, 0];
    if (runs.some((r) => !r.line && r.h > 13 && r.y <= l.y + 2 && r.y > l.y - 14 && r.r > l.x && r.x < l.r)) return best;  // a rule under a heading
    for (const r of runs.filter((r) => !r.line && r.y <= l.y + 2 && r.y > l.y - 11 && r.r > l.x && r.x < l.r).sort((a, b) => a.x - b.x)) { if (r.x - x > best[1] - best[0]) best = [x, r.x - 3]; x = Math.max(x, r.r + 4); }
    return l.r - x > best[1] - best[0] ? [x, l.r] : best;
  };
  for (const b of boxes) {
    if (b.b - b.y > 60 || b.r - b.x > p.v.width * .97) continue;
    const inside = runs.filter((r) => r.x > b.x - 2 && r.r < b.r + 2 && r.y > b.y && r.y < b.b + 1);
    if (!inside.length) add({ x: b.x + 2, r: b.r - 2, y: b.y, b: b.b, box: true });
    else if (b.b - b.y >= 18 && inside.every((r) => r.y < b.y + (b.b - b.y) * .55 && r.h < 10)) add({ x: b.x + 3, r: b.r - 2, y: Math.max(...inside.map((r) => r.y)) + 1, b: b.b, box: true, label: inside.map((r) => r.s).join(' ').slice(0, 160) });
  }
  for (const r of runs) if (r.line) add({ x: r.x, r: r.r, y: r.y - 12, b: r.y + 2 });
  for (const l of lines) { const [x, r] = clear(l); if (l.r - l.x < p.v.width * .97) add({ x, r, y: l.y - 14, b: l.y }); }
  for (const [i, r] of runs.entries()) {
    if (r.line || !/:$/.test(r.s) || r.h > 14 || r.s.split(' ').length > 6) continue;
    const next = runs.slice(i + 1).find((q) => Math.abs(q.y - r.y) < 3 && q.x > r.r), end = next ? next.x - 6 : Math.min(p.v.width - 50, r.r + 260);
    if (end - r.r > 50) add({ x: r.r + 4, r: end, y: r.y - r.h - 1, b: r.y + 3, label: r.s });
  }
  // Table cells and rules are labeled by the words before them, so one label can come back many times.
  const times = {}; for (const o of out) times[o.label] = (times[o.label] || 0) + 1;
  return out.filter((o) => times[o.label] <= 3).sort((a, b) => Math.abs(a.b - b.b) > 4 ? a.b - b.b : a.x - b.x);
}

// ---- fields on the page ----
const place = (e, p, b) => { Object.assign(e.style, { left: 100 * b.x / p.v.width + '%', top: 100 * b.y / p.v.height + '%', width: 100 * (b.r - b.x) / p.v.width + '%', height: 100 * (b.b - b.y) / p.v.height + '%' }); p.box.append(e); return e; };
const typedIn = (f) => { f.typed = true; f.store?.(); touched(); };

function widgets(p, list) {
  const store = pdf.annotationStorage;
  for (const a of list) {
    const [x1, y1] = p.v.convertToViewportPoint(a.rect[0], a.rect[1]), [x2, y2] = p.v.convertToViewportPoint(a.rect[2], a.rect[3]), b = { x: Math.min(x1, x2), r: Math.max(x1, x2), y: Math.min(y1, y2), b: Math.max(y1, y2) };
    const tip = clean(a.alternativeText).replace(/^(line|item|part)?\s*\d+[a-z]?[.:)]\s+/i, '').replace(/^(.{6,}?)[.;] .*$/, '$1'), last = (a.fieldName || '').split('.').pop().replace(/\[\d+\]/g, '');
    const label = tip || labelFor(p.runs, b, a.checkBox || a.radioButton), base = { p, name: last, max: a.maxLen || 0, sample: '', hint: '' };
    if (a.radioButton || a.checkBox) {
      const value = a.radioButton ? a.buttonValue : a.exportValue, words = labelFor(p.runs, b, true) || value || label;
      const e = place(h('input.f.tick' + (a.radioButton ? '.round' : ''), { type: a.radioButton ? 'radio' : 'checkbox', name: a.fieldName, checked: a.fieldValue === value && !!value, title: words, 'aria-label': words }), p, b);
      const group = fields.find((f) => f.group === a.fieldName) || (() => { const f = { ...base, group: a.fieldName, kind: 'radio', opts: [], label: tip || last.replace(/([a-z])([A-Z])/g, '$1 $2') }; fields.push(f); return f; })();
      group.opts.push({ e, value: String(value ?? ''), words, id: a.id });
      group.get = () => { const o = group.opts.find((o) => o.e.checked); return !o ? '' : group.opts.length > 1 ? o.words : 'Yes'; };
      group.store = () => { for (const o of group.opts) store.setValue(o.id, { value: o.e.checked }); };
      group.set = (v) => { const o = v && group.opts.length > 1 && group.opts.find((o) => same(o.words, v) || same(o.value, v)); if (v && !o) return false; for (const q of group.opts) q.e.checked = q === o; group.store(); return true; };
      e.onchange = () => { if (e.checked) for (const o of group.opts) if (o.e !== e) o.e.checked = false; typedIn(group); };
      continue;
    }
    if (a.fieldType === 'Ch') {
      const now = [a.fieldValue].flat()[0] ?? '', e = place(h('select.f', { title: label, 'aria-label': label }, h('option', { value: '' }, ''), ...a.options.map((o) => h('option', { value: o.exportValue }, o.displayValue))), p, b);
      e.value = now; e.style.fontSize = `calc(var(--s) * ${Math.min(11, (b.b - b.y) * .68)}px)`;
      const f = { ...base, kind: 'select', label, get: () => e.selectedIndex > 0 && !/^\W*(pick|select|choose|please)\b/i.test(e.selectedOptions[0].text) ? clean(e.selectedOptions[0].text) : '', store: () => store.setValue(a.id, { value: e.value }), show: e };
      f.set = (v) => { const o = v ? [...e.options].find((o) => o.value && (same(o.text, v) || same(o.value, v))) : e.options[0]; if (!o) return false; e.value = o.value; f.store(); return true; };
      e.onchange = () => typedIn(f); fields.push(f);
      continue;
    }
    const hgt = b.b - b.y, set = a.defaultAppearanceData?.fontSize, px = set || (a.multiLine ? 10 : Math.min(12, Math.max(5, hgt * .72)));
    const e = place(h((a.multiLine ? 'textarea' : 'input') + '.f' + (a.comb ? '.comb' : ''), { value: a.fieldValue || '', title: label, 'aria-label': label, autocomplete: 'off', spellcheck: false }), p, b);
    if (a.maxLen) e.maxLength = a.maxLen;
    if (a.password) e.type = 'password';
    e.style.fontSize = `calc(var(--s) * ${px}px)`; e.style.textAlign = ['left', 'center', 'right'][a.textAlignment] || 'left';
    if (a.comb && a.maxLen) { const cell = (b.r - b.x) / a.maxLen; e.style.letterSpacing = `calc(var(--s) * ${cell - px * .55}px)`; e.style.paddingLeft = `calc(var(--s) * ${(cell - px * .55) / 2}px)`; }
    const f = { ...base, kind: a.password ? 'password' : a.multiLine ? 'textarea' : 'text', label, get: () => e.value, store: () => store.setValue(a.id, { value: e.value }), show: e };
    f.set = (v) => { if (a.maxLen && v.length > a.maxLen) return false; e.value = v; f.store(); return true; };
    e.oninput = () => typedIn(f); fields.push(f);
  }
}

/** Text laid over a flat page: on a blank that was found, or where the person clicked. */
function free(p, b, own) {
  const px = own ? 11 : Math.min(11, Math.max(7, (b.b - b.y) * .72)), high = px * LINE, y = own ? b.y : b.box ? (b.y + b.b - high) / 2 : b.b - high - .5, spot = { x: b.x, r: b.r, y, b: y + high };
  const e = place(h((own ? 'textarea.own' : 'input') + '.f.free', { title: b.label || '', 'aria-label': b.label || 'Text', autocomplete: 'off', spellcheck: false }), p, spot);
  e.style.fontSize = `calc(var(--s) * ${px}px)`;
  const f = { p, free: spot, px, own, kind: 'text', label: b.label || '', name: '', max: 0, sample: '', hint: '', show: e, get: () => e.value };
  f.set = (v) => { if (v.length * px * .5 > (spot.r - spot.x) * 1.15) return false; e.value = v; return true; };
  e.oninput = () => { if (own) { const n = e.value.split('\n').length; spot.b = spot.y + high * n; e.style.height = 100 * high * n / p.v.height + '%'; } typedIn(f); };
  if (own) e.onblur = () => { if (!e.value.trim()) { e.remove(); fields = fields.filter((x) => x !== f); } };
  fields.push(f);
  return e;
}
function write(p, e) {
  const r = p.box.getBoundingClientRect(), s = r.width / p.v.width, x = (e.clientX - r.x) / s, y = (e.clientY - r.y) / s - 11 * LINE / 2;
  free(p, { x, r: Math.max(x + 40, Math.min(p.v.width - 18, x + 260)), y }, true).focus();
}

// ---- filling ----
const same = (a, b) => clean(a).toLowerCase() === clean(b).toLowerCase();
function describe(some) {
  // A page with one address line and no box for the city wants the whole address on that line.
  const lone = !fields.some((f) => /\b(city|town|zip|post ?code|postal)\b/i.test(f.label + ' ' + f.name));
  return JSON.stringify(some.map((f) => ({ n: fields.indexOf(f) + 1, kind: f.group && f.opts.length < 2 ? 'checkbox' : lone && f.kind === 'text' && /address/i.test(f.label) ? 'whole' : f.kind, name: f.name, label: f.label.slice(0, 160), sample: '', hint: '', max: f.max, value: f.out || '', fixed: !!f.fixed })));
}
function ask(secrets) {
  asked = secrets;
  const list = fields.filter((f) => !f.own && !(f.group && f.opts.length < 2));
  for (const f of list) f.out = f.get() ? '•' : '';
  if (!list.some((f) => !f.out)) return bar(h('span', null, fields.length ? 'Every field has something in it already.' : 'I found no blanks. Click anywhere and type.'));
  bar(h('span', null, 'Filling it in…'));
  send('pdf_fields', { fields: describe(list), secrets });
}
let undo = [];
on('pdf_fill', (m) => {
  const done = [];
  for (const { n, v } of m.fill) {
    const f = fields[n - 1];
    if (!f || f.get()) continue;
    if (!v.some((x) => f.set(x))) continue;
    f.gave = f.get(); done.push(f);
    for (const e of f.show ? [f.show] : f.opts.filter((o) => o.e.checked).map((o) => o.e)) { e.classList.remove('new'); void e.offsetWidth; e.classList.add('new'); }
  }
  undo = done;
  if (done.length) { dirty = true; const e = done[0].show || done[0].opts[0].e, r = e.getBoundingClientRect(); if (r.bottom > innerHeight || r.top < 60) e.scrollIntoView({ block: 'center' }); }
  const left = m.left.length && !asked ? m.left : [];
  bar(h('span.cut', null, done.length ? `Filled in ${done.length} ${done.length === 1 ? 'field' : 'fields'}. Look it over before you save.` : left.length ? '' : 'I have nothing for the empty fields here yet. Fill it in once and I will know it next time.'),
    done.length > 0 && h('button.btn', { onclick: () => { for (const f of undo) if (f.get() === f.gave) { f.set('') || 0; f.gave = ''; } undo = []; bar(h('span', null, 'Taken back.')); } }, 'Undo'),
    left.length > 0 && h('button.btn', { title: 'Private, so only when you say so', onclick: () => ask(true) }, `Add ${left.slice(0, 2).join(' and ')}${left.length > 2 ? ` and ${left.length - 2} more` : ''} too`));
});
on('pdf_ask', () => { if (pdf) ask(false); });

// ---- saving ----
async function save() {
  if (saving) return;
  saving = true; bar(h('span', null, ''));
  try {
    const store = pdf.annotationStorage;
    let k = 0;
    for (const f of fields) if (f.free) {
      const key = `pdfjs_internal_editor_${k++}`, b = f.free, v = f.get().trimEnd();
      if (!v) { store.remove(key); continue; }
      const wide = Math.max(8, ...v.split('\n').map((l) => meter.measureText(l).width * f.px / 100 + 4)), [x1, y1] = f.p.v.convertToPdfPoint(b.x, b.b), [x2, y2] = f.p.v.convertToPdfPoint(b.x + wide, b.y);
      store.setValue(key, { annotationType: L.AnnotationEditorType.FREETEXT, color: [11, 26, 74], fontSize: f.px, value: v, pageIndex: f.p.n, rect: [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)], rotation: f.p.v.rotation, structTreeParentId: null });
    }
    const bytes = await pdf.saveDocument();
    let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
    send('pdf_save', { name: name.replace(/( \(filled\))?\.pdf$/i, '') + ' (filled).pdf', data: btoa(s) });
    const typed = fields.filter((f) => f.typed && !f.own && f.label && f.get());
    for (const f of typed) { f.out = f.get(); f.fixed = !!f.gave && f.gave !== f.out; }
    if (typed.length) send('pdf_learn', { fields: describe(typed) });
  } catch (e) { console.error(e); saving = false; bar(h('span', null, 'I could not save it. The PDF may not allow changes.')); }
}
on('pdf_saved', (m) => {
  saving = false;
  if (!m.path) return bar(h('span', null, 'I could not write the file. Check that your Downloads folder has room.'));
  dirty = false;
  const file = m.path.replace(/\\/g, '/');
  bar(h('span.cut', { title: m.path }, `Saved in Downloads as ${file.split('/').pop()}`), h('button.btn', { onclick: () => send('open', { url: 'file://' + (file[0] === '/' ? '' : '/') + file.split('/').map(encodeURIComponent).join('/').replace(/^([A-Za-z])%3A/, '$1:') }) }, 'Open it'));
});

on('pdf', (m) => {
  ready = m.ready;
  if (!m.data) return opener();
  name = m.name || 'form.pdf';
  const s = atob(m.data), d = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) d[i] = s.charCodeAt(i);
  load(d);
});
bar();
send('pdf_ready');
