'use strict';
/*
 * Deadlock Draft — сервер без внешних зависимостей (Node.js 18+).
 * Вход через Steam (OpenID 2.0), гостевой вход с ником, комнаты драфта
 * с проверкой ходов и таймером на сервере, обновления в реальном времени (SSE),
 * статистика игроков из открытого Deadlock API (на нём же построен StatLocker).
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const PUBLIC_DIR = path.join(__dirname, 'public');
const DAPI = (process.env.DEADLOCK_API_URL || 'https://api.deadlock-api.com').replace(/\/$/, '');
const STATLOCKER = process.env.STATLOCKER_PROFILE_URL || 'https://statlocker.gg/profile/{id}';
const STEAM_OP = 'https://steamcommunity.com/openid/login';
const STEAM64_BASE = 76561197960265728n;

fs.mkdirSync(DATA_DIR, { recursive: true });
const SECRET = process.env.SESSION_SECRET || (() => {
  const f = path.join(DATA_DIR, '.secret');
  try { return fs.readFileSync(f, 'utf8').trim(); } catch (e) { /* создадим */ }
  const s = crypto.randomBytes(32).toString('hex');
  try { fs.writeFileSync(f, s, { mode: 0o600 }); } catch (e) { /* только в памяти */ }
  return s;
})();

/* ---------- Герои ---------- */
const BUILTIN = [['Abrams','tank'],['Mo & Krill','tank'],['Rat King','tank'],['Victor','tank'],['Warden','tank'],
['Dynamo','sup'],['Ivy','sup'],['Kelvin','sup'],['McGinnis','sup'],['Nurse Harrow','sup'],['Paige','sup'],['Rem','sup'],['Viscous','sup'],
['Haze','gun'],['Holliday','gun'],['Mirage','gun'],['Venator','gun'],['Vindicta','gun'],['Violet','gun'],['Vyper','gun'],['Wraith','gun'],
['Celeste','spi'],['Graves','spi'],['Grey Talon','spi'],['Lady Geist','spi'],['Mina','spi'],['Seven','spi'],
['Apollo','ass'],['Calico','ass'],['Drifter','ass'],['Pocket','ass'],['Shiv','ass'],['Silver','ass'],['Yamato','ass'],
['Bebop','ini'],['Billy','ini'],['Deadman Danny','ini'],['Infernus','ini'],['Lash','ini'],
['Baba','dis'],['The Doorman','dis'],['Paradox','dis'],['Sinclair','dis'],['Solomon','dis']];
const hkey = n => String(n).toLowerCase().replace(/^the\s+/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
let roster = BUILTIN.map(([n, r]) => ({ id: hkey(n), name: n, role: r, img: null, heroId: null }));
let rosterIds = new Set(roster.map(h => h.id));
let rosterSource = 'builtin';

const httpsUrl = u => (typeof u === 'string' && /^https:\/\/[^\s"'<>]+$/.test(u) ? u : '');
// Файл для игры (аддон): ссылка https и куда его положить. null — файла нет, false — ссылка не подходит
function fileOf(f) {
  const t = clean(f && f.url, 400);
  if (!t) return null;
  try { const x = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : 'https://' + t); return x.protocol === 'https:' && !x.username && !x.password && x.hostname.includes('.') && httpsUrl(x.href) ? { url: x.href.slice(0, 600), how: clean(f.how, 160) } : false; } catch (e) { return false; }
}
const FILE_BAD = 'Ссылка на файл должна начинаться с https://';
// то, что остаётся за игроком, когда он записывается повторно или подтверждает готовность
const ROLE_IDS = ['carry', 'sup', 'tank', 'ini'];
const rolesOf = v => (Array.isArray(v) ? ROLE_IDS.filter(r => v.includes(r)) : []);
const keep = (p, b) => ({ ...(p && p.roles ? { roles: p.roles } : !p && b && rolesOf(b.roles).length ? { roles: rolesOf(b.roles) } : {}), ...(p && p.note ? { note: p.note } : {}), ...(p && p.file ? { file: true } : {}) });
const num = v => (Number.isFinite(Number(v)) ? Number(v) : 0);
const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, n);

function pickImage(images) {
  if (!images || typeof images !== 'object') return '';
  for (const k of ['icon_hero_card', 'icon_hero_card_webp', 'icon_image_small', 'icon_image_small_webp', 'selection_image', 'minimap_image']) {
    if (httpsUrl(images[k])) return images[k];
  }
  for (const v of Object.values(images)) if (httpsUrl(v) && /\.(png|webp|jpg)(\?|$)/i.test(v)) return v;
  return '';
}

// Мета героев из Deadlock API за 3 недели (средний ранг от Oracle): винрейт, матчапы и синергии в процентных пунктах
let metaC = null, metaBusy = null;
async function heroMeta() {
  if (metaC && metaC.t > Date.now()) return metaC.v;
  if (metaBusy) return metaBusy;
  metaBusy = (async () => {
    try {
      const since = Math.floor(Date.now() / 1000 / 86400) * 86400 - 21 * 86400;
      const q = '?min_unix_timestamp=' + since + '&min_average_badge=80';
      const [hs, cs, ss] = await Promise.all(['hero-stats', 'hero-counter-stats', 'hero-synergy-stats'].map(n => dapi('/v1/analytics/' + n + q, 6 * 3600e3)));
      const wr = {}, ctr = {}, syn = {};
      for (const x of Array.isArray(hs) ? hs : []) { const m = num(x.matches); if (x.hero_id && m >= 200) wr[x.hero_id] = { wr: Math.round((num(x.wins) / m) * 1000) / 10, m }; }
      for (const x of Array.isArray(cs) ? cs : []) {
        const m = num(x.matches_played), a = x.hero_id, e = x.enemy_hero_id;
        if (!wr[a] || !wr[e] || m < 150) continue;
        (ctr[a] = ctr[a] || {})[e] = Math.round(((num(x.wins) / m) * 100 - wr[a].wr) * 10) / 10;
      }
      for (const x of Array.isArray(ss) ? ss : []) {
        const m = num(x.matches_played), a = x.hero_id1, b = x.hero_id2;
        if (!wr[a] || !wr[b] || m < 150) continue;
        const d = Math.round(((num(x.wins) / m) * 100 - (wr[a].wr + wr[b].wr) / 2) * 10) / 10;
        (syn[a] = syn[a] || {})[b] = d; (syn[b] = syn[b] || {})[a] = d;
      }
      const v = { ok: Object.keys(wr).length > 0, days: 21, wr, ctr, syn };
      metaC = { v, t: Date.now() + (v.ok ? 6 * 3600e3 : 10 * 60e3) };
      return v;
    } catch (e) {
      console.warn('[meta]', e.message);
      metaC = { v: { ok: false }, t: Date.now() + 10 * 60e3 };
      return metaC.v;
    } finally { metaBusy = null; }
  })();
  return metaBusy;
}
// Прокси картинок героев и аватаров Steam: нужен, чтобы собрать картинку для Discord на canvas без CORS-ошибок
const IMG_HOSTS = ['deadlock-api.com', 'steamstatic.com', 'steamcommunity.com', 'akamaihd.net'];
const imgCache = new Map();
async function proxyImg(req, res, url) {
  let U; try { U = new URL(String(url || '')); } catch (e) { return send(res, 400, { error: 'bad url' }); }
  if (U.protocol !== 'https:' || !IMG_HOSTS.some(h => U.hostname === h || U.hostname.endsWith('.' + h))) return send(res, 400, { error: 'host not allowed' });
  let hit = imgCache.get(U.href);
  if (!hit) {
    try {
      const r = await fetch(U.href, { signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'deadlock-draft/1.0' } });
      const ct = r.headers.get('content-type') || '';
      if (!r.ok || !/^image\//.test(ct)) return send(res, 502, { error: 'upstream' });
      const buf = Buffer.from(await r.arrayBuffer());
      if (buf.length > 3e6) return send(res, 502, { error: 'too big' });
      hit = { ct, buf };
      imgCache.set(U.href, hit);
      if (imgCache.size > 300) imgCache.delete(imgCache.keys().next().value);
    } catch (e) { return send(res, 502, { error: 'upstream' }); }
  }
  res.writeHead(200, { 'Content-Type': hit.ct, 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' });
  res.end(hit.buf);
}

async function refreshRoster() {
  try {
    const list = await dapi('/v1/assets/heroes', 6 * 3600e3);
    if (!Array.isArray(list) || !list.length) return;
    const next = roster.map(h => ({ ...h }));
    const byKey = new Map(next.map(h => [h.id, h]));
    for (const a of list) {
      if (!a || typeof a.name !== 'string') continue;
      if (a.disabled === true || a.player_selectable === false) continue;
      const k = hkey(a.name);
      if (!k) continue;
      let h = byKey.get(k);
      if (!h && a.in_development === true) continue;
      if (!h) { h = { id: k, name: clean(a.name, 40), role: 'new', img: null, heroId: null }; next.push(h); byKey.set(k, h); }
      h.heroId = num(a.id) || null;
      h.img = pickImage(a.images) || null;
    }
    roster = next;
    rosterIds = new Set(roster.map(h => h.id));
    rosterSource = 'deadlock-api';
  } catch (e) {
    console.warn('[roster] не удалось обновить из Deadlock API:', e.message);
  }
}

/* ---------- Deadlock API ---------- */
const cache = new Map();
async function dapi(p, ttl = 600e3) {
  const hit = cache.get(p);
  if (hit && hit.t > Date.now()) return hit.v;
  const headers = { Accept: 'application/json', 'User-Agent': 'deadlock-draft/1.0' };
  if (process.env.DEADLOCK_API_KEY) headers['X-API-KEY'] = process.env.DEADLOCK_API_KEY;
  const r = await fetch(DAPI + p, { headers, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error('Deadlock API ' + r.status + ' ' + p);
  const v = await r.json();
  cache.set(p, { v, t: Date.now() + ttl });
  if (cache.size > 3000) cache.delete(cache.keys().next().value);
  return v;
}

const RANK_NAMES = ['Obscurus', 'Initiate', 'Seeker', 'Acolyte', 'Sentinel', 'Mystic', 'Ritualist', 'Emissary', 'Oracle', 'Phantom', 'Ascendant', 'Eternus'];
async function rankAssets() {
  try { const v = await dapi('/v1/assets/ranks', 24 * 3600e3); return Array.isArray(v) ? v : []; } catch (e) { return []; }
}
async function parseRank(v) {
  const o = Array.isArray(v) ? v[0] : v;
  if (!o || typeof o !== 'object') return null;
  let tier = null, sub = null;
  const badge = [o.badge, o.ranked_badge, o.ranked_display_badge, o.rank_badge].find(x => x != null && Number.isFinite(Number(x)) && Number(x) > 0);
  if (badge != null) { tier = Math.floor(Number(badge) / 10); sub = Number(badge) % 10; }
  else if (o.subrank != null || o.tier != null) { tier = num(o.rank ?? o.tier); sub = num(o.subrank ?? o.sub_rank); }
  else if (Number(o.rank) > 11) { tier = Math.floor(Number(o.rank) / 10); sub = Number(o.rank) % 10; }
  if (!tier || tier < 1 || tier > 11) return null;
  sub = Math.min(Math.max(sub || 1, 1), 6);
  const assets = await rankAssets();
  const a = assets.find(x => num(x.tier) === tier);
  const img = a && a.images ? httpsUrl(a.images['small_subrank' + sub]) || httpsUrl(a.images['large_subrank' + sub]) || httpsUrl(a.images.small) || httpsUrl(a.images.large) : '';
  return { tier, sub, name: (a && typeof a.name === 'string' ? clean(a.name, 30) : RANK_NAMES[tier]) + ' ' + sub, img };
}

// Ранги как на StatLocker: настоящий ранг Valve каждого аккаунта
// Пул героев как «Топ героев» на StatLocker: рейтинговые игры текущего сезона
const SEASON_START = Number(process.env.SEASON_START) || Date.UTC(2026, 10, 1) / 1000;
// Настоящий ранг для Immortal Draft (на экране у всех остаётся общий): число tier*10+sub, 0 — нет ранга
async function realRankScore(acc) {
  if (!acc) return 0;
  try {
    const v = await Promise.race([dapi('/v1/players/' + acc + '/rank', 900e3), new Promise((_, rj) => setTimeout(() => rj(new Error('timeout')), 6000))]);
    const o = Array.isArray(v) ? v[0] : v;
    if (!o || typeof o !== 'object') return 0;
    const badge = [o.badge, o.ranked_badge, o.ranked_display_badge, o.rank_badge].find(x => x != null && Number.isFinite(Number(x)) && Number(x) > 0);
    if (badge != null) return Number(badge);
    if (o.tier != null || o.subrank != null) return num(o.rank ?? o.tier) * 10 + num(o.subrank ?? o.sub_rank);
    return Number(o.rank) > 11 ? Number(o.rank) : 0;
  } catch (e) { return 0; }
}
// Immortal Draft: капитанами становятся два готовых игрока с самым высоким настоящим рангом
async function immCaptains(R) {
  const d = R.d;
  const rs = reserveSet(d);
  const cand = Object.values(d.pool || {}).filter(p => p.ready && !rs.has(p.uid));
  if (cand.length < 3) return 'Нужно хотя бы 3 готовых игрока';
  const sc = await Promise.all(cand.map(p => realRankScore(p.acc)));
  if (d.status !== 'gather') return 'Выбор игроков уже идёт';
  const order = cand.map((p, i) => ({ p, s: sc[i], r: Math.random() })).sort((a, b) => b.s - a.s || a.r - b.r);
  d.cap.A = { uid: order[0].p.uid, nick: order[0].p.nick, avatar: order[0].p.avatar, acc: order[0].p.acc || null };
  d.cap.B = { uid: order[1].p.uid, nick: order[1].p.nick, avatar: order[1].p.avatar, acc: order[1].p.acc || null };
  d.immAt = Date.now();
  return null;
}
/* Ровные команды: сайт сам делит готовых игроков пополам.
   Сила игрока — ранг в ступенях (шесть на каждый ранг) и поправка за игры в кастомках: победы и места в тройке лучших.
   Перебираем все деления, берём самые близкие по силе (и по ролям), среди почти одинаковых выбираем случайно */
const rankSteps = badge => (badge ? Math.floor(badge / 10) * 6 + badge % 10 : 0);
function customBonus(x) { return x && x.g >= 3 ? ((x.w + 5) / (x.g + 10) - 0.5) * 24 + ((x.top3 + 3) / (x.g + 10) - 0.3) * 12 : 0; }
function evenSplit(P, S, fix, prev) {
  const n = P.length, k = n / 2, tot = S.reduce((a, b) => a + b, 0), out = [];
  const iA = P.findIndex(p => p.uid === fix.A), iB = P.findIndex(p => p.uid === fix.B);
  const rc = ROLE_IDS.map(r => P.map(p => ((p.roles || []).includes(r) ? 1 : 0))), rt = rc.map(r => r.reduce((a, b) => a + b, 0));
  const pk = prev && prev.slice().sort().join();
  for (let m = 0; m < 1 << n; m++) {
    let c = 0, a = 0; for (let i = 0; i < n; i++) if (m >> i & 1) { c++; a += S[i]; }
    if (c !== k || (iA >= 0 && !(m >> iA & 1)) || (iB >= 0 && (m >> iB & 1))) continue;
    const A = P.filter((_, i) => m >> i & 1).map(p => p.uid), B = P.filter((_, i) => !(m >> i & 1)).map(p => p.uid);
    if (pk && (A.slice().sort().join() === pk || B.slice().sort().join() === pk)) continue;
    const roles = rc.reduce((q, r, j) => { let x = 0; for (let i = 0; i < n; i++) if (m >> i & 1) x += r[i]; return q + Math.abs(2 * x - rt[j]); }, 0);
    out.push({ A, B, a, cost: Math.abs(2 * a - tot) + roles });
  }
  if (!out.length) return null;
  const min = Math.min(...out.map(x => x.cost)), best = out.filter(x => x.cost <= min + 1.5);
  return best[crypto.randomInt(best.length)];
}
async function evenTeams(R) {
  const d = R.d, again = d.status === 'wait';
  if (!pdOn(d)) return 'В этой комнате нет выбора игроков';
  if (d.imm) return 'В Immortal Draft игроков выбирают капитаны';
  if (d.status === 'reg') return 'Сначала откройте лобби: игроки должны подтвердить готовность';
  if (d.status !== 'gather' && !(again && d.even)) return 'Команды уже собраны';
  const rs = reserveSet(d);
  let P = again ? ['A', 'B'].flatMap(t => teamUids(d, t)).map(x => d.pool[x]).filter(Boolean) : Object.values(d.pool).filter(p => p.ready && !rs.has(p.uid)).sort((a, b) => (a.at || 0) - (b.at || 0));
  P = P.slice(0, 2 * d.pd.size);
  if (P.length < 4) return 'Нужно хотя бы 4 готовых игрока';
  if (P.length % 2) return 'Нужно чётное число готовых игроков, сейчас ' + P.length;
  const key = P.map(p => p.uid).join(), st0 = d.status;
  const sc = (await Promise.all(P.map(p => realRankScore(p.acc)))).map(rankSteps), kn = sc.filter(Boolean), avg = kn.length ? kn.reduce((a, b) => a + b, 0) / kn.length : 30;
  if (d.status !== st0 || P.some(p => !d.pool[p.uid]) || (!again && P.some(p => !p.ready))) return 'Состав изменился, нажмите ещё раз';
  const agg = playerAgg(ourMatches()), S = P.map((p, i) => Math.max(1, (sc[i] || avg) + customBonus(agg[mainAcc(p.acc)])));
  const fix = again ? d.even.fix : { A: d.cap.A ? d.cap.A.uid : '', B: d.cap.B ? d.cap.B.uid : '' }, has = id => key.split(',').includes(id);
  const F = { A: has(fix.A) ? fix.A : '', B: has(fix.B) ? fix.B : '' };
  const r = evenSplit(P, S, F, again ? teamUids(d, 'A') : null);
  if (!r) return 'Других вариантов деления нет';
  const s = id => S[P.findIndex(p => p.uid === id)];
  d.pd.picks = [];
  for (const t of ['A', 'B']) {
    const L = r[t].slice().sort((x, y) => s(y) - s(x)), c = d.pool[F[t] || L.find(x => !x.startsWith('bot:')) || L[0]];
    d.cap[t] = { uid: c.uid, nick: c.nick, avatar: c.avatar, acc: c.acc || null };
    for (const x of L) if (x !== c.uid) d.pd.picks.push({ t, uid: x });
  }
  const pa = Math.round(r.a / S.reduce((a, b) => a + b, 0) * 1000) / 10;
  d.even = { fix: F, a: pa }; d.status = 'wait'; d.turnAt = 0; d.paused = null; d.lobby.slots = {}; makePairs(d);
  return null;
}
async function playerInfo(acc) {
  const out = { accountId: acc, name: '', avatar: '', rank: null, heroes: {}, matches: 0, wins: 0, statlocker: STATLOCKER.replace('{id}', String(acc)), ok: false };
  const [steam, rank, hs] = await Promise.allSettled([
    dapi('/v1/players/steam?account_ids=' + acc, 3600e3),
    dapi('/v1/players/' + acc + '/rank', 900e3),
    dapi('/v1/players/hero-stats?account_ids=' + acc, 900e3),
  ]);
  const season = await dapi('/v1/players/hero-stats?account_ids=' + acc + '&match_mode=Ranked&min_unix_timestamp=' + SEASON_START, 900e3).catch(() => null);
  if (steam.status === 'fulfilled') {
    const p = Array.isArray(steam.value) ? steam.value[0] : steam.value;
    if (p) { out.name = clean(p.personaname, 40); out.avatar = httpsUrl(p.avatarmedium) || httpsUrl(p.avatar) || httpsUrl(p.avatarfull); }
  }
  if (rank.status === 'fulfilled') out.rank = await parseRank(rank.value);
  if (hs.status === 'fulfilled' && Array.isArray(hs.value)) {
    for (const e of hs.value) {
      const hid = num(e && e.hero_id);
      if (!hid) continue;
      const m = num(e.matches_played ?? e.matches ?? e.games);
      const w = num(e.wins);
      out.heroes[hid] = { m, w, k: num(e.kills), d: num(e.deaths), a: num(e.assists) };
      out.matches += m; out.wins += w;
    }
  }
  // Пул: три самых частых героя в рейтинге за сезон, если их меньше — добираем из всех игр
  const pool = [];
  if (Array.isArray(season)) for (const e of season.slice().sort((a, b) => num(b.matches_played) - num(a.matches_played))) { const id = num(e.hero_id), m = num(e.matches_played); if (id && m && pool.length < 3) pool.push({ id, m, w: num(e.wins), s: 1 }); }
  for (const [id, x] of Object.entries(out.heroes).sort((a, b) => b[1].m - a[1].m)) { if (pool.length >= 3) break; if (!pool.some(p => p.id === Number(id))) pool.push({ id: Number(id), m: x.m, w: x.w, s: 0 }); }
  out.pool = pool;
  out.ok = [steam, rank, hs].some(x => x.status === 'fulfilled');
  return out;
}

async function steamProfile(steamId, acc) {
  if (process.env.STEAM_API_KEY) {
    try {
      const u = 'https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=' + encodeURIComponent(process.env.STEAM_API_KEY) + '&steamids=' + steamId;
      const r = await fetch(u, { signal: AbortSignal.timeout(8000) });
      const j = await r.json();
      const p = j && j.response && j.response.players && j.response.players[0];
      if (p) return { name: clean(p.personaname, 40), avatar: httpsUrl(p.avatarmedium) || httpsUrl(p.avatarfull) };
    } catch (e) { /* дальше */ }
  }
  try {
    const v = await dapi('/v1/players/steam?account_ids=' + acc, 3600e3);
    const p = Array.isArray(v) ? v[0] : v;
    if (p) return { name: clean(p.personaname, 40), avatar: httpsUrl(p.avatarmedium) || httpsUrl(p.avatar) };
  } catch (e) { /* без профиля */ }
  return { name: '', avatar: '' };
}

/* ---------- Сессии ---------- */
function parseCookies(req) {
  const o = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) { try { o[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); } catch (e) { /* пропуск */ } }
  }
  return o;
}
const sign = v => crypto.createHmac('sha256', SECRET).update(v).digest('base64url');
function isHttps(req) {
  return (String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https') || !!req.socket.encrypted || String(process.env.BASE_URL || '').startsWith('https://');
}
function baseUrl(req) {
  if (process.env.BASE_URL) return process.env.BASE_URL.replace(/\/$/, '');
  return (isHttps(req) ? 'https' : 'http') + '://' + req.headers.host;
}
function readSession(req) {
  const c = parseCookies(req).dlk_s;
  if (!c) return null;
  const [v, s] = c.split('.');
  if (!v || !s) return null;
  const exp = sign(v);
  if (s.length !== exp.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(exp))) return null;
  try { const o = JSON.parse(Buffer.from(v, 'base64url').toString()); return o && o.exp > Date.now() && o.uid ? o : null; } catch (e) { return null; }
}
function writeSession(req, res, o) {
  o.exp = Date.now() + 30 * 864e5;
  const v = Buffer.from(JSON.stringify(o)).toString('base64url');
  res.setHeader('Set-Cookie', `dlk_s=${v}.${sign(v)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 86400}${isHttps(req) ? '; Secure' : ''}`);
}
function getUser(req, res) {
  let s = readSession(req);
  if (!s) { s = { uid: 'g:' + crypto.randomBytes(9).toString('base64url'), nick: '', avatar: '', acc: null }; writeSession(req, res, s); }
  if (s.acc && nickOf(s.acc)) s = { ...s, steamNick: s.nick, nick: nickOf(s.acc) };
  return s;
}
const publicUser = u => ({ uid: u.uid, nick: u.nick || '', avatar: u.avatar || '', acc: u.acc || null, steam: !!u.acc, admin: isAdmin(u), mod: !isAdmin(u) && isMod(u), banned: isBanned(u) });

/* ---------- Steam OpenID ---------- */
const nonces = new Map();
function steamLogin(req, res) {
  const b = baseUrl(req);
  const p = new URLSearchParams({
    'openid.ns': 'http://specs.openid.net/auth/2.0',
    'openid.mode': 'checkid_setup',
    'openid.return_to': b + '/auth/steam/return',
    'openid.realm': b,
    'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
    'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select',
  });
  res.writeHead(302, { Location: STEAM_OP + '?' + p.toString() });
  res.end();
}
async function verifySteam(q, expectedReturn, fetchImpl = fetch) {
  if (q.get('openid.mode') !== 'id_res') return null;
  if (q.get('openid.op_endpoint') !== STEAM_OP) return null;
  const rt = q.get('openid.return_to') || '';
  if (rt.split('?')[0] !== expectedReturn) return null;
  const m = /^https?:\/\/steamcommunity\.com\/openid\/id\/(7656119\d{10})\/?$/.exec(q.get('openid.claimed_id') || '');
  if (!m || q.get('openid.identity') !== q.get('openid.claimed_id')) return null;
  const nonce = q.get('openid.response_nonce') || '';
  if (!nonce || nonces.has(nonce)) return null;
  const p = new URLSearchParams();
  for (const [k, v] of q) if (k.startsWith('openid.')) p.set(k, v);
  p.set('openid.mode', 'check_authentication');
  try {
    const r = await fetchImpl(STEAM_OP, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: p.toString(), signal: AbortSignal.timeout(8000) });
    const t = await r.text();
    if (!/(^|\n)is_valid\s*:\s*true/.test(t)) return null;
  } catch (e) { return null; }
  nonces.set(nonce, Date.now());
  return m[1];
}
async function steamReturn(req, res, url) {
  const sid = await verifySteam(url.searchParams, baseUrl(req) + '/auth/steam/return');
  if (!sid) { res.writeHead(302, { Location: '/?login=fail' }); res.end(); return; }
  const acc = Number(BigInt(sid) - STEAM64_BASE);
  noteAcc(acc);
  const prof = await steamProfile(sid, acc);
  writeSession(req, res, { uid: 's:' + sid, sid, acc, nick: prof.name || 'Steam ' + acc, avatar: prof.avatar || '' });
  const back = parseCookies(req).dlk_back;
  const to = /^\/r\/[A-Z0-9]{4,6}$/.test(back || '') ? back : '/';
  res.setHeader('Set-Cookie', [res.getHeader('Set-Cookie'), 'dlk_back=; Path=/; Max-Age=0'].flat());
  res.writeHead(302, { Location: to + '?login=ok' });
  res.end();
}

/* ---------- Комнаты ---------- */
const ALPH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const REG = ['eu', 'ru', 'na', 'sa', 'as', 'oc'];
const TIMERS = [0, 20, 30, 45, 60, 90];
// Запас времени на весь драфт (секунды на команду): тратится, когда время хода вышло; когда кончился и он, сайт ходит сам
const RESERVES = [0, 60, 120, 180, 300];
function turnTeam(d) {
  if (d.status === 'draft') { const c = eseq(d)[d.acts.length]; return c ? c[1] : null; }
  if (d.status === 'pdraft') return pseq(d)[d.pd.picks.length] || null;
  return null;
}
const bankOf = (d, t) => (d.bank && t && d.bank[t] > 0 ? d.bank[t] : 0);
// Списать с запаса команды время, на которое она превысила обычный ход
function spend(d) {
  if (!d.timer || !d.turnAt || !d.bank) return;
  const t = turnTeam(d); if (!t) return;
  const over = Date.now() - d.turnAt - d.timer * 1000;
  if (over > 0) d.bank[t] = Math.max(0, bankOf(d, t) - over);
}
const rooms = new Map(); // code -> { d, clients:Set, tm }
const card = u => ({ uid: u.uid, nick: clean(u.nick, 24) || 'Игрок', avatar: httpsUrl(u.avatar), acc: u.acc || null });
const eseq = d => (d.flip ? d.seq.map(x => x[0] + (x[1] === 'A' ? 'B' : 'A')) : d.seq);
/* выбор игроков: первым берёт игрока тот, кто вторым начинает драфт героев */
const pdOn = d => !!(d.pd && d.pd.on);
function pseq(d) {
  const f = eseq(d)[0], F = f && f[1] === 'A' ? 'B' : 'A', O = F === 'A' ? 'B' : 'A', out = [];
  for (let i = 0; i < 2 * (d.pd.size - 1); i++) out.push(d.pd.order === 'alt' ? (i % 2 ? O : F) : (i % 4 === 0 || i % 4 === 3 ? F : O));
  return out;
}
const teamUids = (d, t) => [d.cap[t] && d.cap[t].uid, ...(d.pd ? d.pd.picks : []).filter(p => p.t === t).map(p => p.uid)].filter(Boolean);
const teamOf = (d, uid) => ['A', 'B'].find(t => teamUids(d, t).includes(uid)) || null;
// Предварительная запись: основа (первые mainSize записавшихся вместе с капитанами) и резерв
function reserveSet(d) {
  const out = new Set();
  if (!d.pd || !d.pd.on || !d.mainSize) return out;
  const fixed = new Set(['A', 'B'].map(t => d.cap[t] && d.cap[t].uid).filter(Boolean));
  for (const pk of d.pd.picks) fixed.add(pk.uid);
  const rest = Object.values(d.pool || {}).filter(p => !fixed.has(p.uid)).sort((a, b) => (a.at || 0) - (b.at || 0));
  rest.slice(Math.max(0, d.mainSize - fixed.size)).forEach(p => out.add(p.uid));
  return out;
}
const availPlayers = d => { const rs = reserveSet(d); return Object.values(d.pool || {}).filter(p => p.ready && !teamOf(d, p.uid) && !rs.has(p.uid)); };
// Пары игры: в каждой команде случайно выбираются два игрока, которые играют этот матч в паре
function makePairs(d) {
  const pick2 = t => { const a = teamUids(d, t).slice(); for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, 2); };
  const A = pick2('A'), B = pick2('B');
  d.pairs = A.length === 2 || B.length === 2 ? { A: A.length === 2 ? A : [], B: B.length === 2 ? B : [], at: Date.now(), n: ((d.pairs && d.pairs.n) || 0) + 1 } : null;
}
function pdMaybeEnd(d) {
  if (d.status === 'pdraft' && (d.pd.picks.length >= pseq(d).length || !availPlayers(d).length)) { d.status = 'wait'; d.turnAt = 0; makePairs(d); }
}

function newCode() {
  for (let k = 0; k < 50; k++) {
    let c = '';
    for (let i = 0; i < (k > 30 ? 5 : 4); i++) c += ALPH[crypto.randomInt(ALPH.length)];
    if (!rooms.has(c)) return c;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}
function makeRoom(o) {
  const code = newCode();
  const d = {
    code, createdAt: Date.now(), updatedAt: Date.now(), host: o.host.uid, hostNick: clean(o.host.nick, 24),
    seq: o.seq, timer: o.timer, names: o.names, cap: o.cap || { A: null, B: null }, status: o.pd ? (o.reg || o.startAt ? 'reg' : 'gather') : 'wait', flip: !!o.flip,
    acts: [], turnAt: 0, lobby: { code: '', region: 'eu', note: '', slots: {}, ready: { A: false, B: false } }, next: '',
    pool: o.pool || {}, pd: { on: !!o.pd, order: o.order === 'snake' ? 'snake' : 'alt', size: 6, picks: [] }, imm: !!(o.pd && o.imm),
    reserve: RESERVES.includes(Number(o.reserve)) ? Number(o.reserve) : 0, bank: null,
    startAt: o.startAt || 0, text: clean(o.text, 120), mainSize: o.pd && (o.startAt || o.reg) ? 12 : 0, reg: !!(o.pd && (o.reg || o.startAt)), rc: null, file: o.file || null,
  };
  if (d.reserve) d.bank = { A: d.reserve * 1000, B: d.reserve * 1000 };
  if (d.pd.on) for (const t of ['A', 'B']) if (d.cap[t]) d.pool[d.cap[t].uid] = { ...d.cap[t], ready: true, at: Date.now() };
  rooms.set(code, { d, clients: new Set(), tm: null });
  prune();
  return rooms.get(code);
}
function prune() {
  if (rooms.size <= 400) return;
  const old = [...rooms.values()].filter(R => !R.clients.size).sort((a, b) => a.d.updatedAt - b.d.updatedAt);
  for (const R of old.slice(0, rooms.size - 400)) { clearTimeout(R.tm); rooms.delete(R.d.code); }
}
function viewers(R) {
  const m = new Map();
  for (const c of R.clients) if (!m.has(c.u.uid)) m.set(c.u.uid, { nick: nickOf(c.u.acc) || clean(c.u.nick, 24) || 'Гость', avatar: httpsUrl(c.u.avatar), acc: c.u.acc || null });
  return [...m.values()].slice(0, 40);
}
function pub(R) {
  const online = new Set([...R.clients].map(c => c.u.uid));
  const rs = reserveSet(R.d);
  const bn = bench(R.d), nx = nextUp(R.d), bi = new Map(bn.map((p, i) => [p.uid, i + 1]));
  const pool = Object.values(R.d.pool || {}).map(p => ({ ...withNick(p), online: online.has(p.uid) || (bi.has(p.uid) && here(p.uid)), reserve: rs.has(p.uid), ...(bi.has(p.uid) ? { bench: bi.get(p.uid) } : {}) }));
  const party = R.d.party ? { at: R.d.party.at, match: R.d.party.match || 0 } : null;
  const cap = { A: withNick(R.d.cap.A), B: withNick(R.d.cap.B) };
  return { ...R.d, tg: !!R.d.tg, nextUp: nx ? nickOf(nx.acc) || nx.nick : '', cap, hostNick: nickOf(accOfUid(R.d.host)) || R.d.hostNick, party, pool, viewers: viewers(R), serverNow: Date.now() };
}
function broadcast(R, event = 'state') {
  R.d.updatedAt = Date.now();
  const msg = `event: ${event}\ndata: ${JSON.stringify(event === 'state' ? pub(R) : { code: R.d.code })}\n\n`;
  for (const c of R.clients) { try { c.res.write(msg); } catch (e) { /* закрыт */ } }
  schedule(R);
  saveSoon();
}
function schedule(R) {
  clearTimeout(R.tm);
  const d = R.d;
  if (!d.timer || !rooms.has(d.code) || d.paused) return;
  const wait = Math.max(0, d.turnAt + d.timer * 1000 + bankOf(d, turnTeam(d)) - Date.now()) + 250;
  if (d.status === 'draft') { const step = d.acts.length; R.tm = setTimeout(() => autoAct(R, step), wait); }
  else if (d.status === 'pdraft') { const step = d.pd.picks.length; R.tm = setTimeout(() => autoPick(R, step), wait); }
}
function autoPick(R, step) {
  const d = R.d;
  if (d.status !== 'pdraft' || d.pd.picks.length !== step) return;
  const av = availPlayers(d);
  if (av.length) { spend(d); d.pd.picks.push({ t: pseq(d)[step], uid: av[crypto.randomInt(av.length)].uid }); d.turnAt = Date.now(); d.lastAutoP = step; }
  pdMaybeEnd(d);
  broadcast(R);
}
function applyLock(d, c, h) {
  spend(d);
  d.hover = null;
  d.acts.push({ s: c[0], t: c[1], h: h || null });
  d.turnAt = Date.now();
  if (d.acts.length >= d.seq.length) d.status = 'done';
}
function autoAct(R, step) {
  const d = R.d;
  if (d.status !== 'draft' || d.acts.length !== step) return;
  const c = eseq(d)[step];
  if (!c) return;
  let h = null;
  if (c[0] === 'p') {
    const used = new Set(d.acts.map(a => a.h));
    const av = roster.filter(x => !used.has(x.id) && heroOn(x.id));
    h = av.length ? av[crypto.randomInt(av.length)].id : null;
    if (!h) return;
  }
  applyLock(d, c, h);
  d.lastAuto = step;
  broadcast(R);
}

const isBot = x => !!(x && String(x.uid || '').startsWith('bot:'));
function act(R, u, b) {
  const d = R.d;
  const t = b.team === 'B' ? 'B' : 'A';
  // Админ сайта может всё, что может хост, в любой комнате
  const isHost = d.host === u.uid || isAdmin(u);
  const isCap = x => !!(d.cap[x] && d.cap[x].uid === u.uid);
  const picksOf = x => d.acts.filter(a => a.t === x && a.s === 'p' && a.h).length;
  switch (b.type) {
    case 'claim': {
      if (d.status === 'done') return 'Драфт уже завершён';
      if (!u.nick) return 'Сначала укажите ник';
      if (d.status === 'reg') return 'Капитаны выбираются после того, как хост создаст лобби';
      if (d.imm && d.status === 'gather') return 'В Immortal Draft капитанов назначает сайт: два самых высоких ранга среди готовых';
      if (d.cap[t] && d.cap[t].uid !== u.uid) return 'Место уже занято';
      // Запасной капитаном быть не может. Пришедший со стороны в полную игру тоже: он вытеснил бы кого-то из основы
      if (d.mainSize && (d.pool[u.uid] ? reserveSet(d).has(u.uid) : Object.keys(d.pool).length >= d.mainSize)) return 'Запасной не может стать капитаном';
      const o = t === 'A' ? 'B' : 'A';
      if (pdOn(d) && d.pd.picks.some(p => p.uid === u.uid && p.t !== t)) return 'Вас выбрали в другую команду';
      if (isCap(o)) { if (d.status === 'pdraft') return 'Во время выбора игроков нельзя сменить команду'; d.cap[o] = null; }
      d.cap[t] = card(u);
      if (pdOn(d)) d.pool[u.uid] = { ...card(u), ready: true, at: (d.pool[u.uid] && d.pool[u.uid].at) || Date.now() };
      return null;
    }
    case 'free':
      if (!isCap(t) && !isHost) return 'Нет прав';
      d.cap[t] = null; return null;
    case 'start':
      if (!isHost) return 'Драфт запускает хост';
      if (d.status === 'reg') return 'Сначала откройте лобби и дождитесь подтверждения готовности';
      if (d.status !== 'wait' && d.status !== 'gather') return 'Драфт уже идёт';
      if (d.imm && d.status === 'gather') return 'В Immortal Draft сначала выбор игроков';
      d.status = 'draft'; d.turnAt = Date.now(); d.paused = null; return null;
    case 'coin': {
      if (!isHost || !(d.status === 'wait' || (pdOn(d) && (d.status === 'gather' || d.status === 'reg')))) return 'Монетку бросает хост до начала драфта героев';
      if (d.coin && Date.now() < d.coin.at + 3400) return 'Монетка ещё летит';
      d.flip = crypto.randomInt(2) === 1;
      // Монетка определяет, кто получает первый пик героя (вся очередь драфта героев зеркалится)
      const fp = eseq(d).find(x => x[0] === 'p') || eseq(d)[0] || 'pA';
      d.coin = { team: fp[1], at: Date.now(), n: ((d.coin && d.coin.n) || 0) + 1 };
      return null;
    }
    case 'autocap': {
      // Хост назначает капитанов: случайно из готовых или два самых высоких ранга (ранг считается до вызова act)
      if (!isHost) return 'Капитанов назначает хост';
      if (d.imm) return 'В Immortal Draft капитанов назначает сайт';
      if (d.status !== 'gather') return 'Капитанов можно назначить до начала выбора игроков';
      if (b.mode === 'rank') return null;
      const rs = reserveSet(d), cand = Object.values(d.pool || {}).filter(p => p.ready && !rs.has(p.uid));
      if (cand.length < 2) return 'Нужно хотя бы 2 готовых игрока';
      const i = crypto.randomInt(cand.length); let j2 = crypto.randomInt(cand.length - 1); if (j2 >= i) j2++;
      d.cap.A = { uid: cand[i].uid, nick: cand[i].nick, avatar: cand[i].avatar, acc: cand[i].acc || null };
      d.cap.B = { uid: cand[j2].uid, nick: cand[j2].nick, avatar: cand[j2].avatar, acc: cand[j2].acc || null };
      return null;
    }
    case 'vote': {
      // Голос за MVP после драфта: голосуют игроки двух команд, за себя нельзя
      if (d.status !== 'done' || !pdOn(d)) return 'Голосовать можно после драфта';
      const mine = teamOf(d, u.uid);
      if (!mine) return 'Голосуют только игроки этой игры';
      const tg = String(b.uid || '');
      if (tg && (!teamOf(d, tg) || tg === u.uid)) return tg === u.uid ? 'За себя голосовать нельзя' : 'Этого игрока нет в игре';
      d.votes = d.votes || {};
      const accOf2 = x => { const p = d.pool[x] || ['A', 'B'].map(t => d.cap[t]).find(c => c && c.uid === x); return p && p.acc ? mainAcc(p.acc) : 0; };
      const prev = d.votes[u.uid];
      if (prev === tg) return null;
      if (prev) { const a0 = accOf2(prev); if (a0 && admin.mvpv[a0]) { admin.mvpv[a0]--; if (!admin.mvpv[a0]) delete admin.mvpv[a0]; } }
      if (tg) { d.votes[u.uid] = tg; const a1 = accOf2(tg); if (a1) admin.mvpv[a1] = (admin.mvpv[a1] || 0) + 1; } else delete d.votes[u.uid];
      saveAdmin();
      return null;
    }
    case 'pause': {
      // Пауза драфта: таймер и запас стоят, ходить нельзя; после паузы ход продолжается с того же времени
      if (!isHost && !canModerate(u)) return 'Ставить паузу может хост';
      if (d.status !== 'draft' && d.status !== 'pdraft') return 'Пауза бывает только во время драфта';
      if (b.on === false) {
        if (!d.paused) return null;
        if (d.turnAt) d.turnAt += Date.now() - d.paused.at;
        d.paused = null;
      } else {
        if (d.paused) return null;
        d.paused = { at: Date.now(), by: clean(nickOf(u.acc) || u.nick, 24) };
      }
      return null;
    }
    case 'lock': {
      if (d.status !== 'draft') return 'Драфт сейчас не идёт';
      if (d.paused) return 'Драфт на паузе';
      if (Number(b.step) !== d.acts.length) return 'Этот ход уже сделан';
      const c = eseq(d)[d.acts.length];
      const cap = d.cap[c[1]];
      if (cap && !isBot(cap) ? cap.uid !== u.uid : !isHost) return 'Сейчас не ваш ход';
      const h = b.hero ? String(b.hero) : null;
      if (c[0] === 'p' && !h) return 'Выберите героя';
      if (h && !rosterIds.has(h)) return 'Неизвестный герой';
      if (h && d.acts.some(a => a.h === h)) return 'Герой уже занят';
      if (h && !heroOn(h)) return 'Этот герой выключен админом сайта';
      applyLock(d, c, h); return null;
    }
    case 'hover': {
      // Капитан присматривается к герою: сопернику видно, на кого он смотрит, до подтверждения хода
      if (d.status !== 'draft') return 'Драфт сейчас не идёт';
      const c = eseq(d)[d.acts.length];
      if (!c) return 'Драфт завершён';
      const cap = d.cap[c[1]];
      if (cap && !isBot(cap) ? cap.uid !== u.uid : !isHost) return 'Сейчас не ваш ход';
      const h = b.hero ? String(b.hero) : null;
      if (h && (!rosterIds.has(h) || d.acts.some(a => a.h === h))) return 'Герой недоступен';
      d.hover = h ? { t: c[1], h, step: d.acts.length } : null;
      return null;
    }
    case 'undo':
      if (!isHost) return 'Отменять ходы может хост';
      if (pdOn(d) && (d.status === 'pdraft' || (d.status === 'wait' && !d.acts.length))) {
        if (!d.pd.picks.length) return 'Нечего отменять';
        d.pd.picks.pop(); d.status = 'pdraft'; d.turnAt = Date.now(); if (d.paused) d.paused.at = d.turnAt; return null;
      }
      if (!d.acts.length) return 'Нечего отменять';
      d.acts.pop(); d.status = 'draft'; d.turnAt = Date.now(); if (d.paused) d.paused.at = d.turnAt; return null;
    case 'slot': {
      const k = String(b.key || '');
      const mm = /^([AB])([0-9])$/.exec(k);
      if (!mm || Number(mm[2]) >= picksOf(mm[1])) return 'Нет такого места';
      const st = d.lobby.slots[k];
      const canManage = isHost || isCap(mm[1]);
      if (b.mode === 'me') {
        if (!u.nick) return 'Сначала укажите ник';
        if (pdOn(d) && teamOf(d, u.uid) !== mm[1]) return 'Это место для игроков команды ' + (d.names[mm[1]] || mm[1]);
        if (st && st.uid && st.uid !== u.uid) return 'Место уже занято';
        for (const [kk, v] of Object.entries(d.lobby.slots)) if (v && v.uid === u.uid) delete d.lobby.slots[kk];
        d.lobby.slots[k] = card(u); return null;
      }
      if (b.mode === 'clear') {
        if (!st) return null;
        if (!(canManage || (st.uid && st.uid === u.uid))) return 'Нет прав';
        delete d.lobby.slots[k]; return null;
      }
      if (b.mode === 'name') {
        if (!canManage) return 'Вписывать игроков может хост или капитан';
        if (st && st.uid && st.uid !== u.uid) return 'Место занято игроком со Steam';
        const n = clean(b.nick, 24);
        if (n) d.lobby.slots[k] = { uid: null, nick: n, avatar: '', acc: null }; else delete d.lobby.slots[k];
        return null;
      }
      return 'Неизвестное действие';
    }
    case 'lobby':
      if (!isHost && !isCap('A') && !isCap('B')) return 'Настройки лобби меняют хост и капитаны';
      if (typeof b.code === 'string') d.lobby.code = clean(b.code, 24);
      if (typeof b.region === 'string' && REG.includes(b.region)) d.lobby.region = b.region;
      if (typeof b.note === 'string') d.lobby.note = clean(b.note, 80);
      return null;
    case 'ready':
      if (!isHost && !isCap(t)) return 'Готовность отмечает капитан команды';
      d.lobby.ready[t] = !d.lobby.ready[t]; return null;
    case 'join': {
      if (!pdOn(d)) return 'В этой комнате нет выбора игроков';
      if (d.status === 'done' && !d.mainSize) return 'Драфт уже завершён';
      if (!u.nick) return 'Сначала укажите ник';
      const ex = d.pool[u.uid];
      if (!ex && Object.keys(d.pool).length >= 40) return 'В лобби уже 40 игроков';
      const nb = !ex && u.acc && !canModerate(u) ? nsBlock(u.acc) : 0;
      if (nb) return 'У вас ' + NS_MAX + ' неявки за месяц, запись откроется ' + new Date(nb).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'Europe/Moscow' }) + '. Если это ошибка, напишите админу.';
      d.pool[u.uid] = { ...card(u), ready: d.status !== 'reg' && (b.ready === true || !!(ex && ex.ready)), at: (ex && ex.at) || Date.now(), ...keep(ex, b) };
      return null;
    }
    case 'adjoin': {
      // Владелец сайта записывает игрока сам и занимает ему место (готовность засчитана)
      if (!isAdmin(u)) return 'Записывать игроков может только владелец сайта';
      if (!pdOn(d)) return 'В этой комнате нет выбора игроков';
      if (!['reg', 'gather', 'wait', 'pdraft'].includes(d.status)) return 'Записать можно до начала драфта героев';
      const q = String(b.q || '').trim().slice(0, 120);
      if (!q) return 'Укажите ник, ID или ссылку на Steam или StatLocker';
      let acc = 0, m;
      if ((m = /(?:profiles\/|^)(7656\d{13})/.exec(q))) acc = Number(BigInt(m[1]) - STEAM_BASE);
      else if ((m = /profile\/(\d{1,10})/.exec(q) || /^(\d{3,10})$/.exec(q))) acc = Number(m[1]);
      if (!acc) {
        const lq = q.toLowerCase();
        const known = new Map();
        for (const [a, n] of Object.entries(NICKS)) known.set(Number(a), n);
        for (const [a, n] of Object.entries(admin.nicks || {})) known.set(Number(a), n);
        for (const [a, x] of pnames) if (x && x.n && !known.has(a)) known.set(a, x.n);
        const hit = [...known].filter(([, n]) => String(n).toLowerCase() === lq);
        if (hit.length === 1) acc = hit[0][0];
        else if (hit.length > 1) return 'Под этим ником несколько игроков: укажите ID или ссылку';
      }
      const uid = acc ? 's:' + (BigInt(acc) + STEAM_BASE).toString() : 'a:' + crypto.randomBytes(6).toString('base64url');
      if (d.pool[uid] || teamOf(d, uid)) return 'Этот игрок уже записан';
      if (Object.keys(d.pool).length >= 40) return 'В лобби уже 40 игроков';
      const pn = acc ? pnames.get(acc) : null;
      const nick = (acc && nickOf(acc)) || (pn && pn.n) || (acc ? 'игрок ' + acc : clean(q, 24));
      d.pool[uid] = { uid, nick: clean(nick, 24) || 'Игрок', avatar: httpsUrl(pn && pn.av), acc: acc || null, ready: d.status !== 'reg', at: Date.now(), byAdmin: true };
      logA(u, 'записал на игру', d.pool[uid].nick + ' · #' + d.code); saveAdmin();
      return null;
    }
    case 'pnote': {
      // Пожелание игрока при записи: роль или герои
      const p = d.pool[u.uid];
      if (!p) return 'Сначала запишитесь на игру';
      const t2 = clean(b.note, 40);
      if (t2) p.note = t2; else delete p.note;
      return null;
    }
    case 'proles': {
      const p = d.pool[u.uid];
      if (!p) return 'Сначала запишитесь на игру';
      const r = rolesOf(b.roles);
      if (r.length) p.roles = r; else delete p.roles;
      return null;
    }
    case 'file': {
      // Файл для игры прикладывает только тот, кому можно открывать запись: ссылку увидят все игроки
      if (!canHostReg(u) || !(isHost || canModerate(u))) return 'Файл прикладывает хост записи или админ';
      if (!d.mainSize) return 'Файл прикладывают к записи на кастомку';
      const f = fileOf(b.file);
      if (f === false) return FILE_BAD;
      if (!f || !d.file || d.file.url !== f.url) for (const p of Object.values(d.pool)) delete p.file; // новый файл надо поставить заново
      d.file = f; return null;
    }
    case 'gotfile': {
      const p = d.pool[u.uid];
      if (!d.file) return 'К этой игре файл не нужен';
      if (!p) return 'Сначала запишитесь на игру';
      p.file = true; return null;
    }
    case 'msg': {
      // Сообщение всем в комнате от хоста или админа
      if (!isHost && !canModerate(u)) return 'Писать всем может хост или админ';
      const t2 = clean(b.text, 200);
      d.msg = t2 ? { text: t2, at: Date.now(), by: clean(nickOf(u.acc) || u.nick, 24) } : null;
      if (canModerate(u) && d.host !== u.uid) { logA(u, t2 ? 'написал в комнату' : 'убрал сообщение в комнате', '#' + d.code + (t2 ? ': ' + t2 : '')); saveAdmin(); }
      return null;
    }
    case 'pready': {
      if (!pdOn(d)) return 'В этой комнате нет выбора игроков';
      if (!u.nick) return 'Сначала укажите ник';
      const ex = d.pool[u.uid];
      if (!ex && Object.keys(d.pool).length >= 40) return 'В лобби уже 40 игроков';
      const nb = !ex && u.acc && !canModerate(u) ? nsBlock(u.acc) : 0;
      if (nb) return 'У вас ' + NS_MAX + ' неявки за месяц, запись откроется ' + new Date(nb).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'Europe/Moscow' }) + '. Если это ошибка, напишите админу.';
      if (ex && teamOf(d, u.uid) && b.ready === false && d.status !== 'gather') return 'Вы уже в команде';
      const isC = ['A', 'B'].some(x => d.cap[x] && d.cap[x].uid === u.uid);
      // Во время записи готовность не отмечается: она подтверждается, когда хост откроет лобби
      const rdy = d.status === 'reg' ? isC : typeof b.ready === 'boolean' ? b.ready : !(ex && ex.ready);
      d.pool[u.uid] = { ...card(u), ready: rdy, at: (ex && ex.at) || Date.now(), ...keep(ex, b) };
      if (d.status === 'pdraft' && !d.pool[u.uid].ready) pdMaybeEnd(d);
      return null;
    }
    case 'leave':
      if (!d.pool[u.uid]) return null;
      if (teamOf(d, u.uid)) {
        if (d.mainSize && !OPEN_ST.includes(d.status) && nextUp(d)) { const e = subPlayer(d, u.uid); if (!e) delete d.pool[u.uid]; return e; } // вместо ушедшего сразу заходит запасной
        return isCap('A') || isCap('B') ? 'Сначала освободите место капитана' : 'Вас уже выбрали в команду, а запасных на месте нет';
      }
      delete d.pool[u.uid]; return null;
    case 'sub':
      if (!isHost) return 'Замену делает хост';
      if (!d.mainSize) return 'Запасные есть только в игре по записи';
      return subPlayer(d, String(b.uid || ''));
    case 'kick': {
      if (!isHost) return 'Убирать игроков может хост';
      const id = String(b.uid || '');
      if (!d.pool[id]) return null;
      if (teamOf(d, id)) return 'Игрок уже в команде';
      delete d.pool[id]; return null;
    }
    case 'pstart':
      if (!isHost) return 'Выбор игроков запускает хост';
      if (d.status === 'reg') return 'Сначала откройте лобби: игроки должны подтвердить готовность';
      if (d.status !== 'gather') return 'Выбор игроков уже идёт';
      if (!d.cap.A || !d.cap.B) return 'Нужны оба капитана';
      if (!availPlayers(d).length) return 'Нет готовых игроков';
      d.status = 'pdraft'; d.turnAt = Date.now(); d.paused = null; pdMaybeEnd(d); return null;
    case 'ppick': {
      if (d.status !== 'pdraft') return 'Сейчас не выбор игроков';
      if (d.paused) return 'Драфт на паузе';
      if (Number(b.step) !== d.pd.picks.length) return 'Этот выбор уже сделан';
      const t2 = pseq(d)[d.pd.picks.length];
      const cap = d.cap[t2];
      if (cap && !isBot(cap) ? cap.uid !== u.uid : !isHost) return 'Сейчас выбирает другой капитан';
      const p = d.pool[String(b.uid || '')];
      if (!p) return 'Игрок ушёл из лобби';
      if (!p.ready) return 'Игрок ещё не готов';
      if (teamOf(d, p.uid)) return 'Игрок уже в команде';
      if (reserveSet(d).has(p.uid)) return 'Игрок в резерве';
      spend(d); d.pd.picks.push({ t: t2, uid: p.uid }); d.turnAt = Date.now(); pdMaybeEnd(d); return null;
    }
    case 'bots': {
      // Тест для админа: добивает лобби ботами до 12 и занимает пустые места капитанов
      if (!isAdmin(u)) return 'Ботов добавляет только админ';
      if (!['reg', 'gather', 'wait'].includes(d.status) || !pdOn(d)) return 'Ботов можно добавить до выбора игроков';
      const have = new Set(Object.values(d.pool).map(x => x.acc).concat([d.cap.A, d.cap.B].map(x => x && x.acc)));
      const pool = Object.keys(NICKS).map(Number).filter(a => !have.has(a));
      let need = Math.max(0, (d.mainSize || 12) - Object.keys(d.pool).length), i = 0;
      const mk = () => { const a = pool[i++]; if (!a) return null; return { uid: 'bot:' + a, nick: 'бот ' + NICKS[a], avatar: '', acc: a }; };
      for (const x of ['A', 'B']) if (!d.cap[x] && d.status !== 'reg' && !d.imm) {
        const ex = Object.values(d.pool).find(p => isBot(p) && !teamOf(d, p.uid));
        if (ex) { d.cap[x] = { uid: ex.uid, nick: ex.nick, avatar: '', acc: ex.acc }; ex.ready = true; continue; }
        const bt = mk(); if (!bt) break; d.cap[x] = bt; d.pool[bt.uid] = { ...bt, ready: true, at: Date.now() }; need = Math.max(0, need - 1);
      }
      while (need-- > 0) { const bt = mk(); if (!bt) break; d.pool[bt.uid] = { ...bt, ready: d.status !== 'reg', at: Date.now() + i }; }
      return null;
    }
    case 'unbots':
      if (!isAdmin(u)) return 'Ботов убирает только админ';
      for (const uid of Object.keys(d.pool)) if (uid.startsWith('bot:') && !teamOf(d, uid)) delete d.pool[uid];
      for (const x of ['A', 'B']) if (isBot(d.cap[x]) && d.status !== 'pdraft' && d.status !== 'draft') { delete d.pool[d.cap[x].uid]; d.cap[x] = null; }
      return null;
    case 'open':
      if (!isHost) return 'Лобби открывает хост';
      if (d.status !== 'reg') return 'Лобби уже открыто';
      openReg(d); return null;
    case 'pend':
      if (!isHost) return 'Закончить выбор может хост';
      if (d.status !== 'pdraft' && d.status !== 'gather') return 'Сейчас не выбор игроков';
      d.status = 'wait'; d.turnAt = 0; makePairs(d); return null;
    case 'pairs':
      if (!isHost) return 'Пары перебрасывает хост';
      if (!pdOn(d) || !['wait', 'draft', 'done'].includes(d.status)) return 'Пары появляются, когда команды собраны';
      makePairs(d); return d.pairs ? null : 'В командах меньше двух игроков';
    case 'names':
      if (!isHost || d.status !== 'wait') return 'Названия меняет хост до старта';
      d.names = { A: clean(b.A, 40) || d.names.A, B: clean(b.B, 40) || d.names.B }; return null;
    default:
      return 'Неизвестное действие';
  }
}

// Открытая запись живёт 3 суток или до начала игры (плюс 6 часов), даже если все закрыли страницу; пока она есть, сервер не засыпает
const REG_TTL = 72 * 3600e3;
const regAlive = d => d.status === 'reg' && (Date.now() - (d.createdAt || 0) < REG_TTL || Date.now() < (d.startAt || 0) + 6 * 3600e3);
const REG_AHEAD = 28 * 864e5; // запись можно открыть не больше чем на 28 дней вперёд
/* ---------- Админ: баны и стримеры ----------
   Хранится в DATA_DIR/admin.json и копией в браузере админа (на бесплатном Render диск стирается при перезапуске):
   когда админ открывает сайт, более свежая копия восстанавливается на сервер. */
const ADMIN_ACCS = new Set(String(process.env.ADMIN_ACCS || '772166504').split(',').map(Number).filter(Boolean)); // серьезка
const ADMIN_FILE = path.join(DATA_DIR, 'admin.json');
const BOOT = Date.now(); // время запуска сервера: по нему браузер владельца понимает, что был перезапуск
let admin = { v: 0, bans: {}, streamers: {}, nicks: {}, mods: {}, log: [], ann: null, noshow: {}, heroOff: [], hosts: {}, mvpv: {}, fav: {} };
try { const a = JSON.parse(fs.readFileSync(ADMIN_FILE, 'utf8')); if (a && a.bans && a.streamers) admin = { nicks: {}, mods: {}, log: [], ann: null, noshow: {}, heroOff: [], hosts: {}, mvpv: {}, fav: {}, ...a }; } catch (e) { /* пусто */ }
const isAdmin = u => !!(u && u.acc && ADMIN_ACCS.has(Number(u.acc))); // владелец сайта
// Выданные владельцем админы: ники, баны и статус стримера через админ-панель
const isMod = u => !!(u && u.acc && admin.mods && admin.mods[Number(u.acc)]);
const canModerate = u => isAdmin(u) || isMod(u);
const banKey = u => (u && u.acc ? 'a:' + Number(u.acc) : u && u.uid ? 'u:' + u.uid : '');
// Бан бывает навсегда или до даты (until); истёкший бан не действует
const banOn = x => !!(x && (!x.until || x.until > Date.now()));
const isBanned = u => { const k = banKey(u); return !!(k && banOn(admin.bans[k])) || !!(u && u.uid && banOn(admin.bans['u:' + u.uid])); };
// Журнал действий админов: кто, что и с кем сделал (последние 300 записей)
function logA(u, a, t) {
  admin.log = Array.isArray(admin.log) ? admin.log : [];
  admin.log.push({ at: Date.now(), by: clean(nickOf(u && u.acc) || (u && u.nick), 40) || 'админ', a: clean(a, 60), t: clean(t, 80) });
  if (admin.log.length > 300) admin.log = admin.log.slice(-300);
}
// Неявки: записался, но не подтвердил готовность, когда хост открыл лобби. 3 за 30 дней = запись закрыта на 7 дней с последней
const NS_WIN = 30 * 864e5, NS_MAX = 3, NS_BLOCK = 7 * 864e5;
const nsList = acc => ((admin.noshow && admin.noshow[acc] && admin.noshow[acc].t) || []).filter(t => Date.now() - t < NS_WIN);
function nsBlock(acc) { const l = nsList(acc); return l.length >= NS_MAX && Date.now() - l[l.length - 1] < NS_BLOCK ? l[l.length - 1] + NS_BLOCK : 0; }
function noShow(d, p) {
  if (!p || !p.acc || String(p.uid).startsWith('bot:') || p.byAdmin) return;
  admin.noshow = admin.noshow || {};
  const x = admin.noshow[p.acc] || (admin.noshow[p.acc] = { nick: '', t: [] });
  x.nick = clean(nickOf(p.acc) || p.nick, 40); x.t = [...x.t.filter(t => Date.now() - t < NS_WIN), Date.now()].slice(-10);
  saveAdmin();
}
const annOn = () => (admin.ann && admin.ann.text && (!admin.ann.until || admin.ann.until > Date.now()) ? admin.ann : null);
function saveAdmin() {
  admin.v = Date.now();
  fs.writeFile(ADMIN_FILE + '.tmp', JSON.stringify(admin), e => { if (!e) fs.rename(ADMIN_FILE + '.tmp', ADMIN_FILE, () => {}); });
}
function cleanAdmin(a) {
  const o = { v: Number(a && a.v) || 0, bans: {}, streamers: {}, nicks: {}, mods: {}, log: [], ann: null, noshow: {}, heroOff: [], hosts: {}, mvpv: {}, fav: {} };
  for (const [k, x] of Object.entries((a && a.fav) || {}).slice(0, 5000)) if (/^\d{1,10}$/.test(k) && Array.isArray(x)) o.fav[k] = x.map(Number).filter(n => n > 0 && n < 1000).slice(0, 3);
  if (a && Array.isArray(a.heroOff)) o.heroOff = a.heroOff.map(x => clean(x, 40)).filter(Boolean).slice(0, 80);
  for (const [k, x] of Object.entries((a && a.hosts) || {}).slice(0, 500)) if (/^\d{1,10}$/.test(k) && x) o.hosts[k] = { nick: clean(x.nick, 40), at: Number(x.at) || 0 };
  for (const [k, x] of Object.entries((a && a.mvpv) || {}).slice(0, 5000)) if (/^\d{1,10}$/.test(k) && Number(x) > 0) o.mvpv[k] = Math.min(1e6, Number(x) | 0);
  for (const [k, x] of Object.entries((a && a.noshow) || {}).slice(0, 3000)) if (/^\d{1,10}$/.test(k) && x && Array.isArray(x.t)) o.noshow[k] = { nick: clean(x.nick, 40), t: x.t.map(Number).filter(Boolean).slice(-10) };
  if (a && Array.isArray(a.log)) o.log = a.log.slice(-300).filter(x => x && x.at).map(x => ({ at: Number(x.at) || 0, by: clean(x.by, 40), a: clean(x.a, 60), t: clean(x.t, 80) }));
  if (a && a.ann && clean(a.ann.text, 200)) o.ann = { text: clean(a.ann.text, 200), url: streamUrl(a.ann.url), at: Number(a.ann.at) || 0, until: Number(a.ann.until) || 0 };
  for (const [k, x] of Object.entries((a && a.mods) || {}).slice(0, 100)) if (/^\d{1,10}$/.test(k) && x) o.mods[k] = { nick: clean(x.nick, 40), at: Number(x.at) || 0 };
  for (const [k, x] of Object.entries((a && a.nicks) || {}).slice(0, 2000)) if (/^\d{1,10}$/.test(k) && clean(x, 24)) o.nicks[k] = clean(x, 24);
  for (const [k, x] of Object.entries((a && a.bans) || {}).slice(0, 2000)) if (/^(a:\d{1,10}|u:[\w:-]{3,40})$/.test(k) && x) o.bans[k] = { nick: clean(x.nick, 40), reason: clean(x.reason, 120), at: Number(x.at) || 0, until: Number(x.until) || 0, acc: Number(x.acc) || null, uid: clean(x.uid, 40) };
  for (const [k, x] of Object.entries((a && a.streamers) || {}).slice(0, 500)) if (/^\d{1,10}$/.test(k) && x) o.streamers[k] = { nick: clean(x.nick, 40), url: streamUrl(x.url), at: Number(x.at) || 0 };
  return o;
}
function streamUrl(v) {
  const t = String(v || '').trim();
  if (!t) return '';
  try { const x = new URL(/^https?:\/\//i.test(t) ? t : 'https://' + t); return x.protocol === 'https:' || x.protocol === 'http:' ? x.href.slice(0, 200) : ''; } catch (e) { return ''; }
}
// Убрать забаненного из всех комнат, где драфт ещё не начался
function kickBanned(key) {
  for (const R of rooms.values()) {
    const d = R.d; let ch = false;
    for (const [uid, p] of Object.entries(d.pool || {})) if (('a:' + p.acc === key || 'u:' + uid === key) && !teamOf(d, uid)) { delete d.pool[uid]; ch = true; }
    if (ch) broadcast(R);
  }
}
const flagsPub = u => { const an = annOn(); return { streamers: Object.fromEntries(Object.entries(admin.streamers).map(([k, x]) => [k, { url: x.url }])), ann: an ? { text: an.text, url: an.url, at: an.at } : null, heroOff: admin.heroOff || [], hosts: Object.keys(admin.hosts || {}).map(Number), canHost: canHostReg(u), tg: canHostReg(u) && tgOn(), reg: regNext(u), now: Date.now() }; };
// Ближайшая запись для полосы вверху сайта: сначала та, что раньше начнётся
const regPub = (d, u) => { const id = (u && u.uid) || '', p = d.pool[id]; return { code: d.code, status: d.status, startAt: d.startAt || 0, text: d.text || '', createdAt: d.createdAt, n: Object.keys(d.pool).length, size: d.mainSize || 12, mine: !!p, ready: !!(p && p.ready), bench: p ? bench(d).findIndex(x => x.uid === id) + 1 : 0 }; };
function regNext(u) {
  const D = [...rooms.values()].map(R => R.d).filter(d => d.reg);
  // Кто уже в открытой игре или в запасе, видит свою игру до её конца
  const my = u && u.uid ? D.filter(d => d.pool[u.uid] && ['gather', 'pdraft', 'wait', 'draft'].includes(d.status)).sort((a, b) => b.updatedAt - a.updatedAt)[0] : null;
  if (my) return regPub(my, u);
  const L = D.filter(d => d.status === 'reg' || d.status === 'gather');
  const d = L.filter(x => x.startAt > Date.now() - 2 * 3600e3).sort((a, b) => a.startAt - b.startAt)[0] || L.filter(x => x.status === 'reg' && !x.startAt).sort((a, b) => b.createdAt - a.createdAt)[0];
  return d ? regPub(d, u) : null;
}
const heroOn = h => !(admin.heroOff || []).includes(h);
// Запись на кастомку открывают только хосты и админы, остальным доступен быстрый драфт
const canHostReg = u => canModerate(u) || !!(u && u.acc && admin.hosts && admin.hosts[u.acc]);
// Люди, которых админ видел на сайте: из всех комнат
function knownPeople() {
  const m = new Map();
  const add = (x, at) => { if (!x || !x.uid || String(x.uid).startsWith('bot:')) return; const o = m.get(x.uid) || { uid: x.uid, nick: x.nick, avatar: x.avatar || '', acc: x.acc || null, at: 0 }; o.nick = x.nick || o.nick; o.avatar = x.avatar || o.avatar; o.acc = x.acc || o.acc; o.at = Math.max(o.at, at || 0); m.set(x.uid, o); };
  for (const R of rooms.values()) { const d = R.d; for (const p of Object.values(d.pool || {})) add(p, p.at || d.updatedAt); for (const t of ['A', 'B']) add(d.cap[t], d.updatedAt); for (const c of R.clients) add(c.u, Date.now()); add({ uid: d.host, nick: d.hostNick }, d.createdAt); }
  for (const a of new Set([...Object.keys(NICKS), ...Object.keys(admin.nicks || {})].map(Number))) { const uid = 's:' + (BigInt(a) + STEAM_BASE).toString(); if (![...m.values()].some(x => x.acc === a)) m.set(uid, { uid, nick: '', avatar: '', acc: a, at: 0 }); }
  const out = [...m.values()].map(x => ({ ...x, siteNick: nickOf(x.acc), nick: nickOf(x.acc) || x.nick }));
  return out.sort((a, b) => b.at - a.at).slice(0, 400);
}
/* ---------- Ники на сайте ----------
   Steam-ники бывают странными, поэтому у знакомых игроков на сайте показывается их нормальный ник.
   Список ниже задан админом; новые ники админ меняет в админ-панели (они хранятся вместе с банами). */
const NICKS = {
  1085766087: 'дайсон',
  831121378: 'ромарем',
  760465647: 'тиммик',
  772166504: 'кошка малышка',
  1026943135: 'блудик',
  1012949726: 'кокосик',
  1106190548: 'никола кокакола',
  66145750: 'либидо200',
  918614340: 'васапчик',
  1353763054: 'тиктокерская',
  1844713794: 'квиксити',
  863167898: 'касуми',
  356333972: 'рофлио',
  1042887739: 'стивен',
  350674800: 'теневой)))',
  108429065: 'дропсик',
  1101593678: 'настюша',
  350629078: 'дартвей',
  770637759: 'сиега сларк',
  173286490: 'рачеу',
  1389015277: 'сын фаргаренка',
  1086676327: 'хиля малышка',
  162431364: 'вивэйжер',
  878095625: 'тисик',
  253321759: 'мимо вены',
  880454371: 'медвед',
  196162289: 'аккбаер',
  1190717815: 'драчила',
};
const nickOf = acc => { const a = mainAcc(acc); if (!a) return ''; return (admin.nicks && admin.nicks[a]) || NICKS[a] || ''; };
const STEAM_BASE = 76561197960265728n;
const accOfUid = uid => { const m = /^s:(\d{17})$/.exec(String(uid || '')); if (!m) return 0; try { return Number(BigInt(m[1]) - STEAM_BASE); } catch (e) { return 0; } };
const withNick = x => (x && x.acc && !String(x.uid || '').startsWith('bot:') && nickOf(x.acc) ? { ...x, nick: nickOf(x.acc) } : x);
/* ---------- Сохранение ---------- */
const ROOMS_FILE = path.join(DATA_DIR, 'rooms.json');
let saveT = null;
function saveSoon() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    const all = [...rooms.values()].map(R => R.d);
    fs.writeFile(ROOMS_FILE + '.tmp', JSON.stringify(all), e => { if (!e) fs.rename(ROOMS_FILE + '.tmp', ROOMS_FILE, () => {}); });
  }, 800);
}
function loadRooms() {
  try {
    const all = JSON.parse(fs.readFileSync(ROOMS_FILE, 'utf8'));
    for (const d of all) if (d && d.code && (Date.now() - d.updatedAt < 24 * 3600e3 || regAlive(d))) { d.pool = d.pool || {}; d.pd = d.pd || { on: false, order: 'snake', size: 6, picks: [] }; const R = { d, clients: new Set(), tm: null }; rooms.set(d.code, R); schedule(R); }
    console.log('[rooms] загружено комнат:', rooms.size);
  } catch (e) { /* файла ещё нет */ }
}
setInterval(() => {
  for (const R of rooms.values()) if (!R.clients.size && Date.now() - R.d.updatedAt > 12 * 3600e3 && !(R.d.startAt > Date.now()) && !regAlive(R.d)) { clearTimeout(R.tm); rooms.delete(R.d.code); }
  saveSoon();
}, 10 * 60e3).unref();
/* ---------- Запасные ----------
   Все, кто записался после первых 12, лежат в этой же комнате готовым списком, по порядку записи. Своей игры у них нет.
   Место освободилось (игрок вышел, не подтвердил готовность или ушёл с сайта) — его сразу занимает первый из списка, кто на месте.
   Тот, кто уступил место, остаётся в списке последним. */
const AWAY_MS = Number(process.env.AWAY_MS) || 120e3; // сколько можно не быть на сайте, не теряя место
const seen = new Map(); // uid -> когда был на сайте
const saw = uid => { if (seen.size > 20000) seen.clear(); seen.set(uid, Date.now()); };
// После перезапуска никого ещё не видели, поэтому отсчёт идёт от запуска сервера
const here = uid => /^(bot|a):/.test(String(uid)) || Date.now() - Math.max(seen.get(uid) || 0, BOOT) < AWAY_MS || [...rooms.values()].some(R => [...R.clients].some(c => c.u.uid === uid));
const OPEN_ST = ['gather', 'pdraft'];
const byAt = (a, b) => (a.at || 0) - (b.at || 0);
// Список запасных по порядку. Когда команды уже набраны, запасные — все, кто не в команде
function bench(d) {
  if (!d.mainSize || !pdOn(d)) return [];
  const rs = d.status === 'reg' || OPEN_ST.includes(d.status) ? reserveSet(d) : null;
  return Object.values(d.pool || {}).filter(p => (rs ? rs.has(p.uid) : !teamOf(d, p.uid))).sort(byAt);
}
const nextUp = d => bench(d).find(p => p.ready && here(p.uid)) || null;
// Место игрока out занимает in: они меняются очередью, out уходит в конец списка
function swapIn(d, out, inn) { const at = out.at; out.at = Date.now(); if (!here(out.uid)) out.ready = false; inn.at = at; inn.ready = true; }
function balance(R) {
  const d = R.d; if (!d.mainSize || !OPEN_ST.includes(d.status)) return false;
  const wait = d.rc && !d.rc.done, rs = reserveSet(d); let ch = false;
  for (const p of Object.values(d.pool).sort(byAt)) {
    if (rs.has(p.uid) || teamOf(d, p.uid) || p.byAdmin || (p.uid === d.host && p.ready)) continue;
    // на месте, или ещё идёт отсчёт; в реванше отсчёта нет, там место теряет только ушедший с сайта
    if (p.ready || !d.rc ? here(p.uid) : wait) continue;
    const w = nextUp(d); if (!w) break;
    swapIn(d, p, w); ch = true;
  }
  return ch;
}
// Замена в уже набранной команде: место и герой переходят к первому из запасных. Капитанство запасному не достаётся:
// если ушёл капитан, им становится первый выбранный игрок команды, а запасной занимает обычное место
function subPlayer(d, uid) {
  const t = teamOf(d, uid), w = nextUp(d), old = d.pool[uid];
  if (!t) return 'Этот игрок не в команде';
  if (!w) return 'Среди запасных сейчас никого нет на месте';
  const c = { uid: w.uid, nick: w.nick, avatar: w.avatar, acc: w.acc || null };
  if (d.cap[t] && d.cap[t].uid === uid) {
    const T = d.pd.picks.filter(k => k.t === t && d.pool[k.uid]).sort((x, y) => (x.sub ? 1 : 0) - (y.sub ? 1 : 0)), k = T.find(x => !isBot(x) && here(x.uid) && !x.sub) || T[0], p = k && d.pool[k.uid];
    if (p) { d.cap[t] = { uid: p.uid, nick: p.nick, avatar: p.avatar, acc: p.acc || null }; k.uid = w.uid; k.sub = true; }
    else { d.cap[t] = null; d.pd.picks.push({ t, uid: w.uid, sub: true }); }
  }
  for (const k of d.pd.picks) if (k.uid === uid) { k.uid = w.uid; k.sub = true; } // sub — зашёл из запаса, капитаном его ставим в последнюю очередь
  for (const [k, x] of Object.entries(d.lobby.slots || {})) if (x && x.uid === uid) d.lobby.slots[k] = c;
  if (d.pairs) d.pairs = JSON.parse(JSON.stringify(d.pairs).split(JSON.stringify(uid)).join(JSON.stringify(w.uid)));
  if (old) swapIn(d, old, w);
  if (d.even) d.even.a = 0; // после замены прежняя оценка силы уже неверна
  return null;
}
// Запись → лобби: после открытия у всех записавшихся есть RC_MS, чтобы подтвердить готовность
const RC_MS = Number(process.env.RC_MS) || 120e3;
function openReg(d) {
  const now = Date.now();
  d.status = 'gather'; d.rc = { at: now, until: now + RC_MS, done: false };
  for (const p of Object.values(d.pool || {})) if (!teamOf(d, p.uid)) p.ready = String(p.uid).startsWith('bot:') || !!p.byAdmin;
}
function tickReg() {
  const now = Date.now();
  for (const R of rooms.values()) {
    const d = R.d;
    let ch = false;
    if (d.status === 'gather' && d.rc && !d.rc.done && now >= d.rc.until) {
      d.rc.done = true; ch = true;
      const rs = reserveSet(d);
      for (const [uid, p] of Object.entries(d.pool || {})) if (!p.ready && !teamOf(d, uid) && !rs.has(uid)) { noShow(d, p); if (rs.size) p.at = Date.now(); else delete d.pool[uid]; } // основа уступает место, но из списка не пропадает; запасных не трогаем
    }
    if (balance(R)) ch = true;
    // в списке запасных видно, кто на месте, а кто отошёл
    if (d.mainSize && d.status !== 'reg') { const k = bench(d).map(p => p.uid + here(p.uid)).join(); if (R.hereKey !== k) { R.hereKey = k; ch = true; } }
    if (ch) broadcast(R);
  }
}
setInterval(tickReg, Number(process.env.TICK_MS) || 3e3).unref();
// Неготовые игроки, которые ушли со страницы больше минуты назад, удаляются из лобби
const IDLE_KICK_MS = Number(process.env.IDLE_KICK_MS) || 60e3;
function seenNow(R, uid) { (R.seen || (R.seen = new Map())).set(uid, Date.now()); }
function sweepIdle() {
  const now = Date.now();
  for (const R of rooms.values()) {
    const d = R.d;
    if (!OPEN_ST.includes(d.status) || d.mainSize) continue; // в игре по записи за местами следит balance()
    if (d.startAt && now < d.startAt + 10 * 60e3) continue;
    const online = new Set([...R.clients].map(c => c.u.uid));
    let changed = false;
    for (const [uid, p] of Object.entries(d.pool || {})) {
      if (p.ready || online.has(uid) || teamOf(d, uid)) continue;
      if ((d.cap.A && d.cap.A.uid === uid) || (d.cap.B && d.cap.B.uid === uid)) continue;
      if (!R.seen || !R.seen.has(uid)) { seenNow(R, uid); continue; }
      if (now - R.seen.get(uid) > IDLE_KICK_MS) { delete d.pool[uid]; R.seen.delete(uid); changed = true; }
    }
    if (changed) { d.updatedAt = now; broadcast(R); saveSoon(); }
  }
}
setInterval(sweepIdle, 15e3).unref();
// Бесплатный Render засыпает через 15 минут без запросов и теряет комнаты: пока есть запись на игру, пингуем себя
setInterval(() => {
  const self = process.env.RENDER_EXTERNAL_URL;
  if (!self || ![...rooms.values()].some(R => (R.d.startAt && Date.now() < R.d.startAt + 3 * 3600e3) || regAlive(R.d))) return;
  fetch(self.replace(/\/$/, '') + '/healthz').catch(() => {});
}, 10 * 60e3).unref();
setInterval(() => { for (const [k, t] of nonces) if (Date.now() - t > 3600e3) nonces.delete(k); }, 10 * 60e3).unref();

/* ---------- Telegram: карточка о новой записи ----------
   Ключи задаются в настройках Render: TELEGRAM_BOT_TOKEN и TELEGRAM_CHAT_ID (@канал или числовой id). В репозиторий их не класть.
   Пост один на запись: дальше сервер правит в нём счётчик, а когда запись закрыта или отменена, пишет об этом и убирает кнопку. */
const { gameCard } = require('./card.js');
const yearSum = require('./year.js');
const YEAR = 2026;
/* Сезоны кастомок: первый — всё до 1 января 2027 (полночь по Москве), второй — всё после. Для мест в первом сезоне нужно 10 игр */
const S2_FROM = Number(process.env.S2_FROM) || Date.UTC(2026, 11, 31, 21) / 1000;
const S1_MIN = 10;
const TG = { token: String(process.env.TELEGRAM_BOT_TOKEN || '').trim(), chat: String(process.env.TELEGRAM_CHAT_ID || '').trim(), api: (process.env.TELEGRAM_API_URL || 'https://api.telegram.org').replace(/\/$/, '') };
const SITE = String(process.env.RENDER_EXTERNAL_URL || process.env.BASE_URL || 'https://deadlock-draft.onrender.com').replace(/\/$/, '');
function tgOn() { return !!(TG.token && TG.chat); }
async function tg(method, body, photo) {
  const o = { method: 'POST', signal: AbortSignal.timeout(15e3) };
  if (photo) { o.body = new FormData(); for (const [k, v] of Object.entries(body)) o.body.append(k, typeof v === 'string' ? v : JSON.stringify(v)); o.body.append('photo', new Blob([photo], { type: 'image/png' }), 'kastomka.png'); }
  else { o.headers = { 'Content-Type': 'application/json' }; o.body = JSON.stringify(body); }
  let j;
  try { j = await (await fetch(`${TG.api}/bot${TG.token}/${method}`, o)).json(); } catch (e) { throw new Error('Telegram не отвечает'); }
  if (j && j.ok) return j.result;
  const d = String((j && j.description) || '');
  throw new Error(/unauthorized|not found$/i.test(d) && !/chat|message/i.test(d) ? 'неверный TELEGRAM_BOT_TOKEN' : /chat not found/i.test(d) ? 'канал не найден, проверьте TELEGRAM_CHAT_ID и добавьте туда бота' : /not enough rights|not a member|administrator rights|kicked|forbidden/i.test(d) ? 'бот не может писать в канал, сделайте его админом канала' : clean(d, 120) || 'неизвестная ошибка');
}
const mskLong = t => { const s = new Date(t).toLocaleString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Moscow' }) + ', ' + new Date(t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow' }) + ' МСК'; return s[0].toUpperCase() + s.slice(1); };
function tgText(d, gone) {
  const e = x => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const n = Object.keys(d.pool || {}).length, size = d.mainSize || 12, late = Date.now() > d.startAt + 3 * 3600e3;
  const st = gone ? 'gone' : d.status === 'reg' && !late ? 'reg' : d.status === 'gather' && !late ? 'gather' : 'end';
  const head = { reg: 'Открыта запись на кастомку', gather: 'Лобби открыто, подтвердите готовность', gone: 'Кастомка отменена', end: 'Запись закрыта' }[st];
  const text = [`<b>${head}</b>`, e(mskLong(d.startAt)), d.text ? e(d.text) : '', 'Хост: ' + e(nickOf(accOfUid(d.host)) || d.hostNick || '—'), st === 'reg' ? (n > size ? `Записано: ${n}, основа собрана` : `Записано: ${n} из ${size}`) : ''].filter(Boolean).join('\n');
  const btn = st === 'reg' ? 'Записаться' : st === 'gather' ? 'Зайти в лобби' : '';
  return { text, end: st === 'gone' || st === 'end', markup: { inline_keyboard: btn ? [[{ text: btn, url: SITE + '/r/' + d.code }]] : [] } };
}
async function tgPost(R) {
  const d = R.d;
  if (!tgOn()) throw new Error('Telegram не подключён');
  if (d.tg) throw new Error('карточка уже отправлена');
  const t = tgText(d);
  d.tg = { id: 0, k: t.text, end: false }; // сразу занимаем место, чтобы двойное нажатие не дало двух постов
  try { d.tg.id = (await tg('sendPhoto', { chat_id: TG.chat, caption: t.text, parse_mode: 'HTML', reply_markup: t.markup }, await gameCard(d.startAt))).message_id; } catch (e) { d.tg = null; throw e; }
  saveSoon();
}
async function tgSync(R, gone) {
  const d = R.d;
  if (!tgOn() || !d.tg || !d.tg.id || d.tg.end) return;
  const t = tgText(d, gone);
  if (t.text === d.tg.k) return;
  try { await tg('editMessageCaption', { chat_id: TG.chat, message_id: d.tg.id, caption: t.text, parse_mode: 'HTML', reply_markup: t.markup }); }
  catch (e) { if (/message to edit not found|can't be edited/i.test(e.message)) d.tg.end = true; else if (!/not modified/i.test(e.message)) return; }
  d.tg.k = t.text; if (t.end) d.tg.end = true;
  saveSoon();
}
let tgBusy = false;
setInterval(async () => { if (tgBusy || !tgOn()) return; tgBusy = true; try { for (const R of [...rooms.values()]) await tgSync(R); } finally { tgBusy = false; } }, Number(process.env.TG_TICK_MS) || 20e3).unref();

/* ---------- HTTP ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };
const SEC_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https://steamcommunity.com",
};
function send(res, code, obj) {
  const body = JSON.stringify(obj), h = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', Vary: 'Accept-Encoding', ...SEC_HEADERS };
  // Большие ответы (статистика) сжимаем: на телефоне грузится в несколько раз быстрее
  if (body.length > 4096 && res.req && /gzip/.test(res.req.headers['accept-encoding'] || '')) {
    res.writeHead(code, { ...h, 'Content-Encoding': 'gzip' }); return res.end(zlib.gzipSync(body, { level: 6 }));
  }
  res.writeHead(code, h);
  res.end(body);
}
async function sendCard(res, at) {
  let b; try { b = await gameCard(at); } catch (e) { return send(res, 500, { error: 'Не удалось собрать карточку' }); }
  res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': b.length, 'Cache-Control': 'public, max-age=3600', ...SEC_HEADERS }); res.end(b);
}
function readBody(req, lim = 64e3) {
  return new Promise(resolve => {
    let s = '';
    req.on('data', c => { s += c; if (s.length > lim) { req.destroy(); resolve({}); } });
    req.on('end', () => { try { resolve(s ? JSON.parse(s) : {}); } catch (e) { resolve({}); } });
    req.on('error', () => resolve({}));
  });
}
function sameOrigin(req) {
  const o = req.headers.origin;
  if (!o) return true;
  try { return new URL(o).host === req.headers.host; } catch (e) { return false; }
}
const rate = new Map();
function limited(key, ms) {
  const t = rate.get(key) || 0;
  if (Date.now() - t < ms) return true;
  rate.set(key, Date.now());
  if (rate.size > 5000) rate.clear();
  return false;
}
// Значки для установки сайта на телефон (PNG лежат в icons.js как base64)
let ICONS = {}; try { ICONS = require('./icons.js'); } catch (e) { /* нет значков */ }
// Большие файлы лежат в ветке files на GitHub: сервер сайта маленький, раздавать десятки мегабайт сам он не должен
const BIG_FILES = { '/files/pak07_dir.rar': 'https://raw.githubusercontent.com/dgtdvvtwky-svg/deadlock-draft-/files/pak07_dir.rar' };
function serveStatic(req, res, p) {
  if (Object.hasOwn(BIG_FILES, p)) { res.writeHead(302, { Location: BIG_FILES[p], 'Cache-Control': 'no-cache', ...SEC_HEADERS }); res.end(); return; }
  if (ICONS[p]) { res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400', ...SEC_HEADERS }); res.end(Buffer.from(ICONS[p], 'base64')); return; }
  let f = p === '/' || /^\/r\/[A-Za-z0-9]{4,6}\/?$/.test(p) || /^\/(stats|admin|stream|season|year(\/\d{1,10})?|m\/\d{6,12}|p\/\d{1,10}|h\/\d{1,4})\/?$/.test(p) ? '/index.html' : p;
  if (f.startsWith('/files/')) { try { f = decodeURIComponent(f); } catch (e) { f = '/нет'; } if (f.includes('\0')) f = '/нет'; } // у файлов для скачивания бывают пробелы и кириллица в имени
  f = path.normalize(path.join(PUBLIC_DIR, f));
  if (!f.startsWith(PUBLIC_DIR + path.sep)) { res.writeHead(404); res.end(); return; }
  fs.readFile(f, (err, buf) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', ...SEC_HEADERS }); res.end('Не найдено'); return; }
    const ext = path.extname(f);
    if (ext === '.html' && buf.includes('<!--og-->')) buf = Buffer.from(buf.toString('utf8').replace('<!--og-->', ogTags(req, p)));
    // файлы с ?v= меняют адрес при каждом обновлении, поэтому телефон может держать их в кэше долго
    const versioned = /[?&]v=\d+/.test(req.url || '') || ext === '.webp';
    const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': ext === '.html' ? 'no-cache' : versioned ? 'public, max-age=31536000, immutable' : 'public, max-age=300', Vary: 'Accept-Encoding', ...SEC_HEADERS };
    if (/gzip/.test(req.headers['accept-encoding'] || '') && /^\.(js|css|html|svg|json|txt)$/.test(ext) && buf.length > 1024) {
      const hit = gzCache.get(f);
      let gz = hit && hit.src.equals(buf) ? hit.gz : null;
      if (!gz) { gz = zlib.gzipSync(buf, { level: 9 }); gzCache.set(f, { src: buf, gz }); }
      res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip' });
      return res.end(gz);
    }
    res.writeHead(200, headers);
    res.end(buf);
  });
}
const gzCache = new Map();
// Превью ссылки в Telegram и Discord: для ссылки на комнату пишем время, хоста и сколько записано
function ogTags(req, p) {
  const base = (process.env.RENDER_EXTERNAL_URL || ('https://' + String(req.headers.host || '').replace(/[^\w.:-]/g, ''))).replace(/\/$/, '');
  const e = x => String(x).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  let title = 'Кастомки Deadlock', desc = 'Запись на игры, драфт героев и статистика игроков.', card = '/art/share' + (/^(12|01-(0\d|1[0-4]))/.test(new Date(Date.now() + 3 * 3600e3).toISOString().slice(5, 10)) ? '-ny' : '') + '.jpg';
  const m = /^\/r\/([A-Za-z0-9]{4,6})\/?$/.exec(p), R = m && rooms.get(m[1].toUpperCase());
  const next = p === '/' ? regNext(null) : null, d = R ? R.d : next && next.startAt && next.status === 'reg' ? rooms.get(next.code).d : null;
  if (/^\/stats/.test(p)) { title = 'Статистика кастомок Deadlock'; desc = 'Игроки, герои, матчи и рекорды.'; }
  if (/^\/season/.test(p)) { title = 'Второй сезон кастомок · QissMe'; desc = 'Старт 1 января. Рейтинг начинается с нуля. Итоги первого сезона: чемпионы, таблица и рекорды.'; }
  if (/^\/year/.test(p)) { const a = mainAcc(p.split('/')[2]), n = a && (nickOf(a) || (pnames.get(a) || {}).n); title = n ? n + ': итоги ' + YEAR : 'Итоги ' + YEAR + ' · QissMe Customs'; desc = 'MVP года, номинации, герои и личные итоги каждого игрока.'; }
  if (d) {
    const n = Object.keys(d.pool || {}).length, size = d.mainSize || 12, open = d.status === 'reg' || d.status === 'gather';
    title = d.reg ? 'Кастомка Deadlock' + (d.startAt ? ' · ' + new Date(d.startAt).toLocaleString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow' }) + ' МСК' : '') : 'Драфт Deadlock · комната #' + d.code;
    desc = (d.text ? d.text + (/[.!?…]$/.test(d.text) ? ' ' : '. ') : '') + [d.reg && open ? (n > size ? 'Записано ' + n + ', основа собрана' : 'Записано ' + n + ' из ' + size) : '', 'Хост ' + (nickOf(accOfUid(d.host)) || d.hostNick || '—')].filter(Boolean).join(' · ') + (d.status === 'reg' ? '. Нажмите, чтобы записаться.' : '.');
    if (d.startAt) card = '/api/rooms/' + d.code + '.png';
  }
  return ['<meta property="og:site_name" content="QissMe Customs">', '<meta property="og:type" content="website">', `<meta property="og:title" content="${e(title)}">`, `<meta property="og:description" content="${e(desc)}">`,
    `<meta property="og:image" content="${e(base + card)}">`, '<meta property="og:image:width" content="1280">', '<meta property="og:image:height" content="720">', '<meta name="twitter:card" content="summary_large_image">', `<meta property="og:url" content="${e(base + p)}">`].join('\n');
}

/* ---------- Статистика матчей ----------
   Источник: Deadlock API. Кастомные игры (match_mode 2) ищутся в истории известных игроков;
   «наша» игра — где не меньше STATS_MIN_KNOWN известных игроков (или матч привязан к комнате через бота).
   Базы данных нет: после перезапуска история собирается заново из API. */
const SEED_ACCS = [1353763054, 101236355, 760465647, 1793670006, 480939766, 350674800, 1389015277, 1106190548, 108429065, 1042887739, 1020635607];
// Твинки одного человека: их кастомки засчитываются основному аккаунту { твинк: основной }
const MERGE = { 1793670006: 350674800, 1020635607: 350674800 }; // всё — «теневой)))»
const mainAcc = a => MERGE[Number(a)] || Number(a) || 0;
const STATS_MIN_KNOWN = 4;
const HIST_FROM = Number(process.env.HIST_FROM) || Date.UTC(2026, 9, 1) / 1000; // общие кастомки начались в октябре 2026: история хранится с этого дня и не устаревает
const known = new Set(SEED_ACCS);
const metaSum = new Map();   // match_id -> сводка (наша или нет)
const metaFail = new Map();  // match_id -> { n, next }
const pinned = new Set();    // матчи, добавленные вручную или через бота
const pnames = new Map();    // acc -> { n, av, t }
let statsBusy = false, statsAt = 0, statsReady = false;
const noteAcc = a => { a = Number(a); if (a > 0 && a < 4294967296) known.add(a); };

async function dapiRaw(p) {
  const headers = { Accept: 'application/json', 'User-Agent': 'deadlock-draft/1.0' };
  if (process.env.DEADLOCK_API_KEY) headers['X-API-KEY'] = process.env.DEADLOCK_API_KEY;
  const r = await fetch(DAPI + p, { headers, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('Deadlock API ' + r.status);
  return r.json();
}
function summarize(mi) {
  const P = Array.isArray(mi.players) ? mi.players : [];
  const bySlot = {}; for (const p of P) bySlot[p.player_slot] = p;
  const players = P.map(p => {
    const st = Array.isArray(p.stats) && p.stats.length ? p.stats[p.stats.length - 1] : {};
    return { acc: mainAcc(p.account_id), team: p.team, hero: p.hero_id, k: p.kills | 0, d: p.deaths | 0, a: p.assists | 0,
      nw: p.net_worth | 0, dmg: st.player_damage | 0, heal: (st.player_healing | 0), lh: p.last_hits | 0, lvl: p.level | 0, mvp: Number(p.mvp_rank) || 0 };
  });
  const kv = {};
  for (const p of P) for (const dd of (p.death_details || [])) {
    const k = bySlot[dd.killer_player_slot];
    if (!k || !k.account_id || k.team === p.team) continue;
    const key = mainAcc(k.account_id) + '>' + mainAcc(p.account_id); kv[key] = (kv[key] || 0) + 1;
  }
  return { id: Number(mi.match_id), start: Number(mi.start_time) || 0, dur: Number(mi.duration_s) || 0, win: mi.winning_team, mode: mi.match_mode, players, kv };
}
// Матчи 2026 года лежат рядом с кодом: после перезапуска статистика и итоги есть сразу, даже если Deadlock API молчит
try {
  for (const [id, start, dur, win, mode, P, kv] of JSON.parse(fs.readFileSync(path.join(__dirname, 'history-2026.json'), 'utf8')))
    metaSum.set(id, { id, start, dur, win, mode, kv, players: P.map(([acc, team, hero, k, d, a, nw, dmg, heal, lh, lvl, mvp]) => ({ acc: mainAcc(acc), team, hero, k, d, a, nw, dmg, heal, lh, lvl, mvp })) });
  statsReady = metaSum.size > 0;
} catch (e) { console.error('История 2026 не прочитана: ' + e.message); }
async function loadMatch(id, allowSteam) {
  if (metaSum.has(id)) return metaSum.get(id);
  const f = metaFail.get(id);
  if (f && f.next > Date.now() && !allowSteam) return null;
  try {
    const j = await dapiRaw('/v1/matches/' + id + '/metadata' + (allowSteam ? '' : '?disable_steam=true'));
    const s = summarize(j.match_info || j);
    if (!s.players.length) throw new Error('пусто');
    metaSum.set(id, s); metaFail.delete(id);
    return s;
  } catch (e) {
    const n = (f ? f.n : 0) + 1;
    metaFail.set(id, { n, next: Date.now() + Math.min(6 * 3600e3, n * 15 * 60e3) });
    return null;
  }
}
const humans = s => s.players.filter(p => p.acc).length;
const knownIn = s => s.players.filter(p => known.has(p.acc)).length;
function ours(s) { return pinned.has(s.id) || (s.mode === 2 && humans(s) >= 8 && knownIn(s) >= STATS_MIN_KNOWN); }
function ourMatches() { return [...metaSum.values()].filter(ours).sort((a, b) => b.start - a.start); }
// матчи одного сезона; без номера — текущий, но пока во втором сезоне нет игр, это первый
const inSeason = (list, n) => (n === 'all' ? list : list.filter(s => (s.start < S2_FROM ? 1 : 2) === n));
const seasonArg = (url, list) => { const v = url.searchParams.get('s'); return v === 'all' ? 'all' : v === '1' || v === '2' ? Number(v) : list.some(s => s.start >= S2_FROM) ? 2 : 1; };
const seasonMin = n => (n === 1 ? S1_MIN : LAD_MIN);
function closeKnown() {
  for (let i = 0; i < 4; i++) { let add = false; for (const s of metaSum.values()) if (ours(s)) for (const p of s.players) if (p.acc && !known.has(p.acc)) { known.add(p.acc); add = true; } if (!add) break; }
}
async function scanStats(force) {
  if (statsBusy || (!force && Date.now() - statsAt < 8 * 60e3)) return;
  statsBusy = true; statsAt = Date.now();
  try {
    for (const R of rooms.values()) { for (const p of Object.values(R.d.pool || {})) noteAcc(p.acc); for (const t of ['A', 'B']) if (R.d.cap[t]) noteAcc(R.d.cap[t].acc); }
    const cand = new Set();
    for (const acc of [...known].slice(0, 150)) {
      try {
        const h = await dapi('/v1/players/' + acc + '/match-history', 8 * 60e3);
        for (const m of (Array.isArray(h) ? h : (h.matches || []))) if (m.match_mode === 2 && m.start_time > HIST_FROM) cand.add(Number(m.match_id));
      } catch (e) { /* пропуск */ }
    }
    for (const id of cand) await loadMatch(id, false);
    closeKnown();
    statsReady = true;
  } finally { statsBusy = false; }
}
closeKnown();
setTimeout(() => scanStats(true).catch(() => {}), 5000);
setInterval(() => scanStats(false).catch(() => {}), 10 * 60e3).unref();

async function namesFor(accs) {
  const need = [...new Set(accs)].filter(a => a && (!pnames.has(a) || pnames.get(a).t < Date.now() - 12 * 3600e3));
  for (let i = 0; i < need.length; i += 50) {
    try {
      const v = await dapi('/v1/players/steam?account_ids=' + need.slice(i, i + 50).join(','), 6 * 3600e3);
      for (const p of (Array.isArray(v) ? v : [])) pnames.set(Number(p.account_id), { n: clean(p.personaname, 40), av: httpsUrl(p.avatarmedium) || httpsUrl(p.avatar) || '', t: Date.now() });
    } catch (e) { /* без имён */ }
  }
  const o = {}; for (const a of new Set(accs)) { const x = pnames.get(a), nk = nickOf(a); if (x || nk) o[a] = { n: nk || x.n, av: x ? x.av : '' }; }
  return o;
}
const teamOfAcc = (s, acc) => { const p = s.players.find(x => x.acc === acc); return p ? p.team : null; };
function playerAgg(list) {
  const t = {};
  for (const s of list) for (const p of s.players) {
    if (!p.acc) continue;
    const x = t[p.acc] || (t[p.acc] = { acc: p.acc, g: 0, w: 0, k: 0, d: 0, a: 0, dmg: 0, mvp: 0, top3: 0, heroes: {} });
    x.g++; if (p.team === s.win) x.w++; x.k += p.k; x.d += p.d; x.a += p.a; x.dmg += p.dmg;
    if (p.mvp === 1) x.mvp++; if (p.mvp >= 1 && p.mvp <= 3) x.top3++;
    x.heroes[p.hero] = (x.heroes[p.hero] || 0) + 1;
  }
  return t;
}
// очная статистика: a против b (в разных командах)
function h2h(list, a, b) {
  const r = { a, b, g: 0, aw: 0, bw: 0, ak: 0, bk: 0, last: null };
  for (const s of list) {
    const ta = teamOfAcc(s, a), tb = teamOfAcc(s, b);
    if (ta === null || tb === null || ta === tb) continue;
    r.g++; if (s.win === ta) r.aw++; else if (s.win === tb) r.bw++;
    const ak = s.kv[a + '>' + b] || 0, bk = s.kv[b + '>' + a] || 0;
    r.ak += ak; r.bk += bk;
    if (!r.last) r.last = { id: s.id, start: s.start, ak, bk, aw: s.win === ta };
  }
  return r;
}
const slim = s => ({ id: s.id, start: s.start, dur: s.dur, win: s.win, mvp: (s.players.find(p => p.mvp === 1) || {}).acc || 0,
  t0: s.players.filter(p => p.team === 0).map(p => p.acc), t1: s.players.filter(p => p.team === 1).map(p => p.acc),
  h0: s.players.filter(p => p.team === 0).map(p => p.hero), h1: s.players.filter(p => p.team === 1).map(p => p.hero) });
// Сводка по героям в наших кастомках: сколько раз брали, винрейт, средние показатели
function heroAgg(list) {
  const t = {};
  for (const s of list) for (const p of s.players) {
    if (!p.hero) continue;
    const x = t[p.hero] || (t[p.hero] = { id: p.hero, g: 0, w: 0, k: 0, d: 0, a: 0, dmg: 0, nw: 0, pl: new Set() });
    x.g++; if (p.team === s.win) x.w++; x.k += p.k; x.d += p.d; x.a += p.a; x.dmg += p.dmg; x.nw += p.nw; if (p.acc) x.pl.add(p.acc);
  }
  return Object.values(t).map(x => ({ ...x, pl: x.pl.size })).sort((a, b) => b.g - a.g || b.w - a.w);
}
// Рекорды одной игры и серии побед; acc — только для этого игрока
function recordsOf(list, acc) {
  const best = {}; const put = (key, v, s, p) => { if (v > 0 && (!best[key] || v > best[key].v)) best[key] = { v, id: s.id, start: s.start, acc: p ? p.acc : 0, hero: p ? p.hero : 0 }; };
  for (const s of list) {
    for (const p of s.players) {
      if (!p.acc || (acc && p.acc !== acc)) continue;
      put('k', p.k, s, p); put('a', p.a, s, p); put('dmg', p.dmg, s, p); put('nw', p.nw, s, p); put('heal', p.heal, s, p);
      put('kda', Math.round(((p.k + p.a) / Math.max(1, p.d)) * 10) / 10, s, p);
    }
    if (!acc || s.players.some(p => p.acc === acc)) put('dur', s.dur, s, null);
  }
  // Серии побед: по каждому игроку подряд с самой старой игры
  const streak = {}, cur = {};
  for (const s of [...list].sort((a, b) => a.start - b.start)) for (const p of s.players) {
    if (!p.acc || (acc && p.acc !== acc)) continue;
    if (p.team === s.win) { cur[p.acc] = (cur[p.acc] || 0) + 1; if (!streak[p.acc] || cur[p.acc] > streak[p.acc].v) streak[p.acc] = { v: cur[p.acc], acc: p.acc, start: s.start, id: s.id }; } else cur[p.acc] = 0;
  }
  const ws = Object.values(streak).sort((a, b) => b.v - a.v)[0];
  if (ws) best.streak = ws;
  if (acc) best.now = cur[acc] || 0;
  return best;
}
// Рейтинг: процент побед, но чем меньше игр, тем ближе он к 50% (как будто сыграно ещё 20 игр с половиной побед).
// Меньше LAD_MIN игр — место ниже всех, у кого игр хватает
const LAD_MIN = 5;
const ladScore = x => (x.w + 10) / (x.g + 20);
const ladder = (list, min = LAD_MIN) => Object.values(playerAgg(list)).sort((a, b) => (b.g >= min) - (a.g >= min) || ladScore(b) - ladScore(a) || b.g - a.g || b.mvp - a.mvp);

/* Достижения: три ступени, всё считается по матчам кастомок. v — сколько есть, s — пороги */
const ACH = [['games', [10, 25, 50]], ['wins', [5, 15, 30]], ['mvp', [1, 5, 10]], ['streak', [3, 5, 10]], ['heroes', [5, 10, 20]], ['main', [5, 10, 20]], ['kills', [15, 20, 30]], ['help', [20, 30, 40]], ['dmg', [50000, 100000, 200000]], ['clean', [1, 2, 3]], ['long', [2700, 3600, 4800]], ['mate', [5, 10, 15]]];
function achOf(list, acc, tot, heroes, mates, recs) {
  const v = { games: tot.g, wins: tot.w, mvp: tot.mvp, streak: recs.streak ? recs.streak.v : 0, heroes: heroes.length, main: Math.max(0, ...heroes.map(h => h.g)), kills: recs.k ? recs.k.v : 0, help: recs.a ? recs.a.v : 0, dmg: recs.dmg ? recs.dmg.v : 0, clean: 0, long: 0, mate: Math.max(0, ...Object.values(mates).map(m => m.g)) };
  for (const s of list) { const x = s.players.find(y => y.acc === acc); if (x && x.team === s.win) { if (!x.d && s.dur > 600) v.clean++; v.long = Math.max(v.long, s.dur); } }
  return ACH.map(([id, s]) => ({ id, v: v[id], s, l: s.filter(n => v[id] >= n).length }));
}

// достижения копятся за всё время, сезоны их не сбрасывают
function achAll(mine, acc) {
  const me = playerAgg(mine)[acc] || { g: 0, w: 0, mvp: 0, heroes: {} }, mates = {};
  for (const s of mine) { const t = teamOfAcc(s, acc); for (const x of s.players) if (x.acc && x.acc !== acc && x.team === t) (mates[x.acc] = mates[x.acc] || { g: 0 }).g++; }
  return achOf(mine, acc, me, Object.values(me.heroes).map(g => ({ g })), mates, recordsOf(mine, acc));
}

/* ---------- Лобби через бота Deadlock API ---------- */
const BOT_REG = { eu: 'europe', ru: 'eu_east', na: 'us_east', sa: 'south_america', as: 'singapore', oc: 'australia' };
async function botLobby(R) {
  const self = (process.env.RENDER_EXTERNAL_URL || process.env.PUBLIC_URL || '').replace(/\/$/, '');
  const body = { game_mode: 'normal', server_region: BOT_REG[R.d.lobby.region] || 'europe' };
  if (/^https:\/\//.test(self)) body.callback_url = self + '/api/dlcb/' + R.d.code;
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'deadlock-draft/1.0' };
  if (process.env.DEADLOCK_API_KEY) headers['X-API-KEY'] = process.env.DEADLOCK_API_KEY;
  const r = await fetch(DAPI + '/v1/matches/custom/create', { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(60000) });
  const txt = await r.text();
  let j = {}; try { j = JSON.parse(txt); } catch (e) { /* не JSON */ }
  if (!r.ok || !j.party_code) throw new Error(r.status === 429 ? 'Бот занят: лимит Deadlock API, попробуйте через несколько минут' : 'Бот не смог создать лобби (' + r.status + ')');
  R.d.party = { id: String(j.party_id || ''), secret: String(j.callback_secret || ''), at: Date.now(), match: 0 };
  R.d.lobby.code = clean(String(j.party_code), 24);
  watchParty(R.d.code);
}
// подстраховка, если колбэк не придёт: спрашиваем номер матча по party_id
function watchParty(code, n = 0) {
  setTimeout(async () => {
    const R = rooms.get(code); if (!R || !R.d.party || R.d.party.match || n > 30) return;
    try { const j = await dapiRaw('/v1/matches/custom/' + encodeURIComponent(R.d.party.id) + '/match-id'); const id = Number(j && (j.match_id || j.matchId)); if (id) return setMatch(R, id); } catch (e) { /* ещё нет */ }
    watchParty(code, n + 1);
  }, 4 * 60e3);
}
function setMatch(R, id) {
  if (!id || !R.d.party) return;
  R.d.party.match = id; pinned.add(id); R.d.updatedAt = Date.now(); broadcast(R); saveSoon();
  pollMatch(id, 0);
}
function pollMatch(id, n) {
  const wait = [20, 10, 10, 15, 20, 30, 45, 60][n];
  if (wait === undefined) return;
  setTimeout(async () => { const s = await loadMatch(id, n >= 2); if (s) { closeKnown(); return; } pollMatch(id, n + 1); }, wait * 60e3).unref();
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  const M = req.method;

  if (p === '/healthz') return send(res, 200, { ok: true, rooms: rooms.size });
  if (p === '/auth/steam' && M === 'GET') {
    const back = url.searchParams.get('back') || '';
    if (/^\/r\/[A-Z0-9]{4,6}$/.test(back)) res.setHeader('Set-Cookie', `dlk_back=${back}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600`);
    return steamLogin(req, res);
  }
  if (p === '/auth/steam/return' && M === 'GET') return steamReturn(req, res, url);

  if (!p.startsWith('/api/')) return serveStatic(req, res, p);
  let cb = /^\/api\/dlcb\/([A-Z0-9]{4,6})(\/settings)?$/.exec(p);
  if (cb && M === 'POST') {
    const R = rooms.get(cb[1]);
    const b = await readBody(req);
    if (!R || !R.d.party || !R.d.party.secret || req.headers['x-callback-secret'] !== R.d.party.secret) return send(res, 403, { error: 'нет' });
    if (!cb[2]) { const id = Number(b && (b.match_id || b.matchId || (b.match && b.match.match_id))); if (id) setMatch(R, id); }
    return send(res, 200, { ok: true });
  }
  if (M === 'POST' && !sameOrigin(req)) return send(res, 403, { error: 'Запрос с чужого сайта' });
  const u = getUser(req, res);
  saw(u.uid);

  if (p === '/api/me' && M === 'GET') return send(res, 200, { user: publicUser(u) });
  if (p === '/api/me' && M === 'POST') {
    const b = await readBody(req);
    const nick = clean(b.nick, 24);
    if (!nick) return send(res, 400, { error: 'Ник не может быть пустым' });
    u.nick = nick;
    writeSession(req, res, u);
    return send(res, 200, { user: publicUser(u) });
  }
  if (p === '/api/logout' && M === 'POST') {
    writeSession(req, res, { uid: 'g:' + crypto.randomBytes(9).toString('base64url'), nick: u.nick || '', avatar: '', acc: null });
    return send(res, 200, { ok: true });
  }
  if (p === '/api/flags' && M === 'GET') return send(res, 200, flagsPub(u));
  if (p.startsWith('/api/admin')) {
    if (!canModerate(u)) return send(res, 403, { error: 'Только для админа' });
    if (p === '/api/admin' && M === 'GET') {
      const people = knownPeople();
      const nm = await namesFor(people.map(x => x.acc).filter(Boolean));
      for (const x of people) if (x.acc && nm[x.acc]) { x.steamName = nm[x.acc].n; if (!x.avatar) x.avatar = nm[x.acc].av; }
      return send(res, 200, { state: admin, people });
    }
    if (p === '/api/admin/rooms' && M === 'GET') {
      // Копия открытых комнат для браузера владельца: после перезапуска сервера он вернёт их обратно
      if (!isAdmin(u)) return send(res, 403, { error: 'Только для владельца сайта' });
      const list = [...rooms.values()].map(R => R.d).filter(d => Date.now() - d.updatedAt < 24 * 3600e3 || regAlive(d)).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 60);
      return send(res, 200, { boot: BOOT, at: Date.now(), rooms: list });
    }
    const b = await readBody(req, p === '/api/admin/rooms' ? 4e6 : 64e3);
    if (p === '/api/admin/rooms' && M === 'POST') {
      if (!isAdmin(u)) return send(res, 403, { error: 'Только для владельца сайта' });
      const at = Number(b.at) || 0;
      if (!(at < BOOT)) return send(res, 200, { ok: true, restored: 0 });
      let n = 0;
      for (const d of (Array.isArray(b.rooms) ? b.rooms : []).slice(0, 60)) {
        if (!d || typeof d !== 'object' || !/^[A-Z0-9]{4,6}$/.test(String(d.code)) || rooms.has(d.code) || !Array.isArray(d.seq) || !d.cap || !d.names) continue;
        if (!(Date.now() - Number(d.updatedAt) < 24 * 3600e3 || regAlive(d))) continue;
        d.pool = d.pool && typeof d.pool === 'object' ? d.pool : {};
        d.pd = d.pd || { on: false, order: 'snake', size: 6, picks: [] };
        d.acts = Array.isArray(d.acts) ? d.acts : [];
        d.file = fileOf(d.file) || null;
        d.lobby = d.lobby || { code: '', region: 'eu', note: '', slots: {}, ready: { A: false, B: false } };
        if (d.timer && (d.status === 'draft' || d.status === 'pdraft')) d.turnAt = Date.now();
        const R = { d, clients: new Set(), tm: null };
        rooms.set(d.code, R); schedule(R); n++;
      }
      if (n) { logA(u, 'вернул комнаты после перезапуска', String(n)); saveAdmin(); saveSoon(); }
      return send(res, 200, { ok: true, restored: n });
    }
    if (p === '/api/admin/hero' && M === 'POST') {
      const id = clean(b.id, 40);
      if (!rosterIds.has(id)) return send(res, 400, { error: 'Неизвестный герой' });
      const off = new Set(admin.heroOff || []);
      if (b.off === false) off.delete(id); else off.add(id);
      admin.heroOff = [...off];
      const hn = (roster.find(x => x.id === id) || {}).name || id;
      logA(u, b.off === false ? 'включил героя' : 'выключил героя', hn);
      saveAdmin();
      return send(res, 200, { ok: true, state: admin });
    }
    if (p === '/api/admin/hosts' && M === 'POST') {
      {
        const acc = Number(b.acc) || 0;
        if (!acc) return send(res, 400, { error: 'Нет аккаунта' });
        admin.hosts = admin.hosts || {};
        if (b.on === false) delete admin.hosts[acc]; else admin.hosts[acc] = { nick: clean(b.nick, 40), at: Date.now() };
        logA(u, b.on === false ? 'снял право хоста' : 'дал право хоста', nickOf(acc) || clean(b.nick, 40) || 'игрок ' + acc);
      }
      saveAdmin();
      return send(res, 200, { ok: true, state: admin });
    }
    if (p === '/api/admin/tg' && M === 'POST') {
      if (!tgOn()) return send(res, 400, { error: 'Сначала добавьте TELEGRAM_BOT_TOKEN и TELEGRAM_CHAT_ID в настройках Render' });
      try {
        const bot = await tg('getMe', {}), chat = await tg('getChat', { chat_id: TG.chat }), mb = await tg('getChatMember', { chat_id: TG.chat, user_id: bot.id });
        const can = mb.status === 'administrator' ? chat.type !== 'channel' || mb.can_post_messages !== false : mb.status === 'member' && chat.type !== 'channel';
        return send(res, 200, can ? { ok: true, title: clean(chat.title || chat.username, 60) } : { error: 'Бот видит «' + clean(chat.title || chat.username, 60) + '», но не может туда писать: сделайте его админом' });
      } catch (e) { return send(res, 200, { error: 'Не получилось: ' + e.message }); }
    }
    if (p === '/api/admin/noshow' && M === 'POST') {
      const acc = Number(b.acc) || 0;
      if (!acc) return send(res, 400, { error: 'Нет аккаунта' });
      if (admin.noshow) delete admin.noshow[acc];
      logA(u, 'сбросил неявки', nickOf(acc) || clean(b.nick, 40) || 'игрок ' + acc);
      saveAdmin();
      return send(res, 200, { ok: true, state: admin });
    }
    if (p === '/api/admin/ann' && M === 'POST') {
      const text = clean(b.text, 200), days = [1, 3, 7].includes(Number(b.days)) ? Number(b.days) : 0;
      admin.ann = text ? { text, url: streamUrl(b.url), at: Date.now(), until: days ? Date.now() + days * 864e5 : 0 } : null;
      logA(u, text ? 'опубликовал объявление' : 'убрал объявление', text);
      saveAdmin();
      return send(res, 200, { ok: true, state: admin });
    }
    if (p === '/api/admin/mod' && M === 'POST') {
      if (!isAdmin(u)) return send(res, 403, { error: 'Выдавать админку может только владелец сайта' });
      const acc = Number(b.acc);
      if (!(acc > 0 && acc < 4294967296)) return send(res, 400, { error: 'Админку можно выдать только игроку со Steam' });
      if (ADMIN_ACCS.has(acc)) return send(res, 400, { error: 'Это владелец сайта' });
      admin.mods = admin.mods || {};
      if (b.on === false) delete admin.mods[acc];
      else { admin.mods[acc] = { nick: clean(b.nick, 40), at: Date.now() }; delete admin.bans['a:' + acc]; }
      logA(u, b.on === false ? 'снял админку' : 'выдал админку', nickOf(acc) || clean(b.nick, 40) || 'игрок ' + acc);
      saveAdmin();
      return send(res, 200, { ok: true, state: admin });
    }
    if (p === '/api/admin/closeall' && M === 'POST') {
      if (!isAdmin(u)) return send(res, 403, { error: 'Закрыть все комнаты может только владелец сайта' });
      let n = 0;
      for (const R of [...rooms.values()]) { clearTimeout(R.tm); broadcast(R, 'deleted'); rooms.delete(R.d.code); n++; }
      saveSoon(); logA(u, 'закрыл все комнаты', String(n)); saveAdmin();
      return send(res, 200, { ok: true, closed: n, state: admin });
    }
    if (p === '/api/admin/restore' && M === 'POST') {
      if (!isAdmin(u)) return send(res, 200, { ok: true, restored: false, state: admin });
      const a = cleanAdmin(b.state);
      if (a.v > admin.v) { admin = a; fs.writeFile(ADMIN_FILE, JSON.stringify(admin), () => {}); for (const k of Object.keys(admin.bans)) kickBanned(k); return send(res, 200, { ok: true, restored: true, state: admin }); }
      return send(res, 200, { ok: true, restored: false, state: admin });
    }
    if (p === '/api/admin/ban' && M === 'POST') {
      const acc = Number(b.acc) || null, uid = clean(b.uid, 40);
      const key = acc ? 'a:' + acc : uid ? 'u:' + uid : '';
      if (!key) return send(res, 400, { error: 'Не указан игрок' });
      if (acc && ADMIN_ACCS.has(acc)) return send(res, 400, { error: 'Нельзя забанить владельца сайта' });
      if (acc && admin.mods && admin.mods[acc] && b.on !== false) return send(res, 400, { error: 'Сначала снимите с него админку' });
      const who = (acc && nickOf(acc)) || clean(b.nick, 40) || (admin.bans[key] && admin.bans[key].nick) || (acc ? 'игрок ' + acc : 'гость');
      const days = [1, 3, 7, 30].includes(Number(b.days)) ? Number(b.days) : 0;
      if (b.on === false) delete admin.bans[key];
      else { admin.bans[key] = { nick: clean(b.nick, 40), reason: clean(b.reason, 120), at: Date.now(), until: days ? Date.now() + days * 864e5 : 0, acc, uid: acc ? '' : uid }; kickBanned(key); }
      logA(u, b.on === false ? 'разбанил' : days ? 'забанил на ' + days + ' дн.' : 'забанил навсегда', who + (b.on !== false && clean(b.reason, 120) ? ' · ' + clean(b.reason, 120) : ''));
      saveAdmin();
      return send(res, 200, { ok: true, state: admin });
    }
    if (p === '/api/admin/streamer' && M === 'POST') {
      const acc = Number(b.acc);
      if (!(acc > 0 && acc < 4294967296)) return send(res, 400, { error: 'Стримером можно сделать только игрока, вошедшего через Steam' });
      if (b.on === false) delete admin.streamers[acc];
      else admin.streamers[acc] = { nick: clean(b.nick, 40), url: streamUrl(b.url), at: (admin.streamers[acc] && admin.streamers[acc].at) || Date.now() };
      logA(u, b.on === false ? 'снял стримера' : 'сделал стримером', nickOf(acc) || clean(b.nick, 40) || 'игрок ' + acc);
      saveAdmin();
      return send(res, 200, { ok: true, state: admin });
    }
    if (p === '/api/admin/nick' && M === 'POST') {
      const acc = Number(b.acc);
      if (!(acc > 0 && acc < 4294967296)) return send(res, 400, { error: 'Ник на сайте можно задать только игроку со Steam' });
      const nk = clean(b.nick, 24);
      admin.nicks = admin.nicks || {};
      const old = nickOf(acc);
      if (nk) admin.nicks[acc] = nk; else delete admin.nicks[acc];
      logA(u, nk ? 'сменил ник' : 'сбросил ник', (old || 'игрок ' + acc) + (nk ? ' → ' + nk : ''));
      saveAdmin();
      for (const R of rooms.values()) if (Object.values(R.d.pool || {}).some(x => x.acc === acc) || [R.d.cap.A, R.d.cap.B].some(x => x && x.acc === acc)) broadcast(R);
      return send(res, 200, { ok: true, state: admin, nick: nickOf(acc) });
    }
    return send(res, 404, { error: 'Нет такого действия' });
  }
  if (p === '/api/heroes' && M === 'GET') return send(res, 200, { heroes: roster, source: rosterSource });
  if (p === '/api/meta' && M === 'GET') return send(res, 200, await heroMeta());
  if (p === '/api/img' && M === 'GET') return proxyImg(req, res, url.searchParams.get('u'));
  if (p === '/api/stats' && M === 'GET') {
    scanStats(false).catch(() => {});
    const days = [7, 30].includes(Number(url.searchParams.get('days'))) ? Number(url.searchParams.get('days')) : 0;
    const every = ourMatches(), sn = seasonArg(url, every);
    const list = inSeason(every, sn).filter(s => !days || s.start * 1000 > Date.now() - days * 864e5);
    const agg = ladder(list, days ? LAD_MIN : seasonMin(sn));
    const rec = recordsOf(list, 0);
    const nm = await namesFor([...agg.map(x => x.acc), ...Object.values(rec).map(r => r.acc).filter(Boolean)]);
    return send(res, 200, { season: sn, minG: days ? LAD_MIN : seasonMin(sn), has2: every.some(s => s.start >= S2_FROM), s2: S2_FROM * 1000, ready: statsReady, scanning: statsBusy, matches: list.slice(0, 600).map(slim), players: agg, heroes: heroAgg(list), records: rec, names: nm });
  }
  if (p === '/api/season/1' && M === 'GET') {
    // Итоги закрытого первого сезона
    const list = inSeason(ourMatches(), 1), j = yearSum.general(list, YEAR), lad = ladder(list, S1_MIN).filter(x => x.g >= S1_MIN), rec = recordsOf(list, 0);
    const table = lad.slice(0, 10).map(({ heroes, ...x }) => x);
    return send(res, 200, { ...j, from: list.length ? list[list.length - 1].start : 0, to: list.length ? list[0].start : 0, ranked: lad.length, table, records: rec, s2: S2_FROM * 1000,
      names: await namesFor([...j.mvp, ...j.awards, ...table, ...Object.values(rec)].filter(Boolean).flatMap(x => [x.acc, x.acc2]).filter(Boolean)) });
  }
  const ym = /^\/api\/year(?:\/(\d{1,10}))?$/.exec(p);
  if (ym && M === 'GET') {
    // Итоги года: общие или одного игрока
    const all = ourMatches(), acc = mainAcc(ym[1]);
    if (!ym[1]) { const j = yearSum.general(all, YEAR); return send(res, 200, { ...j, names: await namesFor([...j.mvp, ...j.awards, ...Object.values(j.moments)].filter(Boolean).flatMap(x => [x.acc, x.acc2]).filter(Boolean)) }); }
    const ly = all.filter(s => new Date(s.start * 1000 + 3 * 3600e3).getUTCFullYear() === YEAR), lad = ladder(ly, S1_MIN).filter(x => x.g >= S1_MIN), j = yearSum.personal(all, YEAR, acc, lad.findIndex(x => x.acc === acc) + 1, lad.length);
    return send(res, 200, { ...j, isMe: !!u.acc && mainAcc(u.acc) === acc, names: await namesFor([acc, ...['mate', 'luck', 'rival', 'vic', 'nem'].map(k => j[k] && j[k].acc), ...(j.awards || []).map(x => x.acc2)].filter(Boolean)) });
  }
  let hm = /^\/api\/stats\/hero\/(\d{1,4})$/.exec(p);
  if (hm && M === 'GET') {
    // Страница героя: как он играет в наших кастомках и кто на нём лучше всех
    const id = Number(hm[1]), every = ourMatches(), sn = seasonArg(url, every), list = inSeason(every, sn);
    const all = heroAgg(list), me = all.find(x => x.id === id) || { id, g: 0, w: 0, k: 0, d: 0, a: 0, dmg: 0, nw: 0, pl: 0 };
    const pl = {};
    for (const s of list) for (const x of s.players) {
      if (x.hero !== id || !x.acc) continue;
      const r = pl[x.acc] || (pl[x.acc] = { acc: x.acc, g: 0, w: 0, k: 0, d: 0, a: 0, dmg: 0, mvp: 0 });
      r.g++; if (x.team === s.win) r.w++; r.k += x.k; r.d += x.d; r.a += x.a; r.dmg += x.dmg; if (x.mvp === 1) r.mvp++;
    }
    const best = Object.values(pl).sort((a, b) => b.g - a.g || b.w - a.w).slice(0, 30);
    const games = list.filter(s => s.players.some(x => x.hero === id)).slice(0, 30).map(s => { const x = s.players.find(y => y.hero === id); return { ...slim(s), who: x }; });
    const total = list.length;
    const nm = await namesFor([...best.map(b => b.acc), ...games.map(g => g.who.acc)]);
    return send(res, 200, { season: sn, has2: every.some(s => s.start >= S2_FROM), hero: me, rank: all.findIndex(x => x.id === id) + 1, heroes: all.length, total, best, games, names: nm });
  }
  let sm = /^\/api\/stats\/match\/(\d{6,12})$/.exec(p);
  if (sm && M === 'GET') {
    const id = Number(sm[1]);
    const s = metaSum.get(id) || await loadMatch(id, false);
    if (!s) return send(res, 404, { error: 'Матч пока не найден в Deadlock API. Данные появляются через 5–120 минут после игры' });
    const nm = await namesFor(s.players.map(p => p.acc));
    return send(res, 200, { match: s, ours: ours(s), names: nm });
  }
  if (p === '/api/me/fav' && M === 'POST') {
    // Витрина профиля: игрок сам выбирает 3 любимых героев
    if (!u.acc) return send(res, 403, { error: 'Войдите через Steam, чтобы настроить профиль' });
    if (limited('fav:' + u.uid, 1500)) return send(res, 429, { error: 'Слишком часто' });
    const b = await readBody(req);
    const ok = new Set(roster.map(h => h.heroId).filter(Boolean));
    const ids = [...new Set((Array.isArray(b.heroes) ? b.heroes : []).map(Number).filter(n => ok.has(n)))].slice(0, 3);
    const a = mainAcc(u.acc);
    admin.fav = admin.fav || {};
    if (ids.length) admin.fav[a] = ids; else delete admin.fav[a];
    saveAdmin();
    return send(res, 200, { ok: true, fav: ids });
  }
  if (p === '/api/stats/add' && M === 'POST') {
    if (limited('addm:' + u.uid, 20000)) return send(res, 429, { error: 'Слишком часто, подождите немного' });
    const b = await readBody(req);
    const id = Number(String(b.id || '').replace(/\D/g, ''));
    if (!(id > 100000 && id < 1e12)) return send(res, 400, { error: 'Нужен номер матча Deadlock' });
    const s = await loadMatch(id, true);
    if (!s) return send(res, 404, { error: 'Матч пока не найден. Попробуйте позже: данные появляются через 5–120 минут после игры' });
    pinned.add(id); closeKnown();
    return send(res, 200, { ok: true, id });
  }
  sm = /^\/api\/stats\/player\/(\d{1,10})$/.exec(p);
  if (sm && M === 'GET') {
    const acc = mainAcc(sm[1]);
    const every = ourMatches(), mine = every.filter(s => s.players.some(x => x.acc === acc)), sn = seasonArg(url, mine), list = inSeason(mine, sn);
    const me = playerAgg(list)[acc] || { acc, g: 0, w: 0, k: 0, d: 0, a: 0, dmg: 0, mvp: 0, top3: 0, heroes: {} };
    const opp = new Set(), mates = {};
    for (const s of list) { const t = teamOfAcc(s, acc); for (const x of s.players) { if (!x.acc || x.acc === acc) continue; if (x.team !== t) opp.add(x.acc); else { const m = mates[x.acc] || (mates[x.acc] = { acc: x.acc, g: 0, w: 0 }); m.g++; if (s.win === t) m.w++; } } }
    const rivals = [...opp].map(b => h2h(list, acc, b)).filter(r => r.g).sort((a, b) => (b.ak + b.bk) - (a.ak + a.bk) || b.g - a.g).slice(0, 12);
    const mt = Object.values(mates).sort((a, b) => b.g - a.g).slice(0, 8);
    const games = list.slice(0, 40).map(s => { const x = s.players.find(y => y.acc === acc); return { ...slim(s), me: x }; });
    // Пул героев в кастомках и средние показатели, как вкладка героев на StatLocker
    const hs = {}; let nw = 0, dur = 0, heal = 0, place = 0, pn = 0; const places = {};
    for (const s of list) {
      const x = s.players.find(y => y.acc === acc); if (!x) continue;
      const h = hs[x.hero] || (hs[x.hero] = { id: x.hero, g: 0, w: 0, k: 0, d: 0, a: 0, dmg: 0, nw: 0, last: 0 });
      h.g++; if (x.team === s.win) h.w++; h.k += x.k; h.d += x.d; h.a += x.a; h.dmg += x.dmg; h.nw += x.nw; h.last = Math.max(h.last, s.start);
      nw += x.nw; heal += x.heal; dur += s.dur;
      if (x.mvp > 0) { place += x.mvp; pn++; places[x.mvp] = (places[x.mvp] || 0) + 1; }
    }
    const common = Object.entries(places).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
    const extra = { nw, heal, dur, avgPlace: pn ? +(place / pn).toFixed(1) : 0, commonPlace: common ? Number(common[0]) : 0 };
    const heroes = Object.values(hs).sort((a, b) => b.g - a.g || b.w - a.w);
    const [nm, prof] = await Promise.all([namesFor([acc, ...rivals.map(r => r.b), ...mt.map(m => m.acc), ...games.map(g => g.mvp)]), playerInfo(acc).then(pi => (pi && nickOf(acc) ? { ...pi, steamName: pi.name, name: nickOf(acc) } : pi)).catch(() => null)]);
    const adm = canModerate(u) ? { banned: banOn(admin.bans['a:' + acc]), streamer: admin.streamers[acc] || null, nsUntil: nsBlock(acc) } : null;
    const s1l = ladder(inSeason(every, 1), S1_MIN).filter(x => x.g >= S1_MIN), s1p = s1l.findIndex(x => x.acc === acc) + 1, s1m = Math.max(0, ...s1l.map(x => x.mvp));
    const seas1 = s1p ? { place: s1p, of: s1l.length, mvp: !!s1m && s1l[s1p - 1].mvp === s1m } : null;
    const minG = seasonMin(sn), lad = ladder(inSeason(every, sn), minG).filter(x => x.g >= minG), lplace = lad.findIndex(x => x.acc === acc) + 1;
    const favSet = ((admin.fav && admin.fav[acc]) || []).filter(Boolean);
    const fav = favSet.length ? favSet : heroes.slice(0, 3).map(h => h.id);
    const recs = recordsOf(list, acc);
    return send(res, 200, { acc, isMe: !!u.acc && mainAcc(u.acc) === acc, fav, favAuto: !favSet.length, ach: achAll(mine, acc), season: sn, has2: every.some(s => s.start >= S2_FROM), seas1, place: lplace, ladderN: lad.length, minG, records: recs, total: { ...me, ...extra }, heroes, rivals, mates: mt, games, names: nm, ready: statsReady, profile: prof, streamer: admin.streamers[acc] ? { url: admin.streamers[acc].url } : null, noshow: nsList(acc).length, mvpVotes: (admin.mvpv && admin.mvpv[acc]) || 0, admin: adm });
  }
  if (p === '/api/stats/vs' && M === 'GET') {
    // «Сравнить со мной»: сколько вместе в одной команде и друг против друга
    const a = mainAcc(url.searchParams.get('a')), b = mainAcc(url.searchParams.get('b'));
    if (!a || !b || a === b) return send(res, 400, { error: 'Нужны два разных игрока' });
    const list = ourMatches(), tog = { g: 0, w: 0, last: null };
    for (const s of list) { const ta = teamOfAcc(s, a), tb = teamOfAcc(s, b); if (ta === null || ta !== tb) continue; tog.g++; if (s.win === ta) tog.w++; if (!tog.last) tog.last = { id: s.id, start: s.start, w: s.win === ta }; }
    return send(res, 200, { tog, vs: h2h(list, a, b) });
  }
  if (p === '/api/stats/h2h' && M === 'GET') {
    const A = String(url.searchParams.get('a') || '').split(',').map(mainAcc).filter(Boolean).slice(0, 6);
    const B = String(url.searchParams.get('b') || '').split(',').map(mainAcc).filter(Boolean).slice(0, 6);
    const list = ourMatches();
    const pairs = [];
    for (const a of A) for (const b of B) { const r = h2h(list, a, b); if (r.g) pairs.push(r); }
    pairs.sort((x, y) => (y.ak + y.bk) - (x.ak + x.bk) || y.g - x.g);
    const top = pairs.slice(0, 6);
    const nm = await namesFor(top.flatMap(r => [r.a, r.b]));
    return send(res, 200, { pairs: top, names: nm });
  }

  let m = /^\/api\/player\/(\d{1,10})$/.exec(p);
  if (m && M === 'GET') {
    const acc = Number(m[1]);
    if (!acc) return send(res, 400, { error: 'Неверный id' });
    const pi = await playerInfo(acc);
    return send(res, 200, pi && nickOf(acc) ? { ...pi, steamName: pi.name, name: nickOf(acc) } : pi);
  }

  if (p === '/api/stream' && M === 'GET') {
    // Экран для стрима: идущий драфт, сначала кастомка по записи, потом быстрый драфт хоста, админа или стримера. Быстрые драфты посторонних не показываем
    const q = clean(url.searchParams.get('room'), 6).toUpperCase();
    const own = d => { const acc = accOfUid(d.host); return !!d.mainSize || canHostReg({ uid: d.host, acc }) || !!(admin.streamers && admin.streamers[acc]); };
    const live = d => ['pdraft', 'wait', 'draft'].includes(d.status) || (d.status === 'done' && Date.now() - d.turnAt < 60e3);
    const R = q ? rooms.get(q) : [...rooms.values()].filter(x => x.d.status !== 'reg' && Date.now() - x.d.updatedAt < 6 * 3600e3 && own(x.d)).sort((a, b) => live(b.d) - live(a.d) || !!b.d.mainSize - !!a.d.mainSize || b.d.createdAt - a.d.createdAt)[0];
    return send(res, 200, { code: R ? R.d.code : '' });
  }
  if (p === '/api/rooms' && M === 'GET') {
    const list = [...rooms.values()].sort((a, b) => b.d.createdAt - a.d.createdAt).slice(0, 20)
      .map(R => ({ code: R.d.code, names: R.d.names, status: R.d.status, createdAt: R.d.createdAt, startAt: R.d.startAt || 0, hostNick: nickOf(accOfUid(R.d.host)) || R.d.hostNick, viewers: viewers(R).length, imm: !!R.d.imm, n: Object.keys(R.d.pool || {}).length, size: R.d.mainSize || 12, parent: R.d.parent || '' }));
    return send(res, 200, { rooms: list, reg: regNext(u), now: Date.now() });
  }
  if (p === '/api/rooms' && M === 'POST') {
    if (!u.nick) return send(res, 400, { error: 'Сначала укажите ник или войдите через Steam' });
    if (isBanned(u)) return send(res, 403, { error: 'Вы заблокированы на сайте' });
    if (limited('create:' + u.uid, 4000)) return send(res, 429, { error: 'Слишком часто, подождите пару секунд' });
    const b = await readBody(req);
    const seq = Array.isArray(b.seq) ? b.seq.filter(x => /^[bp][AB]$/.test(x)).slice(0, 40) : [];
    if (!seq.some(x => x[0] === 'p')) return send(res, 400, { error: 'В порядке ходов нужен хотя бы один пик' });
    if (seq.filter(x => x === 'pA').length > 10 || seq.filter(x => x === 'pB').length > 10) return send(res, 400, { error: 'Не больше 10 пиков на команду' });
    const timer = TIMERS.includes(Number(b.timer)) ? Number(b.timer) : 30;
    const reg = b.reg !== false || Number(b.startAt) > 0;
    if (reg && !canHostReg(u)) return send(res, 403, { error: 'Запись открывают только хосты и админы. Вам доступен быстрый драфт.' });
    const names = { A: clean(b.names && b.names.A, 40) || 'Amber Hand', B: clean(b.names && b.names.B, 40) || 'Sapphire Flame' };
    const sa = Number(b.startAt) || 0;
    if (reg && !(sa > Date.now() && sa < Date.now() + REG_AHEAD)) return send(res, 400, { error: 'Укажите дату и время начала: не раньше текущего момента и не дальше 28 дней' });
    const file = reg ? fileOf(b.file) : null;
    if (file === false) return send(res, 400, { error: FILE_BAD });
    const R = makeRoom({ host: u, file, seq, timer, names, pd: reg || b.playerDraft !== false, order: b.order, imm: !!b.imm, reg, startAt: reg ? sa : 0, text: reg ? b.text : '', reserve: timer ? Number(b.reserve) : 0 });
    saveSoon();
    let tgr;
    if (reg && b.tg && tgOn()) { if (limited('tg:' + u.uid, 60000)) tgr = 'карточку можно отправлять раз в минуту'; else try { await tgPost(R); tgr = 'ok'; } catch (e) { tgr = e.message; rate.delete('tg:' + u.uid); } }
    return send(res, 200, { code: R.d.code, tg: tgr });
  }

  // Карточка: предпросмотр для хоста и картинка для превью ссылки на комнату
  if (p === '/api/card' && M === 'GET') {
    const at = Number(url.searchParams.get('at')) || 0;
    if (!canHostReg(u) || !(at > Date.now() - 864e5 && at < Date.now() + REG_AHEAD + 864e5)) return send(res, 404, { error: 'Нет такой карточки' });
    return sendCard(res, at);
  }
  m = /^\/api\/rooms\/([A-Z0-9]{4,6})\.png$/.exec(p);
  if (m && M === 'GET') { const R = rooms.get(m[1]); return R && R.d.startAt ? sendCard(res, R.d.startAt) : send(res, 404, { error: 'У этой комнаты нет карточки' }); }
  m = /^\/api\/rooms\/([A-Z0-9]{4,6})\.ics$/.exec(p);
  if (m && M === 'GET') {
    // Файл для календаря: событие на время кастомки с напоминанием за 15 минут
    const R = rooms.get(m[1]);
    if (!R || !R.d.startAt) return send(res, 404, { error: 'У этой кастомки нет времени начала' });
    const d = R.d, f = t => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const url = (process.env.RENDER_EXTERNAL_URL || ('https://' + (req.headers.host || ''))).replace(/\/$/, '') + '/r/' + d.code;
    const esc2 = x => String(x).replace(/[\\;,]/g, c => '\\' + c).replace(/\r?\n/g, ' ');
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//QissMe Customs//RU', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VEVENT',
      'UID:' + d.code + '-' + d.createdAt + '@qissme', 'DTSTAMP:' + f(Date.now()), 'DTSTART:' + f(d.startAt), 'DTEND:' + f(d.startAt + 2 * 3600e3),
      'SUMMARY:' + esc2('Кастомка Deadlock · QissMe Customs'), 'DESCRIPTION:' + esc2('Хост ' + (nickOf(accOfUid(d.host)) || d.hostNick) + '. Комната: ' + url), 'URL:' + url,
      'BEGIN:VALARM', 'TRIGGER:-PT15M', 'ACTION:DISPLAY', 'DESCRIPTION:' + esc2('Через 15 минут кастомка'), 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n') + '\r\n';
    res.writeHead(200, { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="qissme-' + d.code + '.ics"', 'Cache-Control': 'no-store' });
    return res.end(ics);
  }
  m = /^\/api\/rooms\/([A-Z0-9]{4,6})(\/events|\/act|\/rematch|\/botlobby)?$/.exec(p);
  if (m) {
    const R = rooms.get(m[1]);
    if (!R) return send(res, 404, { error: 'Комната не найдена' });
    if (!m[2] && M === 'GET') return send(res, 200, pub(R));
    if (m[2] === '/events' && M === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      const client = { res, u };
      R.clients.add(client);
      seenNow(R, u.uid);
      res.write('retry: 2000\n\n');
      broadcast(R);
      const hb = setInterval(() => { try { res.write(': ping\n\n'); } catch (e) { /* закрыт */ } }, 25000);
      req.on('close', () => { clearInterval(hb); R.clients.delete(client); seenNow(R, u.uid); saw(u.uid); if (rooms.has(R.d.code)) broadcast(R); });
      return;
    }
    if (m[2] === '/botlobby' && M === 'POST') {
      const isCapU = ['A', 'B'].some(t => R.d.cap[t] && R.d.cap[t].uid === u.uid);
      if ((R.d.host !== u.uid && !isAdmin(u)) && !isCapU) return send(res, 403, { error: 'Лобби через бота создаёт хост или капитан' });
      if (R.d.status !== 'done') return send(res, 400, { error: 'Сначала закончите драфт' });
      if (R.d.party && Date.now() - R.d.party.at < 14 * 60e3) return send(res, 400, { error: 'Лобби уже создано, код: ' + R.d.lobby.code });
      if (limited('bot:' + R.d.code, 60000)) return send(res, 429, { error: 'Подождите минуту' });
      try { await botLobby(R); } catch (e) { return send(res, 502, { error: e.message }); }
      R.d.updatedAt = Date.now(); broadcast(R); saveSoon();
      return send(res, 200, { ok: true, code: R.d.lobby.code });
    }
    if (m[2] === '/act' && M === 'POST') {
      if (limited('act:' + u.uid, 150)) return send(res, 429, { error: 'Слишком быстро' });
      const b = await readBody(req);
      if (isBanned(u) && b.type !== 'leave' && b.type !== 'pleave') return send(res, 403, { error: 'Вы заблокированы на сайте' });
      if (b.type === 'delete') {
        if ((R.d.host !== u.uid && !isAdmin(u))) return send(res, 403, { error: 'Удалить комнату может только хост' });
        clearTimeout(R.tm);
        tgSync(R, true).catch(() => {});
        broadcast(R, 'deleted');
        rooms.delete(R.d.code);
        saveSoon();
        return send(res, 200, { ok: true });
      }
      if (b.type === 'tg') {
        if (R.d.host !== u.uid && !canModerate(u)) return send(res, 403, { error: 'Карточку отправляет хост' });
        if (R.d.status !== 'reg' || !R.d.startAt) return send(res, 400, { error: 'Карточка есть только у открытой записи' });
        if (limited('tg:' + u.uid, 60000)) return send(res, 429, { error: 'Карточку можно отправлять раз в минуту' });
        try { await tgPost(R); } catch (e) { rate.delete('tg:' + u.uid); return send(res, 502, { error: 'Не отправилось: ' + e.message }); }
        broadcast(R);
        return send(res, 200, { ok: true });
      }
      if (b.type === 'autocap' && b.mode === 'rank' && !R.d.imm && R.d.status === 'gather') {
        if ((R.d.host !== u.uid && !isAdmin(u))) return send(res, 400, { error: 'Капитанов назначает хост' });
        if (R.immBusy) return send(res, 429, { error: 'Уже назначаем капитанов' });
        R.immBusy = true;
        let e1;
        try { e1 = await immCaptains(R); } finally { R.immBusy = false; }
        if (e1) return send(res, 400, { error: e1 });
      }
      if (b.type === 'even') {
        if (R.d.host !== u.uid && !isAdmin(u)) return send(res, 400, { error: 'Команды делит хост' });
        if (R.immBusy) return send(res, 429, { error: 'Уже делим игроков' });
        R.immBusy = true;
        let e2;
        try { e2 = await evenTeams(R); } finally { R.immBusy = false; }
        if (e2) return send(res, 400, { error: e2 });
        broadcast(R);
        return send(res, 200, { ok: true });
      }
      if (b.type === 'pstart' && R.d.imm && R.d.status === 'gather') {
        if ((R.d.host !== u.uid && !isAdmin(u))) return send(res, 400, { error: 'Выбор игроков запускает хост' });
        if (R.immBusy) return send(res, 429, { error: 'Уже назначаем капитанов' });
        R.immBusy = true;
        let e0;
        try { e0 = await immCaptains(R); } finally { R.immBusy = false; }
        if (e0) return send(res, 400, { error: e0 });
      }
      const err = act(R, u, b);
      if (err) return send(res, 400, { error: err });
      balance(R);
      broadcast(R);
      return send(res, 200, { ok: true });
    }
    if (m[2] === '/rematch' && M === 'POST') {
      const d = R.d;
      if (d.host !== u.uid && !isAdmin(u)) return send(res, 403, { error: 'Реванш создаёт хост' });
      if (d.next && rooms.has(d.next)) return send(res, 200, { code: d.next });
      const pool = {};
      for (const [k, p] of Object.entries(d.pool || {})) pool[k] = { ...p, ready: false };
      const N = makeRoom({ host: u, seq: d.seq, timer: d.timer, reserve: d.reserve, names: d.names, cap: { A: d.cap.A, B: d.cap.B }, flip: !d.flip, pd: pdOn(d), order: d.pd && d.pd.order, imm: d.imm, pool, file: d.file });
      d.next = N.d.code;
      if (d.mainSize) { N.d.mainSize = d.mainSize; for (const p of Object.values(N.d.pool)) if (!teamOf(d, p.uid)) p.ready = !!(d.pool[p.uid] && d.pool[p.uid].ready); } // запасные переходят в реванш вместе со всеми
      broadcast(R);
      return send(res, 200, { code: N.d.code });
    }
  }
  return send(res, 404, { error: 'Не найдено' });
}

if (require.main === module) {
  loadRooms();
  refreshRoster();
  setInterval(refreshRoster, 6 * 3600e3).unref();
  http.createServer((req, res) => {
    handle(req, res).catch(e => { console.error(e); try { send(res, 500, { error: 'Внутренняя ошибка сервера' }); } catch (x) { /* уже отправлено */ } });
  }).listen(PORT, () => console.log(`Deadlock Draft: http://localhost:${PORT}`));
}

module.exports = { verifySteam, act, makeRoom, rooms, parseRank, hkey };
