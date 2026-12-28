const a = require('assert'), G = require('./public/game.js');
const s = G.sheet();
a.equal(G.ROWS.every(r => r.cells.length === 9), true);
const three = [...Array(12).keys()].filter(c => G.ROWS.every(r => r.cells.includes(c)));
a.deepEqual(three, G.BONUS.map(b => b.col)); // fem kolonner med tre felt, én femkant i hver
s.rows[0][4] = 5;
a(!G.canPlace(s, 0, 3, 5)); a(!G.canPlace(s, 0, 6, 4)); a(G.canPlace(s, 0, 6, 9)); a(!G.canPlace(s, 1, 4, 5)); a(!G.canPlace(s, 0, 5, 9));
G.ROWS[1].cells.forEach((c, i) => s.rows[1][c] = i + 8); s.rows[0][7] = 12; s.rows[2][7] = 9; s.fails = 2;
a.deepEqual([G.score(s).rows, G.score(s).total], [[2, 16, 1], 2 + 16 + 1 + 12 - 10]);
s.fails = 4; a(G.finished(s));
// Eksemplene fra regelheftet
const fill = o => { const x = G.sheet(); o.forEach((row, r) => Object.entries(row).forEach(([c, v]) => { a(G.canPlace(x, r, +c, v)); x.rows[r][c] = v; })); return x; };
const sarah = fill([{ 3: 5, 7: 10, 8: 13, 10: 17 }, { 1: 2, 2: 3, 3: 7, 4: 8, 5: 10, 7: 11, 8: 12, 9: 15, 10: 16 }, { 0: 2, 1: 4, 3: 6, 5: 7, 7: 9, 8: 11 }]);
sarah.fails = 2;
a.deepEqual(G.score(sarah), { rows: [4, 16, 6], bonus: [0, 5, 10, 12, 0], minus: -10, total: 43 });
const tim = fill([{ 2: 3, 7: 10, 8: 12, 11: 16 }, { 2: 2, 4: 7, 8: 15 }, { 1: 3, 2: 6, 5: 7, 7: 9, 8: 11 }]);
const can = (r, c) => [...Array(18).keys()].map(i => i + 1).filter(v => G.canPlace(tim, r, c, v));
a.deepEqual(can(1, 1), [1]); a.deepEqual(can(2, 3), []);
console.log('Alle regeltester OK');
