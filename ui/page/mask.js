// The part of the disguise Chromium has no switch for. Runs before the page's own scripts, in every
// frame and worker of a masked tab. Sites look for functions that were tampered with, so each one here is
// a thin layer over the real one and still reads as native code.
((C) => {
  const dress = (G) => {
  const { apply, getOwnPropertyDescriptor: own, defineProperty: put } = Reflect, real = new WeakMap(), P = Proxy, { Function, Document, document, Promise, DOMException, Object, performance } = G;
  const layer = (f, to) => { const p = new P(f, { apply: to }); real.set(p, f); return p; };
  const method = (type, name, to) => { const o = type && type.prototype, d = o && own(o, name); if (d && d.value) put(o, name, { ...d, value: layer(d.value, to) }); };
  const getter = (o, name, to) => { const d = o && own(o, name); if (d && d.get) put(o, name, { ...d, get: layer(d.get, to) }); };
  // The real getter still runs, so calling it on the wrong object fails the way it should.
  const says = (type, all) => { for (const k in all) getter(type && type.prototype, k, (f, me, a) => { apply(f, me, a); return all[k]; }); };
  const text = Function.prototype.toString;
  put(Function.prototype, 'toString', { ...own(Function.prototype, 'toString'), value: layer(text, (f, me, a) => apply(f, real.get(me) || me, a)) });

  // The same drawing always gives the same answer within one identity, and another one in the next.
  const pick = (i) => { let x = Math.imul(i ^ C.seed, 0x9e3779b1); x ^= x >>> 15; x = Math.imul(x, 0x85ebca6b); return x ^ (x >>> 13); };
  // Only pixels on an edge move, by one step in 255. Flat color stays exact, which is how tampering is usually found.
  const blur = (d) => {
    for (let i = 4; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      if (d[i + 3] < 255) { if (!(pick(i ^ (d[i + 3] << 16)) & 3)) d[i + 3] += d[i + 3] === 254 ? -1 : 1; continue; }  // a soft edge
      if ((d[i] === d[i - 4] && d[i + 1] === d[i - 3] && d[i + 2] === d[i - 2])) continue;
      const r = pick(i ^ (d[i] << 16) ^ (d[i + 1] << 8) ^ d[i + 2]);
      if (r & 3) continue;
      const c = i + ((r >>> 2) % 3 + 3) % 3;
      d[c] += d[c] === 255 ? -1 : d[c] === 0 ? 1 : r & 32 ? 1 : -1;
    }
  };
  const Flat = G.CanvasRenderingContext2D, Off = G.OffscreenCanvasRenderingContext2D, Board = G.OffscreenCanvas;
  const read = Off && Off.prototype.getImageData, write = Off && Off.prototype.putImageData, draw = Off && Off.prototype.drawImage, start = Board && Board.prototype.getContext;
  if (C.blur) {
    for (const t of [Flat, Off]) method(t, 'getImageData', (f, me, a) => { const r = apply(f, me, a); if (r.data instanceof G.Uint8ClampedArray) blur(r.data); return r; });
    const copy = (c) => {
      const b = new Board(c.width, c.height), x = apply(start, b, ['2d']);
      apply(draw, x, [c, 0, 0]);
      const p = apply(read, x, [0, 0, c.width, c.height]);
      blur(p.data);
      return [p, c.width, c.height];
    };
    // A picture that may not be read fails in the real function, with the real error.
    const page = G.HTMLCanvasElement;
    if (page) {
      const make = Document.prototype.createElement, open = page.prototype.getContext, set = Flat.prototype.putImageData;
      const twin = (c) => { try { const [p, w, h] = copy(c), n = apply(make, document, ['canvas']); n.width = w; n.height = h; apply(set, apply(open, n, ['2d']), [p, 0, 0]); return n; } catch { return c; } };
      for (const k of ['toDataURL', 'toBlob']) method(page, k, (f, me, a) => apply(f, me instanceof page ? twin(me) : me, a));
    }
    method(Board, 'convertToBlob', (f, me, a) => { let n = me; try { const [p, w, h] = copy(me); n = new Board(w, h); apply(write, apply(start, n, ['2d']), [p, 0, 0]); } catch { n = me; } return apply(f, n, a); });
    for (const t of [G.WebGLRenderingContext, G.WebGL2RenderingContext]) method(t, 'readPixels', (f, me, a) => { const r = apply(f, me, a), d = a[6]; if (a[4] === 6408 && a[5] === 5121 && d instanceof G.Uint8Array) blur(d); return r; });

    // Sound: only what a page renders in silence to measure it, never what you hear.
    const wave = G.AudioBuffer && G.AudioBuffer.prototype.getChannelData, done = new WeakSet();
    const nudge = (b) => { if (!b || done.has(b)) return b; done.add(b); for (let c = 0; c < b.numberOfChannels; c++) { const d = apply(wave, b, [c]); for (let i = 0; i < d.length; i++) d[i] *= 1 + (pick(i & 1023) % 7) * 1.2e-7; } return b; };
    method(G.OfflineAudioContext, 'startRendering', (f, me, a) => apply(f, me, a).then(nudge));
    getter(G.OfflineAudioCompletionEvent && G.OfflineAudioCompletionEvent.prototype, 'renderedBuffer', (f, me, a) => nudge(apply(f, me, a)));
  }

  for (const t of [G.WebGLRenderingContext, G.WebGL2RenderingContext]) method(t, 'getParameter', (f, me, a) => { const r = apply(f, me, a); return r === null ? r : a[0] === 37445 ? C.gl[0] : a[0] === 37446 ? C.gl[1] : r; });
  method(G.GPU, 'requestAdapter', (f, me, a) => apply(f, me, a).then(() => null));
  says(G.Navigator || G.WorkerNavigator, { deviceMemory: 8, hardwareConcurrency: 8, platform: C.os });
  says(G.NetworkInformation, { effectiveType: '4g', rtt: 50, downlink: 10, saveData: false });
  says(G.BatteryManager, { charging: true, chargingTime: 0, dischargingTime: Infinity, level: 1 });
  method(G.SpeechSynthesis, 'getVoices', (f, me, a) => { apply(f, me, a); return []; });
  method(G.StorageManager, 'estimate', (f, me, a) => apply(f, me, a).then((r) => ({ ...r, quota: 299706941030 })));
  says(G.Screen, { width: C.wide, height: C.high, availWidth: C.wide, availHeight: C.high - C.bar, availLeft: 0, availTop: 0 });
  // These two outlive the page that starts them, out of reach of the mask. Without cookies Chrome refuses the
  // first in the same words, and phones never had the second.
  method(G.ServiceWorkerContainer, 'register', () => Promise.reject(new DOMException('Failed to register a ServiceWorker: The user denied permission to use Service Worker.', 'NotSupportedError')));
  delete G.SharedWorker;
  const heap = G.performance && performance.memory;
  if (heap) getter(Object.getPrototypeOf(heap), 'jsHeapSizeLimit', (f, me, a) => { apply(f, me, a); return 4294705152; });
  // An empty window that a page opens can be read before anything else reaches it.
  const open = G.window && own(G, 'open');
  if (open && open.value) put(G, 'open', { ...open, value: layer(open.value, (f, me, a) => { const w = apply(f, me, a); try { if (w && w !== G && w.location.href === 'about:blank') dress(w); } catch {} return w; }) });
  };
  dress(globalThis);
})(__MASK__);
