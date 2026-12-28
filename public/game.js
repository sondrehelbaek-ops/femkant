// Spillregler. Brukes både av serveren og av nettsiden.
(function (root, make) { typeof module === 'object' ? module.exports = make() : root.Game = make(); })(this, function () {
  // Arket har 12 kolonner. Hver rad har 10 ruter, der én er sperret.
  const ROWS = [
    { id: 'rød', start: 2, gap: 5, pent: [3, 7] },
    { id: 'gull', start: 1, gap: 6, pent: [8] },
    { id: 'marine', start: 0, gap: 4, pent: [2, 9] }
  ];
  const COLS = 12;
  ROWS.forEach(r => { r.cells = []; for (let c = r.start; c < r.start + 10; c++) if (c !== r.gap) r.cells.push(c); });
  const BONUS = [];
  ROWS.forEach((r, i) => r.pent.forEach(c => BONUS.push({ row: i, col: c })));
  BONUS.sort((a, b) => a.col - b.col);

  const sheet = () => ({ rows: ROWS.map(() => Array(COLS).fill(0)), fails: 0 });
  function canPlace(s, r, c, v) {
    if (!ROWS[r] || !ROWS[r].cells.includes(c) || s.rows[r][c]) return false;
    for (const k of ROWS[r].cells) {
      const x = s.rows[r][k];
      if (x && (k < c ? x >= v : x <= v)) return false;
    }
    return s.rows.every(row => row[c] !== v);
  }
  function legal(s, dice, v) {
    const out = [];
    dice.forEach(r => ROWS[r].cells.forEach(c => { if (canPlace(s, r, c, v)) out.push({ r, c }); }));
    return out;
  }
  const full = (s, r) => ROWS[r].cells.every(c => s.rows[r][c]);
  const finished = s => s.fails >= 4 || ROWS.filter((_, r) => full(s, r)).length >= 2;
  function score(s) {
    const rows = ROWS.map((d, r) => full(s, r) ? s.rows[r][d.cells[8]] : d.cells.filter(c => s.rows[r][c]).length);
    const bonus = BONUS.map(b => s.rows.every(x => x[b.col]) ? s.rows[b.row][b.col] : 0);
    const minus = s.fails * -5;
    return { rows, bonus, minus, total: [...rows, ...bonus, minus].reduce((a, b) => a + b, 0) };
  }

  // Robotens vurdering: passer tallet der, og er det plass igjen på begge sider?
  function value(s, r, c, v) {
    const cs = ROWS[r].cells, i = cs.indexOf(c);
    let L = 0, R = 19, a = 0, b = 0;
    for (let k = i - 1; k >= 0; k--) { if (s.rows[r][cs[k]]) { L = s.rows[r][cs[k]]; break; } a++; }
    for (let k = i + 1; k < 9; k++) { if (s.rows[r][cs[k]]) { R = s.rows[r][cs[k]]; break; } b++; }
    const short = Math.max(0, a - (v - L - 1)) + Math.max(0, b - (R - v - 1));
    const ideal = L + (R - L) * (a + 1) / (a + b + 2);
    return 6 - 4 * short - 0.9 * Math.abs(v - ideal) + (ROWS[r].pent.includes(c) ? v * 0.15 : 0) + (i === 8 ? v * 0.25 : 0);
  }
  function best(s, dice, v, active) {
    let top = null, val = active ? -5 : 0;
    for (const m of legal(s, dice, v)) { const x = value(s, m.r, m.c, v); if (x > val) { val = x; top = m; } }
    return { move: top, val };
  }
  const SETS = [[0], [1], [2], [0, 1], [0, 2], [1, 2], [0, 1, 2]];
  function expected(s, dice) {
    let sums = { 0: 1 };
    dice.forEach(() => { const n = {}; for (const k in sums) for (let d = 1; d < 7; d++) n[+k + d] = (n[+k + d] || 0) + sums[k]; sums = n; });
    let e = 0;
    for (const k in sums) e += sums[k] * best(s, dice, +k, true).val;
    return e / 6 ** dice.length;
  }
  function pickDice(s) { return SETS.map(d => [d, expected(s, d)]).sort((a, b) => b[1] - a[1])[0][0]; }
  const wantsReroll = (s, dice, v) => best(s, dice, v, true).val < expected(s, dice);
  return { ROWS, COLS, BONUS, SETS, sheet, canPlace, legal, full, finished, score, best, pickDice, wantsReroll };
});
