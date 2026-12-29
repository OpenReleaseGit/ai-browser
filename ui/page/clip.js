// Runs in the page's own world. Lets the sentinel look at text before a script copies it.
(() => {
  const P = globalThis.Clipboard && Clipboard.prototype;
  if (!P) return;
  const fine = (text) => dispatchEvent(new CustomEvent('__EVENT__', { detail: text, cancelable: true }));
  P.writeText = new Proxy(P.writeText, {
    apply: (f, self, args) => (fine(String(args[0])) ? Reflect.apply(f, self, args) : Promise.reject(new DOMException('Write permission denied.', 'NotAllowedError'))),
  });
  P.write = new Proxy(P.write, {
    apply: async (f, self, args) => {
      for (const it of args[0] || []) {
        if (it.types && it.types.includes('text/plain') && !fine(await (await it.getType('text/plain')).text()))
          throw new DOMException('Write permission denied.', 'NotAllowedError');
      }
      return Reflect.apply(f, self, args);
    },
  });
})();
