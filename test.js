const L = require('./logic.js'), C = require('./crypto.js'), test = require('node:test'), a = require('node:assert/strict');
const mk = (amount, day, from, o = {}) => { const s = L.empty(); s.set.salaries = [{ from, amount }]; s.set.paydays = [{ from, day }]; return Object.assign(s, o); };
let n = 0; const ex = (date, amount, o = {}) => ({ id: 'e' + n++, u: 1, date, amount, cat: 'other', title: '', ...o });

test('months follow payday', () => {
  const c = (day, d) => L.cycleAt(mk(1, day, '2026-01'), d);
  a.deepEqual([c(28, '2027-01-01').start, c(28, '2027-01-01').month], ['2026-12-28', '2027-01']);
  a.equal(c(1, '2027-01-31').month, '2027-01');
  a.equal(c(31, '2027-02-27').start, '2027-01-31');
  a.equal(c(31, '2027-02-28').start, '2027-02-28');
  a.equal(c(28, '2026-12-27').month, '2026-12');
});
test('every day belongs to exactly one month, for all paydays and after a change', () => {
  for (let day = 1; day <= 31; day++) for (const to of [1, 15, 16, 28, 31]) {
    const s = mk(1, day, '2026-01'); s.set.paydays = L.setFrom(s.set.paydays, '2027-03', { day: to });
    for (let d = '2026-11-01'; d < '2027-07-01'; d = L.addDays(d, 1)) { const c = L.cycleAt(s, d); a.ok(c.start <= d && d < c.next, `${day}>${to} ${d}`); }
  }
});
test('everyday spending against big purchase (the 400 DH shoes)', () => {
  const s = mk(2000, 21, '2027-01');
  a.equal(L.today(s, '2027-01-01').canSpend, 100);
  s.exp = [ex('2027-01-01', 400)];
  a.equal(L.today(s, '2027-01-01').canSpend, -300); a.equal(L.today(s, '2027-01-02').canSpend, 84.21);
  s.exp = [ex('2027-01-01', 400, { big: true })];
  a.equal(L.today(s, '2027-01-01').canSpend, 80); a.equal(L.today(s, '2027-01-02').canSpend, 84.21);
  a.equal(L.today(s, '2027-01-01').left, 1600);
});
test('pace line', () => {
  const s = mk(3100, 1, '2027-01', { exp: [ex('2027-01-01', 100), ex('2027-01-02', 300, { big: true }), ex('2027-01-02', 150)] });
  let p = L.pace(s, '2027-01', '2027-01-02');
  a.equal(p.rows.length, 31); a.equal(p.rows[1].plan, 200); a.equal(p.rows[1].spent, 260); a.equal(p.over, 60); a.equal(p.rows[2].spent, null);
  p = L.pace(s, '2027-01', '2027-02-15');
  a.equal(p.rows[30].spent, 550); // by the end the whole big purchase is counted
});
test('a salary change leaves past months alone', () => {
  const s = mk(5000, 1, '2026-11'); s.set.salaries = L.setFrom(s.set.salaries, '2027-01', { amount: 6000 });
  a.equal(L.summary(s, '2026-12').pool, 5000); a.equal(L.summary(s, '2027-01').pool, 6000);
});
test('bills: estimate, real amount, skip, second wifi, stop', () => {
  const s = mk(5000, 1, '2026-11', { bills: [
    { id: 'w', varies: true, since: '2026-11', amounts: [{ from: '2026-11', amount: 200 }] },
    { id: 'f', since: '2026-11', until: '2026-12', amounts: [{ from: '2026-11', amount: 300 }] },
    { id: 'x', since: '2027-01', until: '2027-01', amounts: [{ from: '2027-01', amount: 99 }] }] });
  a.equal(L.summary(s, '2026-11').billTotal, 500);
  s.billm = [{ id: 'w:2026-11', bill: 'w', month: '2026-11', amount: 260 }, { id: 'w:2026-12', bill: 'w', month: '2026-12', amount: 300 }];
  a.equal(L.summary(s, '2027-01').billTotal, 379); // average 280 + 99
  a.equal(L.summary(s, '2027-02').billTotal, 280);
  s.billm.push({ id: 'w:2027-01', bill: 'w', month: '2027-01', skip: true });
  a.equal(L.summary(s, '2027-01').billTotal, 99); a.equal(L.summary(s, '2027-02').billTotal, 280);
});
test('savings', () => {
  const s = mk(5000, 1, '2027-01', { accounts: [{ id: 'b', open: 1000 }, { id: 'c', open: 200 }], moves: [
    { id: '1', acc: 'b', amount: 500, date: '2027-01-05', budget: true }, { id: '2', acc: 'c', amount: -50, date: '2027-01-06', budget: false }] });
  a.equal(L.balance(s), 1650); a.equal(L.balance(s, 'b'), 1500); a.equal(L.summary(s, '2027-01').pool, 4500);
});
test('monthly saving comes out of the salary', () => {
  const s = mk(8100, 28, '2026-12', { accounts: [{ id: 'b', open: 0 }] }), d = '2027-01-01';
  a.equal(L.today(s, d).canSpend, 300);
  s.set.plan = { amount: 1000, acc: 'b' };
  a.equal(L.today(s, d).canSpend, 262.96); a.equal(L.balance(s), 0);
  s.moves = [{ id: '1', acc: 'b', amount: 400, date: d, budget: true }];
  a.equal(L.today(s, d).reserve, 600); a.equal(L.today(s, d).canSpend, 262.96);
  s.moves.push({ id: '2', acc: 'b', amount: 600, date: d, budget: true });
  a.equal(L.today(s, d).canSpend, 262.96); a.equal(L.balance(s), 1000); a.equal(L.today(s, d).reserve, 0);
  a.equal(L.leftover(s, d).left, 8100); // December had no saving moved: all of it is left
});
test('a different saving each month, and taking some back', () => {
  const s = mk(8100, 28, '2026-11', { accounts: [{ id: 'b', open: 2000 }] });
  a.equal(L.planFor(s, '2027-01'), null);
  s.set.plan = { amount: 0, acc: 'b', only: { '2026-12': 1000, '2027-01': 0 } };
  a.deepEqual(['2026-12', '2027-01', '2027-02'].map(m => L.planFor(s, m)), [1000, 0, null]);
  s.moves = [{ id: '1', acc: 'b', amount: 1000, date: '2026-12-01', budget: true }, { id: '2', acc: 'b', amount: -1500, date: '2026-12-20', budget: true }, { id: '3', acc: 'b', amount: 300, date: '2026-12-29', budget: true }];
  const d = L.savingsOf(s, '2026-12'), j = L.savingsOf(s, '2027-01');
  a.deepEqual([d.put, d.out, d.net, d.end], [1000, -1500, -500, 1500]); a.deepEqual([j.net, j.end], [300, 1800]);
  a.equal(L.summary(s, '2026-12').pool, 8600);
});
test('road to a goal', () => {
  const s = mk(8100, 1, '2026-11', { accounts: [{ id: 'b', open: 1000 }, { id: 'c', open: 50 }], moves: [
    { id: '1', acc: 'b', amount: 1000, date: '2026-11-05', budget: true }, { id: '2', acc: 'b', amount: -400, date: '2026-12-05', budget: true }, { id: '3', acc: 'b', amount: 600, date: '2027-01-02', budget: true }] });
  let g = L.goalPath(s, { target: 3000, acc: 'b' }, '2027-01-10');
  a.deepEqual(g.past.map(x => x.v), [2000, 1600, 2200]); a.equal(g.pace, 400); a.equal(g.left, 2); a.equal(g.when, '2027-03'); a.deepEqual(g.next.map(x => x.v), [2600, 3000]);
  a.equal(L.goalPath(s, { target: 3000, acc: '' }, '2027-01-10').now, 2250);
  a.equal(L.goalPath(s, { target: 2000, acc: 'b' }, '2027-01-10').reached, true);
  a.equal(L.goalPath(s, { target: 100, acc: 'c' }, '2027-01-10').when, null);
  s.set.plan = { amount: 0, acc: 'b', only: { '2027-01': 900 } }; // 300 more still to move this month
  g = L.goalPath(s, { target: 3000, acc: 'b' }, '2027-01-10'); a.equal(g.pace, 500); a.equal(g.left, 1);
  a.equal(L.goalPath(s, { target: 1e6, acc: 'b' }, '2027-01-10').next.length, 12);
});
test('one type over the months', () => {
  const s = mk(5000, 1, '2026-12', { exp: [ex('2026-12-05', 100, { cat: 'food' }), ex('2027-01-02', 50, { cat: 'food' }), ex('2027-01-03', 150, { cat: 'food', title: 'X' }), ex('2027-01-03', 100, { cat: 'home' })], bills: [{ id: 'g', name: 'ChatGPT', since: '2026-12', amounts: [{ from: '2026-12', amount: 200 }] }] });
  const ms = ['2026-12', '2027-01'], f = L.typeTrend(s, 'food', ms), b = L.typeTrend(s, 'bills', ms);
  a.deepEqual([f.rows.map(r => r.v), f.now, f.count, f.share, f.usual, f.biggest.title], [[100, 200], 200, 2, 40, 100, 'X']);
  a.deepEqual([b.rows.map(r => r.v), b.share, b.biggest.title], [[200, 200], 40, 'ChatGPT']);
  a.equal(L.typeTrend(s, 'food', ['2026-12']).usual, null); a.equal(L.typeTrend(s, 'health', ms).biggest, null);
});
test('leftover and forecast', () => {
  const s = mk(3100, 1, '2026-12', { exp: [ex('2026-12-05', 3000), ex('2027-01-02', 800)] });
  a.deepEqual(L.leftover(s, '2027-01-04'), { month: '2026-12', left: 100 });
  s.set.rolled['2026-12'] = true; a.equal(L.leftover(s, '2027-01-04'), null);
  a.equal(L.forecast(s, '2027-01-03'), null); a.equal(L.forecast(s, '2027-01-04'), -3100);
});
test('amounts', () => {
  a.equal(L.amount('1 250,50'), 1250.5); a.equal(L.amount('٢٥'), 25); a.equal(L.amount('0', true), 0);
  for (const x of ['', '0', '-5', 'abc', '1.234', '1e5']) a.equal(L.amount(x), null);
});
test('undo', () => {
  const old = mk(1, 1, '2027-01', { exp: [ex('2027-01-01', 5)] }), now = structuredClone(old);
  Object.assign(now.exp[0], { del: true, u: 2 }); now.exp.push(ex('2027-01-02', 9));
  const r = L.revert(now, old, 3);
  a.deepEqual(L.live(r.exp).map(e => [e.amount, e.u]), [[5, 3]]); a.equal(r.exp.length, 2);
});
test('encryption', async () => {
  const raw = C.rnd(32), box = await C.lock(raw, 'four words of mine', 'pw');
  a.deepEqual(await C.unlock(box, 'four words of mine', 'pw'), raw);
  a.equal(await C.unlock(box, 'four words of mine ', 'pw'), null);
  a.equal(await C.unlock(box, 'four words of mine', 'pin'), null);
  const k = await C.key(raw), d = await C.sealJson(k, { salary: 12345 });
  a.ok(!JSON.stringify(d).includes('12345')); a.deepEqual(await C.openJson(k, d), { salary: 12345 });
  const r = C.newRecovery(); a.match(r, /^([0-9A-Z]{4}-){7}[0-9A-Z]{4}$/); a.equal(C.tidy(r.toLowerCase().replaceAll('-', ' ')), r.replaceAll('-', ''));
});
const { parse } = require('./receipt.js');
test('receipts', () => {
  const p = (s, title, total, cat) => { const r = parse(s); a.deepEqual([r.title, r.total], [title, total], s); if (cat) a.equal(r.cat, cat); return r; };
  p('MARJANE HOLDING\nCasablanca\nLAIT 1L  7,50\nPOULET  64,90\nSOUS TOTAL 72,40\nTVA 20%  12,07\nTOTAL TTC  72,40\nESPECES 100,00\nRENDU 27,60', 'Marjane', 72.4, 'groceries');
  p('M4RJANE\nT0TAL   1 245,50 DH\nCARTE 1 245,50', 'Marjane', 1245.5);
  p('BIM STORES\nTOTAL ARTICLES 12\nTOTAL 89.95\nESPECE 200.00\nA RENDRE 110.05', 'BIM', 89.95);
  p('Bienvenue\nCAFE ATLAS\nTel 0522 11 22 33\n2 CAFE NOIR 24,00\nNET A PAYER\n24,00 DH', 'Cafe Atlas', 24);
  p('PHARMACIE IBN SINA\nDOLIPRANE 14,20\nTOTAL 14,20', 'Pharmacie Ibn Sina', 14.2, 'health');
  p('Snack Amine\nTacos 35\nTotal 45 DH', 'Snack Amine', 45);
  const r = p('EPICERIE NOUR\n12/01/2027 14:35\nHUILE 89,00\nSUCRE 13,50', 'Epicerie Nour', 89); a.equal(r.sure, false); a.deepEqual(r.others, [13.5]);
  p('CARREFOUR MARKET\nTOTAL HT 100,00\nTVA 20,00\nTOTAL TTC 120,00', 'Carrefour', 120);
  a.equal(parse('').total, null);
});
test('two readings must agree on the total', () => {
  const { merge } = require('./receipt.js'), x = (total, sure = true, title = '', others = [], cat = '') => ({ total, sure, title, others, cat });
  a.deepEqual(merge([x(89.95, true, 'Bim', []), x(89.95, true, 'BIM', [], 'groceries')]), { title: 'BIM', cat: 'groceries', total: 89.95, sure: true, others: [] });
  const m = merge([x(39.95), x(89.95), x(89.95)]); a.equal(m.total, 89.95); a.equal(m.sure, true); a.deepEqual(m.others, [39.95]);
  const d = merge([x(39.95), x(89.95), x(null, false)]); a.equal(d.sure, false); a.deepEqual(d.others, [89.95]);
  a.equal(merge([x(null, false)]).total, null);
});

const assert = a;
test('sync: newest change of each record wins, same result on both devices', () => {
  const a = L.empty(), b = L.empty();
  a.set = { ...a.set, u: 5 }; b.set = { ...b.set, u: 9, cats: [{ id: 'x' }] };
  a.exp = [{ id: '1', u: 1, amount: 10 }, { id: '2', u: 8, amount: 20, del: true }, { id: '3', u: 3, amount: 30 }];
  b.exp = [{ id: '2', u: 4, amount: 25 }, { id: '1', u: 6, amount: 11 }, { id: '4', u: 2, amount: 40 }];
  const x = L.merge(a, b), y = L.merge(b, a), by = (s, id) => s.exp.find(e => e.id === id);
  assert.ok(L.same(x, y)); assert.equal(x.exp.length, 4); assert.equal(by(x, '1').amount, 11); assert.equal(by(x, '2').del, true); assert.equal(x.set.cats.length, 1);
  assert.ok(L.same(L.merge(x, y), x)); assert.ok(!L.same(x, a)); assert.equal(L.lastStamp(x), 9);
});
test('sync: two changes at the same instant still agree', () => {
  const a = L.empty(), b = L.empty(); a.inc = [{ id: '1', u: 5, amount: 1 }]; b.inc = [{ id: '1', u: 5, amount: 2 }];
  assert.ok(L.same(L.merge(a, b), L.merge(b, a)));
});
test('sync: an undo or a restored backup wins over the synced copy', () => {
  const old = L.empty(), now = L.empty(); old.exp = [{ id: '1', u: 1, amount: 10 }]; now.exp = [{ id: '1', u: 7, amount: 99 }, { id: '2', u: 7, amount: 5 }];
  const all = L.merge(now, old), back = L.revert(all, old, L.lastStamp(all) + 1), out = L.merge(now, back);
  assert.equal(out.exp.find(e => e.id === '1').amount, 10); assert.equal(out.exp.find(e => e.id === '2').del, true);
});

test('day by day: unknown days, unfinished today, big purchases and direction', () => {
  const s = mk(9000, 1, '2027-01'); s.exp = [ex('2027-01-01', 600, { pre: true, to: '2027-01-03' }), ...[3, 4, 5, 6].map(d => ex('2027-01-0' + d, 100)), ...[7, 8, 9].map(d => ex('2027-01-0' + d, 200)), ex('2027-01-09', 5000, { big: true }), ex('2027-01-10', 999)];
  const r = L.daily(s, '2027-01', '2027-01-10');
  a.equal(r.rows.length, 31); a.equal(r.rows[0].v, null); a.equal(r.rows[2].v, 100); a.equal(r.rows[9].v, 999); a.equal(r.rows[10].v, null);
  a.deepEqual(r.trend, { k: 3, now: 200, before: 100, diff: 100, dir: 1 }); a.equal(r.big, 5000); a.equal(r.none, 0); a.equal(r.avg, 142.86); a.equal(r.rows[9].avg, null);
  a.equal(L.daily(s, '2027-01', '2027-01-06').trend, null); // too early
  const past = L.daily(s, '2027-01', '2027-02-05'); a.equal(past.none, 21); a.equal(past.trend.now, 0); a.equal(past.trend.dir, 0);
});

test('limits: kept per month, compared with the same day of last month', () => {
  const s = mk(9000, 1, '2027-01'); s.set.limits = { food: [{ from: '2027-01', amount: 300 }, { from: '2027-02', amount: 500 }], home: [{ from: '2027-01', amount: 100 }, { from: '2027-02', amount: 0 }] };
  s.exp = [ex('2027-01-05', 100, { cat: 'food' }), ex('2027-01-20', 250, { cat: 'food' }), ex('2027-02-03', 450, { cat: 'food', big: true }), ex('2027-02-04', 9, { cat: 'home' })];
  const l = L.limits(s, '2027-02', '2027-02-10', ['2027-01', '2027-02']); a.equal(l.length, 1);
  const f = l[0]; a.deepEqual([f.cat, f.limit, f.spent, f.left, f.pct, f.before, f.kept, f.judged], ['food', 500, 450, 50, 90, 100, 0, 1]); a.deepEqual(f.rows.map(r => r.lim), [300, 500]);
  a.equal(L.limits(s, '2027-02', '2027-03-02', ['2027-01', '2027-02'])[0].before, 350); // finished: whole month before
  a.equal(L.limitAt(s, 'food', '2026-12'), null); a.equal(L.limitOf(s, 'home', '2027-02'), null); a.deepEqual(L.limits(mk(1, 1, '2027-01'), '2027-01', '2027-01-02', ['2027-01']), []);
});
