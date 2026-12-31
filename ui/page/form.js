// Runs right after sentinel.js, in the same isolated world. Describes the form fields a person can see,
// types the answers the core gives, and reports what the person typed when a form is sent. It decides
// nothing itself: which fields matter and what is kept is up to the core (fields.blood, you.blood).
(() => {
  const K = globalThis.K;
  if (!K || K.form) return;
  const send = (m) => { try { glasstide(JSON.stringify(m)); } catch {} };
  const top = window === window.top;
  const TEXT = /^(text|email|tel|url|number|date|month|search|password|)$/;
  const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();

  // Pages can hide extra fields to collect what a browser fills in. Only fields that are really there for
  // the person count: big enough, not see-through, not moved off the page, not cut away, not covered.
  const shown = (el) => {
    const r = el.getBoundingClientRect(), v = el.ownerDocument.defaultView;
    if (!v || r.width < 12 || r.height < 8) return false;
    if (r.right + v.scrollX <= 4 || r.bottom + v.scrollY <= 4) return false;
    const root = el.ownerDocument.scrollingElement || el.ownerDocument.documentElement;
    if (r.left + v.scrollX >= Math.max(root.scrollWidth, v.innerWidth) - 4) return false;
    let clear = 1;
    for (let e = el; e; e = e.parentElement || (e.getRootNode() instanceof ShadowRoot ? e.getRootNode().host : null)) {
      const s = v.getComputedStyle(e);
      if (s.display === 'none' || (e === el && s.visibility !== 'visible')) return false;
      clear *= +s.opacity;
      if (clear < 0.2) return false;
      if (/^(inset|circle|polygon|ellipse)/.test(s.clipPath) && e.getBoundingClientRect().width < 3000 && /(50|100)%|\(0(px)?[ )]/.test(s.clipPath) && !/^inset\(0(px|%)?\)$/.test(s.clipPath)) return false;
      if (e !== el && /hidden|clip|auto|scroll/.test(s.overflowX + s.overflowY)) {
        const b = e.getBoundingClientRect();
        if (b.width < 12 || b.height < 8) return false;
        if (/hidden|clip/.test(s.overflowX) && (r.right <= b.left || r.left >= b.right)) return false;
        if (/hidden|clip/.test(s.overflowY) && (r.bottom <= b.top || r.top >= b.bottom) && e !== root && e !== el.ownerDocument.body) return false;
      }
    }
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    if (x >= 0 && y >= 0 && x < v.innerWidth && y < v.innerHeight) {
      const hit = el.getRootNode().elementFromPoint(x, y);
      if (hit && hit !== el && !el.contains(hit) && !hit.contains(el) && ![...(el.labels || [])].some((l) => l.contains(hit))) {
        // A floating label or an icon lies over a field without hiding it. Anything solid hides it.
        const s = v.getComputedStyle(hit), solid = /^rgb\(|, (0?\.[3-9]\d*|1)\)$/.test(s.backgroundColor) || s.backgroundImage !== 'none' || /^(IMG|VIDEO|CANVAS|IFRAME|OBJECT|EMBED)$/.test(hit.tagName);
        const b = hit.getBoundingClientRect();
        if (solid && b.width > r.width / 2) return false;
      }
    }
    const f = v.frameElement;
    return !f || shown(f);
  };

  // The words of a label without the choices of a list inside it.
  const wordsOf = (l) => {
    if (!l.querySelector('select,textarea,button,datalist')) return l.innerText;
    const c = l.cloneNode(true);
    c.querySelectorAll('select,textarea,button,datalist,script,style').forEach((e) => e.remove());
    return c.textContent;
  };
  const byIds = (el, ids) => clean((ids || '').split(/\s+/).map((i) => el.getRootNode().getElementById?.(i)?.innerText).join(' '));
  const near = (el) => {
    // No label in the code: use the words right before the field, as a reader would.
    for (let e = el, up = 0; e && up < 4; e = e.parentElement, up++) {
      for (let p = e.previousSibling; p; p = p.previousSibling) {
        const t = clean(p.nodeType === 3 ? p.data : p.nodeType === 1 && !p.querySelector?.('input,select,textarea') && !/^(INPUT|SELECT|TEXTAREA|SCRIPT|STYLE)$/.test(p.tagName) ? p.innerText : '');
        if (t) return t.length < 120 ? t : '';
        if (p.nodeType === 1 && /^(INPUT|SELECT|TEXTAREA)$/.test(p.tagName)) return '';
      }
      const cell = e.tagName === 'TD' && e.previousElementSibling;
      if (cell) return clean(cell.innerText).slice(0, 120);
    }
    return '';
  };
  const labelOf = (el) => clean(byIds(el, el.getAttribute('aria-labelledby')) || [...(el.labels || [])].map(wordsOf).join(' ') || el.getAttribute('aria-label') || near(el) || el.title).slice(0, 160);
  const groupOf = (el) => {
    const g = el.closest('fieldset,[role=radiogroup]');
    return clean((g && (g.querySelector('legend')?.innerText || g.getAttribute('aria-label') || byIds(g, g.getAttribute('aria-labelledby')))) || '').slice(0, 160);
  };

  const places = function* (doc) {
    yield doc;
    for (const e of doc.querySelectorAll('*')) {
      if (e.shadowRoot) yield* places(e.shadowRoot);
      if (e.tagName === 'IFRAME') { let d = null; try { d = e.contentDocument; } catch {} if (d && shown(e)) yield* places(d); }
    }
  };
  const describe = (el) => {
    if (el.type === 'radio') {
      const all = el.name ? [...el.getRootNode().querySelectorAll(`input[type=radio][name="${CSS.escape(el.name)}"]`)].filter((r) => r.form === el.form) : [el];
      const on = all.find((r) => r.checked);
      return { kind: 'radio', name: el.name, label: groupOf(el) || near(el.closest('label') || el), value: on ? labelOf(on) || on.value : '', all };
    }
    const select = el.tagName === 'SELECT', o = select && el.selectedOptions[0];
    // A list still standing on its first line has not been answered.
    const value = select ? (o && (el.selectedIndex > 0 || o.defaultSelected) && o.value ? clean(o.text) : '') : el.value;
    return { hint: el.getAttribute('autocomplete') || '', kind: select ? 'select' : el.tagName === 'TEXTAREA' ? 'textarea' : el.type, name: `${el.name || ''} ${el.id || ''}`.trim(), label: labelOf(el), sample: el.placeholder || '', value, max: el.maxLength > 0 ? el.maxLength : 0 };
  };

  let refs = [], round = 0;
  const filled = new WeakMap();  // field -> what we typed into it
  K.form = () => {
    refs = []; round++;
    const out = [], radios = new Set();
    let password = 0;
    for (const p of places(document))
      for (const el of p.querySelectorAll('input,select,textarea')) {
        if (refs.length >= 300 || el.disabled || el.readOnly) continue;
        const radio = el.type === 'radio';
        if (el.tagName === 'INPUT' && !radio && !TEXT.test(el.type)) continue;
        if (!shown(radio ? el.closest('label') || el.labels?.[0] || el : el)) continue;
        if (el.type === 'password') password++;
        const d = describe(el);
        if (radio) { const k = el.name + ':' + [...document.forms].indexOf(el.form); if (radios.has(k)) continue; radios.add(k); }
        refs.push(radio ? d.all : el);
        delete d.all;
        // What a field holds stays in the page. The core only learns whether it is empty.
        out.push({ ...d, n: refs.length, value: d.value && !/^\+\d{1,3}$/.test(d.value) ? '•' : '' });
      }
    return { round, password, fields: JSON.stringify(out) };
  };

  const same = (a, b) => clean(a).toLowerCase() === clean(b).toLowerCase();
  const tell = (el) => { for (const t of ['input', 'change']) el.dispatchEvent(new Event(t, { bubbles: true, composed: true })); };
  const glow = (el) => { if (!matchMedia('(prefers-reduced-motion: reduce)').matches) el.animate([{ boxShadow: '0 0 0 3px #6fd3ff' }, { boxShadow: '0 0 0 3px #6fd3ff00' }], { duration: 1100, easing: 'ease-out' }); };
  const type = (el, tries) => {
    if (Array.isArray(el)) {
      for (const v of tries) {
        const r = el.find((r) => same(labelOf(r), v) || same(r.value, v));
        if (r) { if (!r.checked) r.click(); el.forEach((x) => K.ours.add(x)); return r.checked; }
      }
      return false;
    }
    if (el.tagName === 'SELECT') {
      const o = tries.map((v) => [...el.options].find((o) => o.value && (same(o.text, v) || same(o.value, v)))).find(Boolean) ||
        tries.filter((v) => v.length > 3).map((v) => [...el.options].find((o) => o.value && clean(o.text).toLowerCase().startsWith(v.toLowerCase()))).find(Boolean);
      if (!o) return false;
      el.value = o.value; tell(el); filled.set(el, el.value); K.ours.add(el);
      return true;
    }
    const fits = tries.filter((v) => !(el.maxLength > 0) || v.length <= el.maxLength);
    el.focus({ preventScroll: true });
    for (const v of fits) {
      el.value = v;
      // The first one the field accepts. A page's own rule can want another way of writing the same thing.
      if (el.value && (el.validity.valid || v === fits[fits.length - 1])) break;
    }
    if (!el.validity.valid && fits.length) el.value = fits[0];
    if (!el.value) return false;
    tell(el); el.dispatchEvent(new FocusEvent('blur')); el.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
    filled.set(el, el.value); K.ours.add(el);
    return true;
  };
  K.fill = (at, list) => {
    // The page moved on since the fields were read, so the numbers mean nothing now.
    if (at !== round) return { gone: true, done: '[]' };
    const done = [], was = document.activeElement, at0 = [scrollX, scrollY];
    for (const { n, v } of list) {
      const el = refs[n - 1], one = Array.isArray(el) ? el[0] : el;
      if (!one || !one.isConnected) continue;
      // Whether something covers a field can only be told while it is on screen.
      const see = one.type === 'radio' ? one.closest('label') || one.labels?.[0] || one : one, b = see.getBoundingClientRect();
      if (b.top < 0 || b.bottom > innerHeight) see.scrollIntoView({ block: 'center', behavior: 'instant' });
      if (!shown(see)) continue;
      if (type(el, v)) { done.push(n); glow(one); }
    }
    if (was && was.focus) was.focus({ preventScroll: true });
    scrollTo({ left: at0[0], top: at0[1], behavior: 'instant' });
    return { gone: false, done: JSON.stringify(done) };
  };

  // ---- noticing ----

  // What the person typed, kept in the page until they send the form.
  const typed = new Map();
  const skip = (el) => el.type === 'password' || el.type === 'search' || el.type === 'hidden' || el.type === 'checkbox' || /one-time|password|cc-csc/.test(el.autocomplete || '') || el.closest?.('[role=search]');
  const hear = (e) => {
    const el = e.composedPath()[0];
    if (!e.isTrusted || !el || !/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) || skip(el)) return;
    typed.set(el, true);
  };
  document.addEventListener('input', hear, true);
  document.addEventListener('change', hear, true);
  const report = () => {
    const fields = [], radios = new Set();
    for (const el of typed.keys()) {
      if (el.type === 'radio') { if (radios.has(el.name)) continue; radios.add(el.name); }
      const d = describe(el);
      delete d.all;
      if (!d.value || d.value.length > 400 || (d.kind === 'textarea' && d.value.length > 200)) continue;
      const was = filled.get(el);
      if (was !== undefined && was === el.value) continue;
      fields.push({ ...d, fixed: was !== undefined });
    }
    typed.clear();
    if (fields.length) send({ t: 'learn', fields });
  };
  K.tools = { send, shown, places, clean, labelOf, glow, type: (el, v) => { const was = el.maxLength; if (was > 0 && v.length > was) return false; return type(el, [v]) && el.value === v; } };
  document.addEventListener('submit', report, true);
  const GO = /^(next|continue|save|submit|send|sign ?up|register|create|check ?out|place|pay|apply|done|finish|book|update|confirm|join|get started|proceed|weiter|speichern|senden|continuer|siguiente|enviar)\b/i;
  document.addEventListener('click', (e) => {
    if (!e.isTrusted || !typed.size) return;
    const b = e.composedPath().find((x) => x.matches?.('button,input[type=submit],input[type=button],a,[role=button]'));
    if (b && GO.test(clean(b.innerText || b.value || b.getAttribute('aria-label')))) report();
  }, true);
  addEventListener('pagehide', () => { if (typed.size > 1) report(); });

  if (top) {
    // Stepping into a field is the moment to offer help. One look per page is enough, two if it changed.
    let looks = 0, last = 0;
    document.addEventListener('focusin', (e) => {
      const el = e.composedPath()[0];
      if (looks > 3 || Date.now() - last < 1500 || !el || !/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) || el.value || skip(el)) return;
      looks++; last = Date.now();
      send({ t: 'form' });
    }, true);
    const pdf = () => {
      if (document.contentType !== 'application/pdf' && !document.querySelector('embed[type="application/pdf"],embed[type="application/x-google-chrome-pdf"]')) return;
      send({ t: 'pdf' });
    };
    if (document.readyState === 'complete') pdf(); else addEventListener('load', pdf, { once: true });
    K.bytes = async () => {
      try {
        const r = await fetch(location.href, { credentials: 'include', cache: 'force-cache' }), b = await r.blob();
        if (!r.ok || b.size > 26214400) return { error: r.ok ? 'big' : 'failed', data: '' };
        const data = await new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(b); });
        return { error: '', data: data.slice(data.indexOf(',') + 1) };
      } catch { return { error: 'failed', data: '' }; }
    };
  }
})();
