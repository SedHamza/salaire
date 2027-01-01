// From the raw text of a receipt: the shop's name and the total. Pure functions, tested in test.js.
(function (root) {
  const SHOPS = [['Marjane', 'groceries'], ['Carrefour', 'groceries'], ['Label Vie', 'groceries'], ['Atacadao', 'groceries'], ['Aswak Assalam', 'groceries'], ['Acima', 'groceries'], ['Kazyon', 'groceries'], ['BIM', 'groceries'],
    ['McDonald', 'food', "McDonald's"], ['Burger King', 'food'], ['Pizza Hut', 'food'], ['Starbucks', 'food'], ['KFC', 'food'], ['Decathlon', 'clothes'], ['LC Waikiki', 'clothes'], ['Defacto', 'clothes'], ['Zara', 'clothes'],
    ['Electroplanet', 'home'], ['Ikea', 'home'], ['Afriquia', 'transport'], ['Winxo', 'transport'], ['TotalEnergies', 'transport'], ['ONCF', 'transport'], ['CTM', 'transport'], ['Pharmacie', 'health', null]];
  const plain = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  const word = s => plain(s).replace(/0/g, 'O').replace(/[1|!]/g, 'I').replace(/4/g, 'A').replace(/5/g, 'S').replace(/8/g, 'B').replace(/[^A-Z]+/g, ' ').trim();
  const r2 = n => Math.round(n * 100) / 100;

  function near(a, b, max) { // edit distance <= max
    if (Math.abs(a.length - b.length) > max) return false;
    let p = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { const q = [i]; for (let j = 1; j <= b.length; j++) q[j] = Math.min(p[j] + 1, q[j - 1] + 1, p[j - 1] + (a[i - 1] !== b[j - 1])); p = q; }
    return p[b.length] <= max;
  }
  const has = (line, key) => { // key somewhere in the line, one wrong letter allowed per 5
    const w = line.split(' '), n = key.split(' ').length, max = Math.floor(key.length / 5);
    return w.some((_, i) => near(w.slice(i, i + n).join(' '), key, max));
  };

  function amounts(line, loose) {
    const s = line.replace(/(?<=[\d.,])[oO]|[oO](?=[\d.,]*\d)/g, '0').replace(/(?<=\d)[lI|](?=[\d.,])/g, '1'), out = [];
    for (const m of s.matchAll(/(?<![\d.,\/:-])(\d{1,3}(?:[ .]\d{3})+|\d{1,6})\s?[.,]\s?(\d{2})(?![\d\/:%]|[.,]\d)(?!\s?%)/g)) out.push(Number(m[1].replace(/[ .]/g, '') + '.' + m[2]));
    if (!out.length && loose) { const m = s.match(/(?<![\d.,\/:-])(\d{1,5})\s*(?:DHS?|MAD)?\s*$/i); if (m) out.push(Number(m[1])); }
    return out.filter(n => n > 0 && n < 1e6).map(r2);
  }

  const BAD = ['SOUS TOTAL', 'TVA', 'HT', 'REMISE', 'REDUCTION', 'RENDU', 'RENDRE', 'MONNAIE', 'ESPECES', 'ESPECE', 'RECU', 'POINTS', 'ARTICLES', 'ARTICLE', 'CREDIT', 'ICE', 'AVOIR', 'ECONOMIE', 'QTE'];
  const GOOD = [['NET A PAYER', 9], ['TOTAL A PAYER', 9], ['TOTAL TTC', 9], ['A PAYER', 8], ['MONTANT TTC', 8], ['TOTAL', 7], ['NET TTC', 7], ['MONTANT', 5], ['TTC', 4], ['CARTE', 3], ['CB', 3]];
  function findTotal(lines) {
    const found = [], all = [];
    lines.forEach((l, i) => {
      const w = word(l), best = GOOD.find(([k]) => has(w, k)), bad = BAD.some(k => has(w, k)), strong = best && best[1] >= 8;
      const own = amounts(l, best && !bad); if (!bad) all.push(...own);
      if (!best || (bad && !strong)) return;
      let v = own; if (!v.length && lines[i + 1] && !BAD.some(k => has(word(lines[i + 1]), k))) v = amounts(lines[i + 1], true);
      if (v.length) found.push({ n: v[v.length - 1], s: best[1] - (bad ? 1 : 0) });
    });
    found.sort((a, b) => b.s - a.s || b.n - a.n);
    const others = [...new Set([...found.map(f => f.n), ...all.sort((a, b) => b - a)])];
    return { total: others.length ? others[0] : null, sure: !!found.length, others: others.slice(1, 4) };
  }

  const tidy = s => { s = s.replace(/[^\p{L}\p{N}&' .-]/gu, ' ').replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}.]+$/gu, ''); return (s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, c => c.toUpperCase()) : s).slice(0, 40); };
  const NOISE = /^(TICKET|CAISSE|FACTURE|BIENVENUE|BON|MERCI|TEL|FAX|DATE|ICE|RC|IF|PATENTE|ADRESSE|RUE|AVENUE|AV|BD|BOULEVARD|RECU|CLIENT|SERVEUR|TABLE|NUMERO|CODE|DUPLICATA|COMMANDE|CASABLANCA|RABAT|MAROC|WWW)\b/;
  function findShop(lines) {
    for (const [name, cat, show] of SHOPS) for (const l of lines) {
      const w = word(l), key = word(name);
      if (key.length < 5 ? w.split(' ').includes(key) : has(w, key)) return { title: show === null ? tidy(l) : show || name, cat };
    }
    for (const l of lines.slice(0, 8)) { const w = word(l); if (w.replace(/ /g, '').length >= 3 && w.split(' ').some(x => x.length >= 3) && !NOISE.test(w) && (l.match(/\d/g) || []).length <= 3) return { title: tidy(l), cat: '' }; }
    return { title: '', cat: '' };
  }
  function parse(text) {
    const lines = text.split(/\n+/).map(l => l.trim()).filter(l => l.length > 1);
    return { ...findShop(lines), ...findTotal(lines) };
  }
  // Several readings of one photo: the total that two of them share wins; otherwise the best guess, marked unsure.
  const count = (reads, n) => reads.filter(x => x.sure && x.total === n).length;
  const agree = reads => reads.some(x => x.total !== null && count(reads, x.total) > 1);
  function merge(reads) {
    const rank = reads.filter(x => x.total !== null).sort((a, b) => count(reads, b.total) - count(reads, a.total) || b.sure - a.sure), best = rank[0];
    const name = reads.find(x => x.cat) || reads.filter(x => x.title).sort((a, b) => b.title.length - a.title.length)[0] || { title: '', cat: '' };
    const total = best ? best.total : null, others = [...new Set([...rank.map(x => x.total), ...rank.flatMap(x => x.others)])].filter(n => n !== total).slice(0, 3);
    return { title: name.title, cat: name.cat, total, sure: agree(reads), others };
  }
  const R = { parse, agree, merge };
  if (typeof module !== 'undefined') module.exports = R; else root.Receipt = R;
})(this);
