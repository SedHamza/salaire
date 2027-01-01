// Talks to the sync server. Only the already encrypted vault goes through here.
// The key below is public by design: without the secret code it opens nothing (see supabase.sql).
(function () {
  const URL_ = 'https://gytmyafgvfopxexullun.supabase.co/rest/v1/rpc/', KEY = 'sb_publishable_afHa-s1l5kNwNczB-1dFng_c10Xj_2s';
  async function call(name, body) {
    const text = JSON.stringify(body), stop = new AbortController(), timer = setTimeout(() => stop.abort(), 20000);
    try {
      const r = await fetch(URL_ + name, { method: 'POST', headers: { apikey: KEY, 'content-type': 'application/json' }, body: text, signal: stop.signal, cache: 'no-store', referrerPolicy: 'no-referrer', keepalive: text.length < 50000 });
      if (!r.ok) throw new Error('sync ' + r.status);
      return await r.json();
    } finally { clearTimeout(timer); }
  }
  window.Sync = {
    get: (code, rev) => call('sync_get', { p_code: code, p_rev: rev }),
    put: (code, rev, blob) => call('sync_put', { p_code: code, p_rev: rev, p_blob: blob }),
    drop: code => call('sync_drop', { p_code: code })
  };
})();
