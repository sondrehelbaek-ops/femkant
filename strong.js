// De trente robotene: én for hvert antall spillere (bots/2.bin til bots/6.bin).
// Hver er lært med rundt én million spill mot seg selv, og går for å vinne, ikke for flest poeng.
// De ser bare sitt eget ark, hvor mange kast som er gått og antall spillere.
const fs = require('fs'), path = require('path'), G = require('./public/game.js');
const ST = 6, CNT = 3 * ST * 45 * 19 * 20, LAST = CNT + 3 * 10 * ST, COL = LAST + 3 * 19 * 10, FAIL = COL + 5 * 19 * 3 * ST, TURN = FAIL + 5 * 5 * ST;
const END = TURN + 5 * 60 * 28, BOTS = {};
for (let k = 2; k <= 6; k++) {
  const raw = fs.readFileSync(path.join(__dirname, 'bots', k + '.bin')), w = BOTS[k] = new Float32Array((raw.length - 4) / 2), scale = raw.readFloatLE(0);
  if (w.length !== END + 1200) throw new Error('bots/' + k + '.bin passer ikke til koden');
  for (let i = 0; i < w.length; i++) w[i] = raw.readInt16LE(4 + i * 2) * scale;
}
const SL = []; let n = 0; for (let a = 0; a < 9; a++) { SL[a] = []; for (let l = 1; a + l <= 9; l++) SL[a][l] = n++; }
const P = [null, {}, {}, {}];
for (let a = 1; a < 7; a++) { P[1][a] = 1 / 6; for (let b = 1; b < 7; b++) { P[2][a + b] = (P[2][a + b] || 0) + 1 / 36; for (let c = 1; c < 7; c++) P[3][a + b + c] = (P[3][a + b + c] || 0) + 1 / 216; } }

function V(s, t, np) { // hvor lovende et ark er
  const W = BOTS[np];
  if (G.finished(s)) { // spillet slutter nå: poeng pluss sjansen for at det holder til seier
    const sc = G.score(s).total, b = Math.min(59, Math.max(0, Math.trunc((sc + 20) / 3)));
    return sc + W[END + Math.min(19, Math.trunc(t / 3)) * 60 + b];
  }
  const st = Math.min(5, t >> 3), p = Math.min(np, 5) - 2; let x = 0, filled = 0;
  G.ROWS.forEach((d, r) => {
    const v = d.cells.map(c => s.rows[r][c]); let L = 0, c = 0, i = 0;
    while (i < 9) {
      if (v[i]) { L = v[i]; c++; i++; continue; }
      const a = i; while (i < 9 && !v[i]) i++;
      x += W[(((r * ST + st) * 45 + SL[a][i - a]) * 19 + L) * 20 + (i < 9 ? v[i] : 19)];
    }
    x += W[CNT + (r * 10 + c) * ST + st] + W[LAST + (r * 19 + v[8]) * 10 + c]; filled += c;
  });
  G.BONUS.forEach((b, k) => { const o = s.rows.filter((y, r) => r !== b.row && y[b.col]).length; x += W[COL + ((k * 19 + s.rows[b.row][b.col]) * 3 + o) * ST + st]; });
  return x + W[FAIL + (p * 5 + s.fails) * ST + st] + W[TURN + (p * 60 + Math.min(59, t)) * 28 + filled];
}
const passV = (s, t, np, active) => V(active ? { rows: s.rows, fails: s.fails + 1 } : s, t, np);
function best(s, dice, v, active, t, np) {
  let val = passV(s, t, np, active), move = null;
  for (const m of G.legal(s, dice, v)) { s.rows[m.r][m.c] = v; const x = V(s, t, np); s.rows[m.r][m.c] = 0; if (x > val) { val = x; move = m; } }
  return { move, val };
}
function table(s, dice, t, np) { const q = {}; let e = 0; for (const v in P[dice.length]) { q[v] = best(s, dice, +v, true, t, np).val; e += P[dice.length][v] * q[v]; } return { q, e }; }
function pickDice(s, t, np) {
  let top = -1e9, out;
  for (const d of G.SETS) { const { q, e } = table(s, d, t, np); let x = 0; for (const v in q) x += P[d.length][v] * Math.max(q[v], e); if (x > top) { top = x; out = d; } }
  return out;
}
const wantsReroll = (s, dice, v, t, np) => { const { q, e } = table(s, dice, t, np); return q[v] < e; };
module.exports = { best, pickDice, wantsReroll, V };
