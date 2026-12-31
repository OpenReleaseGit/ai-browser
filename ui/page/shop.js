// Reads a shop page: what is for sale, for how much, and whether it is there. Put into a page only when
// it is needed, in the browser's own world. It reports what it finds; the Blood core decides what it means.
(() => {
  if (globalThis.Shop) return;
  const Shop = (globalThis.Shop = {});
  const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const words = (el) => flat(el.innerText || el.textContent || el.getAttribute('aria-label') || el.title || el.alt);
  const seen = (el) => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none'; };
  // A plain number in structured data always uses a point. Anything else is left as written.
  const money = (v) => { const s = flat(v); return /^\d+(\.\d+)?$/.test(s) ? Number(s).toFixed(2) : s; };
  const last = (v) => flat(Array.isArray(v) ? v[0] : v).split(/[/#]/).pop();
  const one = (v) => (Array.isArray(v) ? v[0] : v);
  const is = (x, t) => [].concat(x['@type'] || []).some((y) => t.test(y));

  function products() {
    const out = [];
    const walk = (x, deep) => {
      if (!x || typeof x !== 'object' || deep > 6 || out.length > 40) return;
      if (Array.isArray(x)) { x.forEach((y) => walk(y, deep + 1)); return; }
      if (is(x, /(^|\/)(Product|ProductGroup|IndividualProduct|ProductModel)$/)) { out.push(x); return; }
      for (const k of ['@graph', 'mainEntity', 'mainEntityOfPage', 'itemOffered', 'item']) if (x[k]) walk(x[k], deep + 1);
    };
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) { try { walk(JSON.parse(s.textContent), 0); } catch {} }
    return out;
  }
  function structured(head) {
    const all = products();
    if (!all.length) return {};
    const like = (p) => { const n = flat(p.name).toLowerCase(); return n && (head.includes(n) || n.includes(head)); };
    const p = (head && all.find(like)) || all.find((x) => x.offers || x.hasVariant) || all[0];
    const offers = [];
    const take = (o, from) => {
      if (!o) return;
      if (Array.isArray(o)) { o.forEach((x) => take(x, from)); return; }
      if (o.offers && !o.price) { take(o.offers, o); if (!o.lowPrice) return; }
      const spec = one(o.priceSpecification) || {};
      offers.push({ price: o.price ?? spec.price ?? o.lowPrice, currency: o.priceCurrency || spec.priceCurrency, avail: last(o.availability), url: flat(o.url || (from && from.url)) });
    };
    take(p.offers, p);
    for (const v of [].concat(p.hasVariant || [])) if (v) take(v.offers, v);
    const at = location.href.split('#')[0], abs = (u) => { try { return new URL(u, location.href).href.split('#')[0]; } catch { return ''; } };
    // Several versions on one page: use the one this address is about, and otherwise do not guess the stock.
    const mine = offers.length > 1 && offers.filter((o) => o.url && abs(o.url) === at);
    const use = mine && mine.length === 1 ? mine : offers;
    const low = use.filter((o) => Number(o.price) > 0).sort((a, b) => a.price - b.price)[0] || use[0] || {};
    const img = one(p.image);
    return { name: flat(p.name), price: money(low.price), currency: flat(low.currency), avail: new Set(use.map((o) => o.avail)).size === 1 ? use[0].avail : '', image: flat(img && (img.url || img.contentUrl) || img) };
  }

  const meta = (...names) => { for (const n of names) { const e = document.querySelector(`meta[property="${n}"],meta[name="${n}"],meta[itemprop="${n}"]`); if (e && e.content) return flat(e.content); } return ''; };
  const BUY = /^(add (it )?to (my )?(shopping )?(cart|bag|basket|trolley)|buy( it)? now|buy|order now|pre-?order( now)?|purchase)\b/i;
  const NOT = /^(sold out|out of stock|unavailable|currently unavailable|not available|notify me|email me when|join (the )?wait ?list)\b/i;
  const PHRASE = /(only \d+ (left|remaining)[^.!]{0,30}|\d+ (left|remaining)( in stock)?|\d+\+? in stock|(currently |temporarily )?(out of|not in|in|low|limited) stock|sold out|(currently |temporarily )?unavailable|back-?order(ed)?|coming soon|no longer available)/i;

  function buying() {
    let on = '', off = '', near = null;
    for (const b of document.querySelectorAll('button,input[type=submit],input[type=button],a[role=button],[role=button],a[class*=cart i],a[class*=buy i]')) {
      const w = flat(b.innerText || b.value || b.getAttribute('aria-label')).slice(0, 60);
      if (!w || !seen(b)) continue;
      const dead = b.disabled || b.getAttribute('aria-disabled') === 'true';
      if (NOT.test(w) || (dead && BUY.test(w))) { off ||= w; near ||= b; } else if (BUY.test(w)) { if (!on) near = b; on ||= w; }
      if (on && off) break;
    }
    // The words closest to the button say more than the same words elsewhere on the page.
    let phrase = '';
    for (let e = near, i = 0; e && i < 7 && !phrase; e = e.parentElement, i++) { const t = flat(e.innerText); if (t.length > 2500) break; phrase = (PHRASE.exec(t) || [''])[0]; }
    return { on, off, phrase };
  }

  const heading = () => { const h = [...document.querySelectorAll('h1')].find((e) => words(e)); return h ? words(h) : ''; };
  Shop.info = () => {
    const title = heading(), s = structured(title.toLowerCase()), b = buying(), body = document.body ? document.body.innerText : '';
    const prop = (n) => { const e = document.querySelector(`[itemprop="${n}"]`); return e ? flat(e.content || e.getAttribute('href') || words(e)) : ''; };
    const wall = body.length < 3000 && /(verify (that )?you('| a)re (a )?human|are you a robot|not a robot|unusual traffic|press (and|&) hold|enable javascript and cookies|access (to this page has been )?denied|complete the security check|captcha)/i.test(body);
    let img = s.image || meta('og:image', 'twitter:image');
    try { img = img && new URL(img, location.href).href; } catch { img = ''; }
    return {
      url: location.href, name: (s.name || meta('og:title') || title || document.title).slice(0, 200),
      price: s.price || money(meta('product:price:amount', 'og:price:amount') || prop('price')), currency: s.currency || meta('product:price:currency', 'og:price:currency') || prop('priceCurrency'),
      avail: s.avail || last(meta('product:availability', 'og:availability') || prop('availability')), image: /^https:/.test(img) ? img : '', buy: b.on, off: b.off, words: b.phrase, wall,
    };
  };

  // ---- finding the same spot again ----
  const steady = (s) => s && s.length < 40 && !/\d{3}|[0-9a-f]{6}|^css-|__|^sc-/i.test(s);
  const only = (root, sel) => { try { return root.querySelectorAll(sel).length === 1; } catch { return false; } };
  function ways(el, root) {
    const out = [], q = (v) => JSON.stringify(v), tag = el.tagName.toLowerCase();
    if (steady(el.id)) out.push('#' + CSS.escape(el.id));
    for (const a of ['data-testid', 'data-test', 'data-automation-id', 'data-automation', 'data-qa', 'itemprop', 'name', 'aria-label'])
      if (steady(el.getAttribute(a))) out.push(`${tag}[${a}=${q(el.getAttribute(a))}]`);
    const cls = [...el.classList].filter((c) => steady(c) && !/\d/.test(c)).map((c) => '.' + CSS.escape(c));
    if (cls.length) out.push(tag + cls.join(''), ...cls.map((c) => tag + c));
    const path = [];
    for (let e = el; e && e !== document.documentElement && path.length < 12; e = e.parentElement) {
      if (e !== el && steady(e.id)) { path.unshift('#' + CSS.escape(e.id)); break; }
      const same = e.parentElement ? [...e.parentElement.children].filter((c) => c.tagName === e.tagName) : [e];
      path.unshift(e.tagName.toLowerCase() + (same.length > 1 ? `:nth-of-type(${same.indexOf(e) + 1})` : ''));
    }
    out.push(path.join('>'));
    return [...new Set(out)].filter((s) => only(root, s)).slice(0, 4);
  }
  // One list of selectors for the page, and one more for every shadow root on the way in.
  function spot(el) {
    const steps = [];
    for (let e = el; e;) { const root = e.getRootNode(); steps.unshift(ways(e, root)); e = root.host; }
    return steps.every((s) => s.length) ? steps : null;
  }
  function find(steps) {
    let root = document, el = null;
    for (const list of steps) {
      if (!root) return null;
      el = null;
      for (const s of list) { try { el = root.querySelector(s); } catch {} if (el) break; }
      if (!el) return null;
      root = el.shadowRoot;
    }
    return el;
  }
  Shop.look = (steps) => {
    const el = steps && find(steps);
    return { ...Shop.info(), found: !!el, seen: el ? words(el).slice(0, 200) : '' };
  };

  // ---- letting the person point ----
  let stop = null;
  Shop.pick = () => new Promise((done) => {
    if (stop) stop();
    const holder = document.createElement('div');
    holder.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none';
    const root = holder.attachShadow({ mode: 'closed' }), css = new CSSStyleSheet();
    css.replaceSync(`i{position:fixed;box-sizing:border-box;border:2px solid #8fdcff;border-radius:8px;background:#8fdcff26;box-shadow:0 0 0 1px #07080c99;display:none}
      div{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);display:flex;align-items:center;gap:14px;max-width:calc(100vw - 32px);box-sizing:border-box;padding:12px 12px 12px 20px;border-radius:26px;background:#0d0f15;color:#f4f5fa;font:500 14px/1.4 system-ui,sans-serif;box-shadow:0 0 0 1px #ffffff2b,0 14px 34px #000a}
      span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      button{pointer-events:auto;all:unset;pointer-events:auto;box-sizing:border-box;padding:6px 14px;border-radius:16px;background:#ffffff1f;cursor:pointer;flex:none}button:hover{background:#ffffff33}`);
    root.adoptedStyleSheets = [css];
    const box = document.createElement('i'), bar = document.createElement('div'), say = document.createElement('span'), no = document.createElement('button');
    say.textContent = 'Click the stock level on the page'; no.textContent = 'Cancel';
    bar.append(say, no); root.append(box, bar); document.documentElement.append(holder);
    let at = null;
    const target = (e) => { let el = e.composedPath()[0]; if (!(el instanceof Element)) el = el && el.parentElement; for (let i = 0; el && i < 3 && !words(el); i++) el = el.parentElement; return el; };
    const move = (e) => {
      const el = target(e);
      if (!el || el === holder || el === at) return;
      at = el;
      const r = el.getBoundingClientRect(), t = words(el);
      Object.assign(box.style, { display: 'block', left: r.left - 4 + 'px', top: r.top - 4 + 'px', width: r.width + 8 + 'px', height: r.height + 8 + 'px' });
      say.textContent = t && t.length < 90 ? `Watch "${t}"` : 'Click the stock level on the page';
    };
    const quiet = (e) => { if (e.composedPath().includes(holder)) return; e.preventDefault(); e.stopImmediatePropagation(); };
    const click = (e) => {
      if (e.composedPath().includes(holder)) return;
      quiet(e);
      if (!e.isTrusted) return;  // a page cannot choose for the person
      const el = target(e), steps = el && el !== document.body && el !== document.documentElement && spot(el), t = el ? words(el) : '';
      if (!steps || !t || t.length > 200) { say.textContent = 'Pick something smaller, just the words about stock'; return; }
      end({ ...Shop.look(steps), picked: true, spot: JSON.stringify(steps) });
    };
    const key = (e) => { if (e.key === 'Escape') { quiet(e); end({ picked: false }); } };
    const on = { pointermove: move, pointerdown: quiet, pointerup: quiet, mousedown: quiet, mouseup: quiet, touchstart: quiet, touchend: quiet, click, auxclick: quiet, keydown: key };
    for (const [k, f] of Object.entries(on)) window.addEventListener(k, f, { capture: true, passive: false });
    const end = (v) => { stop = null; for (const [k, f] of Object.entries(on)) window.removeEventListener(k, f, true); holder.remove(); done(v); };
    stop = () => end({ picked: false });
    no.onclick = (e) => { if (e.isTrusted) stop(); };
  });
  Shop.unpick = () => { if (stop) stop(); };
})();
