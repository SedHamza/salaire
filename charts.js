// SVG charts. Each one: draw(width) -> markup. Every value is also in a table below the chart.
(function () {
  const esc = t => String(t).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const H = 220, T = 18, B = 26, LFT = 46, R = 14;
  function ticks(lo, hi) {
    const raw = (hi - lo) / 4 || 1, p = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= raw);
    const out = []; for (let v = Math.floor(lo / step) * step; ; v += step) { out.push(Math.round(v * 100) / 100 || 0); if (v >= hi) return out; }
  }
  const short = v => Math.abs(v) >= 10000 ? (v / 1000).toLocaleString('en', { maximumFractionDigits: 1 }) + 'K' : v.toLocaleString('en');
  function frame(w, lo, hi) {
    const tk = ticks(Math.min(0, lo), Math.max(hi, 1)), a = tk[0], b = tk[tk.length - 1], y = v => T + (b - v) / (b - a) * (H - T - B);
    return { y, x0: LFT, x1: w - R, grid: tk.map(v => `<line class="${v === 0 ? 'axis' : 'grid'}" x1="${LFT}" x2="${w - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${LFT - 6}" y="${y(v) + 4}" text-anchor="end">${short(v)}</text>`).join('') };
  }
  const svg = (w, label, body) => `<svg class="chart" width="${w}" height="${H}" viewBox="0 0 ${w} ${H}" role="group" aria-label="${esc(label)}">${body}</svg>`;
  const hit = (x, w, tip) => `<g class="hit" tabindex="0" role="img" aria-label="${esc(tip.replace(/\n/g, ', '))}" data-tip="${esc(tip)}"><rect x="${x - w / 2}" y="${T}" width="${w}" height="${H - T - B}" fill="transparent"/><line class="cross" x1="${x}" x2="${x}" y1="${T}" y2="${H - B}"/></g>`;
  const path = pts => 'M' + pts.map(p => p.map(n => n.toFixed(1)).join(' ')).join('L');

  function pace(w, d) {
    const n = d.rows.length, done = d.rows.filter(r => r.spent !== null), f = frame(w, d.pool, Math.max(d.pool, ...done.map(r => r.spent)));
    const x = i => f.x0 + (f.x1 - f.x0) * (i + 1) / n, step = (f.x1 - f.x0) / n, pts = done.map((r, i) => [x(i), f.y(r.spent)]);
    const last = pts[pts.length - 1];
    const marks = [0, Math.floor(n / 2), n - 1].map(i => `<text x="${x(i)}" y="${H - 8}" text-anchor="${i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}">${esc(d.day(d.rows[i].date))}</text>`).join('');
    return svg(w, d.label, f.grid + marks
      + (last ? `<path class="wash" d="${path([[f.x0, f.y(0)], ...pts, [last[0], f.y(0)]])}Z"/>` : '')
      + `<path class="ref" d="${path([[f.x0, f.y(0)], [f.x1, f.y(d.pool)]])}"/><text x="${f.x1}" y="${Math.max(11, f.y(d.pool) - 7)}" text-anchor="end">${esc(d.plan + ' ' + d.money(d.pool))}</text>`
      + (last ? `<path class="s1" d="${path([[f.x0, f.y(0)], ...pts])}"/><circle class="dot1" cx="${last[0]}" cy="${last[1]}" r="5"/>` : '')
      + done.map((r, i) => r.big.length ? `<circle class="dot2" cx="${pts[i][0]}" cy="${pts[i][1]}" r="6"/>` : '').join('')
      + d.rows.map((r, i) => hit(x(i), step, d.tip(r))).join(''));
  }
  // One bar a day, with the 7-day average as a line.
  function daily(w, d) {
    const n = d.rows.length, f = frame(w, 0, Math.max(...d.rows.map(r => r.v || 0))), band = (f.x1 - f.x0) / n, bw = Math.min(18, Math.max(3, band - 2)), x = i => f.x0 + band * (i + .5), y0 = f.y(0);
    const bar = (c, v) => { const y = f.y(v), r = Math.min(3, bw / 2, y0 - y), a = c - bw / 2; return `<path class="f1" d="M${a} ${y0}V${y + r}Q${a} ${y} ${a + r} ${y}H${a + bw - r}Q${a + bw} ${y} ${a + bw} ${y + r}V${y0}Z"/>`; };
    const line = d.rows.map((r, i) => r.avg === null ? null : [x(i), f.y(r.avg)]).filter(Boolean);
    return svg(w, d.label, f.grid + d.rows.map((r, i) => r.v ? bar(x(i), r.v) : '').join('') + (line.length > 1 ? `<path class="avg" d="${path(line)}"/>` : '')
      + [0, Math.floor(n / 2), n - 1].map(i => `<text x="${x(i)}" y="${H - 8}" text-anchor="${i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}">${esc(d.day(d.rows[i].date))}</text>`).join('') + d.rows.map((r, i) => hit(x(i), band, d.tip(r))).join(''));
  }
  function columns(w, d) {
    const all = d.rows.flatMap(r => d.single ? [r.a] : [r.a, r.b]), f = frame(w, Math.min(...all), Math.max(...all, ...d.rows.map(r => r.lim || 0))), band = (f.x1 - f.x0) / d.rows.length, bw = Math.min(24, band / 3);
    const bar = (x, v, c) => { if (!v) return ''; const y0 = f.y(0), y1 = f.y(v), s = v > 0 ? 1 : -1, r = Math.min(4, Math.abs(y1 - y0)); return `<path class="${c}" d="M${x} ${y0}V${y1 + s * r}Q${x} ${y1} ${x + r} ${y1}H${x + bw - r}Q${x + bw} ${y1} ${x + bw} ${y1 + s * r}V${y0}Z"/>`; };
    return svg(w, d.label, f.grid + d.rows.map((r, i) => { const c = f.x0 + band * (i + .5); const [ca, cb] = d.colors || ['f1', 'f3']; return (d.single ? bar(c - bw / 2, r.a, r.lim && r.a > r.lim ? 'fo' : ca) : bar(c - bw - 1, r.a, ca) + bar(c + 1, r.b, cb)) + (r.lim ? `<line class="lim" x1="${c - band / 2}" x2="${c + band / 2}" y1="${f.y(r.lim)}" y2="${f.y(r.lim)}"/>` : '') + `<text x="${c}" y="${H - 8}" text-anchor="middle">${esc(r.name)}</text>` + hit(c, band, r.tip); }).join(''));
  }
  function growth(w, d) {
    const v = d.rows.map(r => r.v), f = frame(w, Math.min(...v), Math.max(...v, d.goal || 0)), band = (f.x1 - f.x0) / d.rows.length, x = i => f.x0 + band * (i + .5), pts = v.map((a, i) => [x(i), f.y(a)]), last = pts[pts.length - 1];
    return svg(w, d.label, f.grid + (d.goal ? `<line class="ref" x1="${f.x0}" x2="${f.x1}" y1="${f.y(d.goal)}" y2="${f.y(d.goal)}"/><text x="${f.x0 + 4}" y="${f.y(d.goal) - 6}">${esc(d.goalName)}</text>` : '')
      + `<path class="s3" d="${path(pts)}"/><circle class="dot3" cx="${last[0]}" cy="${last[1]}" r="5"/>`
      + d.rows.map((r, i) => (d.rows.length < 7 || (d.rows.length - 1 - i) % 2 === 0 ? `<text x="${x(i)}" y="${H - 8}" text-anchor="middle">${esc(r.name)}</text>` : '') + hit(x(i), band, r.tip)).join(''));
  }
  // d.past solid, d.next dashed from the last known point, d.goal as a reference line.
  function road(w, d) {
    const all = [...d.past, ...d.next], v = all.map(r => r.v), f = frame(w, Math.min(...v), Math.max(...v, d.goal)), band = (f.x1 - f.x0) / all.length, x = i => f.x0 + band * (i + .5);
    const pts = v.map((a, i) => [x(i), f.y(a)]), n = d.past.length, last = pts[n - 1], every = Math.ceil(all.length / Math.max(2, Math.floor((f.x1 - f.x0) / 42)));
    return svg(w, d.label, f.grid + `<line class="ref" x1="${f.x0}" x2="${f.x1}" y1="${f.y(d.goal)}" y2="${f.y(d.goal)}"/><text x="${f.x0 + 4}" y="${Math.max(11, f.y(d.goal) - 6)}">${esc(d.goalName)}</text>`
      + (d.next.length ? `<path class="s3 soon" d="${path(pts.slice(n - 1))}"/>` : '') + `<path class="s3" d="${path(pts.slice(0, n))}"/><circle class="dot3" cx="${last[0]}" cy="${last[1]}" r="5"/>`
      + all.map((r, i) => (i % every === 0 ? `<text x="${x(i)}" y="${H - 8}" text-anchor="middle">${esc(r.name)}</text>` : '') + hit(x(i), band, r.tip)).join(''));
  }
  window.Charts = { pace, daily, columns, growth, road };
})();
