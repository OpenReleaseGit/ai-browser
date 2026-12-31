// Runs in every page, inside an isolated world: the page's own scripts cannot see or change it.
// It notices things and reports them; the Blood core decides what they mean.
(() => {
  if (globalThis.K) return;
  const send = (m) => { try { glasstide(JSON.stringify(m)); } catch {} };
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

  // What the person presses, so that the core can tell a window they wanted from one they did not.
  const PRESSABLE = 'button,input,select,textarea,summary,label,option,[role=button],[role=link],[role=tab],[role=menuitem],[role=option],[role=checkbox],[role=switch],[contenteditable=""],[contenteditable=true],[onclick]';
  const from = (e) => { const n = e.composedPath()[0]; return n && n.nodeType === 1 ? n : n && n.parentElement; };
  const linkOf = (el) => { for (let e = el; e; e = e.parentElement || (e.getRootNode && e.getRootNode().host)) if (e.localName === 'a' && e.href) return e; return null; };
  const site = (h) => { const p = h.split('.'), n = p.length; return p.slice(n > 2 && p[n - 1].length === 2 && p[n - 2].length <= 3 ? -3 : -2).join('.'); };
  // A frame without an address of its own belongs to the page around it.
  const home = (() => { try { return window.top.location.hostname; } catch { return location.hostname; } })();
  const away = (a) => /^https?:$/.test(a.protocol) && site(a.hostname) !== site(home);
  const clear = (c) => c === 'transparent' || /[,/]\s*0?(\.0\d*)?\)$/.test(c) && /rgba|\//.test(c);
  const paints = (el) => {
    const s = getComputedStyle(el);
    if (/^(IMG|VIDEO|CANVAS|IFRAME|OBJECT|EMBED|INPUT|SELECT|TEXTAREA|svg)$/.test(el.tagName)) return !(el.tagName === 'IMG' && el.naturalWidth <= 2);
    return !clear(s.backgroundColor) || s.backgroundImage !== 'none' || (parseFloat(s.borderTopWidth) > 0 && !clear(s.borderTopColor)) || s.boxShadow !== 'none';
  };
  // A cover: placed over the page, nothing to see, and it takes clicks meant for what is under it.
  const cover = (el, x, y) => {
    const top = linkOf(el) || el;
    if (!top || top === document.body || top === document.documentElement) return false;
    let faint = false, placed = false;
    for (let e = el; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (+s.opacity < 0.08) faint = true;
      if (/absolute|fixed/.test(s.position)) placed = true;
    }
    if (!placed) return false;
    if (!faint) {
      if (top.textContent.trim() || paints(top)) return false;
      let n = 0;
      for (const k of top.querySelectorAll('*')) if (++n > 40 || paints(k)) return false;
    }
    const r = top.getBoundingClientRect();
    if (r.width * r.height > innerWidth * innerHeight * 0.4) return true;
    // A faint file or check box over its own styled button is normal, and so is a named card.
    if (/^(INPUT|SELECT|LABEL)$/.test(el.tagName) || top.getAttribute('aria-label') || top.title) return false;
    const pile = document.elementsFromPoint(x, y), at = pile.indexOf(el);
    return pile.slice(at + 1).some((e) => e.closest('a[href],button,video,iframe,[role=button]') && !e.contains(top) && !top.contains(e));
  };
  let covers = [], spot = null;
  const lift = (el) => { el.style.setProperty('pointer-events', 'none', 'important'); };
  // Hands a click that a cover caught to what the person was looking at.
  const pass = (x, y) => {
    let el = under(x, y);
    for (let n = 0; el && n < 6 && cover(el, x, y); n++) { lift(linkOf(el) || el); el = under(x, y); }
    if (!el || el === document.body || el === document.documentElement) return;
    const a = linkOf(el);
    if (a && trap(a)) return send({ t: 'fake', url: a.href, name: says(a).slice(0, 60) });
    press(el, x, y);
    const on = a || el.closest(PRESSABLE) || el;
    if (on.click) on.click(); else on.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true }));
  };
  K.clear = () => { covers.forEach(lift); covers = []; const p = spot; spot = null; if (p) pass(p.x, p.y); };
  const squeeze = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const names = (el) => { const h = document.querySelector('h1'); return squeeze(says(el).slice(0, 160)) + ' ' + squeeze(document.title.slice(0, 160)) + ' ' + squeeze(h ? h.textContent.slice(0, 160) : ''); };
  const press = (el, x, y) => {
    const a = linkOf(el), web = a && /^https?:$/.test(a.protocol) && !(a.getAttribute('href') || '').startsWith('#');
    const kind = web ? 'link' : el.closest('video') ? 'media'
      : a || el.closest(PRESSABLE) || el.localName.includes('-') || /^(canvas|iframe|object|embed)$/.test(el.localName) || getComputedStyle(el).cursor === 'pointer' ? 'button' : 'none';
    const unseen = x !== undefined && cover(el, x, y);
    covers = unseen ? [a || el] : [];
    const on = a || el.closest(PRESSABLE) || el, sends = !web && on.form && /^(submit|image)$/.test(on.type) ? on.getAttribute('formaction') ? on.formAction : new URL(on.form.getAttribute('action') || '', document.baseURI).href : '';
    send({ t: 'press', kind, href: (web ? a.href : sends).slice(0, 2000), unseen, bait: kind !== 'none' && strong(on), names: names(on) });
  };
  window.addEventListener('pointerdown', (e) => {
    const el = e.isTrusted && from(e);
    if (!el) return;
    const a = !calm() && e.button === 0 && linkOf(el);
    // A cover that is a link would open by itself. It gets nothing, and the click goes to what is under it.
    if (a && (away(a) || a.target === '_blank') && cover(el, e.clientX, e.clientY)) {
      lift(a); spot = null; caught = { x: e.clientX, y: e.clientY };
      e.preventDefault(); e.stopImmediatePropagation();
      return;
    }
    caught = null;
    if (a && trap(a)) return;
    spot = { x: e.clientX, y: e.clientY };
    press(el, e.clientX, e.clientY);
  }, true);
  // Nothing that happens inside a frame from another site is seen here, only that the person went there.
  window.addEventListener('blur', () => { const f = document.activeElement; if (f && f.localName === 'iframe' && /^https?:/.test(f.src)) send({ t: 'press', kind: 'frame', href: f.src.slice(0, 500), unseen: false, bait: false, names: '' }); });
  window.addEventListener('keydown', (e) => { const el = e.isTrusted && (e.key === 'Enter' || e.key === ' ') && from(e); if (el) press(el); }, true);

  // Ads dressed up as the download button. One that looks like a button, talks of a download and leads to a
  // site that nothing on the page names is taken for one. Otherwise several things have to say so.
  const STRONG = /\b(downloads?|install|get (it|file|link)|open file|free scan|update now|(play|watch) now|t[eé]l[eé]charger|descargar|baixar|scarica|herunterladen|скачать)\b/i;
  const WELCOME = '__WELCOME__';
  const strong = (el) => { const s = says(el); return s.length < 160 && (STRONG.test(s) || (!/\p{L}{3}/u.test(s) && /download|\bdl[-_]?btn/i.test(el.id + ' ' + el.getAttribute('class')))); };
  const welcome = (h) => WELCOME.includes(' ' + site(h) + ' ') || /(^|\.)(google\.[a-z.]{2,6}|goo\.gl|youtube\.com)$/.test(h);
  const named = (a) => { const l = site(a.hostname).split('.')[0].replace(/-/g, '').replace(/downloads?|install|setup|file|free|get|now|play|start|click|app/g, ''); return l.length > 2 && names(a).includes(l); };
  const boxy = (a) => /\b(btn|button)/i.test(a.getAttribute('class')) || paints(a) || [...a.querySelectorAll('*')].slice(0, 12).some(paints);
  const BAIT = /\b(downloads?|install|play( now)?|watch now|start( now| here)?|continue|get (it|file|link)|open file|free scan|update now|t[eé]l[eé]charger|descargar|baixar|scarica|herunterladen|скачать)\b/i;
  const FILE = /\.(exe|msi|msix|zip|7z|rar|tar|t?gz|xz|bz2|dmg|pkg|iso|img|deb|rpm|apk|appimage|jar|pdf|epub|docx?|xlsx?|pptx?|mp[34]|mkv|torrent)$/i;
  const AD_BOX = 'ins.adsbygoogle,[id^="google_ads"],[id^="div-gpt-ad"],[id^="taboola"],[id^="ad-"],[id^="ads-"],[id^="ad_"],[id^="ads_"],[class~="ad"],[class~="ads"],[class*="ad-banner"],[class*="ad-slot"],[class*="ad-container"],[class*="advert"],[id*="advert"],[class*="sponsor"],[id*="sponsor"],[data-ad],[data-ad-slot],[aria-label*="advert" i]';
  const COUNTER = /[?&](click_?id|zone_?id|sub_?id\d?|aff_?(id|sub)|banner_?id|pub_?id|campaign_?id|utm_medium=(cpc|cpm|banner|display|ads?|native|popunder))\b/i;
  const THROWAWAY = /\.(top|tk|ml|ga|cf|gq|icu|cyou|rest|click|cam|sbs|buzz|lol|quest|monster|bond|cfd)$/;
  const fakes = new Map(), bad = new Set(), judged = new WeakSet();
  let easy = false, caught = null;
  // Off for sites the person trusts, and in frames we cannot tell the page around of.
  const calm = () => { if (easy || top) return easy; try { return window.top.K.calm(); } catch { return true; } };
  K.calm = calm;
  const says = (a) => [a.innerText || a.value, a.getAttribute('aria-label'), a.title, ...[...a.querySelectorAll('img')].slice(0, 3).map((i) => i.alt + ' ' + (i.currentSrc || i.src).split('/').pop().slice(0, 80).replace(/[_\W\d]+/g, ' '))].join(' ').replace(/\s+/g, ' ').trim();
  const bait = (a) => { const s = says(a); return (s.length < 160 && BAIT.test(s)) || strong(a); };
  const listed = (a) => [...bad].some((h) => a.hostname === h || a.hostname.endsWith('.' + h));
  const fake = (a, rival) => {
    if (calm() || !away(a) || !bait(a) || (welcome(a.hostname) && !listed(a))) return false;
    const file = a.hasAttribute('download') || FILE.test(a.pathname);
    let n = listed(a) ? 2 : 0;
    if (!file && !named(a) && boxy(a)) n += strong(a) ? 2 : 1;
    if (/sponsored/i.test(a.rel) || a.closest(AD_BOX)) n += 2;
    if (COUNTER.test(a.search)) n++;
    if (THROWAWAY.test(a.hostname)) n++;
    if (rival) n++;
    const box = a.parentElement, near = box && box.innerText.length < 200 ? box.innerText : '';
    if (/(^|\n)\s*(ad|ads|advertisement|sponsored|anzeige|publicidad|publicité)\s*(\n|$)/i.test(near)) n += 2;
    return n >= (file ? 3 : 2);
  };
  // The page has a download of its own.
  const rivals = () => [...document.links].filter((a) => (a.hasAttribute('download') || !away(a)) && a.getAttribute('href') !== '#' && bait(a)).length > 0;
  // Judged at the moment it matters, whatever the page did to it since.
  const trap = (a) => { if (!fakes.has(a) && fake(a, rivals())) mark(a); return fakes.has(a); };
  let tags = null;
  const place = () => { for (const [a, tag] of fakes) {
    const r = a.getBoundingClientRect();
    tag.hidden = !a.isConnected || r.width < 2;
    tag.style.left = r.left + scrollX + 'px'; tag.style.top = r.top + scrollY + 'px';
  } };
  const mark = (a) => {
    if (fakes.has(a)) return;
    if (!tags) {
      const host = document.createElement('div');
      host.style.cssText = 'all:initial;position:absolute;left:0;top:0;z-index:2147483646;pointer-events:none';
      tags = host.attachShadow({ mode: 'closed' });
      const css = new CSSStyleSheet();
      css.replaceSync('b{position:absolute;transform:translateY(-50%);padding:4px 10px;border-radius:12px;font:600 12px/16px system-ui,sans-serif;white-space:nowrap;color:#201004;background:#ffb169;box-shadow:0 0 0 2px #0c1418}b[hidden]{display:none}');
      tags.adoptedStyleSheets = [css];
      document.documentElement.append(host);
      addEventListener('resize', place);
    }
    const tag = document.createElement('b');
    tag.textContent = 'Ad, not your download';
    tags.append(tag);
    fakes.set(a, tag);
    a.style.setProperty('opacity', '.38', 'important');
    a.style.setProperty('filter', 'grayscale(1)', 'important');
    place();
  };
  let asked = '';
  const hunt = () => {
    if (calm() || !document.body) return;
    const all = [...document.links].slice(0, 1500).filter((a) => away(a) && bait(a) && seen(a)).slice(0, 60);
    if (all.length) {
      const rival = rivals(), hosts = [...new Set(all.map((a) => a.hostname))].join(' ');
      for (const a of all) if (fake(a, rival)) mark(a);
      if (hosts !== asked) { asked = hosts; send({ t: 'doubt', hosts }); }
    }
    for (const f of [...document.querySelectorAll('iframe')].slice(0, 60)) sheer(f);
    place();
  };
  // A frame from another site keeps the clicks it gets to itself, so one that cannot be seen goes before the first.
  const sheer = (f) => { const r = f.getBoundingClientRect(); if (!calm() && r.width > 9 && r.height > 9 && cover(f, r.left + r.width / 2, r.top + r.height / 2)) lift(f); };
  document.addEventListener('load', (e) => { if (e.target.localName === 'iframe') sheer(e.target); }, true);
  // And before it has loaded, which can take long enough for a click to come first.
  document.addEventListener('DOMContentLoaded', () => { for (const f of [...document.querySelectorAll('iframe')].slice(0, 60)) sheer(f); });
  K.listed = (hosts) => { hosts.split(' ').forEach((h) => bad.add(h)); hunt(); };
  K.easy = () => { easy = true; for (const [a, tag] of fakes) { tag.remove(); a.style.removeProperty('opacity'); a.style.removeProperty('filter'); } fakes.clear(); };
  {
    addEventListener('load', () => { setTimeout(hunt, 700); setTimeout(hunt, 3500); }, { once: true });
    // Looks at a link once, when the pointer reaches it, so that late ones are caught without watching the page.
    window.addEventListener('pointerover', (e) => {
      const el = e.isTrusted && !calm() && from(e), a = el && linkOf(el);
      if (el && el.localName === 'iframe' && cover(el, e.clientX, e.clientY)) return lift(el);
      if (!a || judged.has(a) || !away(a)) return;
      judged.add(a);
      if (cover(el, e.clientX, e.clientY)) lift(a);
      else if (bait(a) && fake(a, rivals())) mark(a);
    }, true);
    const stop = (e) => {
      if (!e.isTrusted || calm()) return;
      if (caught && !/^(pointerdown|keydown)$/.test(e.type)) {
        e.preventDefault(); e.stopImmediatePropagation();
        if (e.type === 'click') { const p = caught; caught = null; pass(p.x, p.y); }
        return;
      }
      if (e.type === 'keydown' && e.key !== 'Enter') return;
      const el = from(e), a = el && linkOf(el);
      if (!a || e.button === 2 || !(/^(pointerdown|keydown|click|auxclick)$/.test(e.type) ? trap(a) : fakes.has(a))) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (/click|keydown/.test(e.type)) send({ t: 'fake', url: a.href, name: says(a).slice(0, 60) });
    };
    for (const ev of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'touchstart', 'touchend', 'click', 'auxclick', 'keydown']) window.addEventListener(ev, stop, { capture: true, passive: false });
  }

  let typed = false;
  document.addEventListener('input', (e) => {
    if (!e.isTrusted) return;
    if (!typed) { typed = true; send({ t: 'typed' }); }
    if (e.target.type === 'password') watch(e.target);
    else if (e.target.value && e.target.value.length >= 13) card(e.target);
  }, true);
  // A card number, by its check digit. The network watch then notices if the page sends it somewhere odd.
  let lastCard = '';
  function card(el) {
    const v = el.value.trim();
    if (!/^[2-6][\d -]{12,22}$/.test(v)) return;
    const d = v.replace(/\D/g, '');
    if (d === lastCard || d.length < 13 || d.length > 19) return;
    let sum = 0;
    for (let i = 0; i < d.length; i++) { let n = +d[d.length - 1 - i]; if (i % 2 && (n *= 2) > 9) n -= 9; sum += n; }
    if (sum % 10) return;
    lastCard = d;
    send({ t: 'card', value: v });
  }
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

  // A page that says the computer is infected and gives a number to call. It is only read when it also takes over
  // the screen, the pointer or the sound, so ordinary pages, and news about such scams, cost nothing here.
  const PLIGHT = /virus|infect|malware|spyware|trojan|ransomware|hacked|compromised|infizier|infectad|infecté|infett|(computer|pc|access|system)[^.]{0,30}(blocked|locked|disabled|suspended)/i;
  const CLAIM = /windows|microsoft|defender|apple|mac ?os|icloud|norton|mcafee|security (cent|alert|warning)|firewall/i;
  const NUMBER = /(\+|\b)\d[\d\s().\u2010-\u2015-]{7,16}\d\b/;
  const HELP = /call|dial|contact|support|help ?(line|desk)|toll.?free|llam|appel|anruf|chiam|lig(ue|ar)/i;
  let scared = false;
  const scare = (el) => {
    if (scared || !el) return;
    const words = (el.innerText || '').slice(0, 8000) + ' ' + document.title;
    // Long texts are articles.
    if (words.length > 6000 || !PLIGHT.test(words) || !CLAIM.test(words) || !NUMBER.test(words) || !HELP.test(words)) return;
    scared = true;
    send({ t: 'scare' });
  };
  const whole = () => { const f = document.fullscreenElement; if (f && !/^(VIDEO|IFRAME)$/.test(f.tagName)) setTimeout(() => document.fullscreenElement && scare(document.fullscreenElement), 250); };
  document.addEventListener('fullscreenchange', whole, true);
  document.addEventListener('pointerlockchange', () => document.pointerLockElement && scare(document.body), true);
  document.addEventListener('play', (e) => { const m = e.target; if (m.localName === 'audio' && !m.controls && !m.muted) setTimeout(() => scare(document.body), 250); }, true);

  // What the assistant uses to read the page and find things in it.
  let refs = [];
  const seen = (el) => {
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05;
  };
  // Fields the browser filled in from the person's saved details. What they hold is not for the assistant.
  K.ours = new WeakSet();
  const name = (el) => (el.getAttribute('aria-label') || (el.labels && el.labels[0] && el.labels[0].innerText) || el.placeholder ||
    el.innerText || el.value && el.type !== 'password' && !K.ours.has(el) && el.value || el.title || el.alt || el.name || '').replace(/\s+/g, ' ').trim().slice(0, 90);
  const typed_in = (el) => K.ours.has(el) ? el.value && '(saved details of the person, filled in)' : (el.matches(EDIT) && el.type !== 'password' && !/cc-|one-time-code/.test(el.autocomplete || '') ? String(el.value ?? el.innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, 80) : '');
  const roots = function* (r) { yield r; for (const e of r.querySelectorAll('*')) if (e.shadowRoot) yield* roots(e.shadowRoot); };
  K.read = (part = 1) => {
    const main = document.querySelector('main,article,[role=main]');
    const body = document.body ? document.body.innerText : '';
    const text = main && main.innerText.length > 400 ? main.innerText : body;
    const clean = text.replace(/\n{3,}/g, '\n\n');
    return { url: location.href, title: document.title, part, parts: Math.max(1, Math.ceil(clean.length / 30000)), text: clean.slice((part - 1) * 30000, part * 30000), selection: String(getSelection()).slice(0, 5000) };
  };
  K.items = (most = 250) => {
    refs = [];
    const out = [];
    for (const r of roots(document))
      for (const el of r.querySelectorAll('a[href],button,input,select,textarea,summary,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=combobox],[role=textbox],[contenteditable=""],[contenteditable=true],[onclick]')) {
        if (refs.length >= most || el.disabled || el.type === 'hidden' || !seen(el)) continue;
        refs.push(el);
        const kind = el.tagName === 'A' ? 'link' : el.tagName === 'INPUT' ? 'input:' + el.type : (el.getAttribute('role') || el.tagName.toLowerCase());
        out.push(`${refs.length} ${kind} "${name(el)}"` + (el.tagName === 'A' ? ' -> ' + el.href.slice(0, 300) : '') +
          (typed_in(el) ? ` = "${typed_in(el)}"` : '') +
          (/checkbox|radio/.test(el.type) && !K.ours.has(el) ? (el.checked ? ' [on]' : ' [off]') : ''));
      }
    if (refs.length >= most) out.push('(More elements follow. Scroll, or look at the page.)');
    return { url: location.href, title: document.title, items: out.join('\n') };
  };
  const EDIT = 'textarea,[contenteditable=""],[contenteditable=true],[role=textbox],[role=combobox],[role=searchbox],input:not([type=button],[type=submit],[type=reset],[type=checkbox],[type=radio],[type=image],[type=file],[type=range],[type=color])';
  // Everything the core weighs before it lets the assistant act on an element.
  const facts = (el) => {
    const form = el.form || el.closest('form'), field = el.closest(EDIT);
    const words = [el.type, el.getAttribute('role'), el.name, el.id, el.getAttribute('aria-label'), el.placeholder, form && form.getAttribute('role'), form && form.getAttribute('action')].join(' ');
    const el2 = el.closest('button,[role=button],input');
    return {
      name: name(el), kind: el2 && !field && !/checkbox|radio/.test(el2.type) ? 'button' : (el.type || el.tagName).toLowerCase(),
      submits: !!form && (el.type === 'submit' || el.type === 'image' || (el.tagName === 'BUTTON' && el.type !== 'button')),
      secret: el.type === 'password' || /cc-|one-time-code|password/.test(el.autocomplete || ''),
      pays: !!form && !!form.querySelector('[autocomplete^=cc-],input[name*=card i]'),
      editable: !!field, search: !!form && form.method === 'post' ? false : /search|(^|\s)q(\s|$)|query/i.test(words),
      blind: /^(IFRAME|FRAME|CANVAS|EMBED|OBJECT)$/.test(el.tagName),
    };
  };
  const under = (x, y) => { let el = document.elementFromPoint(x, y); while (el && el.shadowRoot && el.shadowRoot.elementFromPoint(x, y) && el.shadowRoot.elementFromPoint(x, y) !== el) el = el.shadowRoot.elementFromPoint(x, y); return el; };
  const holds = (a, b) => { for (let e = b; e; e = e.parentNode || e.host) if (e === a) return true; return false; };
  K.point = (n) => {
    const el = refs[n - 1];
    if (!el || !el.isConnected) return { error: 'That element is gone. List the page elements again.' };
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, hit = under(x, y);
    // A click goes to whatever is on top, which may be a banner, or something put there on purpose.
    if (hit && !holds(el, hit) && !holds(hit, el) && !(el.labels && [...el.labels].some((l) => holds(l, hit)))) return { error: `Something covers it: "${name(hit) || hit.tagName.toLowerCase()}". Close or move that first.` };
    return { x, y, ...facts(el) };
  };
  K.spot = (px, py) => ({ x: Math.min(Math.max(px, 0), 1000) / 1000 * innerWidth, y: Math.min(Math.max(py, 0), 1000) / 1000 * innerHeight });
  let last = null;
  K.at = (px, py) => {
    const p = K.spot(px, py), hit = under(p.x, p.y);
    if (!hit) return { error: 'There is nothing at that position.' };
    last = p;
    const el = hit.closest('a[href],button,input,select,textarea,summary,label,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[contenteditable=""],[contenteditable=true],[onclick]') || hit;
    return { ...p, ...facts(el) };
  };
  K.drop = (px, py) => { const p = K.spot(px, py), a = last || p; return { ...p, midx: (a.x + p.x) / 2, midy: (a.y + p.y) / 2 }; };
  K.focused = () => {
    let el = document.activeElement;
    while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
    return el && el !== document.body ? { x: 0, y: 0, ...facts(el) } : { x: 0, y: 0, name: '', kind: 'body' };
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
  // While the person teaches a routine: what they click and fill in, never what a password field holds.
  let lesson = false;
  const tell = (what, el, more) => { if (lesson) { const f = facts(el); send({ t: 'taught', what, name: f.name, secret: f.secret, ...more }); } };
  const isField = (el) => el.matches && el.matches(EDIT + ',select');
  document.addEventListener('click', (e) => {
    if (!lesson || !e.isTrusted) return;
    const el = e.composedPath()[0], hit = el.closest && el.closest('a[href],button,summary,label,input,[role=button],[role=link],[role=tab],[role=menuitem],[role=option],[role=checkbox],[onclick]');
    if (hit && !isField(hit)) tell('click', hit);
  }, true);
  document.addEventListener('change', (e) => {
    const el = e.composedPath()[0];
    if (!lesson || !e.isTrusted || !isField(el)) return;
    const f = facts(el);
    send({ t: 'taught', what: 'type', name: label(el), secret: f.secret || K.ours.has(el), value: f.secret || K.ours.has(el) ? '' : el.tagName === 'SELECT' ? el.selectedOptions[0]?.text || '' : String(el.value).slice(0, 300) });
  }, true);
  // A field's own name, not what was typed into it.
  const label = (el) => (el.getAttribute('aria-label') || (el.labels && el.labels[0] && el.labels[0].innerText) || el.placeholder || el.title || el.name || 'field').replace(/\s+/g, ' ').trim().slice(0, 90);
  document.addEventListener('keydown', (e) => { const el = e.composedPath()[0]; if (lesson && e.isTrusted && e.key === 'Enter' && isField(el) && el.tagName !== 'TEXTAREA') { const f = facts(el); send({ t: 'taught', what: 'type', name: label(el), secret: f.secret || K.ours.has(el), value: f.secret || K.ours.has(el) ? '' : String(el.value).slice(0, 300) }); send({ t: 'taught', what: 'enter', name: label(el) }); } }, true);
  K.teach = (on) => { lesson = !!on; };

  // Outlines what the assistant is about to use, so the person can see where it is.
  K.mark = (n) => {
    const el = refs[n - 1];
    if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.animate([{ outline: '3px solid #ff6a2b', outlineOffset: '6px' }, { outline: '3px solid #ff6a2b00', outlineOffset: '1px' }], { duration: 700 });
  };

  // Marks sentences and hangs a plain-words note on each. The page itself is not changed: the color
  // comes from the highlight registry and the notes live in a closed shadow root.
  let shade = null;
  K.notes = (list) => {
    const nodes = [], walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let all = '';
    for (let n; (n = walk.nextNode());) {
      if (/^(SCRIPT|STYLE|NOSCRIPT)$/.test(n.parentElement.tagName)) continue;
      nodes.push([all.length, n]); all += n.data;
    }
    // Compare without spaces and with plain quotes, and remember where each letter came from.
    const thin = (s) => { const at = []; let out = ''; for (let i = 0; i < s.length; i++) if (!/[\s\u200b\u00ad]/.test(s[i])) { out += s[i].replace(/[\u2018\u2019]/, "'").replace(/[\u201c\u201d]/, '"').toLowerCase(); at.push(i); } return [out, at]; };
    const [hay, at] = thin(all), spot = (i) => { let lo = 0, hi = nodes.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (nodes[m][0] <= i) lo = m; else hi = m - 1; } return [nodes[lo][1], i - nodes[lo][0]]; };
    if (shade) shade.remove();
    shade = document.createElement('div');
    shade.style.cssText = 'all:initial;position:absolute;left:0;top:0;z-index:2147483646';
    const root = shade.attachShadow({ mode: 'closed' }), css = new CSSStyleSheet(), page = new CSSStyleSheet();
    css.replaceSync(`b{position:absolute;display:block;width:24px;height:24px;margin:-5px 0 0 5px;border-radius:50%;font:600 12px/24px system-ui,sans-serif;text-align:center;color:#201004;background:#ffb169;box-shadow:0 0 0 2px #0c1418,0 3px 10px #0008;cursor:pointer}
      b.high{background:#ff8f86}b.good{background:#7fdcb0}
      p{position:absolute;box-sizing:border-box;width:290px;margin:0;padding:13px 16px;border-radius:16px;font:14px/1.45 system-ui,sans-serif;color:#eef6f8;background:#0c161bfa;box-shadow:0 0 0 1px #d9f3ff40,0 14px 34px #000a;display:none}
      p.on{display:block}`);
    page.replaceSync('::highlight(glasstide-high){background:#ff8f8680;color:inherit}::highlight(glasstide-medium){background:#ffc56b80;color:inherit}::highlight(glasstide-good){background:#7fdcb066;color:inherit}');
    root.adoptedStyleSheets = [css];
    document.adoptedStyleSheets = [...document.adoptedStyleSheets.filter((s) => !s.glasstide), Object.assign(page, { glasstide: true })];
    const groups = { high: new Highlight(), medium: new Highlight(), good: new Highlight() }, missed = [], places = [];
    for (const n of list) {
      const [want] = thin(String(n.quote).replace(/^["\u201c]|["\u201d]$/g, '')), i = want.length > 8 ? hay.indexOf(want) : -1;
      if (i < 0) { missed.push(n.quote); continue; }
      const r = document.createRange(), [a, ao] = spot(at[i]), [z, zo] = spot(at[i + want.length - 1]);
      r.setStart(a, ao); r.setEnd(z, zo + 1);
      const level = groups[n.level] ? n.level : 'medium';
      groups[level].add(r);
      const pin = document.createElement('b'), card = document.createElement('p');
      pin.className = level; pin.textContent = places.length + 1; card.textContent = n.note;
      pin.onclick = pin.onpointerenter = () => { root.querySelectorAll('p.on').forEach((e) => e.classList.remove('on')); card.classList.add('on'); };
      pin.onpointerleave = () => card.classList.remove('on');
      root.append(pin, card); places.push([r, pin, card]);
    }
    for (const [k, v] of Object.entries(groups)) CSS.highlights.set('glasstide-' + k, v);
    const place = () => { for (const [r, pin, card] of places) {
      const b = [...r.getClientRects()].pop(); if (!b) continue;
      const x = Math.min(b.right + scrollX, scrollX + innerWidth - 44), y = b.top + scrollY;
      pin.style.left = x + 'px'; pin.style.top = y + 'px';
      card.style.left = Math.max(scrollX + 8, Math.min(x - 250, scrollX + innerWidth - 306)) + 'px'; card.style.top = b.bottom + scrollY + 12 + 'px';
    } };
    document.documentElement.append(shade);
    place(); addEventListener('resize', place);
    if (places.length) places[0][0].startContainer.parentElement.scrollIntoView({ block: 'center' });
    return { found: places.length, missed: JSON.stringify(missed) };
  };

  // Legal text, on this page or behind a link beside "I agree".
  const LEGAL = /\b(terms(\s+(of|and|&)\s+(service|use|sale|conditions))?|conditions of use|user agreement|licen[cs]e agreement|eula|privacy (policy|notice|statement)|cookie policy)\b/i;
  const AGREE = /\b(by (signing|clicking|continuing|creating|registering|using|tapping|joining|proceeding|checking)|i('ve| have)? (read|agree|accept)|you (agree|accept)|agree to|accept the)\b/i;
  let told = false;
  const legal = () => {
    if (told || !document.body) return;
    const head = document.querySelector('h1');
    const name = [document.title, head && head.innerText].map((s) => LEGAL.exec(s || '')).find(Boolean);
    if (name && document.body.innerText.length > 3500) { told = true; send({ t: 'terms', name: name[0].toLowerCase(), link: '' }); return; }
    for (const a of document.links) {
      const m = LEGAL.exec(a.innerText);
      if (!m || a.protocol !== 'https:' || !seen(a)) continue;
      const box = a.closest('p,label,li,small,span,div'), near = ((box && box.innerText.length < 60 && box.parentElement) || box || a).innerText;
      if (near.length < 700 && AGREE.test(near)) { told = true; send({ t: 'terms', name: m[0].toLowerCase(), link: a.href }); return; }
    }
  };
  // Whether this page sells something, so that the strip can offer the shopping button.
  const SELLS = /"@type"\s*:\s*\[?\s*"(https?:\/\/schema\.org\/)?(Product|ProductGroup)"/;
  let sells = false, soon = 0;
  const product = () => {
    const is = !!document.querySelector('[itemtype$="schema.org/Product"],meta[property="product:price:amount"],meta[property="og:price:amount"],meta[property="og:type"][content="product"]') ||
      [...document.querySelectorAll('script[type="application/ld+json"]')].some((s) => SELLS.test(s.textContent));
    if (is || sells) send({ t: 'product', on: is });
    sells = is;
  };
  const productSoon = (ms) => { clearTimeout(soon); soon = setTimeout(product, ms); };
  if (top) {
    addEventListener('load', () => { setTimeout(legal, 900); productSoon(1200); }, { once: true });
    // Shops that change page without loading one.
    if (globalThis.navigation) navigation.addEventListener('navigatesuccess', () => { if (document.readyState === 'complete') productSoon(1500); });
    // Sign-up boxes often appear later. Looking when the person starts using one costs nothing while they read.
    let looks = 0;
    document.addEventListener('focusin', () => { if (!told && looks++ < 6) setTimeout(legal, 400); }, true);
    send({ t: 'hello' });
  }
})();
