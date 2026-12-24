/* Used only by the online build: the archive arrives encrypted and is opened here, in the reader's browser. */
(() => {
  const L = window.LOCKED, un = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)), KEY = 'fa:key';
  const store = { get: () => { try { return localStorage.getItem(KEY); } catch { return null; } }, set: (v) => { try { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); } catch {} } };
  async function open(raw) {
    const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
    const zip = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un(L.iv) }, key, un(L.data));
    window.ARCHIVE = JSON.parse(await new Response(new Blob([zip]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
    document.getElementById('lock').remove();
    for (const src of ['kin.js', 'app.js']) document.body.append(Object.assign(document.createElement('script'), { src, async: false }));
  }
  async function derive(pass) {
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass.toUpperCase().replace(/[^A-Z0-9]/g, '')), 'PBKDF2', false, ['deriveBits']);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: un(L.salt), iterations: L.iterations }, k, 256));
  }
  const form = document.querySelector('#lock form'), msg = document.querySelector('#lock [role=status]');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    msg.textContent = 'Opening…';
    try {
      const raw = await derive(form.pass.value);
      await open(raw);
      if (form.stay.checked) store.set(btoa(String.fromCharCode(...raw)));
    } catch { msg.textContent = 'That passphrase didn’t open the archive. Check it and try again.'; form.pass.select(); }
  });
  const kept = store.get();
  if (kept) open(un(kept)).catch(() => store.set(null));
})();
