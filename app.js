(function () {
  const VAULT = 'salaire-vault', PIN = 'salaire-pin', LANG = 'salaire-lang', LINK = 'salaire-sync', IDLE = 5 * 60000, TRIES = 10;
  const t = I.t, $ = s => document.querySelector(s);
  const esc = x => String(x).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const num = n => (n || 0).toLocaleString(I.code === 'fr' ? 'fr-FR' : 'en-US', { maximumFractionDigits: 2, minimumFractionDigits: n % 1 ? 2 : 0 });
  const dh = n => (n < 0 ? '−' : '') + num(Math.abs(n)) + ' ' + t('currency');
  const day = s => L.parse(s).toLocaleDateString(I.locale, { day: 'numeric', month: 'short', numberingSystem: 'latn' });
  const my = (m, o = { month: 'long', year: 'numeric' }) => L.parse(m + '-01').toLocaleDateString(I.locale, { ...o, numberingSystem: 'latn' });
  const now = () => L.iso(new Date());
  const uid = () => Array.from(C.rnd(9), x => x.toString(36).padStart(2, '0')).join('');
  const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const CATS = ['groceries', 'food', 'transport', 'home', 'health', 'clothes', 'family', 'leisure', 'other'], SUBS = ['oncf', 'indrive', 'taxi', 'ctm', 'other'];

  // S = decrypted data, key = data key. Both are only in memory and disappear on lock.
  let S = null, key = null, raw = null, vault = read(VAULT), mode = vault ? (read(PIN) ? 'lock' : 'password') : 'welcome';
  let tab = 'today', goalPick = '', typePick = '', showAll = false, shown = null, undo = null, timer, used = Date.now(), newKey = '', draft = null, job = Promise.resolve(), drawn = now(), plots = [];
  // link = { code, dirty, ok }: dirty = something here the server has not got yet, ok = last successful sync.
  let link = read(LINK), joining = '', rev = null, edits = 0, syncing = false, again = false, stale = false, syncErr = false;
  I.set(localStorage.getItem(LANG) || 'en');

  /* ---------- storage ---------- */
  function persist() {
    const k = key, data = S;
    job = job.then(async () => { const box = await C.sealJson(k, data); if (vault) { vault.data = box; localStorage.setItem(VAULT, JSON.stringify(vault)); } }).catch(() => toast(t('notSaved')));
    return job;
  }
  const stamp = old => Math.max(Date.now(), (old || 0) + 1); // a later change stays later even if the clocks differ
  function put(coll, rec) { const i = S[coll].findIndex(x => x.id === rec.id), r = { ...rec, u: stamp(i < 0 ? 0 : S[coll][i].u) }; if (i < 0) S[coll].push(r); else S[coll][i] = r; }
  const change = (coll, id, o) => put(coll, { ...S[coll].find(x => x.id === id), ...o });
  const setting = o => { S.set = { ...S.set, ...o, u: stamp(S.set.u) }; };
  function commit(msg, before) { persist(); touch(); draw(); if (msg) toast(msg, before); }
  function lockApp() { if (!vault) return; S = key = raw = null; joining = ''; rev = null; stale = false; document.querySelectorAll('dialog').forEach(d => d.close('no')); undo = null; draft = null; $('#toast').className = ''; $('#toast').textContent = ''; mode = read(PIN) ? 'lock' : 'password'; draw(); }

  /* ---------- sync ---------- */
  function setLink(o) { link = o; if (o) localStorage.setItem(LINK, JSON.stringify(o)); else { localStorage.removeItem(LINK); rev = null; } }
  function touch() { edits++; if (link) { setLink({ ...link, dirty: true }); syncNow(); } }
  const typing = () => !!document.querySelector('dialog, .scan:disabled') || [...document.querySelectorAll('#app input, #app select')].some(e => (e === document.activeElement && e.tagName === 'INPUT') || (e.tagName === 'INPUT' && (e.type === 'checkbox' ? e.checked !== e.defaultChecked : e.value !== e.defaultValue)));
  const refresh = () => { if (mode !== 'app') return; if (typing()) { stale = true; return; } const y = scrollY; draw(); scrollTo(0, y); };
  function syncLine() {
    const late = link.ok && Date.now() - link.ok > 3 * 864e5;
    return late ? `<span class="bad">${t('syncLate', { n: Math.floor((Date.now() - link.ok) / 864e5) })}</span>` : syncErr ? t('syncWait') : syncing || link.dirty || !link.ok ? t('syncBusy') : t('syncOk', { h: new Date(link.ok).toLocaleTimeString(I.locale, { hour: '2-digit', minute: '2-digit', numberingSystem: 'latn' }) });
  }
  const syncLate = () => link && link.ok && Date.now() - link.ok > 3 * 864e5 ? `<p class="card">${syncLine()}</p>` : '';
  const showSync = () => { const e = $('#syncline'); if (e && link) e.innerHTML = syncLine(); };
  async function syncNow() {
    if (!link || !key || !S || draft) return;
    if (syncing) { again = true; return; }
    syncing = true; showSync();
    const k = key, code = link.code, here = () => key === k && link && link.code === code;
    try {
      for (let i = 0; i < 6; i++) {
        let sent = false;
        if (rev === null || !link.dirty || i) {
          const r = await Sync.get(code, rev || 0); if (!here()) return;
          if (!r) { setLink(null); toast(t('syncGone')); refresh(); return; }
          if (r.blob) {
            const v = JSON.parse(r.blob), theirs = await C.openJson(k, v.data); if (!here()) return;
            const all = L.merge(S, theirs), news = !L.same(all, S), newPw = (v.wu || 0) > (vault.wu || 0);
            if (newPw) { vault.pw = v.pw; vault.rec = v.rec; vault.wu = v.wu; }
            if (news) { S = all; if (undo) { undo = null; $('#toast').className = ''; } }
            if (news || newPw) { await persist(); if (!here()) return; }
            if (!L.same(S, theirs) || (vault.wu || 0) > (v.wu || 0)) setLink({ ...link, dirty: true });
            else if (link.dirty) setLink({ ...link, dirty: false });
            if (news) refresh();
          }
          rev = r.rev;
        }
        if (link.dirty) {
          const n = edits; await persist(); if (!here()) return;
          const r = await Sync.put(code, rev, JSON.stringify(vault)); if (!here()) return;
          if (!r.ok) continue; // the other device was faster: fetch, merge, try again
          rev = r.rev; sent = n === edits;
          if (sent) setLink({ ...link, dirty: false });
        }
        if (!link.dirty) { setLink({ ...link, ok: Date.now() }); syncErr = false; break; }
      }
    } catch (e) { syncErr = true; console.warn(e); }
    finally { syncing = false; showSync(); if (again) { again = false; if (!syncErr) syncNow(); } }
  }

  function toast(msg, before) {
    undo = before || null;
    $('#toast').innerHTML = `<span>${esc(msg)}</span>` + (undo ? `<button data-act="undo">${t('undo')}</button>` : '');
    $('#toast').className = 'on'; clearTimeout(timer); timer = setTimeout(() => { $('#toast').className = ''; }, 6000);
  }

  /* ---------- pieces ---------- */
  const field = (label, name, attr = '') => `<label>${label}<input name="${name}" ${attr}></label>`;
  const money = (label, name = 'amount', attr = 'required') => field(label, name, `inputmode="decimal" autocomplete="off" ${attr}`);
  const check = (label, name, on) => `<label class="check"><input type="checkbox" name="${name}" ${on ? 'checked' : ''}>${label}</label>`;
  const btn = (act, text, id = '', cls = '') => `<button type="button" class="${cls}" data-act="${act}" data-id="${esc(id)}">${text}</button>`;
  const mini = (act, label, ic, id) => `<button type="button" class="mini" data-act="${act}" data-id="${esc(id)}" aria-label="${label}" title="${label}">${icon(ic)}</button>`;
  const round = (act, label, ic, id = '') => `<button type="button" class="round" data-act="${act}" data-id="${id}" aria-label="${label}" title="${label}">${icon(ic)}</button>`;
  const go = (k = 'save') => `<button class="main">${t(k)}</button>`;
  const chip = k => `<div class="chip">${icon(k)}</div>`;
  const catIcon = id => CATS.includes(id) ? id : 'custom';
  const item = (title, small, amt, more = '', ic = '') => `<li><div class="item">${ic && chip(ic)}<div>${title}${small ? `<div class="mute">${small}</div>` : ''}</div>${amt ? `<span class="amt">${amt}</span>` : ''}${more}</div></li>`;
  const list = (items, none) => items.length ? `<ul class="list">${items.join('')}</ul>` : `<p class="mute">${none}</p>`;
  const box = (title, body, open) => `<details class="box" ${open ? 'open' : ''}><summary>${title}</summary>${body}</details>`;
  const cols = (...c) => `<div class="cols">${c.map(x => `<div>${x}</div>`).join('')}</div>`;
  const del = (coll, id) => btn('del:' + coll, t('remove'), id, 'link');
  const pw = (label, name, kind) => field(label, name, `type="password" required autocomplete="${kind}"`);
  const table = (head, rows) => `<details><summary class="mute">${t('table')}</summary><div class="scroll"><table><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table></div></details>`;
  const plot = (kind, data) => `<div data-plot="${plots.push([kind, data]) - 1}"></div>`;
  const langs = () => `<select data-lang aria-label="${t('language')}" style="width:auto;margin:0">${I.CODES.map((c, i) => `<option value="${c}" ${c === I.code ? 'selected' : ''}>${I.names[i]}</option>`).join('')}</select>`;
  const catRow = id => S.set.cats.find(c => c.id === id) || {};
  const catName = id => catRow(id).name || (I.W['c_' + id] ? t('c_' + id) : id);
  const allCats = () => [...CATS, ...S.set.cats.map(c => c.id).filter(id => !CATS.includes(id))];
  const byDate = l => l.map((e, i) => [e, i]).sort((a, b) => b[0].date.localeCompare(a[0].date) || b[1] - a[1]).map(x => x[0]);
  const expItem = e => item(esc(e.pre ? t('before') : e.title || catName(e.cat)), [day(e.date), e.title ? esc(catName(e.cat)) : '', e.sub ? t('t_' + e.sub) : '', e.big ? t('bigTag') : ''].filter(Boolean).join(' · '), dh(e.amount), `<span class="minis">${mini('editexp', t('edit'), 'edit', e.id)}${mini('del:exp', t('remove'), 'trash', e.id)}</span>`, catIcon(e.cat));
  const firstDay = () => L.cycle(S, S.set.salaries[0].from).start;
  const cur = () => L.cycleAt(S, now()).month;
  const pick = (ms, val) => `<label>${t('month')}<select data-month>${ms.slice().reverse().map(m => `<option value="${m}" ${m === val ? 'selected' : ''}>${my(m)}</option>`).join('')}</select></label>`;
  const accSelect = (name = 'acc', all, val) => `<label>${t('account')}<select name="${name}">${all ? `<option value="">${t('allAcc')}</option>` : ''}${L.live(S.accounts).map(a => `<option value="${esc(a.id)}" ${a.id === val ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></label>`;

  const heldCard = d => d.reserve > 0 ? `<div class="card"><p>${t('held', { a: `<b>${dh(d.reserve)}</b>`, b: esc((S.accounts.find(a => a.id === S.set.plan.acc) || {}).name) })}</p><div class="row">${btn('moved', t('moved'))}${btn('planedit', t('edit'), '', 'link')}${btn('planoff', t('remove'), '', 'link')}</div></div>` : '';

  function roadCard() {
    const goals = L.live(S.goals), g = goals.find(x => x.id === goalPick) || goals[0];
    if (!g) return `<section class="card"><h3>${t('road')}</h3><p class="mute">${t('roadNone')}</p></section>`;
    const r = L.goalPath(S, g, now()), short = m => my(m, { month: 'short' }), row = (x, k) => ({ ...x, name: short(x.month), tip: `${my(x.month)}\n${dh(x.v)} ${t(k)}\n${dh(g.target)} ${t('goal')}` });
    const text = r.reached ? t('got') : r.left === null ? t('flat') : r.left > 120 ? t('far', { a: dh(r.pace) }) : t('arrive', { a: dh(r.pace), m: my(r.when) });
    return `<section class="card"><h3>${t('road')}</h3>${goals.length > 1 ? `<select data-goal aria-label="${t('goal')}">${goals.map(x => `<option value="${esc(x.id)}" ${x.id === g.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>` : ''}
      <p class="${r.reached || r.pace > 0 ? 'ok' : 'bad'}"><b>${r.reached ? '✓ ' : ''}${text}</b></p>${r.reached ? '' : `<p class="mute">${t('missing', { a: dh(r.missing) })}</p>`}
      <div class="legend"><span><b class="ln" style="color:var(--c3)"></b>${t('savings')}</span>${r.next.length ? `<span><b class="ln dots" style="color:var(--c3)"></b>${t('forecast')}</span>` : ''}<span><b class="ln dash" style="color:var(--mute)"></b>${t('goal')}</span></div>
      ${plot('road', { past: r.past.map(x => row(x, 'savings')), next: r.next.map(x => row(x, 'forecast')), goal: g.target, goalName: `${g.name} ${dh(g.target)}`, label: t('road') })}
      ${table([t('month'), t('savings'), t('forecast')], [...r.past.map(x => [my(x.month), dh(x.v), '']), ...r.next.map(x => [my(x.month), '', dh(x.v)])])}</section>`;
  }

  const limitSay = x => x.left < 0 ? t('limOver', { a: dh(-x.left) }) : t('limLeft', { a: dh(x.left) });
  const limitWarn = (cat, date) => { const x = L.limitOf(S, cat, L.cycleAt(S, date).month); return x && x.pct >= 80 ? ` · ${x.left < 0 ? '▲ ' : ''}${catName(cat)}: ${limitSay(x)}` : ''; };
  function limitsNear() {
    const l = L.limits(S, cur(), now(), [cur()]).filter(x => x.pct >= 80); if (!l.length) return '';
    return `<section class="card"><h3>${t('limNear')}</h3>${l.map(x => `<p class="${x.left < 0 ? 'bad' : ''}"><b>${x.left < 0 ? '▲ ' : ''}${esc(catName(x.cat))}</b> · ${limitSay(x)}</p>`).join('')}</section>`;
  }
  function limitsCard(month, edit) {
    const ms = L.months(S, now(), 120), at = ms.indexOf(month), list = ms.slice(Math.max(0, at - 5), at + 1), l = L.limits(S, month, now(), list); if (!l.length && !edit) return '';
    const one = (x, i) => { const d = x.before === null ? null : L.r2(x.spent - x.before); return `<details ${i ? '' : 'open'}><summary><span class="item"><span class="grow"><b>${esc(catName(x.cat))}</b></span><span class="amt">${t('ofT', { a: num(x.spent), b: dh(x.limit) })}</span></span><div class="meter ${x.left < 0 ? 'full' : ''}" role="img" aria-label="${x.pct}%"><i style="width:${Math.min(100, x.pct)}%"></i></div><span class="${x.left < 0 ? 'bad' : 'mute'}">${x.left < 0 ? '▲ ' : ''}${limitSay(x)} · ${x.pct}%</span></summary>
      ${d === null ? '' : `<p class="${d > 0 ? 'bad' : 'ok'}"><b>${d > 0 ? '▲' : d < 0 ? '▼' : '='} ${d ? t(d > 0 ? 'limMore' : 'limLess', { a: dh(Math.abs(d)) }) : t('limSame')}</b> <span class="mute">${t(x.running ? 'limThen' : 'limPrev', { a: dh(x.before) })}</span></p>`}${x.judged ? `<p class="mute">${t('limKept', { a: x.kept, b: x.judged })}</p>` : ''}
      <div class="legend"><span><b style="background:var(--c1)"></b>${t('spent')}</span><span><b style="background:var(--bad)"></b>${t('limAbove')}</span><span><b class="ln dash" style="color:var(--ink)"></b>${t('limit')}</span></div>
      ${plot('columns', { single: true, label: catName(x.cat), rows: x.rows.map(r => ({ name: my(r.month, { month: 'short' }), a: r.v, lim: r.lim, tip: [my(r.month), dh(r.v), r.lim ? `${t('limit')}: ${dh(r.lim)}` : ''].filter(Boolean).join('\n') })) })}
      ${table([t('month'), t('spent'), t('limit')], x.rows.map(r => [my(r.month), dh(r.v), r.lim ? dh(r.lim) : '']))}${edit ? btn('limitoff', t('limRemove'), x.cat, 'link') : ''}</details>`; };
    return `<section class="card lims"><h3>${t('limG')}</h3>${l.length ? l.map(one).join('') : `<p class="mute">${t('limNone')}</p>`}</section>${edit ? box(t('limSet'), `<form data-form="limit"><div class="two"><label>${t('category')}<select name="cat">${allCats().filter(c => !catRow(c).hide).map(c => `<option value="${esc(c)}">${esc(catName(c))}</option>`).join('')}</select></label>${money(t('limMonth'))}</div><p class="mute">${t('limText')}</p>${go()}</form>`, !l.length) : ''}`;
  }
  // Every category against every month, in one table.
  function gridCard(list) {
    const sums = list.map(m => L.summary(S, m)), rows = allCats().map(c => [c, sums.map(s => s.cats[c] || 0)]).filter(r => r[1].some(Boolean)).sort((a, b) => b[1][list.length - 1] - a[1][list.length - 1]); if (list.length < 2 || !rows.length) return '';
    return `<section class="card"><h3>${t('gridG')}</h3><div class="scroll"><table><tr><th>${t('category')}</th>${list.map(m => `<th>${my(m, { month: 'short' })}</th>`).join('')}</tr>${rows.map(([c, v]) => `<tr><td>${esc(catName(c))}</td>${v.map((n, i) => { const lim = L.limitAt(S, c, list[i]); return `<td class="${lim && n > lim ? 'bad' : ''}">${lim && n > lim ? '▲ ' : ''}${num(n)}</td>`; }).join('')}</tr>`).join('')}<tr><th>${t('spent')}</th>${sums.map(s => `<th>${num(s.spent)}</th>`).join('')}</tr></table></div></section>`;
  }
  function dailyCard(month) {
    const r = L.daily(S, month, now()), q = r.trend; if (!r.any) return '';
    return `<section class="card"><h3>${t('dailyG')}</h3>${q ? `<p class="${q.dir > 0 ? 'bad' : 'ok'}"><b>${q.dir > 0 ? '▲' : q.dir < 0 ? '▼' : '='} ${t(q.dir > 0 ? 'dUp' : q.dir < 0 ? 'dDown' : 'dSame', { n: q.k, a: dh(Math.abs(q.diff)) })}</b></p><p class="mute">${t('dCmp', { n: q.k, a: dh(q.now), b: dh(q.before) })}</p>` : `<p class="mute">${t('dEarly')}</p>`}
      <div class="facts" style="border:0">${r.avg === null ? '' : `<div><span>${t('dAvg')}</span><b>${dh(r.avg)}</b></div>`}${r.top ? `<div><span>${t('dTop')}</span><b>${dh(r.top.v)}</b><small>${day(r.top.date)}</small></div>` : ''}<div><span>${t('dNone')}</span><b>${r.none}</b></div></div>
      <div class="legend"><span><b style="background:var(--c1)"></b>${t('dDay')}</span><span><b class="ln" style="color:var(--ink)"></b>${t('dLine')}</span></div>
      ${plot('daily', { rows: r.rows, label: t('dailyG'), day, tip: x => [day(x.date), x.v === null ? '' : dh(x.v), x.avg === null ? '' : `${dh(x.avg)} ${t('dLine')}`].filter(Boolean).join('\n') })}
      ${r.big ? `<p class="mute">${t('dBig', { a: dh(r.big) })}</p>` : ''}${table([t('day'), t('spent'), t('dLine')], r.rows.filter(x => x.v !== null).map(x => [day(x.date), dh(x.v), x.avg === null ? '' : dh(x.avg)]))}</section>`;
  }
  function typeCard(list, s, page) {
    const types = (page === 'bills' ? ['bills'] : page ? allCats() : ['bills', ...allCats()]).filter(c => (c === typePick && !page) || L.typeTrend(S, c, list).rows.some(r => r.v > 0)), name = c => c === 'bills' ? t('bills') : catName(c);
    if (!types.length) return '';
    const top = Object.entries(s.cats).sort((a, b) => b[1] - a[1])[0], c = types.includes(typePick) ? typePick : top && page !== 'bills' ? top[0] : types[0], r = L.typeTrend(S, c, list), d = r.usual === null ? 0 : L.r2(r.now - r.usual);
    return `<section class="card"><h3>${t(page === 'bills' ? 'billsG' : 'typeG')}</h3>${page === 'bills' ? '' : `<select data-type aria-label="${t('type')}">${types.map(x => `<option value="${esc(x)}" ${x === c ? 'selected' : ''}>${esc(name(x))}</option>`).join('')}</select>`}
      ${r.usual === null || (d <= 0 && s.month === cur()) ? '' : `<p class="${d > 0 ? 'bad' : 'ok'}"><b>${d > 0 ? '▲ ' : d < 0 ? '▼ ' : ''}${d ? t(d > 0 ? 'moreU' : 'lessU', { a: dh(Math.abs(d)) }) : t('sameU')}</b></p>`}
      <div class="facts" style="border:0"><div><span>${my(s.month)}</span><b>${dh(r.now)}</b></div><div><span>${t('share')}</span><b>${r.share}%</b></div><div><span>${t('times')}</span><b>${r.count}</b></div>${r.usual === null ? '' : `<div><span>${t('usual')}</span><b>${dh(r.usual)}</b></div>`}${r.biggest ? `<div><span>${t('biggest')}</span><b>${dh(r.biggest.amount)}</b>${r.biggest.title ? `<small>${esc(r.biggest.title)}</small>` : ''}</div>` : ''}</div>
      ${plot('columns', { single: true, label: name(c), rows: r.rows.map(x => ({ name: my(x.month, { month: 'short' }), a: x.v, tip: `${my(x.month)}\n${dh(x.v)}` })) })}${table([t('month'), name(c)], r.rows.map(x => [my(x.month), dh(x.v)]))}</section>`;
  }
  function inOutCard() {
    const rows = L.months(S, now(), 6).map(m => L.savingsOf(S, m)); if (!rows.some(r => r.moves.length)) return '';
    return `<section class="card"><h3>${t('ioG')}</h3><p class="mute">${t('ioSum', { a: dh(-L.sum(rows, r => r.out)) })}</p><div class="legend"><span><b style="background:var(--c3)"></b>${t('put')}</span><span><b style="background:var(--c2)"></b>${t('take')}</span></div>
      ${plot('columns', { colors: ['f3', 'f2'], label: t('ioG'), rows: rows.map(r => ({ name: my(r.month, { month: 'short' }), a: r.put, b: -r.out, tip: `${my(r.month)}\n+${dh(r.put)} ${t('put')}\n${dh(r.out)} ${t('take')}` })) })}${table([t('month'), t('put'), t('take')], rows.map(r => [my(r.month), dh(r.put), dh(-r.out)]))}</section>`;
  }

  function catsCard(s, p) {
    const ids = [...new Set([...Object.keys(s.cats), ...(p ? Object.keys(p.cats) : [])])].sort((a, b) => (s.cats[b] || 0) - (s.cats[a] || 0)), max = Math.max(1, ...ids.flatMap(c => [s.cats[c] || 0, p ? p.cats[c] || 0 : 0]));
    return `<section class="card"><h3>${t('catsG')}</h3>${ids.length ? `${p ? `<div class="legend"><span><b style="background:var(--c1)"></b>${my(s.month)}</span><span><b style="background:var(--axis)"></b>${t('lastM')}</span></div>` : ''}${ids.map(c => `<div class="hb"><div class="item"><div>${esc(catName(c))}</div><span class="amt">${dh(s.cats[c] || 0)}</span></div><i style="width:${(s.cats[c] || 0) / max * 100}%"></i>${p ? `<i class="prev" style="width:${(p.cats[c] || 0) / max * 100}%"></i>` : ''}</div>`).join('')}${p ? table(['', my(s.month), my(p.month)], ids.map(c => [catName(c), dh(s.cats[c] || 0), dh(p.cats[c] || 0)])) : ''}` : `<p class="mute">${t('noData')}</p>`}</section>`;
  }
  function growthCard(ms, i) {
    const grow = ms.slice(Math.max(0, i - 11), i + 1).map(m => { const v = L.balance(S, '', L.cycle(S, m).next); return { name: my(m, { month: 'short' }), v, tip: `${my(m)}\n${dh(v)}`, m }; });
    const goal = L.live(S.goals).find(g => !g.acc);
    return `<section class="card"><h3>${t('savG')}</h3>${L.live(S.accounts).length ? plot('growth', { rows: grow, goal: goal && goal.target, goalName: goal && `${goal.name} ${dh(goal.target)}`, label: t('savG') }) + table([t('month'), t('savTotal')], grow.map(x => [my(x.m), dh(x.v)])) : `<p class="mute">${t('noAcc')}</p>`}</section>`;
  }
  function placeLists(s) {
    const ranked = o => Object.entries(o).sort((a, b) => b[1] - a[1]);
    return `${Object.keys(s.subs).length ? `<h2>${t('transportG')}</h2>${list(ranked(s.subs).map(([k, v]) => item(t('t_' + k), '', dh(v))), '')}` : ''}${Object.keys(s.shops).length ? `<h2>${t('shops')}</h2>${list(ranked(s.shops).slice(0, 10).map(([k, v]) => item(esc(k), '', dh(v))), '')}` : ''}`;
  }

  function paceCard(month) {
    const p = L.pace(S, month, now()), over = p.over > 0;
    return `<section class="card"><h3>${t('pace')}</h3><p class="${over ? 'bad' : 'ok'}"><b>${over ? '▲' : '✓'} ${t(over ? 'over' : 'under', { a: dh(Math.abs(p.over)) })}</b></p>
      <div class="legend"><span><b class="ln" style="color:var(--c1)"></b>${t('spent')}</span><span><b class="ln dash" style="color:var(--mute)"></b>${t('plan')}</span><span><b class="pt" style="background:var(--c2)"></b>${t('bigTag')}</span></div>
      ${plot('pace', { ...p, label: t('pace'), plan: t('plan'), day, money: dh, tip: r => [day(r.date), r.spent === null ? '' : `${dh(r.spent)} ${t('spent')}`, `${dh(r.plan)} ${t('plan')}`, ...r.big.map(b => `${t('bigTag')}: ${b.title ? b.title + ' ' : ''}${dh(b.amount)}`)].filter(Boolean).join('\n') })}
      <p class="mute">${t('paceText')}</p>${table([t('day'), t('spent'), t('plan')], p.rows.map(r => [day(r.date), r.spent === null ? '' : dh(r.spent), dh(r.plan)]))}</section>`;
  }

  /* ---------- screens ---------- */
  const G = {
    welcome: () => `${navigator.standalone === false ? `<p class="card"><b>${t('ios')}</b></p>` : ''}<h2>${t('welcome')}</h2><p>${t('welcomeText')}</p><form class="card" data-form="create">${pw(t('password'), 'a', 'new-password')}${pw(t('password2'), 'b', 'new-password')}<p class="mute">${t('pwRule')}</p>${go('next')}</form>${btn('mode', t('syncJoin'), 'join', 'link')}${btn('import', t('restore'), '', 'link')}`,
    join: () => `<h2>${t('syncJoin')}</h2><p>${t('syncAsk')}</p>${vault ? `<p class="bad">${t('syncWarn')}</p>` : ''}<form class="card" data-form="join">${field(t('syncCode'), 'code', 'required autocomplete="off" autocapitalize="characters" spellcheck="false" dir="ltr" autofocus')}${go('next')}</form>${btn('mode', t('back'), vault ? (read(PIN) ? 'lock' : 'password') : 'welcome', 'link')}`,
    recovery: () => `<h2>${t('recTitle')}</h2><p>${t('recText')}</p><p class="card key">${newKey}</p><form data-form="recdone"><label class="check"><input type="checkbox" required>${t('recDone')}</label>${go('next')}</form>`,
    pin: () => `<h2>${t('pinTitle')}</h2><p>${t('pinText')}</p><form class="card" data-form="pin">${field(t('pin'), 'a', 'class="pin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" required autofocus')}${go()}</form>`,
    lock: () => `<h2>${t('locked')}</h2><form class="card" data-form="unlock">${field(t('pin'), 'a', 'class="pin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" required autofocus')}${go('unlock')}</form>${btn('mode', t('usePw'), 'password', 'link')}`,
    password: () => `<h2>${t('locked')}</h2>${joining ? `<p class="ok">${t('syncPw')}</p>` : ''}<form class="card" data-form="password">${pw(t('password'), 'a', 'current-password')}${go('unlock')}</form>${btn('mode', t('forgot'), 'recover', 'link')}${btn('import', t('restore'), '', 'link')}`,
    recover: () => `<h2>${t('forgot')}</h2><p>${t('recAsk')}</p><form class="card" data-form="recover">${field(t('recKey'), 'r', 'required autocomplete="off" autocapitalize="characters" spellcheck="false" dir="ltr"')}${pw(t('newPw'), 'a', 'new-password')}${pw(t('password2'), 'b', 'new-password')}<p class="mute">${t('pwRule')}</p>${go()}</form>${btn('mode', t('back'), 'password', 'link')}`,
    setup: () => `<h2>${t('setup')}</h2><form class="card" data-form="setup">${money(t('salary'), 'salary', 'required autofocus')}${field(t('payday'), 'day', 'type="number" min="1" max="31" required')}${money(t('already'), 'already', '')}${go('start')}</form>`
  };

  const V = {
    today() {
      const d = L.today(S, now()), neg = d.canSpend < 0, f = L.forecast(S, now()), left = L.leftover(S, now()), accs = L.live(S.accounts);
      const hidden = new Set(S.set.cats.filter(c => c.hide).map(c => c.id)), uses = s => S.exp.filter(e => !e.del && e.sub === s).length;
      return cols(`${syncLate() || ''}<section class="hero ${neg ? 'neg' : ''}"><p>${t(neg ? 'overToday' : 'canSpend')}</p><strong>${dh(Math.abs(d.canSpend))}</strong>
        ${d.left < 0 ? `<p>${t('monthOver', { a: dh(-d.left) })}</p>` : (neg && d.tomorrow !== null ? `<p>${t('tomorrow', { a: dh(d.tomorrow) })}</p>` : '') + (f !== null && f < 0 ? `<p>▲ ${t('warn', { a: dh(-f) })}</p>` : '')}
        <div class="bar" aria-hidden="true"><i style="width:${d.pool > 0 ? Math.min(100, d.spent / d.pool * 100) : 100}%"></i></div><div class="facts"><div><span>${t('leftMonth')}</span><b>${dh(d.left)}</b></div><div><span>${t('spentToday')}</span><b>${dh(d.spentToday)}</b></div><div><span>${t('nextPay')}</span><b>${t('days', { n: d.daysLeft })}</b></div></div></section>
        ${d.left < 0 && L.balance(S) > 0 ? `<form class="card" data-form="cover"><p><b>${t('shortQ', { a: dh(-d.left) })}</b></p><div class="two">${accSelect('acc', false, (accs.slice().sort((a, b) => L.balance(S, b.id) - L.balance(S, a.id))[0] || {}).id)}${money(t('amount'), 'amount', `required value="${Math.min(-d.left, Math.max(...accs.map(a => L.balance(S, a.id))))}"`)}</div>${go('take')}</form>` : ''}${accs.length && L.planFor(S, d.month) === null ? `<form class="card" data-form="plan"><p><b>${t('askSave')}</b></p><div class="two">${money(t('amount'), 'amount', `required value="${L.planFor(S, L.addMonth(d.month, -1)) || ''}"`)}${accSelect('acc', false, S.set.plan && S.set.plan.acc)}</div>${go()}</form>` : ''}${heldCard(d)}${left ? `<form class="card" data-form="leftover" data-id="${left.month}"><p><b>${t('leftQ', { a: dh(left.left), m: my(left.month) })}</b></p>${accs.length ? accSelect() : ''}<div class="row">${accs.length ? `<button value="sav">${t('toSav')}</button>` : ''}<button value="month">${t('toMonth')}</button><button value="no">${t('ignore')}</button></div></form>` : ''}
        ${limitsNear()}<h2>${t('addExp')}</h2><form class="card" data-form="exp" id="expform"><button type="button" class="scan" data-act="scan">${icon('camera')}<span>${t('scan')}</span></button><div id="scanmsg" role="status"></div>${money(t('amount'), 'amount', 'required class="big"')}
        <div class="two">${field(t('title'), 'title', `maxlength="60" list="places" autocomplete="off"`)}${field(t('date'), 'date', `type="date" required value="${now()}" min="${firstDay()}" max="${now()}"`)}</div>
        <datalist id="places">${[...new Set(L.live(S.exp).map(e => e.title).filter(Boolean))].slice(-60).map(x => `<option value="${esc(x)}">`).join('')}</datalist>
        ${check(t('big'), 'big')}<div id="cats"><p class="mute">${t('tapCat')}</p><div class="cats">${allCats().filter(c => !hidden.has(c)).map(c => c === 'transport' ? btn('subs', icon(c) + `<span>${esc(catName(c))}</span>`, c) : `<button value="${esc(c)}">${icon(catIcon(c))}<span>${esc(catName(c))}</span></button>`).join('')}</div></div>
        <div id="subs" hidden><p class="mute">${t('whichT')}</p><div class="cats">${SUBS.map((s, i) => [s, uses(s), i]).sort((a, b) => (a[0] === 'other') - (b[0] === 'other') || b[1] - a[1] || a[2] - b[2]).map(([s]) => `<button value="transport" data-sub="${s}">${t('t_' + s)}</button>`).join('')}</div>${btn('subs', t('back'), '', 'link')}</div></form>
        ${box(t('addInc'), `<form data-form="inc">${money(t('amount'))}<div class="two">${field(t('source'), 'source', 'required maxlength="60"')}${field(t('date'), 'date', `type="date" required value="${now()}" min="${firstDay()}" max="${now()}"`)}</div>${go('add')}</form>`)}`, paceCard(d.month));
    },
    expenses() {
      const ms = L.months(S, now(), 120); if (!ms.includes(shown)) shown = cur();
      const s = L.summary(S, shown, now()), at = ms.indexOf(shown), p = at > 0 ? L.summary(S, ms[at - 1]) : null, rows = byDate(s.exp), line = (k, v, sign) => item(t(k), '', (sign || '') + dh(v));
      return cols(`${pick(ms, shown)}<h2>${t('expenses')}</h2>${list((showAll ? rows : rows.slice(0, 8)).map(expItem), t('noExp'))}${rows.length > 8 && !showAll ? `<p>${btn('showall', t('showAll', { n: rows.length }))}</p>` : ''}${limitsCard(shown, shown === cur())}${rows.length ? dailyCard(shown) + catsCard(s, p) : ''}`,
        `<h2>${t('where')}</h2><ul class="list">${line('setup', s.salary)}${line('income', s.extra, '+')}${line('bills', s.billTotal, '−')}${item(t('savings'), '', (s.fromBudget + s.reserve >= 0 ? '−' : '+') + dh(Math.abs(s.fromBudget + s.reserve)))}${item(`<b>${t('spendable')}</b>`, '', dh(s.pool))}${line('spent', s.spent, '−')}${item(`<b>${t('leftMonth')}</b>`, '', `<span class="${s.left < 0 ? 'bad' : ''}">${dh(s.left)}</span>`)}</ul>
        <h2>${t('income')}</h2>${list(byDate(s.inc).map(x => item(esc(x.source), day(x.date), dh(x.amount), del('inc', x.id), 'income')), t('noInc'))}<p>${btn('csv', t('csv'))}</p>${rows.length ? typeCard(ms.slice(Math.max(0, at - 5), at + 1), s, 'expenses') + gridCard(ms.slice(Math.max(0, at - 5), at + 1)) + placeLists(s) : ''}`);
    },
    bills() {
      const ms = L.months(S, now(), 120); if (!ms.includes(shown)) shown = cur();
      const at = ms.indexOf(shown), bills = L.billsFor(S, shown), isNow = shown === cur();
      const row = b => { const id = b.bill.id; return `<li><div class="item"><div><label class="check"><input type="checkbox" data-paid="${esc(id)}" ${b.paid ? 'checked' : ''} ${b.skip ? 'disabled' : ''} aria-label="${t('paid')}: ${esc(b.bill.name)}"><span>${esc(b.bill.name)}${b.skip || b.estimate ? `<span class="mute"> · ${t(b.skip ? 'skipped' : 'estimate')}</span>` : ''}</span></label></div><span class="amt">${b.estimate ? '≈ ' : ''}${dh(b.amount)}</span></div>
        <details><summary class="mute">${t('edit')}</summary><form data-form="billamount" data-id="${esc(id)}"><label>${t('real')}<span class="row"><input name="amount" inputmode="decimal" required value="${b.estimate || b.skip ? '' : b.amount}"><button>${t('save')}</button></span></label></form>
        ${isNow && !b.bill.varies ? `<form data-form="billusual" data-id="${esc(id)}"><label>${t('newAmt')}<span class="row"><input name="amount" inputmode="decimal" required><button>${t('save')}</button></span></label></form>` : ''}
        <div class="row">${btn('skip', t(b.skip ? 'unskip' : 'skip'), id)}${btn('another', t('another'), id)}${isNow ? btn('stop', t('stop'), id) : ''}</div></details></li>`; };
      return cols(`${pick(ms, shown)}<h2>${t('bills')}</h2><p class="mute">${t('billsText')}</p>${bills.length ? `<ul class="list">${bills.map(row).join('')}</ul><div class="facts"><div><span>${t('total')}</span><b>${dh(L.sum(bills, b => b.amount))}</b></div><div><span>${t('toPay')}</span><b>${dh(L.sum(bills.filter(b => !b.paid), b => b.amount))}</b></div></div>` : `<p class="mute">${t('noBills')}</p>`}`,
        `<h2>${t('addBill')}</h2><form class="card" data-form="bill">${field(t('name'), 'name', 'required maxlength="60"')}${money(t('amount'))}${check(t('varies'), 'varies')}${check(t('once'), 'once')}${go('add')}</form>${bills.length ? typeCard(ms.slice(Math.max(0, at - 5), at + 1), L.summary(S, shown), 'bills') : ''}`);
    },
    savings() {
      const plan = S.set.plan, d = L.today(S, now()), accs = L.live(S.accounts), goals = L.live(S.goals), name = id => (S.accounts.find(a => a.id === id) || {}).name || '';
      return cols(`<section class="hero"><p>${t('savTotal')}</p><strong>${dh(L.balance(S))}</strong></section>
        ${list(accs.map(a => item(esc(a.name), '', dh(L.balance(S, a.id)), del('accounts', a.id), 'bank')), t('noAcc'))}
        ${box(t('addAcc'), `<form data-form="account">${field(t('name'), 'name', 'required maxlength="60"')}${money(t('now'), 'open')}${go('add')}</form>`, !accs.length)}
        ${accs.length ? `<h2>${t('monthly')}</h2>${heldCard(d)}${d.planned && !d.reserve ? `<p class="ok">✓ ${t('movedOk')}</p>` : ''}<form class="card" data-form="plan"><p class="mute">${t('monthlyText')}</p><div class="two">${money(t('amount'), 'amount', `required value="${L.planFor(S, d.month) ?? ''}"`)}<label>${t('forWhen')}<select name="when"><option value="0">${t('onlyThis')}</option><option value="1" ${plan && plan.amount ? 'selected' : ''}>${t('always')}</option></select></label></div>${accSelect('acc', false, plan && plan.acc)}${go()}</form><h2>${t('move')}</h2><form class="card" data-form="move"><div class="two">${accSelect()}${money(t('amount'))}</div>${field(t('reason'), 'reason', 'maxlength="60"')}${check(t('budget'), 'budget', true)}<div class="row"><button value="1" style="flex:1">${t('put')}</button><button value="-1" style="flex:1">${t('take')}</button></div></form>` : ''}`,
        `${accs.length ? roadCard() + growthCard(L.months(S, now(), 12), L.months(S, now(), 12).length - 1) : ''}<h2>${t('goals')}</h2>${list(goals.map(g => { const b = L.balance(S, g.acc), p = Math.max(0, Math.min(100, Math.floor(b / g.target * 100))); return `<li><div class="item"><div>${esc(g.name)}<div class="mute">${t('ofT', { a: dh(b), b: dh(g.target) })}</div></div><span class="amt">${p}%</span>${del('goals', g.id)}</div><div class="meter"><i style="width:${p}%"></i></div></li>`; }), t('noGoals'))}
        ${box(t('addGoal'), `<form data-form="goal">${field(t('name'), 'name', 'required maxlength="60"')}<div class="two">${money(t('target'), 'target')}${accSelect('acc', true)}</div>${go('add')}</form>`)}
        ${inOutCard()}${accs.length ? `<h2>${t('byMonth')}</h2><ul class="list">${L.months(S, now(), 120).reverse().map(m => { const x = L.savingsOf(S, m), sign = x.net > 0 ? '+' : ''; return `<li><details ${m === d.month ? 'open' : ''}><summary><span class="item" style="display:inline-flex;width:calc(100% - 24px)"><span><b>${my(m)}</b></span><span class="amt ${x.net < 0 ? 'bad' : x.net > 0 ? 'ok' : ''}">${sign}${dh(x.net)}</span></span><span class="mute" style="display:block">${t('inOut', { a: dh(x.put), b: dh(-x.out) })}<br>${t(m === d.month ? 'soFar' : 'atEnd', { a: dh(x.end) })}</span></summary>${x.moves.length ? byDate(x.moves).map(v => `<div class="item" style="border-top:1px solid var(--line);margin-top:8px;padding-top:4px"><div>${esc(v.reason || t(v.amount > 0 ? 'put' : 'take'))}<div class="mute">${day(v.date)} · ${esc(name(v.acc))}</div></div><span class="amt">${v.amount > 0 ? '+' : ''}${dh(v.amount)}</span>${del('moves', v.id)}</div>`).join('') : `<p class="mute">${t('noMoves')}</p>`}</details></li>`; }).join('')}</ul>` : ''}`);
    },
    stats() {
      const ms = L.months(S, now(), 120); if (!ms.includes(shown)) shown = cur();
      const s = L.summary(S, shown), i = ms.indexOf(shown), p = i > 0 ? L.summary(S, ms[i - 1]) : null, isNow = shown === cur(), f = isNow ? L.forecast(S, now()) : null;
      const real = s.exp.filter(e => !e.pre), big = real.reduce((a, e) => !a || e.amount > a.amount ? e : a, null), past = isNow ? L.days(s.start, now()) + 1 : s.length;
      const wd = {}; real.filter(e => !e.big).forEach(e => { const k = L.parse(e.date).getDay(); wd[k] = (wd[k] || 0) + e.amount; });
      const top = Object.entries(wd).sort((a, b) => b[1] - a[1])[0];
      const six = ms.slice(Math.max(0, i - 5), i + 1).map(m => { const x = L.summary(S, m); return { name: my(m, { month: 'short' }), a: x.spent, b: x.saved, tip: `${my(m)}\n${dh(x.spent)} ${t('spent')}\n${dh(x.saved)} ${t('put2')}`, m }; });
            return `${pick(ms, shown)}<div class="facts tiles"><div><span>${t('avg')}</span><b>${dh(L.r2(s.spent / past))}</b></div><div><span>${t('biggest')}</span><b>${big ? dh(big.amount) : '–'}</b>${big ? `<small>${esc(big.title || catName(big.cat))}</small>` : ''}</div><div><span>${t('dayMost')}</span><b>${top ? new Date(2023, 0, 1 + +top[0]).toLocaleDateString(I.locale, { weekday: 'long' }) : '–'}</b></div>${f !== null ? `<div><span>${t('fore')}</span><b class="${f < 0 ? 'bad' : 'ok'}">${f < 0 ? '' : '+'}${dh(f)}</b></div>` : ''}</div>`
        + cols(`${paceCard(shown)}${limitsCard(shown)}${dailyCard(shown)}${catsCard(s, p)}`,
          `${typeCard(ms.slice(Math.max(0, i - 5), i + 1), s)}${gridCard(ms.slice(Math.max(0, i - 5), i + 1))}<section class="card"><h3>${t('sixG')}</h3><div class="legend"><span><b style="background:var(--c1)"></b>${t('spent')}</span><span><b style="background:var(--c3)"></b>${t('put2')}</span></div>${plot('columns', { rows: six, label: t('sixG') })}${table([t('month'), t('spent'), t('put2')], six.map(x => [my(x.m), dh(x.a), dh(x.b)]))}</section>
          ${growthCard(ms, i)}
          ${placeLists(s)}`);
    },
    settings() {
      const m = cur(), when = `<label>${t('from')}<select name="when"><option value="0">${t('thisMonth')}</option><option value="1">${t('nextMonth')}</option></select></label>`, nx = L.addMonth(m, 1);
      return cols(`<h2>${t('setup')}</h2><form class="card" data-form="salary">${money(t('salary'), 'salary', `required value="${L.at(S.set.salaries, nx).amount}"`)}${field(t('payday'), 'day', `type="number" min="1" max="31" required value="${L.at(S.set.paydays, nx).day}"`)}${when}<p class="mute">${t('pastSafe')}</p>${go()}</form>
        <h2>${t('look')}</h2><select data-theme-pick aria-label="${t('look')}">${['auto', 'light', 'dark'].map(k => `<option value="${k}" ${Theme.choice === k ? 'selected' : ''}>${t(k)}</option>`).join('')}</select>
        <h2>${t('language')}</h2>${langs()}
        <h2>${t('sync')}</h2>${link ? `<p id="syncline" class="mute" role="status">${syncLine()}</p>${box(t('syncShow'), `<p class="card key" dir="ltr">${link.code.match(/.{4}/g).join('-')}</p><p class="mute">${t('syncHow')}</p>`)}${btn('syncstop', t('syncStop'), '', 'link')}` : `<p class="mute">${t('syncOff')}</p><div class="row">${btn('syncon', t('syncOn'))}${btn('join', t('syncJoin'))}</div>`}
        <h2>${t('backup')}</h2><p class="mute">${t('backupText')}</p><div class="row">${btn('export', t('backupGet'))}${btn('import', t('restore'))}</div><p class="mute">${t('restoreWarn')}</p>
        <h2>${t('security')}</h2><p class="mute">${t('autoLock')}</p>
        ${box(t('changePin'), `<form data-form="newpin">${pw(t('password'), 'old', 'current-password')}${field(t('pin'), 'a', 'class="pin" type="password" inputmode="numeric" maxlength="6" autocomplete="off" required')}${go()}</form>`)}
        ${box(t('changePw'), `<form data-form="newpw">${pw(t('oldPw'), 'old', 'current-password')}${pw(t('newPw'), 'a', 'new-password')}${pw(t('password2'), 'b', 'new-password')}<p class="mute">${t('pwRule')}</p>${go()}</form>`)}`,
        `<h2>${t('cats')}</h2><ul class="list">${allCats().map(c => `<li><form class="row" data-form="cat" data-id="${esc(c)}"><input name="name" aria-label="${t('name')}" maxlength="40" required value="${esc(catName(c))}"><button>${t('save')}</button>${btn('hide', t(catRow(c).hide ? 'show' : 'hide'), c, 'link')}</form></li>`).join('')}</ul><form class="card" data-form="cat">${field(t('addCat'), 'name', 'required maxlength="40"')}${go('add')}</form>`);
    }
  };

  function draw() {
    drawn = now(); plots = []; $('#tip').style.display = 'none';
    const inn = mode === 'app';
    document.body.className = inn ? '' : 'out';
    $('#top').innerHTML = `<h1>Salaire</h1><div>${inn ? '' : langs()}${round('theme', t(Theme.now === 'dark' ? 'light' : 'dark'), Theme.now === 'dark' ? 'sun' : 'moon')}${inn ? round('tab', t('settings'), 'settings', 'settings') + round('lock', t('lockNow'), 'lock') : ''}</div>`;
    $('#nav').style.display = inn ? '' : 'none';
    $('#nav').innerHTML = inn ? ['today', 'expenses', 'bills', 'savings', 'stats'].map(k => `<button data-act="tab" data-id="${k}" ${k === tab ? 'aria-current="page"' : ''}>${icon(k)}<span>${t(k)}</span></button>`).join('') : '';
    $('#app').innerHTML = inn ? V[tab]() : `<div class="gate"><div class="badge">${icon(mode === 'setup' ? 'savings' : 'lock')}</div>${G[mode]()}</div>`;
    const af = $('#app [autofocus]'); if (af) af.focus();
    paint();
  }
  function paint() { document.querySelectorAll('[data-plot]').forEach(el => { const [kind, data] = plots[el.dataset.plot]; el.innerHTML = ''; el.innerHTML = Charts[kind](Math.max(240, el.clientWidth), data); }); }

  /* ---------- "are you sure?" ---------- */
  function whatGoes(act, arg, id) {
    if (act === 'limitoff') return `${t('limit')} · ${catName(id)} · ${dh(L.limitAt(S, id, cur()))}`;
    if (act === 'planoff') return `${t('monthly')} · ${dh(L.today(S, now()).reserve)}`;
    const x = S[act === 'stop' ? 'bills' : arg].find(y => y.id === id); if (!x) return '';
    const name = x.name || x.title || x.source || x.reason || (arg === 'exp' ? (x.pre ? t('before') : catName(x.cat)) : arg === 'moves' ? t(x.amount > 0 ? 'put' : 'take') : '');
    return [name, x.date && day(x.date), x.amount && dh(x.amount), x.target && dh(x.target)].filter(Boolean).join(' · ');
  }
  const ask = (what, stop) => question(t(stop ? 'stopQ' : 'sureQ'), what, stop ? t('stopNote') : '', t(stop ? 'yesStop' : 'yesDel'));
  function question(title, what, note, yes) {
    return new Promise(done => {
      const d = document.createElement('dialog');
      d.innerHTML = `<form method="dialog"><h3>${title}</h3><p>${esc(what)}</p>${note ? `<p class="mute">${note}</p>` : ''}<div class="row"><button value="no" autofocus>${t('no')}</button><button value="yes" class="danger">${yes}</button></div></form>`;
      d.addEventListener('click', e => { if (e.target === d) d.close('no'); });
      d.addEventListener('close', () => { d.remove(); done(d.returnValue === 'yes'); });
      document.body.append(d); d.showModal();
    });
  }

  function editExpense(id) {
    const e = S.exp.find(x => x.id === id), d = document.createElement('dialog'); if (!e) return;
    const opt = (v, text, on) => `<option value="${esc(v)}" ${on ? 'selected' : ''}>${esc(text)}</option>`;
    const cats = allCats().filter(c => c === e.cat || !catRow(c).hide);
    d.innerHTML = `<form data-form="editexp" data-id="${esc(id)}"><h3>${t('editExp')}</h3>${money(t('amount'), 'amount', `required class="big" value="${e.amount}"`)}${e.pre ? '' : `<div class="two">${field(t('title'), 'title', `maxlength="60" autocomplete="off" value="${esc(e.title)}"`)}${field(t('date'), 'date', `type="date" required value="${e.date}" min="${firstDay()}" max="${now()}"`)}</div>
      <div class="two"><label>${t('category')}<select name="cat">${cats.map(c => opt(c, catName(c), c === e.cat)).join('')}</select></label><label id="editsub" ${e.cat === 'transport' ? '' : 'hidden'}>${t('whichT')}<select name="sub">${SUBS.map(s => opt(s, t('t_' + s), s === (e.sub || 'other'))).join('')}</select></label></div>${check(t('big'), 'big', e.big)}`}
      <p class="bad" role="alert"></p><div class="row"><button type="button" data-close>${t('cancel')}</button><button class="yes">${t('save')}</button></div></form>`;
    d.addEventListener('click', x => { if (x.target === d || x.target.closest('[data-close]')) d.close(); });
    d.addEventListener('change', x => { if (x.target.name === 'cat') d.querySelector('#editsub').hidden = x.target.value !== 'transport'; });
    d.addEventListener('close', () => d.remove());
    document.body.append(d); d.showModal();
  }

  /* ---------- actions ---------- */
  function file(name, text, type) {
    if (navigator.standalone && navigator.canShare) {
      const doc = new File([text], name, { type });
      if (navigator.canShare({ files: [doc] })) { navigator.share({ files: [doc] }).catch(e => { if (e.name !== 'AbortError') toast(t('notSaved')); }); return; }
    }
    const a = document.createElement('a'), u = URL.createObjectURL(new Blob([text], { type }));
    a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000);
  }
  function restore() {
    const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json';
    i.onchange = async () => {
      let v; try { v = JSON.parse(await i.files[0].text()); if (v.v !== 2 || ![v.pw, v.rec].every(x => x.s && x.i && x.c && x.n) || !v.data.c) throw 0; } catch (e) { return toast(t('badFile')); }
      draft = v; joining = ''; S = key = null; rev = null; mode = 'password'; draw(); // replaces this device only once the password opens it
    };
    i.click();
  }
  function scan() {
    if (!Scan.usable) return toast(t('scanFile'));
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*';
    i.onchange = () => i.files[0] && readReceipt(i.files[0]); i.click();
  }
  async function readReceipt(photo) {
    const form = $('#expform'), msg = $('#scanmsg'), b = form.querySelector('.scan'), say = n => { msg.innerHTML = `<p class="mute">${t('reading', { n })}</p>`; };
    b.disabled = true; say(0);
    try {
      const r = await Scan.read(photo, p => { used = Date.now(); say(Math.round(p * 100)); });
      if (!form.isConnected) return; // left the page or locked meanwhile
      if (r.title) form.elements.title.value = r.title;
      if (r.total) form.elements.amount.value = r.total;
      msg.innerHTML = `<p class="${r.total && r.sure ? 'ok' : 'bad'}">${t(!r.total ? 'scanNone' : r.sure ? 'scanOk' : 'scanSure')}</p>` + (r.others.length ? `<div class="row"><span class="mute">${t('orElse')}</span>${r.others.map(n => btn('useamount', dh(n), n)).join('')}</div>` : '');
      suggest(r.title, r.cat);
    } catch (e) { console.warn(e); if (form.isConnected) msg.innerHTML = `<p class="bad">${t('scanFail')}</p>`; }
    b.disabled = false;
  }
  // Same place as before: point at the category used last time, else the shop's usual one.
  function suggest(title, fallback) {
    const last = byDate(L.live(S.exp)).find(x => x.title && x.title.toLowerCase() === title.trim().toLowerCase()), cat = last ? last.cat : fallback;
    document.querySelectorAll('#cats button').forEach(b => b.classList.toggle('pick', !!cat && (b.value || b.dataset.id) === cat));
  }
  const src = () => draft || vault;
  const goodPw = f => { if (f.a.normalize('NFKC').length < 16) throw t('pwShort'); if (f.a !== f.b) throw t('pwDiff'); return f.a; };
  const goodPin = p => { if (!/^\d{6}$/.test(p) || /^(\d)\1+$/.test(p) || '01234567890'.includes(p) || '09876543210'.includes(p)) throw t('pinBad'); return p; };
  const savePin = async (bytes, p) => localStorage.setItem(PIN, JSON.stringify({ ...await C.lock(bytes, p, 'pin'), left: TRIES }));
  async function enter(bytes) {
    const v = src(), k = await C.key(bytes); let data = await C.openJson(k, v.data);
    if (draft) { // same owner key: a backup goes back in time but wins over the synced copy, a join keeps both sides
      await job; let old = null; try { old = vault && await C.openJson(k, vault.data); } catch (e) { /* another vault */ }
      if (old) { const all = L.merge(old, data); data = joining ? all : L.revert(all, data, stamp(L.lastStamp(all))); }
      if (joining) setLink({ code: joining, dirty: false, ok: 0 }); else if (link && !old) setLink(null); else if (link) setLink({ ...link, dirty: true });
      joining = ''; rev = null;
    }
    const swap = !!draft;
    if (swap) { vault = draft; draft = null; localStorage.removeItem(PIN); }
    key = k; S = data; if (swap) await persist(); syncErr = false; setTimeout(syncNow); used = Date.now(); tab = 'today'; shown = null;
  }

  const F = {
    async create(f) { goodPw(f); raw = C.rnd(32); newKey = C.newRecovery(); draft = { v: 2, pw: await C.lock(raw, f.a, 'pw'), rec: await C.lock(raw, C.tidy(newKey), 'rec') }; key = await C.key(raw); mode = 'recovery'; },
    recdone() { newKey = ''; mode = 'pin'; },
    async pin(f) { await savePin(raw, goodPin(f.a)); raw.fill(0); raw = null; mode = S ? 'app' : 'setup'; },
    async setup(f) {
      const s = L.empty(), d = +f.day; s.set.paydays = [{ from: '2000-01', day: d }];
      const c = L.cycleAt(s, now()); s.set.paydays[0].from = c.month; s.set.salaries = [{ from: c.month, amount: f.$('salary') }];
      const a = f.$('already', true); S = s; if (a) put('exp', { id: uid(), date: c.start, to: now(), amount: a, cat: 'other', title: '', pre: true });
      vault = draft; draft = null; mode = 'app'; tab = 'today'; used = Date.now(); await persist();
    },
    async join(f) {
      const code = C.tidy(f.code); let r; if (code.length !== 24) throw t('syncBad');
      try { r = await Sync.get(code, 0); } catch (e) { throw t('syncNet'); }
      if (!r) throw t('syncBad');
      draft = JSON.parse(r.blob); joining = code; mode = 'password';
    },
    async unlock(f) {
      const p = read(PIN); if (!p) { mode = 'password'; return; }
      p.left--; localStorage.setItem(PIN, JSON.stringify(p)); // counted before checking, so a reload does not give tries back
      const r = await C.unlock(p, f.a, 'pin');
      if (!r) { if (p.left > 0) throw t('wrongPin', { n: p.left }); localStorage.removeItem(PIN); mode = 'password'; draw(); throw t('pinGone'); }
      await enter(r); r.fill(0); p.left = TRIES; localStorage.setItem(PIN, JSON.stringify(p)); mode = 'app';
    },
    async password(f) { const r = await C.unlock(src().pw, f.a, 'pw'); if (!r) throw t('wrongPw'); await enter(r); raw = r; mode = 'pin'; },
    async recover(f) { goodPw(f); const r = await C.unlock(src().rec, C.tidy(f.r), 'rec'); if (!r) throw t('wrongRec'); await enter(r); vault.pw = await C.lock(r, f.a, 'pw'); vault.wu = stamp(vault.wu); raw = r; await persist(); touch(); mode = 'pin'; },
    async newpin(f) { goodPin(f.a); const r = await C.unlock(vault.pw, f.old, 'pw'); if (!r) throw t('wrongPw'); await savePin(r, f.a); r.fill(0); return t('saved'); },
    async newpw(f) { goodPw(f); const r = await C.unlock(vault.pw, f.old, 'pw'); if (!r) throw t('wrongPw'); vault.pw = await C.lock(r, f.a, 'pw'); vault.wu = stamp(vault.wu); r.fill(0); await persist(); touch(); return t('saved'); },

    exp(f, b) { const a = f.$('amount'), cat = b.value || 'other'; put('exp', { id: uid(), date: f.date, amount: a, cat, sub: b.dataset && b.dataset.sub || '', title: f.title.trim(), big: !!f.big }); return `−${dh(a)} · ${f.title.trim() || catName(cat)}${limitWarn(cat, f.date)}`; },
    limit(f) { const a = f.$('amount'), all = S.set.limits || {}; setting({ limits: { ...all, [f.cat]: L.setFrom(all[f.cat] || [], cur(), { amount: a }) } }); return `${catName(f.cat)}: ${dh(a)}`; },
    editexp(f, b, id) {
      const e = S.exp.find(x => x.id === id), amount = f.$('amount');
      put('exp', e.pre ? { ...e, amount } : { ...e, amount, title: f.title.trim(), date: f.date, cat: f.cat, sub: f.cat === 'transport' ? f.sub : '', big: !!f.big });
      document.querySelectorAll('dialog').forEach(d => d.close()); return t('saved') + (e.pre ? '' : limitWarn(f.cat, f.date));
    },
    inc(f) { const a = f.$('amount'); put('inc', { id: uid(), date: f.date, amount: a, source: f.source.trim() }); return `+${dh(a)}`; },
    leftover(f, b, m) {
      const left = L.leftover(S, now()).left, label = t('leftFrom', { m: my(m) });
      if (b.value === 'sav') put('moves', { id: uid(), acc: f.acc, amount: left, date: now(), reason: label, budget: false });
      if (b.value === 'month') put('inc', { id: uid(), date: now(), amount: left, source: label });
      setting({ rolled: { ...S.set.rolled, [m]: true } }); return t('saved');
    },
    bill(f) { put('bills', { id: uid(), name: f.name.trim(), varies: !!f.varies && !f.once, since: shown, until: f.once ? shown : '', amounts: [{ from: shown, amount: f.$('amount') }] }); return t('saved'); },
    billamount(f, b, id) { mark(id, { amount: f.$('amount'), skip: false }); return t('saved'); },
    billusual(f, b, id) { const x = S.bills.find(y => y.id === id); put('bills', { ...x, amounts: L.setFrom(x.amounts, cur(), { amount: f.$('amount') }) }); const e = S.billm.find(y => y.id === id + ':' + cur()); if (e && e.amount != null) put('billm', { ...e, amount: null }); return t('saved'); },
    account(f) { const o = L.amount(f.open, true); if (o === null) throw t('badAmount'); put('accounts', { id: uid(), name: f.name.trim(), open: o }); return t('saved'); },
    move(f, b) { const a = f.$('amount') * (+b.value || 1); if (a < 0 && L.balance(S, f.acc) + a < 0) throw t('noMoney'); put('moves', { id: uid(), acc: f.acc, amount: a, date: now(), reason: f.reason.trim(), budget: !!f.budget }); return (a > 0 ? '+' : '') + dh(a); },
    plan(f) { const a = L.amount(f.amount, true); if (a === null) throw t('badAmount'); const p = S.set.plan || { amount: 0 }, only = { ...p.only }; if (f.when === '1') delete only[cur()]; else only[cur()] = a; setting({ plan: { acc: f.acc, amount: f.when === '1' ? a : p.amount, only } }); return t('saved'); },
    cover(f) { const a = f.$('amount'); if (L.balance(S, f.acc) < a) throw t('noMoney'); put('moves', { id: uid(), acc: f.acc, amount: -a, date: now(), reason: t('ranOut'), budget: true }); return dh(-a); },
    goal(f) { put('goals', { id: uid(), name: f.name.trim(), target: f.$('target'), acc: f.acc }); return t('saved'); },
    salary(f) { const m = L.addMonth(cur(), +f.when), a = f.$('salary'), drop = l => l.filter(x => x.from <= m); setting({ salaries: L.setFrom(drop(S.set.salaries), m, { amount: a }), paydays: L.setFrom(drop(S.set.paydays), m, { day: +f.day }) }); return t('saved'); },
    cat(f, b, id) { const n = f.name.trim(); id = id || 'u' + uid(); setting({ cats: [...S.set.cats.filter(c => c.id !== id), { ...catRow(id), id, name: I.W['c_' + id] && n === t('c_' + id) ? '' : n }] }); return t('saved'); }
  };
  const mark = (bill, o) => { const id = bill + ':' + shown; put('billm', { paid: false, skip: false, amount: null, ...S.billm.find(x => x.id === id && !x.del), ...o, id, bill, month: shown, del: false }); };
  const SECRET = ['create', 'recdone', 'pin', 'setup', 'unlock', 'password', 'recover', 'join'];

  document.addEventListener('submit', async e => {
    if (e.target.method === 'dialog') return;
    e.preventDefault();
    const el = e.target, name = el.dataset.form, f = Object.fromEntries(new FormData(el)), b = e.submitter || {}, main = el.querySelector('.main');
    if (el.dataset.busy) return; el.dataset.busy = 1;
    const label = main && main.textContent, slow = SECRET.includes(name) || name.startsWith('newp');
    if (slow && main) { main.disabled = true; main.textContent = t('wait'); }
    f.$ = (n, opt) => { if (opt && !f[n].trim()) return 0; const a = L.amount(f[n]); if (a === null) throw t('badAmount'); return a; };
    const before = S && !slow ? structuredClone(S) : null;
    try { const msg = await F[name](f, b, el.dataset.id); if (slow) { draw(); if (msg) toast(msg); } else commit(msg, before); }
    catch (x) { if (typeof x !== 'string') { console.error(x); x = t('notSaved'); } const err = el.closest('dialog') && el.querySelector('[role=alert]'); if (err) err.textContent = x; else toast(x); if (main) { main.disabled = false; main.textContent = label; } const p = el.querySelector('.pin'); if (p) { p.value = ''; p.focus(); } }
    delete el.dataset.busy;
  });

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const [act, arg] = b.dataset.act.split(':'), id = b.dataset.id, before = S && structuredClone(S);
    if (S && ['del', 'planoff', 'stop', 'limitoff'].includes(act) && !b.dataset.sure) {
      if (act === 'del' && arg === 'accounts' && L.balance(S, id)) return toast(t('accHas'));
      ask(whatGoes(act, arg, id), act === 'stop').then(yes => { if (yes && S && b.isConnected) { b.dataset.sure = 1; b.click(); } });
      return;
    }
    if (act === 'mode') { if (id !== 'password' && id !== 'recover') { draft = null; joining = ''; } mode = id; draw(); }
    if (act === 'import') restore();
    if (act === 'theme') { Theme.set(Theme.now === 'dark' ? 'light' : 'dark'); b.outerHTML = round('theme', t(Theme.now === 'dark' ? 'light' : 'dark'), Theme.now === 'dark' ? 'sun' : 'moon'); const s = $('[data-theme-pick]'); if (s) s.value = Theme.choice; }
    if (act === 'lock') job.then(lockApp);
    if (!S) return;
    if (act === 'tab') { tab = id; shown = null; showAll = false; draw(); scrollTo(0, 0); }
    if (act === 'syncon') {
      const code = C.tidy(C.newCode()), k = key; b.disabled = true;
      job.then(() => Sync.put(code, 0, JSON.stringify(vault))).then(r => {
        if (key !== k) return r.ok && Sync.drop(code);
        if (!r.ok) { b.disabled = false; return toast(t('syncTaken')); }
        rev = null; syncErr = false; setLink({ code, dirty: true, ok: Date.now() }); if (tab === 'settings') { draw(); $('#syncline').nextElementSibling.open = true; } syncNow();
      }).catch(() => { b.disabled = false; toast(t('syncNet')); });
    }
    if (act === 'join') job.then(() => { lockApp(); mode = 'join'; draw(); });
    if (act === 'syncstop') question(t('syncStopQ'), t('syncStopText'), '', t('syncStopYes')).then(async yes => {
      if (!yes || !link) return; const code = link.code;
      try { await Sync.drop(code); } catch (e) { return toast(t('syncNet')); }
      if (link && link.code === code) setLink(null); refresh();
    });
    if (act === 'editexp') editExpense(id);
    if (act === 'scan') scan();
    if (act === 'showall') { showAll = true; const y = scrollY; draw(); scrollTo(0, y); }
    if (act === 'useamount') $('#expform').elements.amount.value = id;
    if (act === 'subs') { $('#cats').hidden = !!id; $('#subs').hidden = !id; }
    if (act === 'del') { if (arg === 'accounts' && L.balance(S, id)) return toast(t('accHas')); if (arg === 'accounts' && S.set.plan && S.set.plan.acc === id) setting({ plan: null }); change(arg, id, { del: true }); commit(t('removed'), before); }
    if (act === 'planedit') { tab = 'savings'; draw(); const i = $('[data-form=plan]').elements.amount; i.scrollIntoView({ block: 'center' }); i.focus(); i.select(); }
    if (act === 'limitoff') { const all = S.set.limits; setting({ limits: { ...all, [id]: L.setFrom(all[id], cur(), { amount: 0 }) } }); commit(t('removed'), before); }
    if (act === 'planoff') { const p = S.set.plan; setting({ plan: { ...p, only: { ...p.only, [cur()]: 0 } } }); commit(t('removed'), before); }
    if (act === 'moved') { const d = L.today(S, now()); if (d.reserve > 0) put('moves', { id: uid(), acc: S.set.plan.acc, amount: d.reserve, date: now(), reason: t('monthly'), budget: true }); commit(t('movedOk'), before); }
    if (act === 'skip') { const x = S.billm.find(y => y.id === id + ':' + shown && !y.del); mark(id, { skip: !(x && x.skip), paid: false }); commit(t('saved'), before); }
    if (act === 'another') { const x = L.billsFor(S, shown).find(y => y.bill.id === id), n = 2 + S.bills.filter(y => !y.del && y.of === id && y.since === shown).length; put('bills', { id: uid(), of: id, name: `${x.bill.name} ${n}`, varies: false, since: shown, until: shown, amounts: [{ from: shown, amount: x.amount || L.at(x.bill.amounts, shown).amount }] }); commit(t('saved'), before); }
    if (act === 'stop') { const x = S.bills.find(y => y.id === id); change('bills', id, x.since === shown ? { del: true } : { until: L.addMonth(shown, -1) }); commit(t('removed'), before); }
    if (act === 'hide') { setting({ cats: [...S.set.cats.filter(c => c.id !== id), { id, name: '', ...catRow(id), hide: !catRow(id).hide }] }); commit(); }
    if (act === 'undo' && undo) { S = L.revert(S, undo, stamp(L.lastStamp(S))); commit(t('undone')); }
    if (act === 'export') job.then(() => file(`salaire-${now()}.json`, JSON.stringify(vault), 'application/json'));
    if (act === 'csv') {
      const q = x => '"' + String(x).replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""') + '"', s = L.summary(S, shown), n = x => String(x).replace('.', ',');
      file(`salaire-${shown}.csv`, '\ufeff' + [[t('date'), t('name'), t('cats'), 'DH'].map(q).join(';'), ...byDate(s.exp).map(x => [x.date, q(x.pre ? t('before') : x.title), q(catName(x.cat) + (x.sub ? ' / ' + t('t_' + x.sub) : '')), n(-x.amount)].join(';')), ...byDate(s.inc).map(x => [x.date, q(x.source), q(t('income')), n(x.amount)].join(';'))].join('\r\n'), 'text/csv');
    }
  });
  document.addEventListener('change', e => {
    const d = e.target.dataset;
    if ('themePick' in d) { Theme.set(e.target.value); if (S) draw(); }
    if ('lang' in d) { I.set(e.target.value); localStorage.setItem(LANG, I.code); draw(); }
    if (!S) return;
    if (d.paid) { const before = structuredClone(S), x = L.billsFor(S, shown).find(y => y.bill.id === d.paid); mark(d.paid, { paid: e.target.checked }); commit(x.estimate && e.target.checked ? t('real') + '?' : '', before); }
    if ('type' in d) { typePick = e.target.value; draw(); }
    if ('goal' in d) { goalPick = e.target.value; draw(); }
    if ('month' in d) { shown = e.target.value; draw(); }
    if (e.target.name === 'title') suggest(e.target.value);
  });

  /* ---------- chart tooltips ---------- */
  function tip(e) {
    const g = e.target.closest && e.target.closest('[data-tip]'), el = $('#tip');
    if (!g) { el.style.display = 'none'; return; }
    const r = g.getBoundingClientRect(); el.textContent = g.dataset.tip; el.style.display = 'block';
    el.style.left = Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, r.left + r.width / 2 + 10)) + 'px';
    el.style.top = Math.max(8, r.top - 8) + 'px';
  }
  ['pointerover', 'pointerdown', 'focusin'].forEach(n => document.addEventListener(n, tip));
  addEventListener('scroll', () => { $('#tip').style.display = 'none'; }, { passive: true });
  document.addEventListener('toggle', e => { if (e.target.open && e.target.querySelector('[data-plot]')) paint(); }, true); // a closed chart has no width yet
  let wide = innerWidth; addEventListener('resize', () => { if (innerWidth !== wide) { wide = innerWidth; paint(); } });

  /* ---------- auto lock, new day, other tabs ---------- */
  ['pointerdown', 'keydown'].forEach(n => document.addEventListener(n, () => { if (Date.now() - used < IDLE) used = Date.now(); }, true));
  const watch = () => { if (key && vault && !draft && Date.now() - used >= IDLE) return job.then(lockApp); if (stale && !typing()) { stale = false; refresh(); } if (mode === 'app' && drawn !== now()) draw(); if (!document.hidden) syncNow(); };
  addEventListener('online', syncNow);
  setInterval(watch, 10000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) watch(); });
  addEventListener('storage', async e => {
    if (e.key === LINK) { link = read(LINK); rev = null; return; }
    if (e.key !== VAULT || !e.newValue) return;
    vault = JSON.parse(e.newValue);
    if (key) try { const theirs = await C.openJson(key, vault.data); if (!S) return; S = L.merge(theirs, S); refresh(); } catch (x) { lockApp(); }
  });

  draw();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
