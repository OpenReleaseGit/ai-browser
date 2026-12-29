// Runs in every page, inside an isolated world: the page's own scripts cannot see or change it.
// It notices things and reports them; the Blood core decides what they mean.
(() => {
  if (globalThis.K) return;
  const send = (m) => { try { kinglet(JSON.stringify(m)); } catch {} };
  const top = window === window.top;
  const K = (globalThis.K = {});

  // A page's copy buttons pass through here before the clipboard changes (see clip.js).
  const HARM = /powershell|pwsh|mshta|cmd(\.exe)?\s*\/c|cscript|wscript|rundll32|regsvr32|certutil|bitsadmin|msiexec|osascript|(curl|wget)[^|]*\|\s*(sudo\s+)?(ba|z)?sh|frombase64string|invoke-expression|\|\s*iex/i;
  window.addEventListener('__EVENT__', (e) => {
    const text = String(e.detail || '');
    if (!HARM.test(text)) return;
    e.preventDefault();
    send({ t: 'clip', text: text.slice(0, 4000) });
  }, true);
  window.addEventListener('copy', (e) => {
    const own = e.clipboardData && e.clipboardData.getData('text/plain');
    const text = own || String(getSelection());
    // Only text the page swapped in counts; copying a command you selected yourself is fine.
    if (!own || !HARM.test(own) || own === String(getSelection())) return;
    e.preventDefault();
    e.clipboardData.setData('text/plain', '');
    send({ t: 'clip', text: text.slice(0, 4000) });
  });

  let typed = false;
  document.addEventListener('input', (e) => {
    if (!e.isTrusted) return;
    if (!typed) { typed = true; send({ t: 'typed' }); }
    if (e.target.type === 'password') watch(e.target);
  }, true);
  const watched = new WeakSet();
  function watch(el) {
    if (watched.has(el)) return;
    watched.add(el);
    let last = '';
    const report = () => {
      if (el.value.length >= 6 && el.value !== last) { last = el.value; send({ t: 'password', value: el.value }); }
    };
    el.addEventListener('blur', report);
    el.addEventListener('keydown', (e) => e.key === 'Enter' && report(), true);
    if (el.form) el.form.addEventListener('submit', report, true);
  }

  const media = () => [...document.querySelectorAll('video,audio')].some((m) => !m.paused && !m.muted && m.volume > 0);
  for (const ev of ['play', 'pause', 'ended', 'volumechange', 'emptied'])
    document.addEventListener(ev, () => send({ t: 'media', on: media() }), true);

  // What the assistant uses to read the page and find things in it.
  let refs = [];
  const seen = (el) => {
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05;
  };
  const name = (el) => (el.getAttribute('aria-label') || (el.labels && el.labels[0] && el.labels[0].innerText) || el.placeholder ||
    el.innerText || el.value && el.type !== 'password' && el.value || el.title || el.alt || el.name || '').replace(/\s+/g, ' ').trim().slice(0, 90);
  const roots = function* (r) { yield r; for (const e of r.querySelectorAll('*')) if (e.shadowRoot) yield* roots(e.shadowRoot); };
  K.read = () => {
    const main = document.querySelector('main,article,[role=main]');
    const body = document.body ? document.body.innerText : '';
    const text = main && main.innerText.length > 400 ? main.innerText : body;
    return { url: location.href, title: document.title, text: text.replace(/\n{3,}/g, '\n\n').slice(0, 30000), selection: String(getSelection()).slice(0, 5000) };
  };
  K.items = () => {
    refs = [];
    const out = [];
    for (const r of roots(document))
      for (const el of r.querySelectorAll('a[href],button,input,select,textarea,summary,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=combobox],[role=textbox],[contenteditable=""],[contenteditable=true],[onclick]')) {
        if (refs.length >= 250 || el.disabled || el.type === 'hidden' || !seen(el)) continue;
        refs.push(el);
        const kind = el.tagName === 'A' ? 'link' : el.tagName === 'INPUT' ? 'input:' + el.type : (el.getAttribute('role') || el.tagName.toLowerCase());
        out.push(`${refs.length} ${kind} "${name(el)}"` + (el.tagName === 'A' ? ' -> ' + el.href.slice(0, 120) : '') +
          (/checkbox|radio/.test(el.type) ? (el.checked ? ' [on]' : ' [off]') : ''));
      }
    return { url: location.href, title: document.title, items: out.join('\n') };
  };
  K.point = (n) => {
    const el = refs[n - 1];
    if (!el || !el.isConnected) return { error: 'That element is gone. List the page elements again.' };
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const r = el.getBoundingClientRect();
    const form = el.form || el.closest('form');
    return {
      x: r.left + r.width / 2, y: r.top + r.height / 2, name: name(el), kind: (el.type || el.tagName).toLowerCase(),
      submits: !!form && (el.type === 'submit' || (el.tagName === 'BUTTON' && el.type !== 'button')),
      secret: el.type === 'password' || /cc-|one-time-code|password/.test(el.autocomplete || ''),
      pays: !!form && !!form.querySelector('[autocomplete^=cc-],input[name*=card i]'),
    };
  };
  K.focus = (n) => { const el = refs[n - 1]; if (el) { el.focus(); if (el.select) el.select(); else getSelection().selectAllChildren(el); } return !!el; };
  K.pick = (n, v) => {
    const el = refs[n - 1];
    if (!el || el.tagName !== 'SELECT') return false;
    const o = [...el.options].find((o) => o.text.trim().toLowerCase() === v.toLowerCase() || o.value === v);
    if (!o) return false;
    el.value = o.value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  };
  K.scroll = (d) => { scrollBy({ top: d * innerHeight * 0.85, behavior: 'instant' }); return { at: Math.round(scrollY), end: Math.round(document.documentElement.scrollHeight - innerHeight) }; };
  // Outlines what the assistant is about to use, so the person can see where it is.
  K.mark = (n) => {
    const el = refs[n - 1];
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.animate([{ outline: '3px solid #ff6a2b', outlineOffset: '6px' }, { outline: '3px solid #ff6a2b00', outlineOffset: '1px' }], { duration: 700 });
  };

  if (top) send({ t: 'hello' });
})();
