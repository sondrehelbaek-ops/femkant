const http = require('http'), fs = require('fs'), path = require('path'), { randomInt, randomBytes } = require('crypto');
const G = require('./public/game.js'), X = require('./strong.js');
const PORT = process.env.PORT || 3000, DELAY = +(process.env.BOT_DELAY || 1300), AWAY = +(process.env.AWAY_MS || 45000);
const AUTO = +(process.env.AUTO_MS || 2200), VOTE = 20000, PAUSE = +(process.env.PAUSE_MS || 600000), COOL = +(process.env.VOTE_COOLDOWN_MS || 60000);
const MAX_P = 6, rooms = new Map(), ABC = 'ABCDEFGHJKLMNPRSTUVWXYZ';
class Oops extends Error {}
const need = (ok, msg) => { if (!ok) throw new Oops(msg); };

function newRoom() {
  need(rooms.size < 2000, 'Serveren er full akkurat nå. Prøv igjen senere.');
  let code; do code = Array.from({ length: 4 }, () => ABC[randomInt(ABC.length)]).join(''); while (rooms.has(code));
  const room = { code, phase: 'lobby', players: [], turn: 0, dice: [], roll: null, rerolled: false, last: null, step: 0, seq: 0, limit: 30, left: 0, paused: false, vote: null, touched: Date.now(), conns: new Set() };
  rooms.set(code, room); return room;
}
function addPlayer(room, name, kind) {
  need(room.phase === 'lobby', 'Spillet har allerede startet.');
  need(room.players.length < MAX_P, 'Rommet er fullt (6 spillere).');
  name = String(name || '').replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e]/g, '').trim().slice(0, 18);
  need(name, 'Skriv inn et navn.');
  let n = name, i = 2; while (room.players.some(p => p.name.toLowerCase() === n.toLowerCase())) n = name + ' ' + i++;
  const p = { id: randomBytes(4).toString('hex'), token: randomBytes(16).toString('hex'), name: n, kind, voter: kind === 'human' && !/^claude\b/i.test(name), sheet: G.sheet(), pick: null, seen: Date.now() };
  room.players.push(p); return p;
}
const online = (room, p) => p.kind !== 'human' || [...room.conns].some(c => c.pid === p.id);
const sum = room => room.roll.reduce((a, b) => a + b, 0);
const playing = room => ['choose', 'rolled', 'place'].includes(room.phase);
// Claude og roboter stemmer ikke. Frakoblede spillere teller ikke med.
const voters = room => room.players.filter(p => p.voter && online(room, p));
function phase(room, name) { room.phase = name; room.left = room.limit ? room.limit * 1000 : Infinity; room.age = 0; room.seq++; } // limit 0 = ingen tidsbegrensning
const host = room => room.players.find(p => p.kind === 'human');

function view(room, me) {
  return { code: room.code, phase: room.phase, turn: room.players[room.turn]?.id, dice: room.dice, roll: room.roll, rerolled: room.rerolled,
    last: room.last && { value: room.last.value, by: room.last.by, pick: room.last.picks[me?.id] },
    limit: room.limit, left: room.limit ? Math.max(0, room.left) : null, paused: room.paused, canVote: !!me?.voter && room.limit > 0,
    vote: room.vote && { type: room.vote.type, by: room.vote.by, yes: voters(room).filter(p => room.vote.yes.has(p.id)).length, need: Math.floor(voters(room).length / 2) + 1, voted: room.vote.yes.has(me?.id) || room.vote.no.has(me?.id) },
    step: room.step, host: host(room)?.id, me: me?.id, winners: room.winners,
    myPick: me?.pick || null,
    // Andres ark og poeng sendes ikke ut før spillet er ferdig
    players: room.players.map(p => ({ id: p.id, name: p.name, kind: p.kind, voter: p.voter, done: !!p.pick, online: online(room, p),
      ...(p === me || room.phase === 'over' ? { sheet: p.sheet, score: G.score(p.sheet) } : {}) })) };
}
function push(room) {
  room.step++; room.touched = Date.now();
  for (const c of room.conns) c.res.write(`data: ${JSON.stringify(view(room, room.players.find(p => p.id === c.pid)))}\n\n`);
  room.timer ||= setTimeout(() => { room.timer = null; robots(room); }, DELAY).unref();
}
function start(room) {
  room.players.forEach(p => { p.sheet = G.sheet(); p.pick = null; });
  Object.assign(room, { paused: false, vote: null, turn: randomInt(room.players.length), dice: [], roll: null, rerolled: false, last: null, winners: null, count: 0 });
  phase(room, 'choose');
}
function roll(room, dice) {
  if (room.phase === 'choose') {
    dice = [...new Set(Array.isArray(dice) ? dice : [])].filter(d => [0, 1, 2].includes(d)).sort();
    need(dice.length, 'Velg minst én terning.');
    room.dice = dice; room.rerolled = false;
  } else { need(room.phase === 'rolled' && !room.rerolled, 'Du kan bare kaste om én gang.'); room.rerolled = true; }
  room.roll = room.dice.map(() => randomInt(1, 7));
  phase(room, room.rerolled ? 'place' : 'rolled');
}
function pick(room, p, m) {
  need(room.phase === 'place', 'Det er ikke tid for å skrive nå.');
  if (m) { m = { r: +m.r, c: +m.c }; need(room.dice.includes(m.r) && G.canPlace(p.sheet, m.r, m.c, sum(room)), 'Tallet kan ikke stå der.'); }
  p.pick = m || { pass: true };
  if (!room.players.every(q => q.pick)) return;
  const active = room.players[room.turn], v = sum(room);
  room.last = { value: v, by: active.id, picks: Object.fromEntries(room.players.map(q => [q.id, q.pick])) };
  room.players.forEach(q => {
    if (!q.pick.pass) q.sheet.rows[q.pick.r][q.pick.c] = v; else if (q === active) q.sheet.fails++;
    q.pick = null;
  });
  room.roll = null; room.dice = []; room.rerolled = false; room.count++;
  if (room.players.some(q => G.finished(q.sheet))) {
    const t = room.players.map(q => G.score(q.sheet).total), hi = Math.max(...t);
    phase(room, 'over'); room.vote = null; room.winners = room.players.filter((_, i) => t[i] === hi).map(q => q.id);
  } else { phase(room, 'choose'); room.turn = (room.turn + 1) % room.players.length; }
}

// Avstemning om pause (eller om å fortsette)
function countVote(room) {
  const v = room.vote, all = voters(room); if (!v) return;
  const need = Math.floor(all.length / 2) + 1, yes = all.filter(p => v.yes.has(p.id)).length, no = all.filter(p => v.no.has(p.id)).length;
  if (all.length && yes >= need) { room.vote = null; room.paused = v.type === 'pause'; room.pauseLeft = PAUSE; if (!room.paused) room.left = Math.max(room.left, 5000); room.seq++; }
  else if (all.length - no < need) room.vote = null;
}
// Tiden er ute: spillet går videre uten den som ikke trykket
function expire(room) {
  if (room.phase === 'choose') roll(room, [0, 1, 2]);
  else if (room.phase === 'rolled') { // kast om bare hvis tallet ellers ville gitt et sikkert bomkast
    G.legal(room.players[room.turn].sheet, room.dice, sum(room)).length ? phase(room, 'place') : roll(room);
  }
  else for (const p of room.players.filter(q => !q.pick)) pick(room, p, null);
}
// De som ikke har plass til tallet, står over av seg selv etter et lite øyeblikk
const stuck = (room, p) => !G.legal(p.sheet, room.dice, sum(room)).length;
function autoPass(room) {
  if (room.phase !== 'place' || room.age < AUTO) return false;
  const out = room.players.filter(p => !p.pick && stuck(room, p));
  for (const p of out) pick(room, p, null);
  return out.length > 0;
}
let tick = Date.now();
setInterval(() => {
  const now = Date.now(), dt = now - tick; tick = now;
  for (const room of rooms.values()) {
    if (!playing(room) || !room.conns.size) continue;
    let changed = false;
    if (!room.paused) room.age += dt;
    if (room.vote && (room.vote.left -= dt) <= 0) { room.vote = null; changed = true; }
    if (room.paused) { if ((room.pauseLeft -= dt) <= 0) { room.paused = false; room.vote = null; room.left = Math.max(room.left, 5000); changed = true; } }
    else if ((room.left -= dt) <= 0) { expire(room); changed = true; }
    else if (autoPass(room)) changed = true;
    if (changed) push(room);
  }
}, 200).unref();

// Roboter og spillere som har vært borte en stund
const auto = (room, p) => p.kind !== 'human' || (!online(room, p) && Date.now() - p.seen > AWAY);
function robots(room) {
  if (room.paused || !playing(room)) return;
  const active = room.players[room.turn];
  const p = room.phase === 'place' ? room.players.find(q => !q.pick && auto(room, q)) : auto(room, active) ? active : null;
  // Ikke bruk strøm på et rom ingen ser på
  if (!p || ![...room.conns].length) return;
  const s = p.sheet, v = room.roll && sum(room), hard = p.kind === 'hard', info = [room.count, room.players.length];
  try {
    if (room.phase === 'choose') roll(room, hard ? X.pickDice(s, ...info) : G.pickDice(s));
    else if (room.phase === 'rolled') (hard ? X.wantsReroll(s, room.dice, v, ...info) : G.wantsReroll(s, room.dice, v)) ? roll(room) : phase(room, 'place');
    else pick(room, p, (hard ? X.best(s, room.dice, v, p === active, ...info) : G.best(s, room.dice, v, p === active)).move);
  } catch (e) { console.error(e); }
  push(room);
}

const acts = {
  addBot(room, me, b) { need(me === host(room), 'Bare den som laget rommet kan gjøre det.'); addPlayer(room, b.hard ? 'Vanskelig robot' : 'Lett robot', b.hard ? 'hard' : 'easy'); },
  remove(room, me, b) { need(me === host(room) && b.id !== me.id && room.phase === 'lobby', 'Det går ikke nå.'); room.players = room.players.filter(p => p.id !== b.id); },
  leave(room, me) { need(room.phase === 'lobby', 'Det går ikke nå.'); room.players = room.players.filter(p => p !== me); },
  start(room, me) { need(me === host(room), 'Bare den som laget rommet kan starte.'); need(['lobby', 'over'].includes(room.phase), 'Spillet er i gang.'); need(room.players.length > 1, 'Dere må være minst to.'); start(room); },
  lobby(room, me) { need(me === host(room) && room.phase === 'over', 'Det går ikke nå.'); phase(room, 'lobby'); },
  limit(room, me, b) { need(me === host(room) && room.phase === 'lobby' && [0, 15, 30, 60, 120].includes(b.s), 'Det går ikke nå.'); room.limit = b.s; },
  roll(room, me, b) { need(me === room.players[room.turn], 'Det er ikke din tur.'); roll(room, b.dice); },
  keep(room, me) { need(me === room.players[room.turn] && room.phase === 'rolled', 'Det går ikke nå.'); phase(room, 'place'); },
  pick(room, me, b) { pick(room, me, b.move); },
  undo(room, me) { need(room.phase === 'place' && me.pick && !stuck(room, me), 'For sent å angre.'); me.pick = null; },
ask(room, me) {
    need(me.voter, 'Claude er ikke med på avstemninger.'); need(playing(room) && !room.vote, 'Det går ikke nå.');
    need(room.limit, 'Spillet har ingen tidsbegrensning, så dere trenger ikke pause.');
    need(room.paused || Date.now() - (me.asked || 0) > COOL, 'Du har nettopp spurt om pause. Vent litt.');
    if (!room.paused) me.asked = Date.now();
    room.vote = { type: room.paused ? 'resume' : 'pause', by: me.id, yes: new Set([me.id]), no: new Set(), left: VOTE }; countVote(room);
  },
  vote(room, me, b) {
    need(me.voter, 'Claude er ikke med på avstemninger.'); need(room.vote, 'Avstemningen er over.');
    room.vote.yes.delete(me.id); room.vote.no.delete(me.id); room.vote[b.yes ? 'yes' : 'no'].add(me.id); countVote(room);
  }
};

const hits = new Map(); setInterval(() => hits.clear(), 10000).unref();
const FILES = { '/': ['index.html', 'text/html'], '/game.js': ['game.js', 'text/javascript'], '/qr.js': ['qr.js', 'text/javascript'] };
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const json = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  try {
    if (req.method === 'GET' && FILES[url.pathname]) {
      const [f, t] = FILES[url.pathname];
      res.writeHead(200, { 'content-type': t + '; charset=utf-8', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' });
      return fs.createReadStream(path.join(__dirname, 'public', f)).pipe(res);
    }
    if (url.pathname === '/health') return json(200, { ok: true });
    if (req.method === 'GET' && url.pathname === '/events') {
      const room = rooms.get(url.searchParams.get('room')), me = room?.players.find(p => p.token === url.searchParams.get('token'));
      if (!me) return json(404, { error: 'Fant ikke plassen din.' });
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' });
      const c = { res, pid: me.id }; room.conns.add(c); me.seen = Date.now(); push(room);
      const beat = setInterval(() => res.write(': hei\n\n'), 15000);
      return req.on('close', () => { clearInterval(beat); room.conns.delete(c); me.seen = Date.now(); push(room); setTimeout(() => robots(room), AWAY + 500).unref(); });
    }
    if (req.method === 'POST' && url.pathname === '/api') {
      const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',')[0];
      hits.set(ip, (hits.get(ip) || 0) + 1); need(hits.get(ip) < 150, 'Litt for raskt. Vent noen sekunder.');
      let body = ''; for await (const ch of req) { body += ch; need(body.length < 4000, 'For mye data.'); }
      let b; try { b = JSON.parse(body); } catch { b = null; }
      need(b && typeof b === 'object', 'Ugyldig forespørsel.');
      if (b.do === 'create' || b.do === 'join') {
        const room = b.do === 'create' ? newRoom() : rooms.get(String(b.room || '').trim().toUpperCase());
        need(room, 'Fant ikke rommet. Sjekk koden.');
        let p; try { p = addPlayer(room, b.name, 'human'); } catch (e) { if (b.do === 'create') rooms.delete(room.code); throw e; }
        push(room); return json(200, { room: room.code, token: p.token });
      }
      const room = rooms.get(b.room), me = room?.players.find(p => p.token === b.token);
      need(me, 'Du er ikke med i dette rommet lenger.');
      need(Object.hasOwn(acts, b.do), 'Ukjent valg.');
      need(!room.paused || ['ask', 'vote'].includes(b.do), 'Spillet er på pause.');
      acts[b.do](room, me, b); push(room); return json(200, { ok: true });
    }
    json(404, { error: 'Finnes ikke' });
  } catch (e) {
    if (!(e instanceof Oops)) console.error(e);
    if (!res.headersSent) json(e instanceof Oops ? 400 : 500, { error: e instanceof Oops ? e.message : 'Noe gikk galt på serveren.' });
  }
});
setInterval(() => { for (const [k, r] of rooms) if (!r.conns.size && Date.now() - r.touched > 2 * 3600e3) rooms.delete(k); }, 60000).unref();
server.listen(PORT, () => console.log('Femkant kjører på port ' + PORT));
