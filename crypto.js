// Encryption. A random data key encrypts everything; the password, the recovery key
// and the PIN each hold their own locked copy of that data key.
(function (root) {
  const sub = crypto.subtle, enc = new TextEncoder(), ITER = 600000;
  const b64 = u => { let s = ''; new Uint8Array(u).forEach(x => { s += String.fromCharCode(x); }); return btoa(s); };
  const un = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const rnd = n => crypto.getRandomValues(new Uint8Array(n));
  const key = raw => sub.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);

  async function derive(secret, salt, n) {
    const k = await sub.importKey('raw', enc.encode(secret.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
    return sub.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: n }, k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function seal(k, bytes, tag) {
    const iv = rnd(12);
    return { i: b64(iv), c: b64(await sub.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(tag) }, k, bytes)) };
  }
  const open = async (k, box, tag) => new Uint8Array(await sub.decrypt({ name: 'AES-GCM', iv: un(box.i), additionalData: enc.encode(tag) }, k, un(box.c)));
  async function lock(raw, secret, tag) {
    const salt = rnd(16);
    return { s: b64(salt), n: ITER, ...await seal(await derive(secret, salt, ITER), raw, tag) };
  }
  // Wrong secret -> null.
  async function unlock(box, secret, tag) {
    if (!(box.n >= ITER && box.n <= 5e6)) throw new Error('format');
    const k = await derive(secret, un(box.s), box.n);
    try { return await open(k, box, tag); } catch (e) { return null; }
  }

  const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  const newRecovery = () => Array.from(rnd(32), x => ABC[x & 31]).join('').match(/.{4}/g).join('-');
  const newCode = () => Array.from(rnd(24), x => ABC[x & 31]).join('').match(/.{4}/g).join('-'); // 120 random bits
  const tidy = t => t.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '');
  const sealJson = (k, o) => seal(k, enc.encode(JSON.stringify(o)), 'data');
  const openJson = async (k, box) => JSON.parse(new TextDecoder().decode(await open(k, box, 'data')));

  const C = { rnd, key, lock, unlock, newRecovery, newCode, tidy, sealJson, openJson };
  if (typeof module !== 'undefined') module.exports = C; else root.C = C;
})(this);
