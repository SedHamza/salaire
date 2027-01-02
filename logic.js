// All money maths. No interface, no storage. Tested by: node --test test.js
(function (root) {
  const pad = n => String(n).padStart(2, '0');
  const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const days = (a, b) => { const [x, y] = [a, b].map(s => { const [Y, M, D] = s.split('-').map(Number); return Date.UTC(Y, M - 1, D); }); return Math.round((y - x) / 864e5); };
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
  const addMonth = (m, n) => { const [y, k] = m.split('-').map(Number); return iso(new Date(y, k - 1 + n, 1)).slice(0, 7); };
  const r2 = n => Math.round(n * 100) / 100 || 0;
  const sum = (l, f) => r2(l.reduce((t, x) => t + f(x), 0));
  const live = l => l.filter(x => !x.del);
  const COLLS = ['exp', 'inc', 'bills', 'billm', 'accounts', 'moves', 'goals'];

  const empty = () => ({ v: 2, set: { u: 0, salaries: [], paydays: [], cats: [], rolled: {} }, exp: [], inc: [], bills: [], billm: [], accounts: [], moves: [], goals: [] });

  // Value in force for a month: the past keeps the value it had.
  const at = (list, month) => list.filter(x => x.from <= month).pop() || list[0];
  function setFrom(list, month, val) {
    return [...list.filter(x => x.from < month), { from: month, ...val }, ...list.filter(x => x.from > month)];
  }

  // Month "2027-01" paid on the 28th starts on 28 December. Short months use their last day.
  function startOf(S, month) {
    const day = at(S.set.paydays, month).day, m = day > 15 ? addMonth(month, -1) : month;
    const [y, k] = m.split('-').map(Number);
    return m + '-' + pad(Math.min(day, new Date(y, k, 0).getDate()));
  }
  function cycle(S, month) {
    const start = startOf(S, month), next = startOf(S, addMonth(month, 1));
    return { month, start, next, length: days(start, next) };
  }
  function cycleAt(S, date) {
    for (let i = 2; i > -3; i--) { const c = cycle(S, addMonth(date.slice(0, 7), i)); if (c.start <= date) return c; }
  }

  const entry = (S, b, month) => live(S.billm).find(x => x.id === b.id + ':' + month);
  function billsFor(S, month) {
    return live(S.bills).filter(b => b.since <= month && (!b.until || month <= b.until)).map(b => {
      const e = entry(S, b, month) || {};
      let amount = at(b.amounts, month).amount;
      if (b.varies) {
        const past = live(S.billm).filter(x => x.bill === b.id && x.month < month && x.amount != null && !x.skip).sort((a, c) => a.month < c.month ? 1 : -1).slice(0, 3);
        if (past.length) amount = r2(past.reduce((t, x) => t + x.amount, 0) / past.length);
      }
      const known = e.amount != null;
      return { bill: b, amount: e.skip ? 0 : known ? e.amount : amount, estimate: !!b.varies && !known, paid: !!e.paid, skip: !!e.skip };
    });
  }

  // Saving chosen for a month: that month's own amount, else the usual one, else null (not decided).
  function planFor(S, month) {
    const p = S.set.plan; if (!p) return null;
    return p.only && month in p.only ? p.only[month] : p.amount || null;
  }
  // `date` = today. The monthly saving is held back only while the month is running;
  // afterwards, money that was never moved is simply left over.
  function summary(S, month, date) {
    const c = cycle(S, month), inside = x => x.date >= c.start && x.date < c.next;
    const exp = live(S.exp).filter(inside), inc = live(S.inc).filter(inside), moves = live(S.moves).filter(inside);
    const salary = at(S.set.salaries, month).amount, bills = billsFor(S, month);
    const extra = sum(inc, x => x.amount), billTotal = sum(bills, x => x.amount), spent = sum(exp, x => x.amount);
    const saved = sum(moves, x => x.amount), fromBudget = sum(moves.filter(x => x.budget), x => x.amount);
    const planned = date && date < c.next ? planFor(S, month) || 0 : 0;
    const reserve = r2(Math.max(0, planned - sum(moves.filter(x => x.budget && x.amount > 0), x => x.amount)));
    const pool = r2(salary + extra - billTotal - fromBudget - reserve);
    const by = f => exp.reduce((o, e) => { const k = f(e); if (k) o[k] = r2((o[k] || 0) + e.amount); return o; }, {});
    return { ...c, exp, inc, moves, bills, salary, extra, billTotal, spent, saved, fromBudget, planned, reserve, pool, left: r2(pool - spent), cats: by(e => e.cat), subs: by(e => e.cat === 'transport' && (e.sub || 'other')), shops: by(e => e.title && !e.to && e.title.trim()) };
  }

  // A big purchase is spread from its day to the end of the month.
  const spreadEnd = (e, c) => e.to || (e.big ? addDays(c.next, -1) : e.date);

  function today(S, date) {
    const s = summary(S, cycleAt(S, date).month, date), daysLeft = days(date, s.next);
    const spentToday = sum(s.exp.filter(e => e.date === date && !e.big), e => e.amount);
    const allowance = (s.left + spentToday) / daysLeft;
    return { ...s, date, daysLeft, spentToday, allowance: r2(allowance), canSpend: r2(allowance - spentToday), tomorrow: daysLeft > 1 ? r2(s.left / (daysLeft - 1)) : null };
  }

  // Spent line against the plan line, day by day.
  function pace(S, month, date) {
    const s = summary(S, month, date), last = date < s.next ? date : addDays(s.next, -1), rows = [];
    let total = 0;
    for (let i = 0; i < s.length; i++) {
      const d = addDays(s.start, i);
      if (d <= last) s.exp.forEach(e => { const end = spreadEnd(e, s); if (e.date <= d && d <= end) total += e.amount / (days(e.date, end) + 1); });
      rows.push({ date: d, plan: r2(s.pool * (i + 1) / s.length), spent: d <= last ? r2(total) : null, big: s.exp.filter(e => e.big && e.date === d) });
    }
    const now = rows.filter(r => r.spent !== null).pop();
    return { rows, pool: s.pool, over: now ? r2(now.spent - now.plan) : 0 };
  }

  // Everyday spending of each day (big purchases apart), its 7-day average, and whether it goes up or down.
  // Days before the app was used are unknown (null), not zero. Today is not finished, so it is not compared.
  function daily(S, month, date) {
    const s = summary(S, month), pre = s.exp.find(e => e.pre), from = pre && pre.to > s.start ? pre.to : s.start, usual = s.exp.filter(e => !e.pre && !e.big), rows = [];
    for (let i = 0; i < s.length; i++) {
      const d = addDays(s.start, i), list = usual.filter(e => e.date === d);
      rows.push({ date: d, v: list.length ? sum(list, e => e.amount) : d < from || d > date ? null : 0, n: list.length, avg: null });
    }
    const full = rows.filter(r => r.v !== null && r.date < date), mean = l => r2(sum(l, r => r.v) / l.length);
    full.forEach((r, i) => { if (i > 1) r.avg = mean(full.slice(Math.max(0, i - 6), i + 1)); });
    const k = Math.min(7, Math.floor(full.length / 2)), known = rows.filter(r => r.v !== null);
    let trend = null;
    if (k >= 3) { const now = mean(full.slice(-k)), before = mean(full.slice(-2 * k, -k)), diff = r2(now - before); trend = { k, now, before, diff, dir: Math.abs(diff) < Math.max(before * .1, 1) ? 0 : Math.sign(diff) }; }
    return { rows, trend, avg: full.length ? mean(full) : null, top: known.reduce((a, r) => r.v > (a ? a.v : 0) ? r : a, null), none: full.filter(r => !r.v).length, big: sum(s.exp.filter(e => e.big), e => e.amount), any: known.some(r => r.v > 0) };
  }

  // Everyday spending continues at the same pace; big purchases do not repeat.
  function forecast(S, date) {
    const s = summary(S, cycleAt(S, date).month, date), past = days(s.start, date) + 1;
    if (past < 4) return null;
    const big = sum(s.exp.filter(e => e.big), e => e.amount);
    return r2(s.pool - big - (s.spent - big) / past * s.length);
  }

  const balance = (S, acc, before) => r2(live(S.accounts).filter(a => !acc || a.id === acc).reduce((t, a) => t + a.open + live(S.moves).filter(m => m.acc === a.id && (!before || m.date < before)).reduce((x, m) => x + m.amount, 0), 0));
  // Savings statement of one month: in, out, and whether it ends up + or -.
  function savingsOf(S, month) {
    const c = cycle(S, month), moves = live(S.moves).filter(m => m.date >= c.start && m.date < c.next);
    return { month, moves, put: sum(moves.filter(m => m.amount > 0), m => m.amount), out: sum(moves.filter(m => m.amount < 0), m => m.amount), net: sum(moves, m => m.amount), end: balance(S, '', c.next) };
  }
  // Road to a goal: month-end balances so far, then the same average monthly saving carried forward.
  function goalPath(S, goal, date) {
    const t = today(S, date), held = !goal.acc || (S.set.plan && S.set.plan.acc === goal.acc) ? t.reserve : 0;
    const past = months(S, date, 6).map(m => { const c = cycle(S, m), end = balance(S, goal.acc, c.next); return { month: m, v: end, net: r2(end - balance(S, goal.acc, c.start)) }; });
    const cur = past[past.length - 1], from = r2(cur.v + held), pace = r2((sum(past, x => x.net) + held) / past.length);
    const reached = cur.v >= goal.target, left = reached ? 0 : pace > 0 ? Math.max(0, Math.ceil((goal.target - from) / pace)) : null;
    const next = [];
    if (!reached && pace > 0) for (let i = 1; i <= Math.min(12, Math.max(1, left)); i++) next.push({ month: addMonth(cur.month, i), v: r2(from + pace * i) });
    return { past, next, now: cur.v, pace, reached, left, when: left === null ? null : addMonth(cur.month, left), missing: r2(Math.max(0, goal.target - cur.v)) };
  }
  // One type of spending over several months; 'bills' is a type too. The last month is the one being looked at.
  function typeTrend(S, type, list) {
    const rows = list.map(m => {
      const s = summary(S, m), items = type === 'bills' ? s.bills.filter(b => b.amount > 0).map(b => ({ amount: b.amount, title: b.bill.name })) : s.exp.filter(e => e.cat === type);
      return { month: m, v: sum(items, x => x.amount), items, all: r2(s.spent + s.billTotal) };
    });
    const last = rows[rows.length - 1], before = rows.slice(0, -1);
    return { rows, now: last.v, count: last.items.length, share: last.all > 0 ? Math.round(last.v / last.all * 100) : 0, usual: before.length ? r2(sum(before, r => r.v) / before.length) : null, biggest: last.items.reduce((a, x) => !a || x.amount > a.amount ? x : a, null) };
  }
  // Monthly limit of a category: past months keep the limit they had; null = none.
  const limitAt = (S, cat, month) => { const x = ((S.set.limits || {})[cat] || []).filter(y => y.from <= month).pop(); return x && x.amount > 0 ? x.amount : null; };
  const limitOf = (S, cat, month) => { const limit = limitAt(S, cat, month), spent = limit ? summary(S, month).cats[cat] || 0 : 0; return limit && { cat, limit, spent, left: r2(limit - spent), pct: Math.round(spent / limit * 100) }; };
  // Every limited category for a month, with the months before it. A running month is compared with the same day of the month before.
  function limits(S, month, date, list) {
    return Object.keys(S.set.limits || {}).filter(c => limitAt(S, c, month)).map(cat => {
      const rows = list.map(m => ({ month: m, v: summary(S, m).cats[cat] || 0, lim: limitAt(S, cat, m) })), c = cycle(S, month), running = date < c.next, i = list.indexOf(month);
      let before = null;
      if (i > 0) { const p = cycle(S, list[i - 1]), stop = running ? addDays(p.start, days(c.start, date)) : p.next; before = sum(live(S.exp).filter(e => e.cat === cat && e.date >= p.start && e.date < p.next && e.date <= stop), e => e.amount); }
      const judged = rows.filter(r => r.lim && cycle(S, r.month).next <= date);
      return { ...limitOf(S, cat, month), rows, running, before, judged: judged.length, kept: judged.filter(r => r.v <= r.lim).length };
    }).sort((a, b) => b.pct - a.pct);
  }
  function months(S, date, max) {
    const out = [], first = S.set.salaries[0].from;
    for (let m = cycleAt(S, date).month; m >= first && out.length < max; m = addMonth(m, -1)) out.unshift(m);
    return out;
  }
  function leftover(S, date) {
    const m = addMonth(cycleAt(S, date).month, -1);
    if (m < S.set.salaries[0].from || S.set.rolled[m]) return null;
    const left = summary(S, m).left;
    return left > 0 ? { month: m, left } : null;
  }

  // "1 250,50" -> 1250.5; anything else -> null. Arabic digits accepted.
  function amount(t, zero) {
    const x = String(t).replace(/[٠-٩]/g, c => c.charCodeAt(0) - 1632).replace(/[\s\u00a0\u202f]/g, '').replace(/[,٫]/, '.');
    if (!/^\d+(\.\d{1,2})?$/.test(x)) return null;
    const n = Number(x);
    return (n > 0 || zero) && n < 1e9 ? n : null;
  }

  // Go back to an older copy record by record, restamped so that a later sync keeps the undo.
  function revert(now, old, stamp) {
    const out = { v: 2, set: { ...old.set, u: stamp } };
    COLLS.forEach(k => {
      const before = new Map(old[k].map(x => [x.id, x]));
      out[k] = now[k].map(x => { const o = before.get(x.id); return !o ? { ...x, del: true, u: stamp } : o.u === x.u && !o.del === !x.del ? x : { ...o, u: stamp }; });
    });
    return out;
  }

  // Two devices: for each record the newest change wins. Both sides end up with the same result.
  const newer = (a, b) => (b.u || 0) !== (a.u || 0) ? (b.u || 0) > (a.u || 0) : JSON.stringify(b) > JSON.stringify(a);
  function merge(a, b) {
    const out = { v: 2, set: newer(a.set, b.set) ? b.set : a.set };
    COLLS.forEach(k => {
      const other = new Map(b[k].map(x => [x.id, x])), mine = new Set(a[k].map(x => x.id));
      out[k] = [...a[k].map(x => { const o = other.get(x.id); return o && newer(x, o) ? o : x; }), ...b[k].filter(x => !mine.has(x.id))];
    });
    return out;
  }
  const same = (a, b) => JSON.stringify(a.set) === JSON.stringify(b.set) && COLLS.every(k => { const o = new Map(b[k].map(x => [x.id, JSON.stringify(x)])); return a[k].length === b[k].length && a[k].every(x => o.get(x.id) === JSON.stringify(x)); });
  const lastStamp = S => COLLS.reduce((m, k) => S[k].reduce((n, x) => Math.max(n, x.u || 0), m), S.set.u || 0);

  const L = { iso, parse, days, addDays, addMonth, r2, sum, live, COLLS, empty, at, setFrom, cycle, cycleAt, billsFor, summary, today, pace, daily, forecast, balance, months, leftover, planFor, savingsOf, goalPath, typeTrend, limitAt, limitOf, limits, amount, revert, merge, same, lastStamp };
  if (typeof module !== 'undefined') module.exports = L; else root.L = L;
})(this);
