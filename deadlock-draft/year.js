'use strict';
/* Итоги года: общие и личные. Считаются из тех же матчей, что и статистика.
   Номинации «за игру» — только для тех, кто сыграл от MIN_G игр, иначе побеждал бы случайный вечер. */
const MIN_G = 10, MIN_P = 5;
const div = (a, b) => (b ? a / b : 0), r1 = x => Math.round(x * 10) / 10, pc = (w, g) => (g ? Math.round(w / g * 100) : 0);
// вечер: игра после полуночи относится к вечеру, который начался накануне (сутки меняются в 6 утра по Москве)
const evening = s => new Date((s.start - 3 * 3600) * 1000).toISOString().slice(0, 10);
const inYear = (s, y) => { const t = s.start * 1000 + 3 * 3600e3; return t >= Date.UTC(y, 0, 1) && t < Date.UTC(y + 1, 0, 1); };

function agg(list) {
  const A = {}, kv = {}, pairs = {}, cur = {};
  for (const s of list) { // от старых к новым: так считаются серии
    for (const k in s.kv) kv[k] = (kv[k] || 0) + s.kv[k];
    const H = s.players.filter(p => p.acc);
    for (const p of H) {
      const a = A[p.acc] || (A[p.acc] = { acc: p.acc, g: 0, w: 0, k: 0, d: 0, a: 0, dmg: 0, heal: 0, dur: 0, mvp: 0, n23: 0, hold: 0, streak: 0, heroes: {}, ev: new Set(), first: s.start });
      const won = p.team === s.win;
      a.g++; if (won) a.w++; a.k += p.k; a.d += p.d; a.a += p.a; a.dmg += p.dmg; a.heal += p.heal; a.dur += s.dur; a.ev.add(evening(s));
      if (p.mvp === 1) a.mvp++; if (p.mvp === 2 || p.mvp === 3) a.n23++; if (!won && p.mvp >= 1 && p.mvp <= 3) a.hold++;
      cur[p.acc] = won ? (cur[p.acc] || 0) + 1 : 0; a.streak = Math.max(a.streak, cur[p.acc]);
      const h = a.heroes[p.hero] || (a.heroes[p.hero] = { id: p.hero, g: 0, w: 0, k: 0, d: 0, a: 0 }); h.g++; if (won) h.w++; h.k += p.k; h.d += p.d; h.a += p.a;
    }
    for (let i = 0; i < H.length; i++) for (let j = i + 1; j < H.length; j++) {
      const [x, y] = H[i].acc < H[j].acc ? [H[i], H[j]] : [H[j], H[i]], q = pairs[x.acc + '|' + y.acc] || (pairs[x.acc + '|' + y.acc] = { a: x.acc, b: y.acc, tg: 0, tw: 0, vs: 0, aw: 0 });
      if (x.team === y.team) { q.tg++; if (x.team === s.win) q.tw++; } else { q.vs++; if (x.team === s.win) q.aw++; }
    }
  }
  for (const a of Object.values(A)) { a.hl = Object.values(a.heroes).sort((x, y) => y.g - x.g || y.w - x.w); a.ev = a.ev.size; }
  return { A, L: Object.values(A), kv, pairs: Object.values(pairs) };
}
// лучший по показателю; при равенстве выше тот, у кого больше игр
const best = (L, f, min) => L.filter(a => a.g >= (min || 1)).map(a => ({ a, v: f(a) })).filter(x => x.v > 0).sort((x, y) => y.v - x.v || y.a.g - x.a.g)[0];
const kda = a => (a.k + a.a) / Math.max(1, a.d);

function awards(D) {
  const { L, kv, pairs } = D, out = [];
  const put = (id, x, v, sub, extra) => { if (x) out.push({ id, acc: x.a.acc, v, sub, ...extra }); };
  let x;
  x = best(L, a => a.w / a.g, MIN_G); put('wr', x, x && pc(x.a.w, x.a.g) + '%', x && [x.a.w, x.a.g]);
  x = best(L, kda, MIN_G); put('kda', x, x && r1(x.v));
  x = best(L, a => a.streak); put('streak', x, x && x.v);
  x = best(L, a => a.g); put('games', x, x && x.v);
  x = best(L, a => a.hl.length); put('heroes', x, x && x.v);
  x = best(L, a => a.a / a.g, MIN_G); put('help', x, x && r1(x.v));
  x = best(L, a => a.dmg / a.g, MIN_G); put('dmg', x, x && Math.round(x.v));
  x = best(L, a => 100 - a.d / a.g, MIN_G); put('alive', x, x && r1(100 - x.v));
  x = best(L, a => a.n23); put('second', x, x && x.v);
  const duo = pairs.filter(p => p.tg >= 8).sort((p, q) => q.tw / q.tg - p.tw / p.tg || q.tg - p.tg)[0];
  if (duo) out.push({ id: 'duo', acc: duo.a, acc2: duo.b, v: duo.tw, sub: [duo.tw, duo.tg] });
  x = best(L, a => a.d / a.g, MIN_G); put('deaths', x, x && r1(x.v));
  x = best(L, a => 1000 - a.k / a.g, MIN_G); put('peace', x, x && r1(1000 - x.v));
  x = best(L, a => a.hl[0].g / a.g, 15); put('one', x, x && pc(x.a.hl[0].g, x.a.g) + '%', null, x && { hero: x.a.hl[0].id });
  x = best(L, a => a.hold / a.g, MIN_G); put('hold', x, x && x.a.hold, x && [x.a.hold, x.a.g - x.a.w]);
  const hunt = Object.entries(kv).sort((p, q) => q[1] - p[1])[0];
  if (hunt) { const [a, b] = hunt[0].split('>').map(Number); out.push({ id: 'hunt', acc: a, acc2: b, v: hunt[1] }); }
  const vs = pairs.filter(p => p.vs).sort((p, q) => q.tg + q.vs - p.tg - p.vs)[0];
  if (vs) out.push({ id: 'near', acc: vs.a, acc2: vs.b, v: vs.tg + vs.vs, sub: [vs.tg, vs.vs] });
  return out;
}
function moments(list) {
  const top = (f, who) => { let m = null; for (const s of list) for (const p of who ? s.players.filter(q => q.acc) : [null]) { const v = f(s, p); if (!m || v > m.v) m = { v, id: s.id, start: s.start, acc: p ? p.acc : 0, hero: p ? p.hero : 0 }; } return m; };
  const short = top(s => -s.dur); if (short) short.v = -short.v;
  return { long: top(s => s.dur), short, kills: top((s, p) => p.k, true), dmg: top((s, p) => p.dmg, true), help: top((s, p) => p.a, true) };
}
function general(all, y) {
  const list = all.filter(s => inYear(s, y)).sort((a, b) => a.start - b.start), D = agg(list);
  const ev = {}; for (const s of list) ev[evening(s)] = (ev[evening(s)] || 0) + 1;
  const hs = {}; for (const s of list) for (const p of s.players) if (p.hero) { const h = hs[p.hero] || (hs[p.hero] = { id: p.hero, g: 0, w: 0 }); h.g++; if (p.team === s.win) h.w++; }
  const HL = Object.values(hs).sort((a, b) => b.g - a.g || b.w - a.w);
  return { year: y, games: list.length, players: D.L.length, dur: list.reduce((q, s) => q + s.dur, 0), kills: D.L.reduce((q, a) => q + a.k, 0), evenings: Object.entries(ev),
    mvp: D.L.filter(a => a.mvp).sort((a, b) => b.mvp - a.mvp || a.g - b.g).slice(0, 3).map(a => ({ acc: a.acc, mvp: a.mvp, g: a.g, w: a.w, hero: a.hl[0].id })),
    awards: awards(D), heroes: HL.slice(0, 6), lucky: HL.filter(h => h.g >= 10).sort((a, b) => b.w / b.g - a.w / a.g)[0] || null, moments: moments(list) };
}
/* Личные итоги. Звание — то, в чём игрок сильнее всего по сравнению с остальными */
const SKILL = { kills: a => a.k / a.g, help: a => a.a / a.g, dmg: a => a.dmg / a.g, alive: a => -a.d / a.g, heal: a => a.heal / a.g, wins: a => a.w / a.g, mvp: a => a.mvp / a.g, games: a => a.g, heroes: a => a.hl.length, main: a => (a.hl[0].g >= 4 ? a.hl[0].g / a.g : 0) };
function personal(all, y, acc, place) {
  const list = all.filter(s => inYear(s, y)).sort((a, b) => a.start - b.start), D = agg(list), a = D.A[acc];
  if (!a) return { year: y, acc, g: 0 };
  const mine = list.filter(s => s.players.some(p => p.acc === acc)), me = s => s.players.find(p => p.acc === acc);
  const sc = s => { const p = me(s); return (p.team === s.win ? 6 : 0) + (p.mvp === 1 ? 12 : p.mvp === 2 ? 6 : p.mvp === 3 ? 3 : 0) + p.k + p.a * .6 - p.d; };
  const b = mine.slice().sort((p, q) => sc(q) - sc(p))[0], bp = me(b);
  const pool = D.L.filter(x => x.g >= MIN_P), skills = a.g < MIN_P ? [] : Object.entries(SKILL).map(([id, f]) => { const v = f(a), oth = pool.filter(x => x !== a); return { id, p: v ? Math.floor(oth.filter(x => f(x) < v).length / Math.max(1, oth.length) * 100) : 0 }; }).sort((p, q) => q.p - p.p);
  const P = D.pairs.filter(p => p.a === acc || p.b === acc).map(p => ({ acc: p.a === acc ? p.b : p.a, tg: p.tg, tw: p.tw, vs: p.vs, w: p.a === acc ? p.aw : p.vs - p.aw }));
  const mate = P.filter(p => p.tg > 1).sort((p, q) => q.tg - p.tg || q.tw - p.tw)[0], rival = P.filter(p => p.vs > 1).sort((p, q) => q.vs - p.vs)[0];
  const luck = P.filter(p => p.tg >= 4 && p.tw / p.tg > .5).sort((p, q) => q.tw / q.tg - p.tw / p.tg || q.tg - p.tg)[0];
  let vic = null, nem = null; for (const k in D.kv) { const [x, z] = k.split('>').map(Number); if (x === acc && z && (!vic || D.kv[k] > vic.v)) vic = { acc: z, v: D.kv[k] }; if (z === acc && x && (!nem || D.kv[k] > nem.v)) nem = { acc: x, v: D.kv[k] }; }
  const mx = k => Math.max(...mine.map(s => me(s)[k]));
  return { year: y, acc, g: a.g, w: a.w, k: a.k, d: a.d, a: a.a, dmg: a.dmg, dur: a.dur, ev: a.ev, evN: new Set(list.map(evening)).size, mvp: a.mvp, streak: a.streak, first: a.first, place: a.g >= MIN_P ? place : 0, of: pool.length,
    hero: a.hl[0], heroN: a.hl.length, best: { id: b.id, start: b.start, won: bp.team === b.win, k: bp.k, d: bp.d, a: bp.a, dmg: bp.dmg, hero: bp.hero, mvp: bp.mvp }, max: { k: mx('k'), a: mx('a'), dmg: mx('dmg') },
    skills: skills.slice(0, 4), mate: mate || null, luck: luck && (!mate || luck.acc !== mate.acc) ? luck : null, rival: rival || null, vic: vic && vic.v > 2 ? vic : null, nem: nem && nem.v > 2 ? nem : null,
    awards: [...D.L.filter(x => x.mvp).sort((p, q) => q.mvp - p.mvp || p.g - q.g).slice(0, 3).flatMap((x, i) => (x === a ? [{ id: 'mvp', v: i + 1 }] : [])), ...awards(D).filter(x => x.acc === acc || (x.acc2 === acc && x.id !== 'hunt')).map(x => ({ id: x.id, v: x.v, acc2: x.acc2 ? (x.acc === acc ? x.acc2 : x.acc) : 0 }))] };
}
module.exports = { general, personal };
