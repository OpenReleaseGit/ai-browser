// Runs after form.js, in the same isolated world. Finds sign-in, sign-up and change-password forms, types what
// the core hands over, and reports what the person sent. Saving and choosing are up to the core (keys.blood).
(() => {
  const K = globalThis.K;
  if (!K || !K.tools || K.signin) return;
  const { send, shown, places, clean, labelOf, glow, type } = K.tools;
  const top = window === window.top;
  const pass = new WeakSet();     // password fields, also after a page's "show" button made them readable
  const touched = new WeakSet();  // fields the person typed in
  const given = new WeakMap();    // fields we typed in: what it was
  const words = (el) => `${el.name || ''} ${el.id || ''} ${el.placeholder || ''} ${labelOf(el)}`.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]/g, ' ').toLowerCase();
  const hint = (el) => (el.getAttribute('autocomplete') || '').toLowerCase().split(/\s+/);
  const OTHER = /\b(cvv|cvc|csc|cvn|ssn|otp|one time|captcha|security code|card number|card code|verification code)\b/;
  const secret = (el) => {
    if (el.type === 'password') pass.add(el);
    return pass.has(el) && !/cc-|one-time-code/.test(hint(el).join(' ')) && !OTHER.test(words(el));
  };
  const NEW = /\b(new|create|choose|confirm|confirmation|repeat|retype|re ?enter|again|verify|neues|nouveau|nueva)\b/, OLD = /\b(current|old|existing|aktuelles|actuel|actual)\b/;
  const USER = /\b(user|username|user ?name|login|log ?in|e ?mail|account|id|phone|mobile|benutzer|usuario|identifiant|utilisateur|correo)\b/;
  const JOIN = /\b(sign ?up|register|create( an| your| my)?( new)? account|join|get started|registrieren|s'inscrire|registrarse)\b/i, IN = /\b(sign ?in|log ?in|log ?on|anmelden|einloggen|connexion|se connecter|iniciar)\b/i;
  const usable = (el) => el.tagName === 'INPUT' && !el.disabled && !el.readOnly && shown(el);
  const texty = (el) => /^(text|email|tel)$/.test(el.type) && !pass.has(el);
  const all = () => { const out = []; for (const p of places(document)) for (const el of p.querySelectorAll('input')) out.push(el); return out; };
  const button = (f) => [...(f ? f.querySelectorAll('button,input[type=submit]') : [])].filter((b) => b.type === 'submit').map((b) => b.innerText || b.value || '').join(' ');

  // The form that counts: the one the person is in, else the first with a password.
  const find = (from) => {
    const inputs = all(), open = inputs.filter((el) => secret(el) && usable(el));
    const at = from || document.activeElement, home = (el) => el.form || null;
    const mine = at && at.tagName === 'INPUT' ? open.filter((el) => home(el) === home(at)) : [];
    const first = mine[0] || open[0];
    if (!first) {
      const u = inputs.find((el) => texty(el) && usable(el) && (hint(el).includes('username') || (USER.test(words(el)) && (IN.test(document.title + ' ' + button(el.form)) || /sign-?in|log-?in|auth/i.test(location.pathname)) && !JOIN.test(button(el.form)))));
      return u ? { kind: 'name', user: u, cur: null, fresh: [] } : { kind: '', user: null, cur: null, fresh: [] };
    }
    const set = open.filter((el) => home(el) === home(first));
    const says = (el, ac, re) => hint(el).includes(ac) || (!hint(el).some((x) => /password$/.test(x)) && re.test(words(el)));
    let cur = set.find((el) => says(el, 'current-password', OLD)) || null, fresh = set.filter((el) => el !== cur && says(el, 'new-password', NEW));
    const rest = set.filter((el) => el !== cur && !fresh.includes(el));
    if (rest.length) {
      if (fresh.length && !cur) {
        // One plain box and one "again" make a sign-up. A plain box before two new ones is the old password.
        if (fresh.length === 1) fresh = [rest[0], ...fresh]; else cur = rest[0];
      } else if (!cur && rest.length === 2) fresh = rest;
      else if (!cur && rest.length >= 3) { cur = rest[0]; fresh = rest.slice(1); }
      else if (!cur) { const b = button(first.form); if (JOIN.test(b) && !IN.test(b)) fresh = rest; else cur = rest[0]; }
    }
    const before = inputs.slice(0, inputs.indexOf(set[0])).filter((el) => texty(el) && home(el) === home(first) && usable(el) && el.type !== 'search' && !OTHER.test(words(el)) && !hint(el).includes('one-time-code'));
    const user = before.find((el) => hint(el).includes('username')) || before.findLast((el) => el.type === 'email' || USER.test(words(el))) || (fresh.length ? null : before.at(-1)) || null;
    return { kind: fresh.length ? (cur ? 'change' : 'new') : 'in', user, cur, fresh };
  };
  // Second pages of a sign-in show or hide the name instead of asking for it.
  const nameOf = (f) => clean(f.user ? f.user.value : (all().find((el) => !secret(el) && el.value && /^(text|email|tel|hidden)$/.test(el.type) && (hint(el).includes('username') || (el.type === 'email' && el.readOnly))) || {}).value).slice(0, 300);

  K.signin = () => {
    const f = find(), p = f.fresh[0] || f.cur;
    return { kind: f.kind, has: !!(p && p.value), max: p && p.maxLength > 0 ? p.maxLength : 0 };
  };
  const put = (el, v) => {
    if (!el || !usable(el) || (el.ownerDocument !== document && el.ownerDocument.defaultView.location.host && el.ownerDocument.defaultView.location.host !== location.host) || !type(el, v)) return false;
    pass.has(el) && K.ours.add(el);
    given.set(el, v); touched.delete(el); glow(el);
    return true;
  };
  K.login = ({ host, user, pass: word, fresh }) => {
    const local = /^(localhost|127\.|10\.|192\.168\.|\[::1\])/.test(location.hostname) || !location.hostname.includes('.');
    const no = { user: false, pass: false, name: '' };
    // The tab may have gone somewhere else since the person said yes.
    if (location.hostname.toLowerCase().replace(/\.$/, '') !== host || (location.protocol !== 'https:' && !local && !/\.(local|localhost)$/.test(location.hostname) && !/^172\./.test(location.hostname))) return no;
    const f = find();
    const lead = (f.cur || f.fresh[0] || f.user || {}).form;
    // An encrypted page whose form sends in the clear would give the password to anyone on the way.
    if (lead && location.protocol === 'https:' && /^http:/.test(lead.action || '')) return no;
    if (fresh) return { user: false, pass: f.fresh.length > 0 && f.fresh.map((el) => put(el, word)).every(Boolean), name: nameOf(f) };
    const u = f.user && user ? put(f.user, user) : false, p = f.cur ? put(f.cur, word) : false;
    (p ? f.cur : f.user)?.focus({ preventScroll: true });
    return { user: u, pass: p, name: '' };
  };

  // ---- noticing ----

  document.addEventListener('input', (e) => { const el = e.composedPath()[0]; if (el.tagName === 'INPUT') { secret(el); if (e.isTrusted) { touched.add(el); if (given.get(el) !== el.value) given.delete(el); } } }, true);
  let last = '';
  const report = (from) => {
    const f = find(from), p = f.fresh[0] || f.cur;
    if (!p) { if (f.kind === 'name' && f.user.value && (touched.has(f.user) || given.has(f.user))) send({ t: 'login', kind: 'name', user: clean(f.user.value).slice(0, 300), pass: '', from: location.href }); return; }
    // Only what the person or we typed counts, not what a page put there. A repeat that differs is a typo.
    if (!p.value || !(touched.has(p) || given.has(p)) || (f.fresh[1] && f.fresh[1].value !== p.value)) return;
    const m = { t: 'login', kind: f.kind, user: nameOf(f), pass: p.value, ours: given.has(p) && f.kind === 'in', from: location.href }, now = JSON.stringify(m);
    if (now === last) return;
    last = now; setTimeout(() => { last = ''; }, 1500);
    send(m);
  };
  const near = (el) => { const x = el && (el.closest('form') || el.getRootNode()); return !!x && [...x.querySelectorAll('input')].some((i) => touched.has(i) || given.has(i)); };
  document.addEventListener('submit', (e) => report(e.composedPath()[0].querySelector?.('input')), true);
  document.addEventListener('keydown', (e) => { const el = e.composedPath()[0]; if (e.isTrusted && e.key === 'Enter' && el.tagName === 'INPUT' && (touched.has(el) || given.has(el))) report(el); }, true);
  document.addEventListener('click', (e) => {
    if (!e.isTrusted) return;
    const b = e.composedPath().find((x) => x.matches?.('button,input[type=submit],input[type=button],a,[role=button]'));
    if (!b || !near(b)) return;
    const w = clean(b.innerText || b.value || b.getAttribute('aria-label'));
    if (IN.test(w) || JOIN.test(w) || /^(next|continue|submit|save|change|update|reset|confirm|go|ok|done|enter|weiter|continuer|siguiente)\b/i.test(w)) report(b.form ? b.form.querySelector('input') : null);
  }, true);

  if (top) {
    // Says that a sign-in is here, when it appears and when the person steps into it. The core asks once per page.
    let told = '', timer = 0, looks = 0;
    const look = () => {
      timer = 0;
      if (document.hidden && told) return;
      const { kind, max } = K.signin();
      if (!kind || kind === told) return;
      told = kind;
      send({ t: 'signin', kind, max });
    };
    const soon = (ms) => { if (!timer) timer = setTimeout(look, ms); };
    if (document.readyState === 'complete') soon(300); else addEventListener('load', () => soon(300), { once: true });
    document.addEventListener('DOMContentLoaded', () => soon(700), { once: true });
    document.addEventListener('focusin', (e) => { const el = e.composedPath()[0]; if (el.tagName === 'INPUT' && (el.type === 'password' || hint(el).includes('username') || el.type === 'email')) { if (looks++ < 4) told = ''; soon(60); } }, true);
    // Many sites draw the form long after the page loaded. One cheap look per change, and only for a while.
    const eye = new MutationObserver(() => { if (document.querySelector('input[type=password],input[autocomplete~=username]')) soon(400); });
    const start = () => { eye.observe(document.documentElement, { childList: true, subtree: true }); setTimeout(() => eye.disconnect(), 60000); };
    if (document.documentElement) start(); else document.addEventListener('DOMContentLoaded', start, { once: true });
  }
})();
