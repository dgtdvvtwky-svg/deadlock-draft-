'use strict';
(() => {
const $ = id => document.getElementById(id);
// шрифты Google грузятся без блокировки страницы (через VPN они бывают медленными)
{ const gf = $('gf'); if (gf) gf.media = 'all'; }
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = u => (typeof u === 'string' && /^https:\/\/[^\s"'<>]+$/.test(u) ? u : '');
const ROLES = { tank: ['Танки', '#b98a5e'], sup: ['Поддержка', '#4fae84'], gun: ['Стрелки', '#d4694a'], spi: ['Маги', '#9a7be3'], ass: ['Убийцы', '#d35d93'], ini: ['Инициаторы', '#cfa83f'], dis: ['Контроль', '#43aec2'], new: ['Новые', '#9aa0a6'] };
const SIDE = { A: 'Hidden King', B: 'Archmother' };
const PRE = {
  alt: ['По очереди: 4 бана, пики A-B-A-B', 'bA bB bA bB pA pB pA pB pA pB pA pB pA pB pA pB'],
  tour: ['Турнирный: 2 фазы банов', 'bA bB bA bB pA pB pB pA pA pB bB bA bB bA pB pA pA pB pB pA'],
  std: ['Стандарт: 4 бана, змейка', 'bA bB bA bB pA pB pB pA pA pB pB pA pA pB pB pA'],
  heavy: ['Много банов: 10 банов', 'bA bB bA bB bA bB pA pB pB pA bB bA bB bA pB pA pA pB pB pA pA pB'],
  fast: ['Без банов', 'pA pB pB pA pA pB pB pA pA pB pB pA'],
};
const REG = { eu: 'Европа', ru: 'Россия / СНГ', na: 'Северная Америка', sa: 'Южная Америка', as: 'Азия', oc: 'Океания' };
const ST = { reg: 'Запись', gather: 'Сбор игроков', pdraft: 'Выбор игроков', wait: 'Ожидание драфта героев', draft: 'Драфт героев', done: 'Лобби' };
const STEAM_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-9.96 9.04l5.36 2.21a2.83 2.83 0 0 1 1.6-.49h.15l2.38-3.45v-.05a3.77 3.77 0 1 1 3.77 3.77h-.09l-3.4 2.42v.13a2.83 2.83 0 0 1-5.6.57L2.4 14.6A10 10 0 1 0 12 2Zm-4.7 15.2-1.23-.51a2.13 2.13 0 1 0 1.17-2.93l1.27.52a1.57 1.57 0 1 1-1.2 2.92Zm9.6-7.27a2.51 2.51 0 1 0-2.51 2.51 2.51 2.51 0 0 0 2.5-2.51Zm-4.4 0a1.89 1.89 0 1 1 1.89 1.89 1.89 1.89 0 0 1-1.9-1.89Z"/></svg>';
const PLUS = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
const FLAKE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.5v19M3.8 7.2l16.4 9.6M20.2 7.2 3.8 16.8M9.4 4.4 12 6.8l2.6-2.4M9.4 19.6l2.6-2.4 2.6 2.4M4.3 11l3.4-.9-.9-3.4M19.7 13l-3.4.9.9 3.4M19.7 11l-3.4-.9.9-3.4M4.3 13l3.4.9-.9 3.4"/></svg>';
const plural = (n, a, b, c) => { const m = n % 100, k = n % 10; return m > 10 && m < 20 ? c : k === 1 ? a : k > 1 && k < 5 ? b : c; };

let me = { uid: '', nick: '', avatar: '', acc: null, steam: false };
let H = [], HM = {}, HID = {};
let view = 'home', code = null, room = null, es = null, offset = 0, sel = null, roleF = 'all', q = '';
let listT = null, delArm = 0, pending = false, lastStepSeen = -1, lastPSeen = -1;
let hSeq = PRE.alt[1].split(' '), hPre = 'alt';
const stats = {};
let META = null, metaAsked = false, lastAlert = '', titleT = null, AC = null, hoverSent = null;
let muted = (() => { try { return localStorage.getItem('mute') === '1'; } catch (e) { return false; } })();

const toastEl = $('toast'); let toastT;
function toast(m) { toastEl.textContent = m; toastEl.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), 3000); }
async function api(p, body) {
  try {
    const r = await fetch(p, { method: body ? 'POST' : 'GET', credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
    let j = {}; try { j = await r.json(); } catch (e) { /* пусто */ }
    if (!r.ok && !j.error) j.error = 'Ошибка сервера (' + r.status + ')';
    return j;
  } catch (e) { return { error: 'Нет связи с сервером' }; }
}
const inits = n => { const w = String(n).replace(/^The /, '').split(/[\s&]+/).filter(Boolean); return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] || '?').slice(0, 2)).toUpperCase(); };
function em(h, cls = '') {
  if (!h) return '';
  const c = (ROLES[h.role] || ROLES.new)[1];
  const img = safeUrl(h.img);
  return `<span class="em ${cls}" style="--c:${c}" aria-hidden="true">${esc(h.i)}${img ? `<img src="${esc(img)}" alt="" loading="lazy">` : ''}</span>`;
}
const avatar = (u, cls = '') => (safeUrl(u && u.avatar) ? `<img class="av ${cls}" src="${esc(u.avatar)}" alt="">` : '');
const tc = t => (t === 'A' ? 'var(--am)' : 'var(--sa)');
function ago(t) { const m = Math.round((Date.now() - t) / 60000); if (!(m >= 0)) return ''; if (m < 1) return 'только что'; if (m < 60) return m + ' мин назад'; const h = Math.round(m / 60); if (h < 24) return h + ' ч назад'; return new Date(t).toLocaleDateString('ru-RU'); }
const pct = (w, m) => (m ? Math.round((w / m) * 100) : 0);
document.addEventListener('error', e => { if (e.target && e.target.tagName === 'IMG') e.target.remove(); }, true);

/* ---------- статистика игроков ---------- */
function loadStats(acc) {
  if (!acc) return;
  const s = stats[acc];
  if (s && (s.loading || Date.now() - s.t < 600e3)) return;
  stats[acc] = { loading: true, t: Date.now(), data: s && s.data };
  api('/api/player/' + acc).then(j => { stats[acc] = { t: Date.now(), data: j && !j.error ? j : null }; if (view === 'room') render(); });
}
const sd = acc => (acc && stats[acc] && stats[acc].data) || null;
function rankHTML(acc) { const d = sd(acc); if (!d || !d.rank) return ''; return `<span class="rk">${safeUrl(d.rank.img) ? `<img src="${esc(d.rank.img)}" alt="">` : ''}${esc(d.rank.name)}</span>`; }
// Пул из трёх героев как «Топ героев» на StatLocker (рейтинг текущего сезона): только иконки
function heroPool(acc) {
  if (!acc) return '<span class="mu sm">гость</span>';
  const d = sd(acc);
  if (!d) return '<span class="hpool"><span class="e0"></span><span class="e0"></span><span class="e0"></span></span>';
  const ps = (d.pool || []).map(x => { const h = HID[x.id]; return h ? `<span class="hp" title="${esc(h.name)}: ${x.m} игр, ${pct(x.w, x.m)}% побед${x.s ? ' в рейтинге за сезон' : ''}">${em(h, 'sm')}</span>` : ''; }).join('');
  return ps ? `<span class="hpool">${ps}</span>` : '<span class="mu sm">нет игр</span>';
}
/* ---------- стримеры (статус ставит админ) ---------- */
let FLAGS = { streamers: {} };
function loadFlags() { return api('/api/flags').then(j => { if (j && j.streamers) { FLAGS = j; setNext(j); paintAnn(); hostGate(); if (view === 'room') render(); } }); }
/* запись на кастомку открывают только хосты и админы, остальным доступен быстрый драфт */
const canHostReg = () => !!(FLAGS.canHost || me.admin || me.mod);
function hostGate() {
  const cb = $('createb'); if (!cb) return;
  const host = canHostReg(), jr = $('joinreg'), r = NEXT && NEXT.status === 'reg' ? NEXT : null;
  cb.hidden = !host; jr.hidden = host || !r;
  if (r) { jr.href = '/r/' + r.code; jr.textContent = r.mine ? 'Моя запись' : 'Записаться'; }
  $('quickb').classList.toggle('pri', !host && !r);
}
/* ближайшая запись: полоса под шапкой на всех страницах */
let NEXT = null, hoff = 0;
function setNext(j) {
  if (Number(j.now)) hoff = Number(j.now) - Date.now();
  if ('reg' in j) { const was = NEXT; NEXT = j.reg; if (was && NEXT && was.code === NEXT.code && was.bench && NEXT.mine && !NEXT.bench && NEXT.status !== 'reg' && view !== 'room') cameIn(NEXT.code); }
  paintReg(); dialPaint(); }
/* Покет и круг не должны съезжать, когда под шапкой появляется полоса: сообщаем стилям, где начинается главная */
function sceneFit() { const n = document.querySelector('.nhero'); if (n) document.body.style.setProperty('--ht', Math.round(n.getBoundingClientRect().top + window.scrollY) + 'px'); }
window.addEventListener('resize', sceneFit);
function paintReg() { paintRegBar(); sceneFit(); }
function paintRegBar() {
  const r = NEXT; let el = $('regbar');
  if (!r || (view === 'room' && code === r.code)) { if (el) el.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'regbar'; el.className = 'annbar regbar'; document.querySelector('body>.bar').insertAdjacentElement('afterend', el); }
  const open = r.status === 'reg', need = r.mine && !open && !r.ready;
  const h = `<span class="annt"><b>${r.bench ? `Вы ${r.bench}-й в запасе` : r.mine ? (open ? 'Вы записаны на кастомку' : need ? 'Лобби открыто, подтвердите готовность' : 'Вы в игре') : open ? 'Открыта запись на кастомку' : 'Лобби открыто'}</b>${r.text ? `<span>${esc(r.text)}</span>` : ''}${r.startAt ? `<span>${esc(mskTxt(r.startAt) + yours(r.startAt))}</span>` : ''}<span class="mu">${r.bench && !open ? 'освободится место, и вы зайдёте автоматически' : r.n > r.size ? `${r.size} из ${r.size}, в запасе ${r.n - r.size}` : `${r.n} из ${r.size}`}</span></span>
    <a class="btn small ${r.mine && open ? 'ghost' : 'pri'}" href="/r/${esc(r.code)}" data-link>${need ? (r.bench ? 'Я здесь' : 'Подтвердить готовность') : r.mine ? 'Открыть' : open ? 'Записаться' : 'Зайти'}</a>`;
  if (el.dataset.h !== h) { el.dataset.h = h; el.innerHTML = h; }
}
const heroOffS = () => new Set((FLAGS && FLAGS.heroOff) || []);
/* шаблоны настроек комнаты: хранятся в этом браузере */
function tplGet() { try { const a = JSON.parse(localStorage.getItem('dlk_tpl') || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function tplSet(a) { try { localStorage.setItem('dlk_tpl', JSON.stringify(a.slice(0, 20))); } catch (e) { /* нет хранилища */ } }
function tplOpts() { const a = tplGet(); return '<option value="">' + (a.length ? 'Выбрать шаблон…' : 'Шаблонов пока нет') + '</option>' + a.map((t, i) => `<option value="${i}">${esc(t.name)}</option>`).join(''); }
function tplRead() { return { nA: $('nA').value, nB: $('nB').value, fmt: $('fmt').value, seq: hSeq.slice(), pdon: $('pdon').checked, preg: $('preg').checked, imm: $('imm').checked, pord: $('pord').value, tmr: $('tmr').value, rsv: ($('rsv') || {}).value }; }
function tplApply(t) {
  if (!t) return;
  $('nA').value = t.nA || ''; $('nB').value = t.nB || ''; $('pdon').checked = !!t.pdon; $('preg').checked = !!t.preg; $('imm').checked = !!t.imm;
  if (t.pord) $('pord').value = t.pord; if (t.tmr != null) $('tmr').value = t.tmr; if ($('rsv') && t.rsv != null) $('rsv').value = t.rsv;
  hPre = t.fmt || 'custom'; $('fmt').value = PRE[hPre] ? hPre : 'custom'; hSeq = Array.isArray(t.seq) && t.seq.length ? t.seq.slice() : hSeq; seqPaint(); hostGate();
}
/* объявление от админов: полоса под шапкой на всех страницах, можно скрыть */
function paintAnn() { paintAnnBar(); sceneFit(); }
function paintAnnBar() {
  const a = FLAGS && FLAGS.ann; let el = $('annbar');
  let hid = ''; try { hid = localStorage.getItem('annx') || ''; } catch (e) { /* нет хранилища */ }
  if (!a || !a.text || hid === String(a.at)) { if (el) el.remove(); return; }
  const bar = document.querySelector('body>.bar'); if (!bar) return;
  if (!el) { el = document.createElement('div'); el.id = 'annbar'; el.className = 'annbar'; bar.insertAdjacentElement('afterend', el); }
  const h = `<span class="annic" aria-hidden="true">★</span><span class="annt">${esc(a.text)}${safeUrl(a.url) ? ` <a href="${esc(a.url)}" target="_blank" rel="noopener">Подробнее</a>` : ''}</span><button class="annx" data-a="annx" data-at="${Number(a.at)}" aria-label="Скрыть объявление">×</button>`;
  if (el.innerHTML !== h) el.innerHTML = h;
}
const LIVE_ICON = '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><circle cx="8" cy="8" r="2.4" fill="currentColor"/><path d="M4.2 4.2a5.4 5.4 0 0 0 0 7.6M11.8 4.2a5.4 5.4 0 0 1 0 7.6M2.3 2.3a8 8 0 0 0 0 11.4M13.7 2.3a8 8 0 0 1 0 11.4" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
function strB(acc, small) {
  const x = acc && FLAGS.streamers && FLAGS.streamers[acc];
  if (!x) return '';
  const inner = LIVE_ICON + (small ? '' : 'Стример');
  return safeUrl(x.url) ? `<a class="strm${small ? ' sm' : ''}" href="${esc(x.url)}" target="_blank" rel="noopener" title="Стример: открыть стрим">${inner}</a>` : `<span class="strm${small ? ' sm' : ''}" title="Стример">${inner}</span>`;
}
// Ник ведёт в профиль на сайте; из комнаты открывается в новой вкладке, чтобы не уйти с драфта
const nickB = p => `<span class="nmw">${pnick(p)}${strB(p && p.acc, true)}</span>`;
const pnick = (p, tag = 'b') => (p && p.acc ? `<a class="pnick" href="/p/${Number(p.acc)}" target="_blank" rel="noopener" title="Профиль игрока">${esc(p.nick)}</a>` : `<${tag} class="pnick">${esc(p ? p.nick : '')}</${tag}>`);
/* ---------- мета героев и подсказки ---------- */
function loadMeta() { if (metaAsked) return; metaAsked = true; api('/api/meta').then(j => { if (j && j.ok) { META = j; if (view === 'room') render(); } else metaAsked = false; }); }
const hName = id => { const h = H.find(x => x.heroId === Number(id)); return h ? h.name : '?'; };
const hidOf = k => (HM[k] && HM[k].heroId) || 0;
const teamHeroIds = (t, s) => acts().filter(a => a.t === t && a.s === s && a.h).map(a => hidOf(a.h)).filter(Boolean);
// Кто из команды и сколько играл на каждом герое (heroId → [{nick, m, w}])
function teamPool(t) {
  const out = {};
  for (const uid of teamUids(t)) {
    const p = pcard(uid); if (!p || !p.acc) continue;
    loadStats(p.acc);
    const d = sd(p.acc); if (!d || !d.heroes) continue;
    for (const [hid, st] of Object.entries(d.heroes)) if (st && st.m >= 5) (out[hid] = out[hid] || []).push({ nick: p.nick, m: st.m, w: st.w });
  }
  for (const k in out) out[k].sort((a, b) => b.m - a.m);
  return out;
}
const sgn = v => (v > 0 ? '+' : '') + v.toFixed(1);
function suggest(t, kind) {
  if (!META || !META.ok) return [];
  const o = t === 'A' ? 'B' : 'A', tk = taken(), ours = teamHeroIds(t, 'p'), theirs = teamHeroIds(o, 'p');
  const pool = teamPool(kind === 'p' ? t : o), res = [];
  for (const h of H) {
    if (tk.has(h.id) || !h.heroId || !META.wr[h.heroId]) continue;
    const id = h.heroId, w = META.wr[id].wr, why = [];
    let sc = (w - 50) * 0.6;
    const C = META.ctr[id] || {}, S = META.syn[id] || {};
    if (kind === 'p') {
      for (const e of theirs) if (C[e] != null) { sc += C[e]; if (C[e] >= 1.5) why.push(sgn(C[e]) + '% против ' + hName(e)); }
      for (const a of ours) if (S[a] != null) { sc += S[a] * 0.8; if (S[a] >= 1.5) why.push(sgn(S[a]) + '% с ' + hName(a)); }
    } else {
      for (const a of ours) if (C[a] != null) { sc += C[a]; if (C[a] >= 1.5) why.push('опасен для ' + hName(a)); }
      for (const e of theirs) if (S[e] != null) { sc += S[e] * 0.8; if (S[e] >= 1.5) why.push('связка с ' + hName(e)); }
    }
    const pl = pool[id] && pool[id][0];
    if (pl) { sc += Math.min(3, pl.m / 20) * (pl.w / pl.m >= 0.5 ? 1 : 0.4); if (pl.m >= 10) why.push((kind === 'p' ? '' : 'у соперника ') + pl.nick + ': ' + pl.m + ' игр'); }
    if (!why.length) why.push('винрейт ' + w + '%');
    res.push({ h, sc, why });
  }
  return res.sort((a, b) => b.sc - a.sc).slice(0, 5);
}
function suggestHTML() {
  if (!room || room.status !== 'draft') return '';
  const c = curStep(); if (!c) return '';
  if (!META) return '<div class="sugg"><span class="lbl">Подсказки</span><span class="mu sm">Загружаем статистику героев…</span></div>';
  const list = suggest(c[1], c[0]); if (!list.length) return '';
  return `<div class="sugg"><span class="lbl">Подсказка для ${esc(tname(c[1]))}: ${c[0] === 'p' ? 'кого взять' : 'кого забанить'}</span>
   <div class="sgl">${list.map(x => `<button class="sg${sel === x.h.id ? ' on' : ''}" data-sg="${esc(x.h.id)}" title="${esc(x.h.name)}: ${esc(x.why.join(', '))}">${em(x.h, 'xs')}<span><b>${esc(x.h.name)}</b><small>${esc(x.why.slice(0, 2).join(' · '))}</small></span></button>`).join('')}</div></div>`;
}
/* ---------- «ваш ход»: звук, вибрация, мигающая вкладка ---------- */
function beep() {
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const t = AC.currentTime;
    [[0, 660], [0.16, 880]].forEach(([d, f]) => { const o = AC.createOscillator(), g = AC.createGain(); o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t + d); g.gain.exponentialRampToValueAtTime(0.2, t + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.24); o.connect(g); g.connect(AC.destination); o.start(t + d); o.stop(t + d + 0.26); });
  } catch (e) { /* без звука */ }
}
const baseTitle = document.title;
function stopFlash() { clearInterval(titleT); titleT = null; document.title = baseTitle; }
function startFlash(m) { if (titleT) return; let on = false; titleT = setInterval(() => { on = !on; document.title = on ? m || '● Ваш ход!' : baseTitle; }, 900); }
document.addEventListener('visibilitychange', () => { if (!document.hidden) stopFlash(); });
document.addEventListener('pointerdown', () => { try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); } catch (e) { /* нет звука */ } }, { once: true });
function myTurnKey() { if (!room) return ''; if (canAct()) return 'h' + acts().length; if (room.status === 'pdraft' && canPick()) return 'p' + ppicks().length; const mp = myP(); if (rcLeft() && mp && !mp.ready && !teamOf(me.uid)) return 'r' + room.rc.at; return ''; }
/* запасной зашёл в игру или уступил место: звук, уведомление и надпись */
function cameIn(cd) { const t = 'Освободилось место: вы в игре'; toast(t); if (!muted) beep(); notify(t, 'Комната #' + cd + ' на QissMe Customs', 'in' + cd); }
let benchWas = null;
function benchAlert() {
  const p = room && Array.isArray(room.pool) ? room.pool.find(x => x.uid === me.uid) : null, now = p ? p.bench || 0 : null, was = benchWas, cap = ['A', 'B'].find(isCap) || '';
  benchWas = { code, n: now, cap };
  if (was && was.code === code && !was.cap && cap && room.status !== 'gather') { toast('Теперь вы капитан команды ' + tname(cap)); if (!muted) beep(); }
  if (!was || was.code !== code || was.n === null || now === null || room.status === 'reg') return;
  if (was.n > 0 && !now) cameIn(code);
  else if (!was.n && now) toast(`Ваше место занял следующий. Вы ${now}-й в запасе`);
}
/* уведомления браузера: ход, подтверждение готовности, напоминание о кастомке (пока сайт открыт хоть в одной вкладке) */
const canNote = () => 'Notification' in window && Notification.permission === 'granted';
function notify(t, body, tag) { if (!canNote()) return; try { const n = new Notification(t, { body, tag, icon: '/favicon.svg?v=4' }); n.onclick = () => { window.focus(); n.close(); }; } catch (e) { /* телефон без поддержки */ } }
function remGet() { try { return JSON.parse(localStorage.getItem('dlk_rem') || '{}'); } catch (e) { return {}; } }
function remSet(o) { try { localStorage.setItem('dlk_rem', JSON.stringify(o)); } catch (e) { /* нет хранилища */ } }
async function remindToggle() {
  if (!room || !room.startAt) return;
  const r = remGet();
  if (r[code]) { delete r[code]; remSet(r); toast('Напоминание выключено'); render(); return; }
  if (!('Notification' in window)) { toast('Этот браузер не умеет уведомления. Добавьте кастомку в календарь'); return; }
  let perm = Notification.permission;
  if (perm === 'default') { try { perm = await Notification.requestPermission(); } catch (e) { perm = 'denied'; } }
  if (perm !== 'granted') { toast('Уведомления запрещены в браузере. Добавьте кастомку в календарь'); return; }
  r[code] = room.startAt; remSet(r); toast('Напомним за 10 минут, если сайт будет открыт'); render();
}
setInterval(() => {
  const r = remGet(), now = Date.now(); let ch = false;
  for (const [c, t] of Object.entries(r)) {
    if (now > t + 3600e3) { delete r[c]; ch = true; continue; }
    if (now >= t - 10 * 60e3) { notify('Через 10 минут кастомка', 'Заходите в комнату #' + c + ' на QissMe Customs', 'rem' + c); if (!muted) beep(); delete r[c]; ch = true; }
  }
  if (ch) remSet(r);
}, 20e3);
function turnAlert() {
  const k = myTurnKey();
  if (!k) { lastAlert = ''; stopFlash(); return; }
  if (k === lastAlert) return;
  lastAlert = k;
  if (!muted) beep();
  try { if (navigator.vibrate) navigator.vibrate([120, 60, 120]); } catch (e) { /* нет вибрации */ }
  if (document.hidden) { startFlash(k[0] === 'r' ? '● Подтвердите готовность!' : ''); notify(k[0] === 'r' ? 'Подтвердите готовность' : 'Ваш ход в драфте', k[0] === 'r' ? 'Хост открыл лобби, у вас 2 минуты' : 'QissMe Customs · комната #' + code, 'turn' + code); }
}
function sendHover(h) { if (!canAct() || h === hoverSent) return; hoverSent = h; api('/api/rooms/' + code + '/act', { type: 'hover', hero: h }); }
/* ---------- картинка для Discord ---------- */
const prox = u => (safeUrl(u) ? '/api/img?u=' + encodeURIComponent(u) : '');
function loadImg(src) { return new Promise(r => { if (!src) return r(null); const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = src; }); }
function rrect(x, X, Y, W, Hh, R) { x.beginPath(); x.moveTo(X + R, Y); x.arcTo(X + W, Y, X + W, Y + Hh, R); x.arcTo(X + W, Y + Hh, X, Y + Hh, R); x.arcTo(X, Y + Hh, X, Y, R); x.arcTo(X, Y, X + W, Y, R); x.closePath(); }
function fit(x, t, w) { t = String(t || ''); if (x.measureText(t).width <= w) return t; while (t.length > 1 && x.measureText(t + '…').width > w) t = t.slice(0, -1); return t + '…'; }
async function cardBlob() {
  try { await document.fonts.ready; } catch (e) { /* шрифты по умолчанию */ }
  const W = 1200, HH = 675, c = document.createElement('canvas'); c.width = W; c.height = HH;
  const x = c.getContext('2d'), A = acts(), L = lob();
  x.fillStyle = '#0E1513'; x.fillRect(0, 0, W, HH);
  const bg = await loadImg('/art/city-1920.webp');
  if (bg) { x.globalAlpha = 0.38; x.drawImage(bg, 0, (bg.height - bg.width * HH / W) / 2, bg.width, bg.width * HH / W, 0, 0, W, HH); x.globalAlpha = 1; }
  const g = x.createLinearGradient(0, 0, 0, HH); g.addColorStop(0, 'rgba(14,21,19,.55)'); g.addColorStop(1, 'rgba(14,19,17,.92)'); x.fillStyle = g; x.fillRect(0, 0, W, HH);
  x.textAlign = 'center'; x.fillStyle = '#E9D3A2'; x.font = '400 52px Forum, Georgia, serif'; x.fillText('QissMe Customs', W / 2, 70);
  x.fillStyle = '#A9AA99'; x.font = '500 16.5px Jost, system-ui, sans-serif'; x.fillText('DEADLOCK DRAFT · КОМНАТА #' + code + ' · ' + new Date().toLocaleDateString('ru-RU'), W / 2, 100);
  const heroImgs = {};
  await Promise.all(A.filter(a => a.h).map(async a => { heroImgs[a.h] = await loadImg(prox(HM[a.h].img)); }));
  const col = (t, X) => {
    const tcol = t === 'A' ? '#EE9A3A' : '#7DA2F2', P = A.filter(a => a.t === t && a.s === 'p' && a.h), Bn = A.filter(a => a.t === t && a.s === 'b' && a.h);
    x.textAlign = 'left'; x.fillStyle = tcol; x.font = '400 36px Forum, Georgia, serif'; x.fillText(fit(x, tname(t), 500), X, 160);
    P.slice(0, 7).forEach((a, i) => {
      const Y = 180 + i * 62, h = HM[a.h], s = L.slots && L.slots[t + i];
      x.fillStyle = 'rgba(255,255,255,.05)'; rrect(x, X, Y, 500, 54, 12); x.fill();
      const im = heroImgs[a.h];
      x.save(); rrect(x, X + 6, Y + 5, 44, 44, 9); x.clip(); x.fillStyle = '#26302c'; x.fillRect(X + 6, Y + 5, 44, 44);
      if (im) { const sw = Math.min(im.width, im.height); x.drawImage(im, (im.width - sw) / 2, 0, sw, sw, X + 6, Y + 5, 44, 44); }
      x.restore();
      x.fillStyle = '#EDE6D6'; x.font = '600 22px Jost, system-ui, sans-serif'; x.fillText(fit(x, h.name, 220), X + 64, Y + 34);
      x.fillStyle = '#A9AA99'; x.font = '500 18.5px Jost, system-ui, sans-serif'; x.textAlign = 'right'; x.fillText(fit(x, s && s.nick ? s.nick : '', 200), X + 488, Y + 34); x.textAlign = 'left';
    });
    x.fillStyle = '#A9AA99'; x.font = '500 16.5px Jost, system-ui, sans-serif';
    x.fillText(fit(x, 'Баны: ' + (Bn.length ? Bn.map(a => HM[a.h].name).join(', ') : 'нет'), 500), X, 180 + Math.max(P.length, 1) * 62 + 24);
  };
  col('A', 70); col('B', 630);
  x.fillStyle = '#D9B26A'; x.beginPath(); x.arc(W / 2, 360, 22, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#21180A'; x.font = '700 17.5px Jost, system-ui, sans-serif'; x.textAlign = 'center'; x.fillText('VS', W / 2, 366);
  x.fillStyle = '#7f8174'; x.font = '500 15.5px Jost, system-ui, sans-serif'; x.fillText('deadlock-draft.onrender.com', W / 2, HH - 10);
  return new Promise(r => c.toBlob(b => r(b), 'image/png'));
}
async function shareCard(btn) {
  btn.disabled = true;
  const name = 'qissme-' + code + '.png';
  const blobP = cardBlob().catch(() => null);
  const touch = window.matchMedia && matchMedia('(pointer: coarse)').matches;
  // На компьютере сразу кладём картинку в буфер: промис передаётся в ClipboardItem, пока действует клик
  if (!touch && window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blobP.then(b => b || Promise.reject(new Error('no blob'))) })]);
      btn.disabled = false; toast('Картинка скопирована: вставьте её в Discord (Ctrl+V)'); return;
    } catch (e) { /* скачаем файл */ }
  }
  const blob = await blobP;
  btn.disabled = false;
  if (!blob) { toast('Не получилось собрать картинку'); return; }
  const f = new File([blob], name, { type: 'image/png' });
  try { if (touch && navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: 'QissMe Customs' }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000); toast('Картинка скачана: отправьте её в Discord');
}
function heroStat(acc, h) { const d = sd(acc); if (!d || !h || !h.heroId) return null; const s = d.heroes && d.heroes[h.heroId]; return s && s.m ? s : null; }

/* ---------- шапка ---------- */
function renderHeader() {
  const back = view === 'room' && code ? '?back=' + encodeURIComponent('/r/' + code) : '';
  const nv = view === 'year' ? 'stats' : view === 'stats' || view === 'admin' ? view : 'home';
  const nav = document.querySelector('.nav');
  if (nav && (me.admin || me.mod) && !nav.querySelector('[data-nav="admin"]')) nav.insertAdjacentHTML('beforeend', '<a href="/admin" data-link data-nav="admin">Админ</a>');
  document.body.dataset.view = view; document.documentElement.classList.toggle('ovpage', view === 'stream');
  document.querySelectorAll('[data-nav]').forEach(a => { const on = a.dataset.nav === nv; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  $('hdr').innerHTML = (me.steam
    ? `${me.acc ? `<a class="chipme" href="/p/${Number(me.acc)}" data-link title="Мой профиль">${avatar(me)}${esc(me.nick)}</a>` : `<span class="chipme">${avatar(me)}${esc(me.nick)}</span>`}${rankHTML(me.acc)}<button class="ghost small" data-a="logout">Выйти</button>`
    : `<input id="mynick" maxlength="24" placeholder="Ваш ник (гость)" aria-label="Ваш ник" value="${esc(me.nick)}"><a class="btn steam small" href="/auth/steam${back}">${STEAM_ICON}Войти через Steam</a>`);
  if (me.acc) loadStats(me.acc);
  if (!$('hsearch')) { const nv2 = document.querySelector('.nav'); if (nv2) nv2.insertAdjacentHTML('afterend', '<form class="hsrch" id="hsf" role="search"><input id="hsearch" list="hsl" placeholder="Найти игрока" aria-label="Найти игрока по нику" autocomplete="off"><datalist id="hsl"></datalist></form>'); }
  if (!$('snowt') && isWinter()) { const f2 = document.querySelector('.who'); if (f2) f2.insertAdjacentHTML('afterbegin', '<button class="snowb" id="snowt" data-a="snowt" aria-label="Новогоднее оформление">' + FLAKE + '</button>'); winterApply(); }
}
/* поиск игрока в шапке: ники из статистики, по Enter открывается профиль */
let HSN = null;
async function hsLoad() { if (HSN) return; const j = await api('/api/stats'); if (!j || !j.players) return; HSN = j.players.filter(x => x.g).map(x => ({ acc: x.acc, nick: nmOf(j.names || {}, x.acc) })); const l = $('hsl'); if (l) l.innerHTML = HSN.map(x => `<option value="${esc(x.nick)}"></option>`).join(''); }
function hsGo() {
  const v = (($('hsearch') || {}).value || '').trim().toLowerCase(); if (!v) return;
  const L = HSN || [], f = L.find(x => x.nick.toLowerCase() === v) || L.find(x => x.nick.toLowerCase().startsWith(v)) || L.find(x => x.nick.toLowerCase().includes(v));
  if (f) { $('hsearch').value = ''; $('hsearch').blur(); go('/p/' + f.acc); } else if (/^\d{3,10}$/.test(v)) go('/p/' + v); else toast('Игрок не найден');
}


/* ---------- статистика матчей ---------- */
const nmOf = (N, a) => (N && N[a] && N[a].n) || (a ? 'игрок ' + a : '—');
const avOf = (N, a) => (N && N[a] && safeUrl(N[a].av) ? `<img class="av s" src="${esc(N[a].av)}" alt="">` : '<span class="av s"></span>');
const plink = (N, a) => (a ? `<span class="plw"><a class="plk" href="/p/${Number(a)}" data-link>${avOf(N, a)}<span>${esc(nmOf(N, a))}</span></a>${strB(a, true)}</span>` : '<span class="mu">бот</span>');
const hico = id => { const h = HID[id]; return h ? `<span title="${esc(h.name)}">${em(h, 'xs')}</span>` : ''; };
const dtx = t => new Date(t * 1000).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const mins = s => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
const kdaOf = x => (x.d ? (x.k + x.a) / x.d : x.k + x.a).toFixed(1);
const fmtK = n => (n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(n));
const mvpB = r => (r === 1 ? '<span class="mvp m1">MVP</span>' : r === 2 ? '<span class="mvp m2">2 место</span>' : r === 3 ? '<span class="mvp m3">3 место</span>' : '');
const TEAMN = ['Amber · Hidden King', 'Sapphire · Archmother'];
const stTop = (title, back) => `<div class="top"><a href="${back || '/'}" class="btn ghost small" data-link>← ${back ? 'Назад' : 'Комнаты'}</a><h1 class="pt">${title}</h1>${back ? '<a class="btn ghost small" href="/stats" data-link>Вся статистика</a>' : '<span></span>'}</div>`;

/* ---------- статистика: вкладки Игроки / Герои / Матчи / Рекорды ---------- */
let stDays = 0;
/* сезоны: первый закрыт 1 января 2027, полночь по Москве. stS — выбранный сезон: '' (текущий), '1', '2' или 'all' */
const S2_AT = Date.UTC(2026, 11, 31, 21);
let stS = '', stSeq = 0; // stSeq: ответ на старое нажатие не должен затереть новый
const seasQ = more => { const q = [stS ? 's=' + stS : '', more || ''].filter(Boolean).join('&'); return q ? '?' + q : ''; };
const seasBtns = (j, more) => { const cur = stDays && more ? '' : String(j.season), L = (j.has2 ? [['2', 'Сезон 2'], ['1', 'Сезон 1'], ['all', 'Всё время']] : [['1', 'Сезон 1'], ['2', 'Сезон 2']]);
  return `<div class="ptabs per" role="group" aria-label="Сезон">${L.map(([k, l]) => `<button class="ptab sm${cur === k ? ' on' : ''}" data-a="seas" data-s="${k}" aria-pressed="${cur === k}">${l}</button>`).join('')}${more || ''}</div>`; };
const seasNone = j => (j.season === 2 && Date.now() < S2_AT ? `Второй сезон начнётся 1 января. <a href="/season" data-link>Подробнее</a>` : '');
async function seasSet(k) {
  stS = k; stDays = 0; const p = location.pathname, q = ++stSeq;
  if (p === '/stats' || p === '/stats/') { const j = await api('/api/stats' + seasQ()); if (q === stSeq && view === 'stats' && !j.error) { SV = j; paintStats(); } }
  else if (p.startsWith('/h/')) heroView(p.split('/')[2]);
  else if (p.startsWith('/p/') && PV) { const j = await api('/api/stats/player/' + PV.acc + seasQ()); if (q === stSeq && !j.error && PV && PV.acc === j.acc) { PV = j; pvN = 10; paintProfile(); } }
}
let SV = null, stTab = 'p', stQ = '', stMin = false, stSort = '', stDir = -1, stFA = '', stFH = '';
const STABS = [['p', 'Игроки'], ['h', 'Герои'], ['m', 'Матчи'], ['r', 'Рекорды']];
const heroName = id => (HID[id] ? HID[id].name : 'Герой ' + id);
const hlink = (id, cls = 'sm') => { const h = HID[id]; return h ? `<a class="hlk" href="/h/${Number(id)}" data-link title="${esc(h.name)}">${em(h, cls)}</a>` : ''; };
async function statsView() {
  const t = new URLSearchParams(location.search).get('t'); if (STABS.some(x => x[0] === t)) stTab = t;
  $('app').innerHTML = stTop('Статистика') + '<div id="sv"><div class="card"><p class="mu">Загружаем матчи…</p></div></div>';
  const sq = new URLSearchParams(location.search).get('s'); stS = ['1', '2', 'all'].includes(sq) ? sq : ''; stDays = 0;
  const j = await api('/api/stats' + seasQ()); if (view !== 'stats') return;
  if (j.error) { $('sv').innerHTML = `<div class="card"><p class="mu">${esc(j.error)}</p></div>`; return; }
  SV = j; paintStats();
}
function stPlayersRows() {
  const N = SV.names || {}, q2 = stQ.trim().toLowerCase();
  let P = (SV.players || []).filter(x => x.g > 0).map((x, i) => ({ ...x, place: x.g >= (SV.minG || 1) ? i + 1 : 999 }));
  if (stMin) P = P.filter(x => x.g >= 5);
  if (q2) P = P.filter(x => nmOf(N, x.acc).toLowerCase().includes(q2));
  const val = { g: x => x.g, w: x => x.g ? x.w / x.g : 0, kda: x => (x.k + x.a) / Math.max(1, x.d), mvp: x => x.mvp, dmg: x => x.g ? x.dmg / x.g : 0 }[stSort];
  if (val) P.sort((a, b) => (val(b) - val(a)) * (stDir < 0 ? 1 : -1) || a.place - b.place);
  if (!P.length) return `<p class="mu">${q2 || stMin ? 'Никого не нашли.' : SV.ready ? 'Пока нет сыгранных матчей.' : 'Собираем историю матчей, обновите страницу через минуту.'}</p>`;
  return P.map(x => `<div class="lrow st"><span class="lnum${x.place < 4 ? ' m' + x.place : ''}"${x.place > 900 ? ` title="Место в таблице — от ${SV.minG} игр"` : ''}>${x.place > 900 ? '–' : x.place}</span>${plink(N, x.acc)}<span>${x.g}</span><span class="wrc ${pct(x.w, x.g) >= 50 ? 'okc' : 'bad'}" style="--w:${pct(x.w, x.g)}%">${pct(x.w, x.g)}%</span><span>${kdaOf(x)}</span><span>${x.mvp ? '<span class="mvp m1">×' + x.mvp + '</span>' : '<span class="mu">—</span>'}</span><span class="mu">${fmtK(Math.round(x.dmg / Math.max(1, x.g)))}</span></div>`).join('');
}
function stMatchRow(m, N) {
  const ic = a => a.map(h => hico(h)).join('');
  return `<a class="mrow st" href="/m/${m.id}" data-link><span>${esc(dtx(m.start))}<span class="mu sm"> · ${mins(m.dur)}</span></span><span class="tag ${m.win === 0 ? 'A' : 'B'}">Победа ${m.win === 0 ? 'Amber' : 'Sapphire'}</span><span class="mhs"><span class="tops">${ic(m.h0 || [])}</span><span class="mu sm">vs</span><span class="tops">${ic(m.h1 || [])}</span></span><span class="mvpn">${m.mvp ? '<span class="mvp m1">MVP</span> ' + esc(nmOf(N, m.mvp)) : ''}</span></a>`;
}
const REC = [['k', 'Больше всего убийств', 'убийств'], ['a', 'Больше всего помощи', 'помощи'], ['dmg', 'Больше всего урона', 'урона'], ['nw', 'Больше всего душ', 'душ'], ['heal', 'Больше всего лечения', 'лечения'], ['kda', 'Лучший KDA за игру', 'KDA'], ['streak', 'Самая длинная серия побед', 'побед подряд'], ['dur', 'Самая долгая игра', '']];
function recCards(R, N, mine) {
  const cards = REC.filter(([k]) => R[k]).map(([k, l, u]) => { const r = R[k];
    const v = k === 'dur' ? mins(r.v) : k === 'kda' ? r.v.toFixed(1) : ['dmg', 'nw', 'heal'].includes(k) ? fmtK(r.v) : r.v;
    return `<div class="rec"><span class="lbl">${l}</span><b>${v}${u && k !== 'kda' ? ` <span class="mu sm">${u}</span>` : ''}</b><span class="recw">${r.hero ? hlink(r.hero, 'xs') : ''}${!mine && r.acc ? plink(N, r.acc) : ''}${r.id ? `<a class="mu sm" href="/m/${r.id}" data-link>${esc(agoS(r.start))}</a>` : ''}</span></div>`; }).join('');
  return cards ? `<div class="recs">${cards}</div>` : '<p class="mu">Рекордов пока нет: нужны сыгранные матчи.</p>';
}
function paintStats() {
  const j = SV, N = j.names || {};
  const tabs = STABS.map(([k, l]) => `<button class="ptab${stTab === k ? ' on' : ''}" data-a="sttab" data-t="${k}">${l}</button>`).join('');
  const sh = (k, l) => `<button class="lsort${stSort === k ? ' on' : ''}" data-a="stsort" data-k="${k}">${l}${stSort === k ? (stDir < 0 ? ' ↓' : ' ↑') : ''}</button>`;
  let body = '';
  if (stTab === 'p') body = `<div class="card"><h2>Игроки</h2>
    <div class="stf"><input id="stq" placeholder="Найти игрока по нику" value="${esc(stQ)}" autocomplete="off"><label class="chk"><input type="checkbox" id="stmin" ${stMin ? 'checked' : ''}> от 5 игр</label></div>
    <div class="lhead st"><span>#</span><span>Игрок</span>${sh('g', 'Игры')}${sh('w', 'Победы')}${sh('kda', 'KDA')}${sh('mvp', 'MVP')}${sh('dmg', 'Урон')}</div><div id="stbody">${stPlayersRows()}</div></div>`;
  else if (stTab === 'h') {
    const HS = j.heroes || [], played = new Set(HS.map(h => h.id));
    const cards = HS.map(h => { const hh = HID[h.id]; return `<a class="hcard" href="/h/${h.id}" data-link>${hh ? em(hh, 'hc') : ''}<b>${esc(heroName(h.id))}</b><span class="${pct(h.w, h.g) >= 50 ? 'okc' : 'bad'}">${pct(h.w, h.g)}% побед</span><span class="mu sm">${h.g} ${plural(h.g, 'игра', 'игры', 'игр')} · ${h.pl} ${plural(h.pl, 'игрок', 'игрока', 'игроков')}</span></a>`; }).join('');
    const never = H.filter(h => h.heroId && !played.has(h.heroId)).map(h => `<a class="hlk" href="/h/${h.heroId}" data-link title="${esc(h.name)}">${em(h, 'xs')}</a>`).join('');
    body = `<div class="card"><h2>Герои</h2>
      ${cards ? `<div class="hgridst">${cards}</div>` : '<p class="mu">Матчей пока нет.</p>'}${never ? `<h3 class="mu sm" style="margin-top:18px">Ещё ни разу не брали</h3><div class="tops wrap">${never}</div>` : ''}</div>`;
  } else if (stTab === 'm') {
    const P = (j.players || []).filter(x => x.g > 0), HS = j.heroes || [];
    const M = (j.matches || []).filter(m => (!stFA || m.t0.includes(Number(stFA)) || m.t1.includes(Number(stFA))) && (!stFH || (m.h0 || []).includes(Number(stFH)) || (m.h1 || []).includes(Number(stFH))));
    body = `<div class="card"><h2>Матчи</h2>
      <div class="stf"><select id="stfa" aria-label="Игрок"><option value="">Все игроки</option>${P.map(x => `<option value="${x.acc}" ${String(x.acc) === stFA ? 'selected' : ''}>${esc(nmOf(N, x.acc))}</option>`).join('')}</select>
      <select id="stfh" aria-label="Герой"><option value="">Все герои</option>${HS.map(h => `<option value="${h.id}" ${String(h.id) === stFH ? 'selected' : ''}>${esc(heroName(h.id))}</option>`).join('')}</select></div>
      ${M.length ? evenings(M, N) : `<p class="mu">${stFA || stFH ? 'Таких матчей нет.' : 'Матчей пока нет.'}</p>`}
      <div class="addm"><input id="addmid" inputmode="numeric" placeholder="Номер матча Deadlock"><button data-a="addmatch">Добавить</button></div></div>`;
  } else body = `<div class="card"><h2>Рекорды</h2>${recCards(j.records || {}, N, false)}</div>`;
  const per = [[30, 'Месяц'], [7, 'Неделя']].map(([d, l]) => `<button class="ptab sm${stDays === d ? ' on' : ''}" data-a="stdays" data-d="${d}">${l}</button>`).join('');
  const none = !(j.matches || []).length && seasNone(j); if (none) body = `<div class="card"><p>${none}</p></div>`;
  $('sv').innerHTML = `<div class="sttop"><div class="ptabs">${tabs}</div>${seasBtns(j, per)}</div>${body}`;
}
/* итоги вечера: игры, сыгранные подряд (перерыв меньше 3 часов), собираются в один вечер */
function evenings(M, N) {
  const out = []; let cur = null;
  for (const m of M) { if (!cur || cur.from - (m.start + m.dur) > 3 * 3600) { cur = { from: m.start, list: [] }; out.push(cur); } cur.list.push(m); cur.from = m.start; }
  return out.map(ev => {
    const w = {}, mv = {};
    for (const m of ev.list) { for (const a of (m.win === 0 ? m.t0 : m.t1)) w[a] = (w[a] || 0) + 1; if (m.mvp) mv[m.mvp] = (mv[m.mvp] || 0) + 1; }
    const tw = Object.entries(w).sort((a, b) => b[1] - a[1])[0], tm = Object.entries(mv).sort((a, b) => b[1] - a[1])[0];
    const d = new Date(ev.list[ev.list.length - 1].start * 1000).toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
    return `<div class="evh"><b>${esc(d)}</b><span class="mu sm">${ev.list.length} ${plural(ev.list.length, 'игра', 'игры', 'игр')}${tw && ev.list.length > 1 ? ` · больше всех побед: ${esc(nmOf(N, Number(tw[0])))} (${tw[1]})` : ''}${tm && tm[1] > 1 ? ` · MVP вечера: ${esc(nmOf(N, Number(tm[0])))} ×${tm[1]}` : ''}</span></div>` + ev.list.map(m => stMatchRow(m, N)).join('');
  }).join('');
}

/* ---------- страница героя ---------- */
async function heroView(id) {
  id = Number(id); const h = HID[id];
  $('app').innerHTML = stTop('Герой', '/stats?t=h') + '<div id="sv"><div class="card"><p class="mu">Загружаем героя…</p></div></div>';
  const j = await api('/api/stats/hero/' + id + seasQ()); if (view !== 'stats') return;
  if (j.error) { $('sv').innerHTML = `<div class="card"><p class="mu">${esc(j.error)}</p></div>`; return; }
  const N = j.names || {}, x = j.hero, g = x.g;
  const t = (l, v, sub, cls = '') => `<div class="stile"><span class="lbl">${l}</span><b class="${cls}">${v}</b>${sub ? `<span class="mu sm">${sub}</span>` : ''}</div>`;
  const head = `<section class="card hhead">${h ? em(h, 'hbig') : ''}<div><h1>${esc(heroName(id))}</h1><span class="mu">${g ? `В наших кастомках: ${j.rank}-й по популярности из ${j.heroes}` : 'В наших кастомках его ещё не брали'}</span></div>
    <div class="stiles">${t('Игры', g, j.total ? Math.round(g / j.total * 100) + '% матчей' : '')}${t('Винрейт', g ? pct(x.w, g) + '%' : '—', g ? `${x.w}П – ${g - x.w}П` : '', g ? (pct(x.w, g) >= 50 ? 'okc' : 'bad') : '')}${t('KDA', g ? kdaOf(x) : '—', g ? `${(x.k / g).toFixed(1)} / ${(x.d / g).toFixed(1)} / ${(x.a / g).toFixed(1)}` : '')}${t('Урон за игру', g ? fmtK(Math.round(x.dmg / g)) : '—', g ? fmtK(Math.round(x.nw / g)) + ' душ' : '')}</div></section>`;
  const best = (j.best || []).map((r, i) => `<div class="lrow hb"><span class="lnum">${i + 1}</span>${plink(N, r.acc)}<span>${r.g}</span><span class="${pct(r.w, r.g) >= 50 ? 'okc' : 'bad'}">${pct(r.w, r.g)}%</span><span>${kdaOf(r)}</span><span class="mu">${fmtK(Math.round(r.dmg / r.g))}</span></div>`).join('');
  const games = (j.games || []).map(m => { const w = m.who || {}, won = w.team === m.win; return `<a class="gm hg ${won ? 'w' : 'l'}" href="/m/${m.id}" data-link><span class="gr"><b>${won ? 'Победа' : 'Поражение'}</b><span class="mu sm">${esc(nmOf(N, w.acc))}</span></span><span class="gk"><span><b>${w.k}</b> / <span class="bad">${w.d}</span> / ${w.a}</span><span class="mu sm">KDA ${kdaOf(w)}</span></span><span class="gs"><b>${fmtK(w.dmg || 0)}</b><span class="mu sm">урона</span></span><span class="gt"><span>${mins(m.dur)}</span><span class="mu sm">${esc(agoS(m.start))}</span></span></a>`; }).join('');
  $('sv').innerHTML = `<div class="sttop seasr">${seasBtns(j)}</div>${head}<div class="stgrid"><div class="card"><h2>Кто лучше всех на нём играет</h2>${best ? `<div class="lhead hb"><span>#</span><span>Игрок</span><span>Игры</span><span>Победы</span><span>KDA</span><span>Урон</span></div>${best}` : '<p class="mu">Пока никто.</p>'}</div>
    <div class="card"><h2>Последние игры на герое</h2>${games ? `<div class="gml">${games}</div>` : '<p class="mu">Игр пока нет.</p>'}</div></div>`;
}

async function matchView(id) {
  $('app').innerHTML = stTop('Матч #' + esc(id), '/stats') + '<div id="sv"><div class="card"><p class="mu">Загружаем матч…</p></div></div>';
  const j = await api('/api/stats/match/' + id); if (view !== 'stats') return;
  if (j.error) { $('sv').innerHTML = `<div class="card"><p class="mu">${esc(j.error)}</p></div>`; return; }
  const s = j.match, N = j.names || {};
  const team = t => {
    const ps = s.players.filter(p => p.team === t).sort((a, b) => (a.mvp || 9) - (b.mvp || 9) || b.k - a.k);
    return `<div class="card mteam ${t === 0 ? 'A' : 'B'}"><h2>${TEAMN[t]} ${s.win === t ? '<span class="okc">Победа</span>' : '<span class="mu">Поражение</span>'}</h2>
      <div class="mhead"><span>Игрок</span><span>У/С/П</span><span>Души</span><span>Урон</span><span>Лечение</span></div>
      ${ps.map(p => `<div class="mprow${p.mvp === 1 ? ' ismvp' : ''}"><span class="mpl">${hico(p.hero)}${plink(N, p.acc)}${mvpB(p.mvp)}</span><span><b>${p.k}</b>/${p.d}/${p.a}</span><span>${fmtK(p.nw)}</span><span>${fmtK(p.dmg)}</span><span>${fmtK(p.heal)}</span></div>`).join('')}</div>`;
  };
  const duels = Object.entries(s.kv || {}).map(([k, n]) => { const [a, b] = k.split('>').map(Number); return { a, b, n, back: (s.kv || {})[b + '>' + a] || 0 }; })
    .filter(x => x.n >= 2).sort((x, y) => y.n - x.n).slice(0, 6);
  $('sv').innerHTML = `<div class="note"><span>${esc(dtx(s.start))} · длительность ${mins(s.dur)} · победа ${s.win === 0 ? 'Amber' : 'Sapphire'}${j.ours ? '' : ' · <span class="mu">не наша игра</span>'}</span></div>
    <div class="mteams">${team(0)}${team(1)}</div>
    ${duels.length ? `<div class="card"><h2>Дуэли матча</h2>${duels.map(x => `<div class="duel">${plink(N, x.a)}<span>убил(а)</span>${plink(N, x.b)}<b>${x.n} раз</b>${x.back ? `<span class="mu">в ответ ${x.back}</span>` : ''}</div>`).join('')}</div>` : ''}`;
}

/* ---------- профиль игрока в стиле StatLocker: вместо рейтинга — наши кастомки ---------- */
let PV = null, pvTab = 'm', favEdit = false, pvN = 10;
const agoS = t => ago(t * 1000);
const placeB = r => (r === 1 ? '<span class="plc p1">MVP</span>' : r > 0 ? `<span class="plc${r <= 3 ? ' p3' : ''}">${r}-е место</span>` : '');
/* достижения: медаль бронзовая, серебряная или золотая; серая ещё не получена */
const ACHV = {
  games: ['Завсегдатай', 'игр', '<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 14v4M8 20h8"/>'],
  wins: ['Победитель', 'побед', '<path d="M4 8l4 4 4-7 4 7 4-4-2 10H6z"/>'],
  mvp: ['MVP', 'раз MVP', '<path d="M12 3l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 16.9 6.4 20l1.3-6.2L3 9.5l6.3-.7z"/>'],
  streak: ['На волне', 'побед подряд', '<path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 1-3-1-5 1-9z"/>'],
  heroes: ['Универсал', 'разных героев', '<circle cx="8" cy="8" r="3"/><circle cx="16" cy="8" r="3"/><circle cx="12" cy="15.5" r="3"/>'],
  main: ['Однолюб', 'игр на одном герое', '<path d="M12 20S4 15 4 9.5A4 4 0 0 1 12 8a4 4 0 0 1 8 1.5C20 15 12 20 12 20z"/>'],
  kills: ['Гроза улиц', 'убийств за игру', '<path d="M5 4l11 11M19 4L8 15M4 16l4 4M20 16l-4 4M6 14l4 4M18 14l-4 4"/>'],
  help: ['Верное плечо', 'помощи за игру', '<path d="M12 4v16M4 12h16"/><circle cx="12" cy="12" r="8.5"/>'],
  dmg: ['Тяжёлая рука', 'урона за игру', '<path d="M13 3L5 14h6l-1 7 9-12h-6z"/>'],
  clean: ['Неуязвимый', 'побед без смертей', '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/>'],
  long: ['Марафонец', 'самая долгая победа', '<circle cx="12" cy="13" r="7.5"/><path d="M12 9v4l3 2M9.5 3h5"/>'],
  mate: ['Неразлучные', 'игр с одним напарником', '<circle cx="8.5" cy="8" r="3"/><circle cx="16.5" cy="9" r="2.5"/><path d="M3 19c0-4 2.5-6 5.5-6s5.5 2 5.5 6M15 13.5c3 0 5.5 1.5 5.5 5"/>'],
};
const achN = (id, n) => (id === 'dmg' ? fmtK(n) : id === 'long' ? Math.floor(n / 60) + ' мин' : n);
const achIc = (x, cls = '') => `<span class="ach l${x.l} ${cls}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ACHV[x.id][2]}</svg></span>`;
function achHTML(L) {
  return `<div class="achs">${L.filter(x => ACHV[x.id]).sort((a, b) => b.l - a.l).map(x => { const nx = x.s[x.l], [nm, wh] = ACHV[x.id]; return `<div class="achc${x.l ? '' : ' no'}">${achIc(x)}<div><b>${nm}</b><span class="mu sm">${achN(x.id, x.v)}${nx ? ' из ' + achN(x.id, nx) : ''}${x.id === 'long' ? '' : ' ' + wh}</span>${nx ? `<i class="achb" style="--w:${Math.min(100, Math.round(x.v / nx * 100))}%"></i>` : ''}</div></div>`; }).join('')}</div>`;
}
function achRow(L) {
  const G = L.filter(x => x.l && ACHV[x.id]).sort((a, b) => b.l - a.l).slice(0, 6);
  return G.length ? `<button class="achr" data-a="ptab" data-t="a" aria-label="Достижения">${G.map(x => `<span title="${ACHV[x.id][0]}">${achIc(x, 's')}</span>`).join('')}</button>` : '';
}
async function playerView(acc) {
  acc = Number(acc);
  $('app').innerHTML = stTop('Профиль игрока', '/stats') + '<div id="sv"><div class="card"><p class="mu">Загружаем профиль…</p></div></div>';
  stS = ''; const j = await api('/api/stats/player/' + acc); if (view !== 'stats') return;
  if (j.error) { $('sv').innerHTML = `<div class="card"><p class="mu">${esc(j.error)}</p></div>`; return; }
  if (j.acc && j.acc !== acc) history.replaceState(null, '', '/p/' + j.acc); // твинк: показываем основной профиль
  PV = j; pvTab = 'm'; favEdit = false; pvN = 10; paintProfile();
}
async function cmpLoad(acc) {
  const el = $('cmpC'); if (!el) return;
  const k = me.acc + ':' + acc; if (!PCC['vs' + k]) { const r = await api('/api/stats/vs?a=' + Number(me.acc) + '&b=' + acc); PCC['vs' + k] = r && !r.error ? r : { tog: { g: 0 }, vs: { g: 0 } }; }
  const c = $('cmpC'); if (!c) return;
  const { tog, vs } = PCC['vs' + k];
  if (!tog.g && !vs.g) { c.innerHTML = '<h2>Вы и этот игрок</h2><p class="mu">Вы ещё не играли вместе в кастомках.</p>'; return; }
  c.innerHTML = `<h2>Вы и этот игрок</h2><div class="cmpg">
    <div class="stile"><span class="lbl">В одной команде</span><b>${tog.g ? pct(tog.w, tog.g) + '%' : '—'}</b><span class="mu sm">${tog.g ? `${tog.w} ${plural(tog.w, 'победа', 'победы', 'побед')} из ${tog.g}` : 'ни разу'}</span></div>
    <div class="stile"><span class="lbl">Друг против друга</span><b>${vs.g ? `${vs.aw} : ${vs.bw}` : '—'}</b><span class="mu sm">${vs.g ? (vs.aw > vs.bw ? 'вы впереди' : vs.aw < vs.bw ? 'он впереди' : 'ничья') + ` · ${vs.g} ${plural(vs.g, 'игра', 'игры', 'игр')}` : 'ни разу'}</span></div>
    <div class="stile"><span class="lbl">Убийства друг друга</span><b>${vs.g ? `${vs.ak} : ${vs.bk}` : '—'}</b><span class="mu sm">вы : он</span></div></div>`;
}
function paintProfile() {
  const j = PV, acc = j.acc, N = j.names || {}, T = j.total || {}, P = j.profile || {}, g = T.g || 0;
  const name = P.name || nmOf(N, acc), av = safeUrl(P.avatar) || (N[acc] && safeUrl(N[acc].av)) || '';
  const st = j.streamer;
  const rank = P.rank ? `<div class="prank">${safeUrl(P.rank.img) ? `<img src="${esc(P.rank.img)}" alt="">` : ''}<div><b>${esc(P.rank.name)}</b></div></div>` : '<div class="prank none"><span class="mu sm">Ранг не найден</span></div>';
  const top = (P.pool || []).map(x => { const h = HID[x.id]; return h ? `<div class="th">${em(h, 'sm')}<div><b class="${pct(x.w, x.m) >= 50 ? 'okc' : 'bad'}">${pct(x.w, x.m)}% WR</b><span class="mu sm">${x.m} игр</span></div></div>` : ''; }).join('');
  const adm = j.admin ? `<div class="padm"><span class="mu sm">Админ:</span>
      <button class="small ${j.admin.banned ? '' : 'danger'}" data-a="adban" data-acc="${acc}" data-nick="${esc(name)}" data-on="${j.admin.banned ? 0 : 1}">${j.admin.banned ? 'Разбанить' : 'Забанить на сайте'}</button>
      <input id="pstrurl" placeholder="Ссылка на стрим (Twitch, YouTube…)" value="${esc((j.admin.streamer && j.admin.streamer.url) || '')}">
      <button class="small" data-a="adstrsave" data-acc="${acc}" data-nick="${esc(name)}" data-src="pstrurl">${j.admin.streamer ? 'Сохранить стрим' : 'Сделать стримером'}</button>
      ${j.admin.streamer ? `<button class="small ghost" data-a="adstroff" data-acc="${acc}">Снять статус стримера</button>` : ''}${j.admin.banned ? '<span class="tag ban">Заблокирован</span>' : ''}${j.noshow ? `<button class="small ghost" data-a="nsreset" data-acc="${acc}" data-nick="${esc(name)}">Сбросить неявки</button>` : ''}${j.admin.nsUntil ? `<span class="tag ban">Запись закрыта до ${esc(new Date(j.admin.nsUntil).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }))}</span>` : ''}</div>` : '';
  const head = `<section class="card phero">
    <div class="pav">${av ? `<img src="${esc(av)}" alt="">` : '<span class="av l"></span>'}</div>
    <div class="pmain"><div class="pname"><h1>${esc(name)}</h1>${strB(acc)}${st && safeUrl(st.url) ? `<a class="btn small strbtn" href="${esc(st.url)}" target="_blank" rel="noopener">Смотреть стрим</a>` : ''}</div>
      <div class="plinks">${P.statlocker ? `<a href="${esc(safeUrl(P.statlocker))}" target="_blank" rel="noopener">StatLocker ↗</a>` : ''}<a href="https://steamcommunity.com/profiles/${(BigInt(acc) + 76561197960265728n).toString()}" target="_blank" rel="noopener">Steam ↗</a><span class="mu sm">ID ${acc}</span></div>
      ${rank}${j.mvpVotes ? `<span class="pmv" title="Сколько раз игроки голосовали за него как за MVP">Голоса за MVP: <b>${Number(j.mvpVotes)}</b></span>` : ''}${j.noshow ? `<span class="pns" title="Записался, но не подтвердил готовность, когда открыли лобби">Неявки за месяц: <b>${Number(j.noshow)}</b></span>` : ''}${seasTag(j.seas1)}${achRow(j.ach || [])}</div>
    <div class="pplace"><span class="lbl">Место в матче</span>${T.commonPlace ? `<span class="mu sm">чаще всего</span><b>${T.commonPlace}-е</b><span class="mu sm">в среднем</span><b>${T.avgPlace}</b>` : '<span class="mu sm">нет данных</span>'}</div>
    <div class="ptop"><span class="lbl">Топ в рейтинге</span>${top || '<span class="mu sm">нет игр в рейтинге</span>'}</div>
    ${adm}</section>`;
  const tile = (l, v, sub, cls = '') => `<div class="ptile"><span class="lbl">${l}</span><b class="${cls}">${v}</b>${sub ? `<span class="mu sm">${sub}</span>` : ''}</div>`;
  const over = `<div class="card pover"><h2>Обзор кастомок</h2>
    <div class="tiles">${tile('Винрейт', g ? pct(T.w, g) + '%' : '—', g ? `${T.w}П – ${g - T.w}П` : 'игр пока нет', g && pct(T.w, g) >= 50 ? 'okc' : g ? 'bad' : '')}
    ${tile('KDA', g ? kdaOf(T) : '—', g ? `${(T.k / g).toFixed(1)} / ${(T.d / g).toFixed(1)} / ${(T.a / g).toFixed(1)}` : '')}
    ${tile('Игры', g, T.dur ? Math.round(T.dur / 3600) + ' ч в игре' : '')}
    ${tile('Место в таблице', j.place ? '#' + j.place : '—', j.place ? 'из ' + j.ladderN : g ? 'нужно ' + j.minG + ' игр' : 'нет игр')}
    ${tile('Серия побед', (j.records && j.records.now) || 0, j.records && j.records.streak ? 'лучшая: ' + j.records.streak.v : '')}
    ${tile('MVP', T.mvp || 0, g ? `в топ-3: ${T.top3 || 0}` : '')}
    ${tile('Души за игру', g ? fmtK(Math.round(T.nw / g)) : '—', g && T.dur ? Math.round(T.nw / (T.dur / 60)) + ' в минуту' : '')}
    ${tile('Урон за игру', g ? fmtK(Math.round(T.dmg / g)) : '—', g && T.dur ? Math.round(T.dmg / (T.dur / 60)) + ' в минуту' : '')}</div></div>`;
  const HS = j.heroes || [];
  const mx = Math.max(1, ...HS.map(h => h.g));
  const heroes = HS.length ? `<div class="hst"><div class="hsh"><span>Герой</span><span>Игры</span><span>Винрейт</span><span>KDA</span><span>У / С / П</span><span>Урон</span><span>Души</span></div>
    ${HS.map(h => { const hh = HID[h.id], wr = pct(h.w, h.g); return `<div class="hsr"><span class="hn">${hh ? em(hh, 'sm') : ''}<b>${esc(hh ? hh.name : 'Герой ' + h.id)}</b></span><span><b>${h.g}</b><i class="gbar" style="--w:${Math.round((h.g / mx) * 100)}%"></i></span><span class="${wr >= 50 ? 'okc' : 'bad'}">${wr}%</span><span>${kdaOf(h)}</span><span class="mu">${(h.k / h.g).toFixed(1)} / ${(h.d / h.g).toFixed(1)} / ${(h.a / h.g).toFixed(1)}</span><span>${fmtK(Math.round(h.dmg / h.g))}</span><span>${fmtK(Math.round(h.nw / h.g))}</span></div>`; }).join('')}</div>` : `<p class="mu">${j.ready ? 'Игр в кастомках пока нет.' : 'Собираем историю, обновите страницу через минуту.'}</p>`;
  const GL = j.games || [], more = GL.length - pvN;
  const matches = GL.slice(0, pvN).map(x => { const m = x.me || {}, won = x.win === m.team, hh = HID[m.hero]; return `<a class="gm ${won ? 'w' : 'l'}" href="/m/${x.id}" data-link>
      <span class="gh">${hh ? em(hh, 'sm') : ''}</span><span class="gr"><b>${won ? 'Победа' : 'Поражение'}</b><span class="mu sm">${esc(hh ? hh.name : '')}</span></span>
      <span class="gk"><span><b>${m.k}</b> / <span class="bad">${m.d}</span> / ${m.a}</span><span class="mu sm">KDA ${kdaOf(m)}</span></span>
      <span class="gs"><b>${fmtK(m.nw || 0)}</b><span class="mu sm">душ</span></span><span class="gs"><b>${fmtK(m.dmg || 0)}</b><span class="mu sm">урона</span></span>
      <span class="gp">${placeB(m.mvp)}</span><span class="gt"><span>${mins(x.dur)}</span><span class="mu sm">${esc(agoS(x.start))}</span></span></a>`; }).join('');
  const rv = (j.rivals || []).map(r => `<div class="rvrow">${plink(N, r.b)}<span>${r.g} игр</span><span>победы ${r.aw}:${r.bw}</span><span>убийства ${r.ak}:${r.bk}</span></div>`).join('');
  const mt = (j.mates || []).map(m => `<div class="rvrow">${plink(N, m.acc)}<span>${m.g} игр вместе</span><span>${pct(m.w, m.g)}% побед</span></div>`).join('');
  const tabs = [['m', 'Матчи'], ['y', 'Итоги 2026'], ['a', 'Достижения'], ['h', 'Герои'], ['p', 'Игроки'], ['r', 'Рекорды']].map(([k, l]) => `<button class="ptab${pvTab === k ? ' on' : ''}" data-a="ptab" data-t="${k}">${l}</button>`).join('');
  const body = pvTab === 'y' ? '<div id="pyear"><div class="card"><p class="mu">Считаем итоги…</p></div></div>'
    : pvTab === 'a' ? `<div class="card"><h2>Достижения</h2>${achHTML(j.ach || [])}</div>`
    : pvTab === 'r' ? `<div class="card"><h2>Личные рекорды</h2>${recCards(j.records || {}, N, true)}</div>`
    : pvTab === 'h' ? `<div class="card"><h2>Пул героев в кастомках</h2>${heroes}</div>`
    : pvTab === 'p' ? `<div class="stgrid"><div class="card"><h2>Противостояния</h2>${rv || '<p class="mu">Пока нет.</p>'}</div><div class="card"><h2>Чаще всего в команде с</h2>${mt || '<p class="mu">Пока нет.</p>'}</div></div>`
    : `<div class="card"><h2>Последние кастомки</h2>${matches ? `<div class="gml">${matches}</div>${more > 0 ? '<button class="morem" data-a="pmore">Показать ещё</button>' : ''}` : `<p class="mu">${seasNone(j) || (j.ready ? 'В этом сезоне игр нет.' : 'Собираем историю, обновите страницу через минуту.')}</p>`}</div>`;
  const HSm = {}; for (const h of (j.heroes || [])) HSm[h.id] = h;
  const favC = (j.fav || []).map(id => { const hh = HID[id], s2 = HSm[id]; if (!hh) return '';
    return `<a class="favc" href="/h/${id}" data-link>${em(hh, 'fc')}<span class="favb"><b>${esc(hh.name)}</b>${s2 ? `<span><span class="${pct(s2.w, s2.g) >= 50 ? 'okc' : 'bad'}">${pct(s2.w, s2.g)}%</span> · ${s2.g} ${plural(s2.g, 'игра', 'игры', 'игр')}</span><span class="mu sm">KDA ${kdaOf(s2)} · ${fmtK(Math.round(s2.dmg / s2.g))} урона</span>` : '<span class="mu sm">в кастомках ещё не играл</span>'}</span></a>`; }).join('');
  const favOpts = sel1 => '<option value="">— нет —</option>' + H.filter(h => h.heroId).slice().sort((a, b) => a.name.localeCompare(b.name)).map(h => `<option value="${h.heroId}" ${Number(sel1) === h.heroId ? 'selected' : ''}>${esc(h.name)}</option>`).join('');
  const fav = favEdit ? `<section class="card favs"><h2>Любимые герои</h2>
      <div class="favsel">${[0, 1, 2].map(i => `<select id="fav${i}" aria-label="Герой ${i + 1}">${favOpts((j.favAuto ? [] : j.fav)[i])}</select>`).join('')}</div>
      <div class="btns"><button class="pri small" data-a="favsave">Сохранить</button><button class="ghost small" data-a="favcancel">Отмена</button></div></section>`
    : `<section class="card favs"><div class="favh"><h2>${j.favAuto && favC ? 'Чаще всего в кастомках' : 'Любимые герои'}</h2>${j.isMe ? `<button class="ghost small" data-a="favedit">${j.favAuto ? 'Выбрать своих' : 'Изменить'}</button>` : ''}</div>
      ${favC ? `<div class="favg">${favC}</div>` : `<p class="mu">${j.isMe ? 'Вы ещё не выбрали любимых героев.' : 'Игрок ещё не выбрал любимых героев.'}</p>`}</section>`;
  const cmpC = me.acc && !j.isMe && j.acc !== me.acc ? '<section class="card cmp" id="cmpC"><p class="mu sm">Сравниваем с вами…</p></section>' : '';
  $('sv').innerHTML = `${head}${fav}${cmpC}<div class="sttop seasr">${seasBtns(j)}</div><div class="pgrid"><div class="pmainc"><div class="ptabs">${tabs}</div>${body}</div><aside>${over}</aside></div>`;
  if (cmpC) cmpLoad(j.acc);
  if (pvTab === 'y') yearLoad(j.acc, $('pyear'));
}

/* ---------- экран для стрима: прозрачная страница для OBS. Сама находит текущую кастомку,
   появляется с выбором игроков и уходит через минуту после последнего пика, чтобы не закрывать игру ---------- */
let ovCode = '', ovKey = '';
function streamView() {
  ovCode = ''; ovKey = '';
  const demo = /[?&]demo/.test(location.search), obs = !!window.obsstudio;
  $('app').innerHTML = `<div class="ov" id="ov" hidden></div>${obs ? '<p class="ovhint sm" id="ovhint">QissMe подключён. Команды появятся, когда начнётся драфт</p>' : '<p class="ovhint" id="ovhint">Адрес для OBS: «Источник» → «Браузер», 1920 × 1080. Здесь появятся команды, когда начнётся драфт. <a href="/stream?demo">Показать пример</a></p>'}`;
  if (demo) { ovDemo(); return; }
  if (obs) setTimeout(() => { const n = $('ovhint'); if (n) n.remove(); }, 20e3); // в OBS подсказка только подтверждает связь и сама уходит
  const find = async () => {
    if (view !== 'stream') return;
    const j = await api('/api/stream' + location.search); if (view !== 'stream' || j.error) return;
    if (j.code === ovCode && es && es.readyState !== 2) return;
    ovCode = j.code; if (es) { es.close(); es = null; }
    if (!ovCode) { room = null; ovPaint(); return; }
    es = new EventSource('/api/rooms/' + ovCode + '/events');
    es.addEventListener('state', e => { try { room = JSON.parse(e.data); } catch (x) { return; } offset = (Number(room.serverNow) || Date.now()) - Date.now(); ovPaint(); });
    es.addEventListener('deleted', () => { room = null; ovPaint(); });
  };
  find(); listT = setInterval(find, 4000);
}
// пример для настройки: место и размер источника можно подобрать без живой игры
function ovDemo() {
  const P = ['Капитан', 'Игрок 2', 'Игрок 3', 'Игрок 4', 'Игрок 5', 'Игрок 6'], hs = H.slice(0, 11);
  if (!hs.length) return;
  const seq = 'bA bB pA pB pB pA pA pB pB pA pA pB pB pA'.split(' '), acts = seq.slice(0, 9).map((x, i) => ({ s: x[0], t: x[1], h: hs[i].id }));
  const pool = ['A', 'B'].flatMap(t => P.map((nick, i) => ({ uid: t + i, nick })));
  room = { status: 'draft', seq, acts, timer: 30, turnAt: Date.now(), reserve: 0, names: {}, cap: { A: pool[0], B: pool[6] }, pool, pd: { on: true, size: 6, order: 'alt', picks: pool.filter(p => p.uid[1] !== '0').map(p => ({ t: p.uid[0], uid: p.uid })) }, lobby: { slots: {}, ready: {} } };
  offset = 0; ovPaint(); listT = setInterval(() => { if (room && view === 'stream') room.turnAt = Date.now(); }, 30e3);
}
const ovOn = () => !!room && (['pdraft', 'wait', 'draft'].includes(room.status) || (room.status === 'done' && Date.now() + offset - (Number(room.turnAt) || 0) < 60e3));
function ovTeam(t) {
  const A = acts().filter(a => a.t === t), picks = A.filter(a => a.s === 'p'), bans = A.filter(a => a.s === 'b'), S = eseq(), c = curStep(), on = turnT() === t && !room.paused;
  const dr = room.status === 'draft' || room.status === 'done', n = dr ? S.filter(x => x === 'p' + t).length : (room.pd && room.pd.size) || 6, mem = pdOn() ? teamUids(t).map(pcard).filter(Boolean) : [], sl = lob().slots || {};
  const cell = i => {
    if (dr) { const a = picks[i], h = a && HM[a.h], who = sl[t + i]; return `<div class="ovc${h ? ' f' : ''}${on && c && c[0] === 'p' && i === picks.length ? ' nx' : ''}"><span class="ovp">${h ? em(h, 'ovh') : ''}</span><b>${h ? esc(h.name) : ''}</b>${who ? `<small>${esc(who.nick)}</small>` : ''}</div>`; }
    const p = mem[i]; return `<div class="ovc${p ? ' f' : ''}${on && i === mem.length ? ' nx' : ''}"><span class="ovp">${p ? avatar(p, 'l') || `<i>${esc(String(p.nick).slice(0, 1).toUpperCase())}</i>` : ''}</span><b>${p ? esc(p.nick) : ''}</b></div>`;
  };
  const nb = S.filter(x => x === 'b' + t).length;
  return `<div class="ovt ${t}${on ? ' on' : ''}"><div class="ovn"><b>${esc(tname(t))}</b>${dr && nb ? `<span class="ovb">${Array.from({ length: nb }, (_, i) => `<span class="${bans[i] && bans[i].h ? 'f' : on && c && c[0] === 'b' && i === bans.length ? 'nx' : ''}">${bans[i] && bans[i].h ? em(HM[bans[i].h], 'ovx') : ''}</span>`).join('')}</span>` : ''}</div><div class="ovr">${Array.from({ length: n }, (_, i) => cell(i)).join('')}</div></div>`;
}
function ovPaint() {
  const el = $('ov'); if (!el) return;
  const on = ovOn(), hn = $('ovhint'); if (hn) hn.hidden = on;
  if (!on) { el.hidden = true; ovKey = ''; return; }
  const c = curStep(), t = turnT(), what = room.paused ? 'Пауза' : room.status === 'pdraft' ? 'выбирает игрока' : room.status === 'draft' && c ? (c[0] === 'b' ? 'банит' : 'выбирает героя') : room.status === 'wait' ? 'Команды собраны' : 'Удачной игры';
  const h = `${ovTeam('A')}<div class="ovm" style="--tc:${t ? tc(t) : 'var(--gold)'}"><span class="ovl">QissMe</span><b id="ovs"></b><span class="ovw">${t && !room.paused ? `<i>${esc(tname(t))}</i> ` : ''}${what}</span></div>${ovTeam('B')}`;
  if (h !== ovKey) { ovKey = h; el.innerHTML = h; }
  el.hidden = false; ovTick();
}
function ovTick() {
  if (!ovOn()) { const el = $('ov'); if (el && !el.hidden) ovPaint(); return; }
  const s = $('ovs'); if (!s) return;
  const t = turnT(); if (!t || !room.timer) { s.textContent = ''; return; }
  const left = Math.max(0, (Number(room.turnAt) || 0) + room.timer * 1000 - nowS()), bl = left > 0 ? 0 : bankLeft(t);
  s.textContent = left > 0 || !bl ? Math.ceil(left / 1000) : mmss(bl); s.classList.toggle('low', left < 6e3);
}
setInterval(() => { if (view === 'stream') ovTick(); }, 250);

/* ---------- итоги года ---------- */
const YR = 2026;
const num1 = v => String(v).replace('.', ',');
const YIC = { // значки номинаций
  wr: '<path d="M4 8l4 4 4-7 4 7 4-4-2 10H6z"/>', kda: '<path d="M5 4l11 11M19 4L8 15M4 16l4 4M20 16l-4 4"/>', streak: '<path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 1-3-1-5 1-9z"/>', games: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
  heroes: '<circle cx="8" cy="8" r="3"/><circle cx="16" cy="8" r="3"/><circle cx="12" cy="15.5" r="3"/>', help: '<path d="M12 20S4 15 4 9.5A4 4 0 0 1 12 8a4 4 0 0 1 8 1.5C20 15 12 20 12 20z"/>', alive: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/>', dmg: '<path d="M13 3L5 14h6l-1 7 9-12h-6z"/>',
  second: '<path d="M12 3l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2-5.6-3.1L6.4 20l1.3-6.2L3 9.5l6.3-.7z"/>', duo: '<circle cx="8.5" cy="8" r="3"/><circle cx="16" cy="8" r="3"/><path d="M3 19c0-4 2.5-6 5.5-6 1.5 0 2.8.5 3.7 1.4C13.2 13.5 14.5 13 16 13c3 0 5 2 5 6"/>',
  deaths: '<path d="M6 20V11a6 6 0 0 1 12 0v9M4 20h16M12 9v6M9.5 11.5h5"/>', peace: '<path d="M12 21V9M12 13c-4 0-6-2-6-6 4 0 6 2 6 6zM12 11c0-4 2-6 6-6 0 4-2 6-6 6z"/>', one: '<path d="M7 11V8a5 5 0 0 1 10 0v3M5 11h14v9H5z"/>', hold: '<path d="M4 9h3v6H4zM17 9h3v6h-3zM7 12h10"/>',
  hunt: '<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>', near: '<path d="M9 15l6-6M8 11l-2 2a3.5 3.5 0 0 0 5 5l2-2M16 13l2-2a3.5 3.5 0 0 0-5-5l-2 2"/>', mvp: '<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 14v4M8 20h8"/>' };
const yic = id => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${YIC[id] || YIC.mvp}</svg>`;
const games = n => `${n} ${plural(n, 'игра', 'игры', 'игр')}`;
const YAW = { // номинация: название и подпись под именем
  wr: ['Лучший процент побед', x => `${x.v}: ${x.sub[0]} из ${x.sub[1]}`], kda: ['Лучший KDA', x => num1(x.v)], streak: ['Серия года', x => `${x.v} ${plural(x.v, 'победа', 'победы', 'побед')} подряд`], games: ['Завсегдатай клуба', x => games(x.v)],
  heroes: ['Мастер на все руки', x => `${x.v} ${plural(x.v, 'разный герой', 'разных героя', 'разных героев')}`], help: ['Душа команды', x => `${num1(x.v)} помощи за игру`], alive: ['Неуловимый', x => `${num1(x.v)} смерти за игру`], dmg: ['Тяжёлая рука', x => `${fmtK(x.v)} урона за игру`],
  second: ['Всегда рядом с MVP', x => `${x.v} ${plural(x.v, 'раз', 'раза', 'раз')} второй или третий`], duo: ['Дуэт года', x => `${x.sub[0]} побед из ${x.sub[1]} вместе`],
  deaths: ['Первый на респавне', x => `${num1(x.v)} смерти за игру`], peace: ['Пацифист года', x => `${num1(x.v)} убийства за игру`], one: ['Верность герою', x => `${x.v} игр на ${heroName(x.hero)}`], hold: ['Тащил, но не вывез', x => `${x.v} ${plural(x.v, 'раз', 'раза', 'раз')} в тройке лучших при поражении`],
  hunt: ['Охота года', x => `${x.v} ${plural(x.v, 'убийство', 'убийства', 'убийств')}`], near: ['Не разлей вода', x => `${x.v} ${plural(x.v, 'матч', 'матча', 'матчей')} в одной игре`],
};
const YFUN = ['deaths', 'peace', 'one', 'hold', 'hunt', 'near'];
const yAv = (N, a, cls = '') => (N[a] && safeUrl(N[a].av) ? `<img class="yav ${cls}" src="${esc(N[a].av.replace('_medium.', '_full.'))}" alt="">` : `<span class="yav ${cls}">${esc(nmOf(N, a).slice(0, 1).toUpperCase())}</span>`);
function yCard(x, N) {
  const T = YAW[x.id]; if (!T) return '';
  const who = x.acc2 ? `${esc(nmOf(N, x.acc))} <i>${x.id === 'hunt' ? '→' : 'и'}</i> ${esc(nmOf(N, x.acc2))}` : esc(nmOf(N, x.acc));
  return `<button class="yaw" data-a="yflip" data-acc="${x.acc}" aria-label="${esc(T[0])}: открыть"><span class="yin"><span class="yf"><span class="ymed">${yic(x.id)}</span><b>${esc(T[0])}</b></span>
    <span class="yb"><span class="yavs">${yAv(N, x.acc)}${x.acc2 ? yAv(N, x.acc2) : ''}</span><span class="lbl">${esc(T[0])}</span><b>${who}</b><span class="ysub">${esc(T[1](x))}</span></span></span></button>`;
}
function yFlip(b) {
  if (b.classList.contains('on')) { go('/year/' + Number(b.dataset.acc)); return; }
  b.classList.add('on'); b.setAttribute('aria-label', b.querySelector('.yb').innerText.replace(/\n/g, ' ') + '. Открыть итоги игрока');
  if (!document.querySelector('.yaw:not(.on)')) { const all = document.querySelector('[data-a=yall]'); if (all) all.hidden = true; }
}
const yStat = (v, l) => `<div class="yst"><b>${v}</b><span>${l}</span></div>`;
const yDay = d => new Date(d + 'T12:00:00Z').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const yLeg = h => { const x = HID[h.id]; return `<a class="yhr" href="/h/${h.id}" data-link>${x ? em(x, 'yhi') : ''}<b>${esc(heroName(h.id))}</b><span>${games(h.g)}</span><span class="${pct(h.w, h.g) >= 50 ? 'okc' : 'bad'}">${pct(h.w, h.g)}%</span></a>`; };
async function yearView(acc) {
  $('app').innerHTML = '<div id="yv"><p class="mu yload">Считаем итоги…</p></div>';
  if (acc) { yearLoad(Number(acc), $('yv'), true); return; }
  const j = await api('/api/year'), el = $('yv'); if (!el || view !== 'year') return;
  if (j.error || !j.games) { el.innerHTML = `<div class="card"><p class="mu">${esc(j.error || 'Итоги ещё собираются, обновите страницу через минуту.')}</p></div>`; return; }
  const N = j.names || {}, M = j.moments || {}, mx = Math.max(...j.evenings.map(e => e[1])), hot = j.evenings.reduce((a, e) => (e[1] > a[1] ? e : a));
  const aw = L => j.awards.filter(x => YFUN.includes(x.id) === L).map(x => yCard(x, N)).join('');
  const mom = (x, l, v, who) => (x ? `<a class="ymo" href="/m/${x.id}" data-link><span class="lbl">${l}</span><b>${v}</b><span class="mu">${who ? esc(nmOf(N, x.acc)) + ', ' + esc(heroName(x.hero)) : dtx(x.start).split(',')[0]}</span></a>` : '');
  const [m1, m2, m3] = j.mvp, pod = (x, n) => (x ? `<a class="ypd p${n}" href="/year/${x.acc}" data-link>${yAv(N, x.acc)}<b>${esc(nmOf(N, x.acc))}</b><span>${x.mvp} ${plural(x.mvp, 'раз', 'раза', 'раз')} MVP</span><i>${n}</i></a>` : '');
  el.innerHTML = `<header class="yhero"><span class="lbl">QissMe Customs</span><h1>Итоги <b>${YR}</b></h1>
      <div class="ysts">${yStat(j.games, plural(j.games, 'матч', 'матча', 'матчей'))}${yStat(j.players, plural(j.players, 'игрок', 'игрока', 'игроков'))}${yStat(j.evenings.length, plural(j.evenings.length, 'вечер', 'вечера', 'вечеров'))}${yStat(Math.round(j.dur / 3600), plural(Math.round(j.dur / 3600), 'час в игре', 'часа в игре', 'часов в игре'))}${yStat(j.kills.toLocaleString('ru-RU'), plural(j.kills, 'убийство', 'убийства', 'убийств'))}</div>
      ${me.acc ? `<a class="btn pri big" href="/year/${Number(me.acc)}" data-link>Мои итоги</a>` : ''}</header>
    <section class="ysec"><h2>MVP года</h2><div class="ypod">${pod(m2, 2)}${pod(m1, 1)}${pod(m3, 3)}</div></section>
    <section class="ysec"><div class="ysh"><h2>Номинации</h2><button class="small" data-a="yall">Открыть все</button></div><p class="yhint">Угадайте, кто это, и нажмите на карточку.</p><div class="yaws">${aw(false)}</div></section>
    <section class="ysec"><h2>Шуточные номинации</h2><div class="yaws fun">${aw(true)}</div></section>
    <section class="ysec ytwo"><div class="card"><h2>Герои года</h2><div class="yhl">${j.heroes.map(yLeg).join('')}</div>${j.lucky ? `<p class="yluck">Самый счастливый герой: <a href="/h/${j.lucky.id}" data-link>${esc(heroName(j.lucky.id))}</a>, ${pct(j.lucky.w, j.lucky.g)}% побед</p>` : ''}</div>
      <div class="card"><h2>Моменты</h2><div class="ymos">${mom(M.long, 'Самый долгий матч', mins(M.long.dur || M.long.v))}${mom(M.short, 'Самый быстрый', mins(M.short.v))}${mom(M.kills, 'Убийств за игру', M.kills.v, true)}${mom(M.dmg, 'Урона за игру', fmtK(M.dmg.v), true)}${mom(M.help, 'Помощи за игру', M.help.v, true)}</div></div></section>
    <section class="ysec"><div class="card"><h2>Наши вечера</h2><p class="yhint">Самый жаркий: ${yDay(hot[0])}, ${games(hot[1])} за вечер.</p><div class="yev">${j.evenings.map(e => `<div class="${e === hot ? 'hot' : ''}" title="${yDay(e[0])}: ${games(e[1])}"><i style="height:${Math.round(e[1] / mx * 100)}%"><b>${e[1]}</b></i><span>${e[0].slice(8)}.${e[0].slice(5, 7)}</span></div>`).join('')}</div></div></section>
    <section class="ysec yend">${giftSVG()}<h2>${nyHello()}</h2><p>Спасибо, что играли с нами в этом году.</p><button class="pri big" data-a="gift">Открыть подарок</button></section>`;
}
/* ---------- сезоны: итоги первого и анонс второго ---------- */
const LAUR = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 21c-3-2-5-5-5-9s2-7 4-9M16 21c3-2 5-5 5-9s-2-7-4-9M4 8l3 1M3.2 13l3-.5M5 17.5l2.5-2M20 8l-3 1M20.8 13l-3-.5M19 17.5l-2.5-2"/></svg>';
const seasTag = x => (x && (x.place < 4 || x.mvp) ? `<a class="seast s${x.place < 4 ? x.place : 1}" href="/season" data-link>${LAUR}<span>Сезон 1: ${[x.place === 1 ? 'чемпион' : x.place < 4 ? x.place + '-е место' : '', x.mvp ? 'MVP' : ''].filter(Boolean).join(', ')}</span></a>` : '');
// первая кастомка сезона: обычное воскресенье, 16:00 по Москве
const s2First = () => { const d = new Date(S2_AT); d.setUTCHours(13, 0, 0, 0); while (d.getTime() < S2_AT || d.getUTCDay() !== 0) d.setUTCDate(d.getUTCDate() + 1); return d.getTime(); };
const s2When = () => { const n = Math.ceil((S2_AT - Date.now()) / 864e5); return n > 1 ? `Старт 1 января, через ${n} ${plural(n, 'день', 'дня', 'дней')}` : n === 1 ? 'Старт уже завтра' : 'Идёт с 1 января'; };
const seasPanel = () => (Date.now() < S2_AT + 40 * 864e5 ? `<section class="panel s2pan" aria-labelledby="s2t"><span class="s2n" aria-hidden="true">II</span><div class="ut"><h2 id="s2t">Второй сезон кастомок</h2><p>${s2When()}</p></div>
    <div class="btns">${Date.now() < S2_AT ? '' : '<a class="btn" href="/stats?s=2" data-link>Таблица</a>'}<a class="btn pri" href="/season" data-link>${Date.now() < S2_AT ? 'Подробнее' : 'Итоги первого'}</a></div></section>` : '');
async function seasonView() {
  $('app').innerHTML = '<div id="yv"><p class="mu yload">Загружаем итоги сезона…</p></div>';
  const j = await api('/api/season/1'), el = $('yv'); if (!el || view !== 'year') return;
  if (j.error || !j.games) { el.innerHTML = `<div class="card"><p class="mu">${esc(j.error || 'Итоги ещё собираются, обновите страницу через минуту.')}</p></div>`; return; }
  const N = j.names || {}, T = j.table || [], dm = t => new Date(t * 1000).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', timeZone: 'Europe/Moscow' }), hrs = Math.round(j.dur / 3600);
  const pod = (x, n) => (x ? `<a class="ypd p${n}" href="/p/${x.acc}" data-link>${yAv(N, x.acc)}<b>${esc(nmOf(N, x.acc))}</b><span>${pct(x.w, x.g)}% побед, ${games(x.g)}</span><i>${n}</i></a>` : '');
  const A = Object.fromEntries(j.awards.map(x => [x.id, x])), m = j.mvp[0];
  const row = (id, x, t, l) => (x ? `<a class="yman" href="/p/${x.acc}" data-link>${yAv(N, x.acc, 's')}<span><span class="lbl">${l || YAW[id][0]}</span><b>${esc(nmOf(N, x.acc))}${x.acc2 ? ' и ' + esc(nmOf(N, x.acc2)) : ''}</b><span class="mu">${t || esc(YAW[id][1](x))}</span></span></a>` : '');
  const top = m && row('mvp', m, `${m.mvp} ${plural(m.mvp, 'раз', 'раза', 'раз')} MVP`, 'MVP сезона'), hh = j.heroes[0], hx = hh && HID[hh.id];
  const next = `<section class="ysec"><div class="s2big"><span class="s2n" aria-hidden="true">II</span><div><h2>${Date.now() < S2_AT ? 'Второй сезон начнётся 1 января' : 'Второй сезон идёт'}</h2><ul><li>Таблица, места и рекорды начинаются с нуля.</li><li>Первый сезон сохранён, его можно открыть в статистике и в профиле.</li><li>Достижения остаются и копятся дальше.</li></ul><p class="s2d">${Date.now() < s2First() ? 'Первая кастомка: ' + mskTxt(s2First()) : 'Кастомки по воскресеньям, 16:00 МСК'}</p></div></div></section>`;
  el.innerHTML = `<header class="yhero shero"><span class="lbl">QissMe Customs</span><h1>Первый сезон <b>завершён</b></h1><p class="yhint">${dm(j.from)} – ${dm(j.to)}</p>
      <div class="ysts">${yStat(j.games, plural(j.games, 'матч', 'матча', 'матчей'))}${yStat(j.players, plural(j.players, 'игрок', 'игрока', 'игроков'))}${yStat(j.evenings.length, plural(j.evenings.length, 'вечер', 'вечера', 'вечеров'))}${yStat(hrs, plural(hrs, 'час в игре', 'часа в игре', 'часов в игре'))}</div></header>
    <section class="ysec"><h2>Чемпионы</h2><div class="ypod">${pod(T[1], 2)}${pod(T[0], 1)}${pod(T[2], 3)}</div></section>
    ${next}
    <section class="ysec ytwo s1two"><div class="card"><h2>Итоговая таблица</h2><div class="lhead st s1t"><span>#</span><span>Игрок</span><span>Игры</span><span>Победы</span><span>KDA</span><span>MVP</span></div>${T.map((x, i) => `<div class="lrow st s1t"><span class="lnum${i < 3 ? ' m' + (i + 1) : ''}">${i + 1}</span>${plink(N, x.acc)}<span>${x.g}</span><span class="${pct(x.w, x.g) >= 50 ? 'okc' : 'bad'}">${pct(x.w, x.g)}%</span><span>${kdaOf(x)}</span><span>${x.mvp ? '×' + x.mvp : '–'}</span></div>`).join('')}
        <p class="yhint">Места среди ${j.ranked} ${plural(j.ranked, 'игрока', 'игроков', 'игроков')}, у кого от 10 игр.</p><a class="btn" href="/stats?s=1" data-link>Вся таблица</a></div>
      <div class="card"><h2>Лучшие в сезоне</h2><div class="ymen one">${top || ''}${row('kda', A.kda)}${row('streak', A.streak, '', 'Лучшая серия')}${row('games', A.games)}${row('help', A.help)}${row('duo', A.duo, '', 'Дуэт сезона')}${hh ? `<a class="yman" href="/h/${hh.id}" data-link>${hx ? em(hx, 'yhs') : ''}<span><span class="lbl">Герой сезона</span><b>${esc(heroName(hh.id))}</b><span class="mu">${games(hh.g)}</span></span></a>` : ''}</div></div></section>
    <section class="ysec"><div class="card"><h2>Рекорды сезона</h2>${recCards(j.records || {}, N, false)}</div></section>
    <div class="btns ybk"><a class="btn" href="/year" data-link>Итоги года и номинации</a>${me.acc ? `<a class="btn" href="/p/${Number(me.acc)}" data-link>Мой профиль</a>` : ''}</div>`;
}

/* звание — то, в чём игрок сильнее остальных */
const YSK = { kills: ['Гроза улиц', 'Убийства'], help: ['Душа команды', 'Помощь'], dmg: ['Тяжёлая рука', 'Урон'], alive: ['Неуловимый', 'Выживание'], heal: ['Ангел-хранитель', 'Лечение'], wins: ['Победитель', 'Победы'], mvp: ['Звезда вечера', 'MVP'], games: ['Завсегдатай клуба', 'Сыграно игр'], heroes: ['Мастер на все руки', 'Разные герои'], main: ['Верный герою', 'Верность герою'] };
const yTitle = j => (j.g < 5 ? 'Гость клуба' : j.skills[0] && j.skills[0].p >= 60 ? YSK[j.skills[0].id][0] : 'Свой человек');
let YJ = null;
async function yearLoad(acc, box, page) {
  const j = await api('/api/year/' + Number(acc)); if (!box || !box.isConnected) return;
  if (j.error || !j.g) { box.innerHTML = `<div class="card"><p class="mu">${esc(j.error || 'В ' + YR + ' году этот игрок не играл в кастомках.')}</p>${page ? '<div class="btns"><a class="btn" href="/year" data-link>Общие итоги</a></div>' : ''}</div>`; return; }
  YJ = j; const N = j.names || {}, B = j.best, hh = HID[j.hero.id], bh = HID[B.hero], nm = nmOf(N, acc);
  const man = (x, l, t) => (x ? `<a class="yman" href="/year/${x.acc}" data-link>${yAv(N, x.acc, 's')}<span><span class="lbl">${l}</span><b>${esc(nmOf(N, x.acc))}</b><span class="mu">${t(x)}</span></span></a>` : '');
  const ppl = man(j.mate, 'Напарник года', x => `${games(x.tg)} вместе`) + man(j.luck, 'Счастливый напарник', x => `${x.tw} ${plural(x.tw, 'победа', 'победы', 'побед')} из ${x.tg}`) + man(j.rival, 'Главный соперник', x => `${x.w} : ${x.vs - x.w} по победам`) + man(j.vic, 'Любимая цель', x => `${x.v} ${plural(x.v, 'убийство', 'убийства', 'убийств')}`) + man(j.nem, 'Гроза года', x => `${x.v} ${plural(x.v, 'убийство', 'убийства', 'убийств')} против ${j.isMe ? 'вас' : esc(nm)}`);
  const sk = j.skills.filter(x => x.p >= 50), aw = j.awards.filter(x => YAW[x.id] || x.id === 'mvp'), awN = x => (x.id === 'mvp' ? (x.v === 1 ? 'MVP года' : `${x.v}-е место среди MVP года`) : YAW[x.id][0]);
  box.innerHTML = `<div class="yme"><header class="ymh">${yAv(N, acc, 'l')}<div><span class="lbl">Итоги ${YR}</span><${page ? 'h1' : 'h2'} class="ynm">${esc(nm)}</${page ? 'h1' : 'h2'}><b class="yttl">${yTitle(j)}</b></div>
      <div class="btns"><button class="pri" data-a="ypic">Скачать картинку</button><button class="ghost" data-a="ylink" data-acc="${Number(acc)}">Скопировать ссылку</button></div></header>
    <div class="ysts">${yStat(j.g, plural(j.g, 'игра', 'игры', 'игр'))}${yStat(pct(j.w, j.g) + '%', 'побед')}${yStat(j.mvp, plural(j.mvp, 'раз MVP', 'раза MVP', 'раз MVP'))}${yStat(Math.max(1, Math.round(j.dur / 3600)), plural(Math.max(1, Math.round(j.dur / 3600)), 'час в игре', 'часа в игре', 'часов в игре'))}${j.place ? yStat(j.place, `место из ${j.of}`) : yStat(j.k, plural(j.k, 'убийство', 'убийства', 'убийств'))}</div>
    <div class="ygr"><a class="ybig" href="/h/${j.hero.id}" data-link>${hh ? em(hh, 'ybh') : ''}<span><span class="lbl">Герой года</span><b>${esc(heroName(j.hero.id))}</b><span>${games(j.hero.g)}, ${pct(j.hero.w, j.hero.g)}% побед</span></span></a>
      <a class="ybig" href="/m/${B.id}" data-link>${bh ? em(bh, 'ybh') : ''}<span><span class="lbl">Лучший матч</span><b>${B.k} / ${B.d} / ${B.a}</b><span>${B.mvp === 1 ? 'MVP, ' : ''}${B.won ? 'победа' : 'поражение'} на ${esc(heroName(B.hero))}</span></span></a></div>
    ${sk.length ? `<div class="card"><h2>Сильные стороны</h2><div class="ysk">${sk.map(x => `<div><b>${YSK[x.id][1]}</b><i style="--w:${x.p}%"></i><span>выше, чем у ${x.p}% игроков</span></div>`).join('')}</div></div>` : ''}
    ${ppl ? `<div class="card"><h2>Люди года</h2><div class="ymen">${ppl}</div></div>` : ''}
    ${aw.length ? `<div class="card"><h2>${plural(aw.length, 'Номинация', 'Номинации', 'Номинации')}</h2><div class="yml">${aw.map(x => `<span class="ymt"><span class="ymed s">${yic(x.id)}</span><b>${esc(awN(x))}</b></span>`).join('')}</div></div>` : ''}
    <div class="btns ybk">${page ? `<a class="btn" href="/p/${Number(acc)}" data-link>Профиль</a>` : ''}<a class="btn" href="/year" data-link>Общие итоги года</a></div></div>`;
}
/* картинка с личными итогами: рисуется в браузере, 1080 × 1350, удобно для Telegram */
const yImg = u => new Promise(ok => { if (!safeUrl(u)) return ok(null); const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = u.startsWith('/') ? u : '/api/img?u=' + encodeURIComponent(u); setTimeout(() => ok(null), 7000); });
async function yearPic(b) {
  const j = YJ; if (!j) return; b.disabled = true;
  try {
    const N = j.names || {}, nm = nmOf(N, j.acc), hh = HID[j.hero.id];
    const [bg, av, hr] = await Promise.all([new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = '/art/city-1920.webp'; }), yImg(N[j.acc] ? N[j.acc].av.replace('_medium.', '_full.') : ''), yImg(hh ? hh.img : ''), document.fonts.load('80px Forum', 'Итоги'), document.fonts.load('500 30px Jost', 'Итоги')]);
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1350; const x = c.getContext('2d'), G = '#F1DDB0', MU = '#B4BCB2';
    const cover = (i, X, Y, W, H, r, fy = .5) => { x.save(); x.beginPath(); x.roundRect(X, Y, W, H, r); x.clip(); const k = Math.max(W / i.width, H / i.height), w = i.width * k, h = i.height * k; x.drawImage(i, X + (W - w) / 2, Y + (H - h) * fy, w, h); x.restore(); };
    const T = (t, X, Y, f, col, al = 'left', mw) => { x.font = f; x.fillStyle = col; x.textAlign = al; if (mw) { let z = parseFloat(/(\d+)px/.exec(f)[1]); while (x.measureText(t).width > mw && z > 18) { z -= 2; x.font = f.replace(/\d+px/, z + 'px'); } } x.fillText(t, X, Y); };
    x.fillStyle = '#0E1513'; x.fillRect(0, 0, 1080, 1350);
    if (bg) { x.globalAlpha = .55; cover(bg, 0, 0, 1080, 760, 0, .4); x.globalAlpha = 1; }
    let g = x.createLinearGradient(0, 0, 0, 780); g.addColorStop(0, 'rgba(14,21,19,.35)'); g.addColorStop(1, '#0E1513'); x.fillStyle = g; x.fillRect(0, 0, 1080, 780);
    x.strokeStyle = 'rgba(217,178,106,.55)'; x.lineWidth = 3; x.beginPath(); x.roundRect(28, 28, 1024, 1294, 40); x.stroke();
    T('QissMe Customs', 540, 104, '40px Forum', G, 'center'); T('Итоги ' + YR, 540, 196, '92px Forum', G, 'center');
    x.save(); x.beginPath(); x.arc(540, 350, 108, 0, 7); x.fillStyle = '#23302b'; x.fill(); x.restore();
    if (av) cover(av, 432, 242, 216, 216, 108); else T(nm.slice(0, 1).toUpperCase(), 540, 384, '100px Forum', G, 'center');
    x.strokeStyle = '#D9B26A'; x.lineWidth = 6; x.beginPath(); x.arc(540, 350, 111, 0, 7); x.stroke();
    T(nm, 540, 540, '76px Forum', '#EDE6D6', 'center', 940); T(yTitle(j), 540, 592, '500 36px Jost', '#D9B26A', 'center');
    const hrs = Math.max(1, Math.round(j.dur / 3600)), S = [[j.g, plural(j.g, 'игра', 'игры', 'игр')], [pct(j.w, j.g) + '%', 'побед'], [j.mvp, 'MVP'], [hrs, plural(hrs, 'час в игре', 'часа в игре', 'часов в игре')]];
    S.forEach(([v, l], i) => { const X = 72 + i * 239; x.fillStyle = 'rgba(255,255,255,.05)'; x.beginPath(); x.roundRect(X, 640, 219, 160, 26); x.fill(); T(String(v), X + 110, 724, '76px Forum', G, 'center', 200); T(l, X + 110, 772, '500 28px Jost', MU, 'center', 200); });
    x.fillStyle = 'rgba(255,255,255,.05)'; x.beginPath(); x.roundRect(72, 824, 936, 250, 26); x.fill();
    if (hr) cover(hr, 72, 824, 230, 250, 26, 0);
    const L = hr ? 336 : 108; T('Герой года', L, 884, '500 28px Jost', MU); T(heroName(j.hero.id), L, 954, '70px Forum', '#EDE6D6', 'left', 640); T(games(j.hero.g) + ', ' + pct(j.hero.w, j.hero.g) + '% побед', L, 1004, '500 32px Jost', '#D9B26A'); T('Лучший матч: ' + j.best.k + ' / ' + j.best.d + ' / ' + j.best.a, L, 1048, '500 28px Jost', MU);
    const R = [j.mate && ['Напарник года', nmOf(N, j.mate.acc)], j.rival && ['Главный соперник', nmOf(N, j.rival.acc)], j.streak > 1 && ['Лучшая серия', j.streak + ' ' + plural(j.streak, 'победа', 'победы', 'побед') + ' подряд']].filter(Boolean);
    R.forEach(([l, v], i) => { const w = 936 / R.length, X = 72 + w * i + w / 2; T(l, X, 1146, '500 28px Jost', MU, 'center'); T(v, X, 1196, '44px Forum', '#EDE6D6', 'center', w - 24); });
    T(location.host, 540, 1282, '500 28px Jost', MU, 'center');
    const bl = await new Promise(ok => c.toBlob(ok, 'image/png')), a = document.createElement('a'); a.href = URL.createObjectURL(bl); a.download = 'QissMe-' + YR + '-' + j.acc + '.png'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30e3);
  } catch (e) { toast('Не получилось сделать картинку, попробуйте ещё раз'); }
  b.disabled = false;
}

/* ---------- поздравление и подарок под ёлкой ---------- */
const mskDate = () => new Date(Date.now() + 3 * 3600e3);
const nyBefore = () => mskDate().getUTCMonth() === 11;
const nyHello = () => (nyBefore() ? `С наступающим ${YR + 1}!` : isNY() ? `С Новым ${YR + 1} годом!` : `Увидимся в ${YR + 1}!`);
const yearOn = () => { const d = mskDate(); return d.getUTCFullYear() === YR || (d.getUTCFullYear() === YR + 1 && d.getUTCMonth() < 2); };
const nyPanel = () => (yearOn() ? `<section class="panel nypan" aria-labelledby="nypt">${giftSVG()}<h2 class="ut" id="nypt">${nyHello()}</h2>
    <div class="btns"><a class="btn pri" href="/year" data-link>Итоги ${YR}</a>${me.acc ? `<a class="btn" href="/year/${Number(me.acc)}" data-link>Мои итоги</a>` : ''}<button data-a="gift">Открыть подарок</button></div></section>` : '');
function giftSVG(cls = '') {
  return `<svg class="gift ${cls}" viewBox="0 0 120 120" aria-hidden="true"><g class="gb"><rect x="18" y="52" width="84" height="58" rx="8" fill="#7d2f2a"/><rect x="18" y="52" width="84" height="14" fill="#000" opacity=".22"/><rect x="51" y="52" width="18" height="58" fill="#d9b26a"/><rect x="51" y="52" width="5" height="58" fill="#f1ddb0"/></g>
    <g class="gl"><rect x="11" y="36" width="98" height="20" rx="7" fill="#96392f"/><rect x="51" y="36" width="18" height="20" fill="#d9b26a"/><rect x="51" y="36" width="5" height="20" fill="#f1ddb0"/><path d="M60 36C44 36 28 30 32 19s24-3 28 17c4-20 24-28 28-17s-12 17-28 17z" fill="#d9b26a" stroke="#8a6630" stroke-width="2"/><circle cx="60" cy="34" r="6" fill="#f1ddb0"/></g></svg>`;
}
// подарок у ёлки на главной: стоит там, где ствол, поэтому место считаем по самой ёлке
function giftSpot() {
  const n = document.querySelector('.nhero'), t = document.querySelector('.nytree'); let b = $('giftb');
  if (view !== 'home' || !n || !t || innerWidth < 1101) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement('button'); b.id = 'giftb'; b.className = 'giftb'; b.dataset.a = 'gift'; b.title = 'Открыть подарок'; b.setAttribute('aria-label', 'Открыть подарок под ёлкой'); b.innerHTML = giftSVG(); n.append(b); }
  const r = t.getBoundingClientRect(), q = n.getBoundingClientRect(), w = r.width * .3; b.style.width = w + 'px'; b.style.left = r.left - q.left + r.width * .06 + 'px'; b.style.top = r.bottom - q.top - w * .98 + 'px';
}
window.addEventListener('resize', () => giftSpot());
const LUCK = ['Урна сама придёт к вам в руки. Просто стойте на линии.', 'Команда послушает ваш пинг. Целых два раза за год.', 'Мид-босс достанется вам, хотя вы просто проходили мимо.', 'Вы украдёте Возрождение на последней секунде и сделаете вид, что так и планировали.', 'В этом году вас ни разу не поймают в прыжке по канату. Ну, почти.', 'Керри скажет вам спасибо. Сохраните запись, никто не поверит.', 'Вы парируете так красиво, что соперник сам нажмёт на паузу.', 'Один удачный ульт. Но зато какой.', 'Ваш саппорт будет рядом. Даже если саппорт — это вы.', 'Вас возьмут первым пиком. Не удивляйтесь и не проиграйте линию.', 'Вы наконец купите тот самый предмет вовремя, а не после третьей смерти.', 'Серия из пяти побед уже ждёт. Не ложитесь спать на четвёртой.', 'Кто-то забудет забрать души. Угадайте, кто окажется рядом.', 'Крыши Нью-Йорка будут к вам добры: ни одного падения мимо каната.', 'Ваш любимый герой не попадёт в бан. Один раз.', 'Вы перестанете говорить «последняя игра». Потому что все будут последними.', 'Патрон выстоит. Чудом, но выстоит.', 'Вы придёте на кастомку вовремя, и все удивятся.', 'В новом году пинг будет ниже, чем число смертей. И то и другое маленьким.', 'Вас запомнят по одному легендарному моменту. Пусть это будет не фид.', 'Соперник купит контрпредмет слишком поздно. Наслаждайтесь.', 'Монетка капитана всегда упадёт вашей стороной.', 'Вы найдёте напарника, с которым выигрывают даже проигранные игры.', 'Невидимка пройдёт мимо и вас не заметит. Да, бывает и так.', 'Вам достанется MVP в матче, где вы просто хотели попробовать нового героя.', 'Год пройдёт без фразы «я афк на минутку» посреди драки.'];
let giftN = 0, giftFw = null, giftT = 0;
function giftOpen() {
  let D = $('giftdlg');
  if (!D) { D = document.createElement('dialog'); D.id = 'giftdlg'; D.className = 'giftdlg'; D.setAttribute('aria-label', 'Новогодний подарок'); document.body.append(D); D.addEventListener('close', () => { clearTimeout(giftT); if (giftFw) { giftFw.stop(); giftFw = null; } D.innerHTML = ''; }); }
  if (giftFw) { giftFw.stop(); giftFw = null; }
  giftN = 0;
  D.innerHTML = `<canvas class="giftfw" aria-hidden="true"></canvas><button class="giftx" data-a="giftclose" aria-label="Закрыть">✕</button><div class="giftin"><h2>${nyHello()}</h2><button class="giftbox" data-a="gifttap" aria-label="Открыть подарок">${giftSVG()}</button><p class="giftq" role="status">Стучите по коробке</p></div>`;
  if (!D.open) D.showModal();
  D.querySelector('.giftbox').focus({ preventScroll: true });
}
const giftClose = () => { const D = $('giftdlg'); if (D && D.open) D.close(); };
function giftTap() {
  const D = $('giftdlg'), b = D && D.querySelector('.giftbox'); if (!b || b.classList.contains('open')) return;
  giftN++; b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit'); b.style.setProperty('--gl', giftN / 3);
  if (giftN < 3 && !calm()) { D.querySelector('.giftq').textContent = giftN === 1 ? 'Внутри что-то есть…' : 'Ещё разок!'; return; }
  b.classList.add('open'); b.disabled = true;
  if (!calm()) { giftFw = fireworks(D.querySelector('canvas'), false); giftFw.show(9000); }
  giftT = setTimeout(() => {
    const last = Number(D.dataset.l), k = (() => { let n; do n = Math.floor(Math.random() * LUCK.length); while (n === last); return n; })(); D.dataset.l = k;
    const L = H.filter(h => h.heroId), h = L[Math.floor(Math.random() * L.length)];
    D.querySelector('.giftin').innerHTML = `<h2>${nyHello()}</h2><div class="giftc">${h ? em(h, 'giftem') : ''}<div>${h ? `<span class="lbl">Герой удачи</span><b class="gifth">${esc(h.name)}</b>` : ''}<p>${esc(LUCK[k])}</p></div></div><div class="btns"><button class="pri" data-a="giftmore">Ещё подарок</button><a class="btn" href="${me.acc ? '/year/' + Number(me.acc) : '/year'}" data-link>${me.acc ? 'Мои итоги года' : 'Итоги года'}</a></div>`;
  }, calm() ? 0 : 750);
}

/* ---------- админ-панель ---------- */
const banOn = b => !!(b && (!b.until || b.until > Date.now()));
let adTab = 'mod';
function adTabsApply() {
  const side = document.querySelector('.adside'); if (!side) return;
  const grp = h => /^(Заблокированы|Неявки|Админы|Стримеры)/.test(h) ? 'mod' : /^Журнал/.test(h) ? 'log' : 'site';
  side.querySelectorAll(':scope > .card, :scope > .note').forEach(c => { const h = (c.querySelector('h2') || {}).textContent || ''; c.hidden = (c.classList.contains('note') ? 'site' : grp(h)) !== adTab; });
  side.querySelectorAll('.adtabs .ptab').forEach(b => b.classList.toggle('on', b.dataset.t === adTab));
}
let AD = null, adQ = '', adStrEdit = '', adBanArm = '', adNickEdit = '', adCloseArm = 0;
const STEAM64 = 76561197960265728n;
function accFromQuery(q) {
  const t = String(q || '').trim();
  let m = /(?:profiles\/|^)(7656\d{13})/.exec(t);
  if (m) return Number(BigInt(m[1]) - STEAM64);
  m = /profile\/(\d{1,10})/.exec(t) || /^(\d{3,10})$/.exec(t);
  return m ? Number(m[1]) : 0;
}
function syncAdmin() {
  api('/api/admin').then(async j => {
    if (!j || !j.state) return;
    let local = null; try { local = JSON.parse(localStorage.getItem('dlk_admin') || 'null'); } catch (e) { local = null; }
    let st = j.state;
    if (local && Number(local.v) > Number(st.v)) { const r = await api('/api/admin/restore', { state: local }); if (r && r.state) { st = r.state; if (r.restored) toast('Баны и стримеры восстановлены после перезапуска сервера'); } }
    try { localStorage.setItem('dlk_admin', JSON.stringify(st)); } catch (e) { /* нет хранилища */ }
    if (AD) AD.state = st;
    loadFlags();
  });
}
/* копия комнат в браузере владельца: после перезапуска сервера (обновление, сон) он вернёт их на сайт */
function roomsLocal() { try { return JSON.parse(localStorage.getItem('dlk_rooms') || 'null'); } catch (e) { return null; } }
async function roomsBackup() {
  const j = await api('/api/admin/rooms'); if (!j || !Array.isArray(j.rooms)) return null;
  try { localStorage.setItem('dlk_rooms', JSON.stringify({ at: j.at, boot: j.boot, rooms: j.rooms })); } catch (e) { /* мало места */ }
  if (view === 'admin' && AD) paintAdmin();
  return j;
}
async function roomsRestore(manual) {
  const loc = roomsLocal(); let n = 0;
  if (loc && Array.isArray(loc.rooms) && loc.rooms.length) {
    const cur = await api('/api/admin/rooms');
    if (cur && cur.boot && (manual || (cur.boot !== loc.boot && (Date.now() - loc.at < 6 * 3600e3 || loc.rooms.some(d => d.status === 'reg' && d.startAt > Date.now()))))) {
      const r = await api('/api/admin/rooms', { at: Math.min(loc.at, cur.boot - 1), rooms: loc.rooms });
      n = (r && r.restored) || 0;
      if (n && !manual) toast('Сервер перезапускался: вернули комнат ' + n);
      if (n && view === 'home') loadList();
    }
  }
  await roomsBackup();
  return n;
}
function keepAdmin(st) { if (!st) return; if (AD) AD.state = st; try { localStorage.setItem('dlk_admin', JSON.stringify(st)); } catch (e) { /* нет хранилища */ } loadFlags(); }
async function adminView() {
  if (!me.admin && !me.mod) { $('app').innerHTML = stTop('Админ-панель') + '<div class="card"><p class="mu">Эта страница только для админа. Войдите через Steam под аккаунтом админа.</p></div>'; return; }
  $('app').innerHTML = stTop('Админ-панель') + '<div id="adv"><div class="card"><p class="mu">Загружаем…</p></div></div>';
  const j = await api('/api/admin'); if (view !== 'admin') return;
  if (j.error) { $('adv').innerHTML = `<div class="card"><p class="mu">${esc(j.error)}</p></div>`; return; }
  AD = j; if (me.admin) syncAdmin(); paintAdmin();
}
function adRow(x) {
  const st = AD.state, key = x.acc ? 'a:' + x.acc : 'u:' + x.uid, ban = banOn(st.bans[key]) ? st.bans[key] : null, str = x.acc && st.streamers[x.acc];
  const nick = x.nick || x.steamName || (x.acc ? 'игрок ' + x.acc : 'гость');
  const id = x.acc ? `<a href="/p/${x.acc}" data-link class="sm">профиль</a>` : '<span class="mu sm">гость без Steam</span>';
  const nid = 'adn_' + key.replace(/[^\w]/g, '_');
  const nickEd = adNickEdit === key && x.acc ? `<input id="${esc(nid)}" placeholder="Ник на сайте (пусто — как в Steam)" value="${esc(x.siteNick || '')}" maxlength="24"><button class="small pri" data-a="adnicksave" data-acc="${x.acc}" data-src="${esc(nid)}">Сохранить</button><button class="small ghost" data-a="adnickcancel">Отмена</button>` : '';
  const edit = nickEd || adStrEdit === key ? `<input id="ads_${esc(key.replace(/[^\w]/g, '_'))}" placeholder="Ссылка на стрим (необязательно)" value="${esc(str ? str.url : '')}"><button class="small pri" data-a="adstrsave" data-acc="${x.acc}" data-nick="${esc(nick)}" data-src="ads_${esc(key.replace(/[^\w]/g, '_'))}">Сохранить</button>` : '';
  const sk = key.replace(/[^\w]/g, '_');
  const banF = adBanArm === key && !ban ? `<span class="banf"><input id="abr_${esc(sk)}" maxlength="120" placeholder="Причина (видна админам)"><select id="abd_${esc(sk)}" aria-label="Срок бана"><option value="1">на 1 день</option><option value="7">на неделю</option><option value="30">на месяц</option><option value="0" selected>навсегда</option></select><button class="small danger" data-a="adbango" data-acc="${x.acc || ''}" data-uid="${esc(x.uid || '')}" data-nick="${esc(nick)}">Забанить</button><button class="small ghost" data-a="adbancancel">Отмена</button></span>` : '';
  return `<div class="adrow${ban ? ' isban' : ''}"><span class="avw">${safeUrl(x.avatar) ? `<img class="av s" src="${esc(x.avatar)}" alt="">` : '<span class="av s"></span>'}</span>
    <span class="adn"><b>${esc(nick)}</b>${x.steamName && x.steamName !== nick ? ` <span class="mu sm">Steam: ${esc(x.steamName)}</span>` : ''}${x.siteNick ? ' <span class="tag nk" title="Ник на сайте задан админом">ник на сайте</span>' : ''} ${id}${x.acc ? ` <span class="mu sm">ID ${x.acc}</span>` : ''}${ban ? ' <span class="tag ban">Бан</span>' : ''}${x.acc && st.mods && st.mods[x.acc] ? ' <span class="tag md">админ</span>' : ''}${str ? ' ' + strB(x.acc) : ''}</span>
    <span class="adb">${banF || nickEd || edit || `${x.acc ? `<button class="small ghost" data-a="adnickset" data-k="${esc(key)}">Ник</button>` : ''}${x.acc ? (str ? `<button class="small ghost" data-a="adstrset" data-k="${esc(key)}">Ссылка</button><button class="small ghost" data-a="adstroff" data-acc="${x.acc}">Снять стримера</button>` : `<button class="small" data-a="adstrset" data-k="${esc(key)}">Стример</button>`) : ''}
      ${x.acc && !(st.mods && st.mods[x.acc]) && x.acc !== me.acc && !ban ? (st.hosts && st.hosts[x.acc] ? `<button class="small ghost" data-a="adhost" data-acc="${x.acc}" data-on="0">Снять хоста</button>` : `<button class="small ghost" data-a="adhost" data-acc="${x.acc}" data-nick="${esc(nick)}" data-on="1">Хост</button>`) : ''}
      ${me.admin && x.acc && x.acc !== me.acc && !ban ? (st.mods && st.mods[x.acc] ? `<button class="small ghost" data-a="admod" data-acc="${x.acc}" data-on="0">Снять админку</button>` : `<button class="small ghost" data-a="admod" data-acc="${x.acc}" data-nick="${esc(nick)}" data-on="1">Дать админку</button>`) : ''}
      ${x.acc && (x.acc === me.acc || (st.mods && st.mods[x.acc])) ? '' : ban ? `<button class="small" data-a="adban" data-acc="${x.acc || ''}" data-uid="${esc(x.uid || '')}" data-on="0">Разбанить</button>` : `<button class="small danger" data-a="adban" data-acc="${x.acc || ''}" data-uid="${esc(x.uid || '')}" data-nick="${esc(nick)}" data-on="1">Забанить</button>`}`}</span></div>`;
}
function adList() {
  const q = adQ.trim().toLowerCase();
  let people = AD.people || [];
  const qa = accFromQuery(adQ);
  if (q) people = people.filter(x => (x.nick || '').toLowerCase().includes(q) || (x.steamName || '').toLowerCase().includes(q) || (qa && x.acc === qa));
  if (qa && !people.some(x => x.acc === qa)) {
    const d = sd(qa);
    if (!d) api('/api/player/' + qa).then(r => { if (r && !r.error) { stats[qa] = { t: Date.now(), data: r }; const l = document.querySelector('.adl'); if (l && view === 'admin') l.innerHTML = adList(); } });
    people = [{ uid: 's:' + qa, acc: qa, nick: d && d.name ? d.name : '', avatar: d ? d.avatar : '' }, ...people];
  }
  return people.slice(0, 60).map(adRow).join('') || '<p class="mu">Никого не нашли.</p>';
}
function paintAdmin() {
  const st = AD.state;
  const bans = Object.entries(st.bans).filter(([, b]) => banOn(b)).sort((a, b) => b[1].at - a[1].at);
  const dt = t => new Date(t).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const an = st.ann && st.ann.text && (!st.ann.until || st.ann.until > Date.now()) ? st.ann : null;
  const log = (st.log || []).slice(-40).reverse();
  const bk = roomsLocal();
  const strs = Object.entries(st.streamers).sort((a, b) => b[1].at - a[1].at);
  $('adv').innerHTML = `<div class="adgrid">
    <div class="card"><h2>Игроки</h2><input id="adq" placeholder="Ник, ID, ссылка на Steam или StatLocker" value="${esc(adQ)}" autocomplete="off">
      <div class="adl">${adList()}</div></div>
    <div class="adside"><div class="ptabs adtabs"><button class="ptab" data-a="adtab" data-t="mod">Модерация</button><button class="ptab" data-a="adtab" data-t="site">Сайт</button><button class="ptab" data-a="adtab" data-t="log">Журнал</button></div>
      <div class="card"><h2>Заблокированы · ${bans.length}</h2>${bans.length ? bans.map(([k, b]) => `<div class="adrow isban"><span class="adn"><b>${esc(b.nick || (b.acc ? 'игрок ' + b.acc : 'гость'))}</b> ${b.acc ? `<a href="/p/${b.acc}" data-link class="sm">профиль</a>` : '<span class="mu sm">гость</span>'}<span class="mu sm"> · ${esc(new Date(b.at).toLocaleDateString('ru-RU'))} · ${b.until ? 'до ' + esc(dt(b.until)) : 'навсегда'}</span>${b.reason ? `<span class="mu sm banr">Причина: ${esc(b.reason)}</span>` : ''}</span><span class="adb"><button class="small" data-a="adban" data-acc="${b.acc || ''}" data-uid="${esc(b.uid || '')}" data-on="0">Разбанить</button></span></div>`).join('') : '<p class="mu">Никто не заблокирован.</p>'}</div>
      <div class="card"><h2>Кастомка</h2>${NEXT ? `<p><b>${NEXT.startAt ? esc(mskTxt(NEXT.startAt)) : 'Запись открыта'}</b> · ${NEXT.n} из ${NEXT.size}</p>` : ''}
        <div class="btns">${NEXT ? `<a class="btn pri" href="/r/${esc(NEXT.code)}" data-link>Перейти к записи</a>` : ''}<button class="${NEXT ? 'ghost' : 'pri'}" data-a="regopen">${NEXT ? 'Открыть ещё одну' : 'Открыть запись'}</button></div></div>
      <details class="card annd"${an ? ' open' : ''}><summary>Сообщение о техработах</summary>${an ? `<div class="note"><span><b>Сейчас висит:</b> ${esc(an.text)}${an.until ? ` <span class="mu sm">· до ${esc(dt(an.until))}</span>` : ''}</span></div>` : ''}
        <input id="annt" maxlength="200" placeholder="Например: сайт обновляется, вернёмся через 10 минут" value="${esc(an ? an.text : '')}">
        <div class="two"><input id="annu" placeholder="Ссылка (необязательно)" value="${esc(an && an.url ? an.url : '')}"><select id="annd" aria-label="Сколько висит"><option value="1">1 день</option><option value="3">3 дня</option><option value="7">неделю</option><option value="0" selected>пока не уберу</option></select></div>
        <div class="btns"><button class="small pri" data-a="annpub">${an ? 'Обновить' : 'Опубликовать'}</button>${an ? '<button class="small ghost" data-a="annoff">Убрать</button>' : ''}</div></details>
      ${me.admin ? `<div class="card"><h2>Копия комнат</h2><p class="mu sm">${bk && bk.rooms ? `В этом браузере сохранено комнат: <b>${bk.rooms.length}</b>, обновлено в ${esc(clock(bk.at))}.` : 'Копии пока нет.'}</p>
        <div class="btns"><button class="small ghost" data-a="roomsback" ${bk && bk.rooms && bk.rooms.length ? '' : 'disabled'}>Вернуть комнаты из копии</button></div></div>` : ''}
      ${me.admin ? `<div class="card"><h2>Комнаты</h2><p class="mu sm">Закроет все записи, драфты и лобби. Отменить нельзя.</p>
        <div class="btns"><button class="small danger" data-a="closeall">${adCloseArm > Date.now() ? 'Точно закрыть все?' : 'Закрыть все открытые комнаты'}</button></div></div>` : ''}
      <div class="card"><h2>Админы · ${Object.keys(st.mods || {}).length}</h2>${Object.keys(st.mods || {}).length ? Object.entries(st.mods).sort((a, b) => b[1].at - a[1].at).map(([a, x]) => `<div class="adrow"><span class="adn"><b>${esc(x.nick || 'игрок ' + a)}</b> <a href="/p/${a}" data-link class="sm">профиль</a></span><span class="adb">${me.admin ? `<button class="small ghost" data-a="admod" data-acc="${a}" data-on="0">Снять</button>` : ''}</span></div>`).join('') : '<p class="mu">Кроме вас, админов нет.</p>'}</div>
      <div class="card"><h2>Стримеры · ${strs.length}</h2>${strs.length ? strs.map(([a, x]) => `<div class="adrow"><span class="adn"><b>${esc(x.nick || 'игрок ' + a)}</b> ${strB(Number(a))} ${safeUrl(x.url) ? `<a class="sm" href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 40))}</a>` : '<span class="mu sm">без ссылки</span>'}</span><span class="adb"><button class="small ghost" data-a="adstroff" data-acc="${a}">Снять</button></span></div>`).join('') : '<p class="mu">Стримеров пока нет.</p>'}</div>
      ${(() => { const W = 30 * 864e5, ns = Object.entries(st.noshow || {}).map(([a, x]) => ({ acc: Number(a), nick: x.nick, t: (x.t || []).filter(v => Date.now() - v < W) })).filter(x => x.t.length).sort((a, b) => b.t.length - a.t.length || b.t[b.t.length - 1] - a.t[a.t.length - 1]);
        return `<div class="card"><h2>Неявки · ${ns.length}</h2>${ns.length ? ns.map(x => { const blk = x.t.length >= 3 && Date.now() - x.t[x.t.length - 1] < 7 * 864e5; return `<div class="adrow${blk ? ' isban' : ''}"><span class="adn"><b>${esc(x.nick || 'игрок ' + x.acc)}</b> <a href="/p/${x.acc}" data-link class="sm">профиль</a><span class="mu sm"> · за месяц: ${x.t.length} · последняя ${esc(dt(x.t[x.t.length - 1]))}${blk ? ` · запись закрыта до ${esc(dt(x.t[x.t.length - 1] + 7 * 864e5))}` : ''}</span></span><span class="adb"><button class="small ghost" data-a="nsreset" data-acc="${x.acc}" data-nick="${esc(x.nick || '')}">Сбросить</button></span></div>`; }).join('') : '<p class="mu">Все приходят.</p>'}
        <span class="mu sm">3 неявки за 30 дней закрывают запись на 7 дней.</span></div>`; })()}
      <div class="card"><h2>Хосты · ${Object.keys(st.hosts || {}).length}</h2>${Object.entries(st.hosts || {}).sort((a, b) => b[1].at - a[1].at).map(([a, x]) => `<div class="adrow"><span class="adn"><b>${esc(x.nick || 'игрок ' + a)}</b> <a href="/p/${a}" data-link class="sm">профиль</a></span><span class="adb"><button class="small ghost" data-a="adhost" data-acc="${a}" data-on="0">Снять</button></span></div>`).join('')}
        <p class="mu">Запись открывают хосты и админы. Сделать хостом: кнопка «Хост» у игрока в списке.</p></div>
      ${me.admin && FLAGS.tg ? '<div class="card"><h2>Telegram</h2><p class="mu" id="tgst" role="status">Бот подключён.</p><div class="btns"><button class="small" data-a="tgcheck">Проверить связь</button></div></div>' : ''}
      <div class="card"><h2>Выключенные герои · ${(st.heroOff || []).length}</h2>${(st.heroOff || []).length ? st.heroOff.map(id => `<div class="adrow"><span class="adn"><b>${esc((HM[id] || {}).name || id)}</b></span><span class="adb"><button class="small ghost" data-a="adheroon" data-id="${esc(id)}">Включить</button></span></div>`).join('') : '<p class="mu">Все герои доступны.</p>'}
        <div class="two"><select id="adheroq" aria-label="Герой"><option value="">Выберите героя…</option>${H.filter(h => !(st.heroOff || []).includes(h.id)).map(h => `<option value="${esc(h.id)}">${esc(h.name)}</option>`).join('')}</select><button class="small danger" data-a="adhero">Выключить на всём сайте</button></div></div>
      <div class="card"><h2>Журнал</h2>${log.length ? `<div class="adlog">${log.map(x => `<div><span class="mu sm">${esc(dt(x.at))}</span> <b>${esc(x.by)}</b> ${esc(x.a)}${x.t ? ': ' + esc(x.t) : ''}</div>`).join('')}</div>` : '<p class="mu">Пока пусто.</p>'}</div>
      <div class="note"><span>Копия банов, ников и стримеров хранится в этом браузере. После перезапуска сервера откройте сайт отсюда, и всё вернётся.</span></div>
    </div></div>`;
  adTabsApply();
}
async function adminAct(path, body) {
  const j = await api(path, body);
  if (j.error) { toast(j.error); return null; }
  keepAdmin(j.state);
  if (view === 'admin' && AD) paintAdmin();
  if (view === 'stats' && PV && PV.admin) { const acc = PV.acc; PV.admin = { banned: !!j.state.bans['a:' + acc], streamer: j.state.streamers[acc] || null }; PV.streamer = j.state.streamers[acc] ? { url: j.state.streamers[acc].url } : null; paintProfile(); }
  return j;
}

/* очные встречи соперников в комнате */
let rivKey = '', rivData = null;
function rivalHTML() {
  if (!room || !pdOn()) return '';
  const accs = t => [...new Set([room.cap && room.cap[t] && room.cap[t].acc, ...teamUids(t).map(u => { const p = pcard(u); return p && p.acc; })].filter(Boolean))];
  const A = accs('A'), B = accs('B');
  if (!A.length || !B.length) return '';
  const key = A.join(',') + '|' + B.join(',');
  if (key !== rivKey) { rivKey = key; rivData = null; api('/api/stats/h2h?a=' + A.join(',') + '&b=' + B.join(',')).then(j => { if (rivKey === key) { rivData = j && !j.error ? j : { pairs: [] }; if (view === 'room') render(); } }); }
  if (!rivData || !rivData.pairs || !rivData.pairs.length) return '';
  const N = rivData.names || {};
  return `<div class="card rivals"><h2>Снова друг против друга</h2>${rivData.pairs.map(r => `<div class="rvrow">${plink(N, r.a)}<span class="mu">против</span>${plink(N, r.b)}<span>${r.g} игр · победы ${r.aw}:${r.bw}</span><span>убийства ${r.ak}:${r.bk}${r.last ? ` · в прошлый раз ${r.last.ak}:${r.last.bk}` : ''}</span></div>`).join('')}</div>`;
}

/* ---------- навигация ---------- */
function go(path) { if (location.pathname !== path) history.pushState(null, '', path); route(); }
function route() {
  const m = /^\/r\/([A-Za-z0-9]{4,6})\/?$/.exec(location.pathname);
  if (es) { es.close(); es = null; }
  regClose(); fileClose(); giftClose(); clearInterval(listT); delete document.body.dataset.st; room = null; sel = null; delArm = 0; pending = false; lastStepSeen = -1; lastPSeen = -1;
  const mm = /^\/m\/(\d{6,12})\/?$/.exec(location.pathname), pp = /^\/p\/(\d{1,10})\/?$/.exec(location.pathname), hh = /^\/h\/(\d{1,4})\/?$/.exec(location.pathname), sz = /^\/season\/?$/.test(location.pathname), yy = /^\/year(?:\/(\d{1,10}))?\/?$/.exec(location.pathname);
  if (m) { view = 'room'; code = m[1].toUpperCase(); shell(); connect(); }
  else if (/^\/stats\/?$/.test(location.pathname)) { view = 'stats'; code = null; statsView(); }
  else if (mm) { view = 'stats'; code = null; matchView(mm[1]); }
  else if (pp) { view = 'stats'; code = null; playerView(pp[1]); }
  else if (hh) { view = 'stats'; code = null; heroView(hh[1]); }
  else if (sz) { view = 'year'; code = null; seasonView(); }
  else if (yy) { view = 'year'; code = null; yearView(yy[1]); }
  else if (/^\/stream\/?$/.test(location.pathname)) { view = 'stream'; code = null; streamView(); }
  else if (/^\/admin\/?$/.test(location.pathname)) { view = 'admin'; code = null; adminView(); }
  else { view = 'home'; code = null; homeView(); loadList(); listT = setInterval(loadList, 8000); }
  renderHeader(); paintReg();
  window.scrollTo(0, 0);
}

/* ---------- главная ---------- */
const chips = (seq, done, cur) => seq.map((x, i) => {
  const a = done && done[i]; const h = a && a.h ? HM[a.h] : null;
  const lab = a ? (h ? h.i : '–') : (x[0] === 'b' ? 'Б' : 'П');
  return `<span class="ch ${x[0]} ${x[1]}${a ? ' d' : ''}${i === cur ? ' c' : ''}" title="${x[0] === 'b' ? 'Бан' : 'Пик'} ${x[1]}">${esc(lab)}</span>`;
}).join('');
function seqInfo(s) { const n = k => s.filter(x => x === k).length; return `Баны: ${n('bA')} + ${n('bB')} · пики: ${n('pA')} + ${n('pB')} · всего ходов: ${s.length}`; }
// Заголовок никогда не заходит под панель комнат: если шрифт шире расчётного, уменьшаем его до ширины колонки
function fitTitle() {
  const h = document.querySelector('.nhero h1'), bt = h && h.closest('.bt');
  if (!h || !bt) return;
  h.style.fontSize = '';
  const r = document.createRange(); r.selectNodeContents(h);
  const w = r.getBoundingClientRect().width, av = bt.clientWidth - 8;
  if (w > av && av > 0) h.style.fontSize = Math.floor(parseFloat(getComputedStyle(h).fontSize) * av / w) + 'px';
}
let fitT = null;
window.addEventListener('resize', () => { clearTimeout(fitT); fitT = setTimeout(fitTitle, 80); });
/* день и время по Москве, без системного поля даты */
const CAL = '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM4 10h16M8 3v4M16 3v4"/></svg>';
const SAT_STEP = 30 * 60e3, SAT_DAYS = 28;
const satDay0 = () => { const n = Date.now() + hoff + MSK; return n - n % 864e5 - MSK; };
function satSlots(day) { const now = Date.now() + hoff, r = []; for (let t = day; t < day + 864e5; t += SAT_STEP) if (t > now + 60e3) r.push(t); return r; }
function satDays() {
  const d0 = satDay0(), f = t => new Date(t + MSK).toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const D = []; for (let i = 0; i < SAT_DAYS; i++) { const d = d0 + i * 864e5; if (satSlots(d).length) D.push([d, i]); }
  const def = (D.find(([d]) => new Date(d + MSK).getUTCDay() === GAME_DAY && satSlots(d).includes(d + GAME_HOUR * 3600e3)) || D[0])[0];
  return D.map(([d, i]) => `<option value="${d}"${d === def ? ' selected' : ''}>${i === 0 ? 'Сегодня, ' + f(d) : i === 1 ? 'Завтра, ' + f(d) : f(d)}</option>`).join('');
}
function satPaint() {
  const d = Number($('satd').value), S = satSlots(d), was = $('satt').value && new Date(Number($('satt').value) + MSK).toISOString().slice(11, 16);
  const hm = t => new Date(t + MSK).toISOString().slice(11, 16), def = S.find(t => hm(t) === (was || GAME_HOUR + ':00')) || S.find(t => t === d + GAME_HOUR * 3600e3) || S[0];
  $('satt').innerHTML = S.map(t => `<option value="${t}"${t === def ? ' selected' : ''}>${hm(t)}</option>`).join('');
  satCard();
}
function satCard() { const t = Number($('satt').value), y = yours(t); $('regcard').src = '/api/card?at=' + t; $('regcard').alt = 'Карточка кастомки: ' + mskTxt(t); $('regyou').textContent = y ? y.slice(2, -1) : ''; }
/* запись: дата, время и карточка, которая уйдёт в Telegram и в превью ссылки */
function regOpen() {
  let D = $('regdlg');
  if (!D) { D = document.createElement('dialog'); D.id = 'regdlg'; D.className = 'dlg'; D.setAttribute('aria-labelledby', 'regdt'); document.body.append(D); D.addEventListener('click', e => { if (e.target === D) D.close(); }); }
  D.innerHTML = `<div class="dlgin"><h2 id="regdt">Запись на кастомку</h2>
    <div class="satq">${CAL}<select id="satd" aria-label="День начала">${satDays()}</select><select id="satt" aria-label="Время начала по Москве"></select><span class="satz">МСК</span></div>
    <p class="mu regyou" id="regyou"></p>
    <input id="regtext" maxlength="120" autocomplete="off" aria-label="Текст объявления" placeholder="Текст объявления (можно пустым)">
    ${fileIn(null)}
    <img class="regcard" id="regcard" width="1280" height="720" alt="">
    ${FLAGS.tg ? '<label class="chk"><input type="checkbox" id="regtg" checked> Отправить карточку в Telegram</label>' : ''}
    <p class="bad" id="regerr" role="alert" hidden></p>
    <div class="btns"><button class="pri" data-a="regcreate">Открыть запись</button><button class="ghost" data-a="regclose">Отмена</button></div></div>`;
  satPaint(); D.showModal();
}
/* файл для игры: ссылка и место, куда его положить. Второе поле появляется, когда есть ссылка */
const fileIn = f => `<input id="furl" maxlength="400" autocomplete="off" inputmode="url" aria-label="Ссылка на файл для игры" placeholder="Ссылка на файл для игры (если нужен)" value="${esc(f ? f.url : '')}">
    <input id="fhow" maxlength="160" autocomplete="off" aria-label="Куда положить файл" placeholder="Куда его положить" value="${esc(f ? f.how : '')}"${f ? '' : ' hidden'}>${f ? '' : '<div class="chips"><button type="button" class="chip" data-a="ultrafill">Нужен Ultra Ability</button></div>'}`;
const fileVal = () => ({ url: $('furl').value.trim(), how: $('fhow').value.trim() });
const fileHost = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
const fileOk = p => (room.file && p.file ? ' <span class="pnote" title="Файл для игры установлен">файл ✓</span>' : '');
function fileDlg(kind, html) {
  let D = $('filedlg');
  if (!D) { D = document.createElement('dialog'); D.id = 'filedlg'; D.className = 'dlg'; D.setAttribute('aria-labelledby', 'filedt'); document.body.append(D); D.addEventListener('click', e => { if (e.target === D) D.close(); }); }
  D.dataset.kind = kind; D.innerHTML = `<div class="dlgin"><h2 id="filedt">Файл для игры</h2>${html}</div>`;
  if (!D.open) D.showModal();
}
const fileClose = () => { const D = $('filedlg'); if (D && D.open) D.close(); };
const fileEdit = () => fileDlg('edit', `${fileIn(room.file)}<p class="bad" id="fileerr" role="alert" hidden></p>
    <div class="btns"><button class="pri" data-a="filesave">Сохранить</button>${room.file ? '<button class="ghost" data-a="filedel">Убрать файл</button>' : ''}<button class="ghost" data-a="fileclose">Отмена</button></div>`);
const fileGet = () => `<a class="btn pri" href="${esc(room.file.url)}" target="_blank" rel="noopener noreferrer">Скачать с ${esc(fileHost(room.file.url))}</a>`;
// окно напоминает один раз при записи и ещё раз, когда лобби создано и игрок подтвердил готовность
let fileSeen = {};
function fileAsk() {
  const D = $('filedlg'), p = myP(), f = room.file, S = room.status;
  if (D && D.open && D.dataset.kind === 'ask' && (!f || !p || p.file)) D.close();
  if (!f || !p || p.file || !safeUrl(f.url) || !['reg', 'gather', 'pdraft', 'wait'].includes(S) || (S !== 'reg' && !p.ready)) return;
  const k = code + (S === 'reg' ? ':1:' : ':2:') + f.url;
  if (fileSeen[k] || document.querySelector('dialog[open],.takstop,.coin-x')) return;
  fileSeen[k] = 1; try { if (sessionStorage.getItem('dlk_f:' + k)) return; sessionStorage.setItem('dlk_f:' + k, '1'); } catch (e) { /* без памяти вкладки */ }
  fileDlg('ask', `${f.how ? `<p>${esc(f.how)}</p>` : ''}<div class="btns">${fileGet()}<button data-a="filegot">Я установил</button><button class="ghost" data-a="fileclose">Позже</button></div>`);
}
/* полоса файла в комнате: видна на всех этапах, пока игра не кончилась */
function fileHTML() {
  const f = room.file; if (!f || !safeUrl(f.url) || room.status === 'done') return '';
  const p = myP(), can = canHostReg() && (isHost() || me.mod), main = poolL().filter(x => !x.bench && !String(x.uid).startsWith('bot:')), no = main.filter(x => !x.file);
  const sum = can && main.length ? `<span class="mu">${no.length ? `Установили ${main.length - no.length} из ${main.length}${room.status !== 'reg' && no.length < 7 ? ', ждём: ' + no.map(x => esc(x.nick)).join(', ') : ''}` : 'Установили все'}</span>` : '';
  return `<div class="note filebar"><div class="fbt"><b>Файл для игры</b>${f.how ? `<span>${esc(f.how)}</span>` : ''}${sum}</div><div class="btns">${p && p.file ? '<span class="regok">Установлен ✓</span>' : ''}<a class="btn small" href="${esc(f.url)}" target="_blank" rel="noopener noreferrer">Скачать с ${esc(fileHost(f.url))}</a>${p && !p.file ? '<button class="pri small" data-a="filegot">Я установил</button>' : ''}${can ? '<button class="ghost small" data-a="fileedit">Изменить</button>' : ''}</div></div>`;
}
const regClose = () => { const D = $('regdlg'); if (D && D.open) D.close(); };
async function createRoom(b, o) {
  const val = (id, d) => ($(id) ? $(id).value : d), on = (id, d) => ($(id) ? $(id).checked : d), er = $('regerr'), say = m => { if (o.reg && er) { er.textContent = m; er.hidden = false; } else toast(m); };
  if (!hSeq.some(x => x[0] === 'p')) { say('В порядке ходов нужен хотя бы один пик'); return; }
  b.disabled = true;
  const j = await api('/api/rooms', { names: { A: val('nA', 'Amber Hand'), B: val('nB', 'Sapphire Flame') }, seq: hSeq, timer: Number(val('tmr', 30)), playerDraft: o.reg || on('pdon', true), imm: on('imm', false) && (o.reg || on('pdon', true)), order: val('pord', 'alt'), reserve: Number(val('rsv', 180)) || 0, ...o });
  b.disabled = false;
  if (j.error) { say(j.error); return; }
  regClose(); go('/r/' + j.code); if (o.reg) { loadFlags(); toast(!j.tg ? 'Запись открыта. Скопируйте приглашение и отправьте его в Telegram' : j.tg === 'ok' ? 'Запись открыта, карточка отправлена в Telegram' : 'Запись открыта, но карточка в Telegram не ушла: ' + j.tg); }
}
/* плашка Ultra Ability на главной. Файл раздаём с разрешения автора мода (FoxersF), рядом ссылка на его страницу */
const ULTRA = { file: '/files/pak07_dir.rar', url: 'https://gamebanana.com/mods/658505', how: 'Распаковать и положить pak07_dir.vpk в Deadlock/game/citadel/addons' };
const ultraHTML = () => `<section class="panel ultra" aria-labelledby="ultrat"><svg viewBox="0 0 48 48" aria-hidden="true"><path class="r" d="M24 2.5 45.5 24 24 45.5 2.5 24z"/><path class="r2" d="M24 8 40 24 24 40 8 24z"/><path class="b" d="M26.5 11.5 15.5 26h7l-1.5 10.5L32.5 22h-7z"/></svg>
    <h2 class="ut" id="ultrat">Ultra Ability</h2>
    <div class="btns"><a class="btn pri" href="${ULTRA.file}" download>Скачать · 61 МБ</a><a class="btn ghost" href="${ULTRA.url}" target="_blank" rel="noopener">GameBanana</a></div>
    <details class="uhow"><summary>Как установить</summary><ol>
      <li>Скачайте архив и распакуйте его. Внутри один файл: <b>pak07_dir.vpk</b>.</li>
      <li>В Steam нажмите на Deadlock правой кнопкой: «Управление» → «Просмотреть локальные файлы». Откройте <b>game</b>, затем <b>citadel</b>.</li>
      <li>Положите файл в папку <b>addons</b>. Если её нет, создайте.</li>
      <li>Если ставите моды впервые: сделайте копию файла <b>gameinfo.gi</b> в папке citadel, откройте его Блокнотом, найдите <b>SearchPaths</b> и первой строкой внутри скобок вставьте <button class="chip" data-a="ultracopy" title="Скопировать">Game citadel/addons</button></li>
      <li>Перезапустите игру. Если после обновления Deadlock мод пропал, повторите шаг 4.</li></ol></details></section>`;
function homeView() {
  $('app').innerHTML = `<section class="nhero">
   <img class="pocket" src="/art/pocket-960.webp" width="960" height="1200" alt="Pocket в клубе на перекрёстках Нью-Йорка" fetchpriority="high" decoding="async">
   <div class="ntitle">
    <div class="bt"><svg class="dial" id="nydial" viewBox="0 0 400 400" aria-hidden="true"></svg>
    <h1>QissMe<small>CUSTOMS</small></h1>
    <div class="nycd" id="nycd"></div></div>
    <div class="cta"><button class="pri big" data-a="regopen" id="createb" hidden>${PLUS}<span>Открыть запись</span></button><a class="btn pri big" id="joinreg" data-link hidden></a><button class="big" data-a="create" id="quickb">Быстрый драфт</button>
     <form id="joinf" class="qjoin"><input id="jcode" maxlength="6" placeholder="Код комнаты" autocomplete="off" autocapitalize="characters" aria-label="Код комнаты"><button class="sec">Войти</button></form></div>
   </div>
   <aside class="panel glass rooms"><div class="sh"><h2>Открытые комнаты</h2><span class="cnt" id="rcnt" hidden></span></div><div class="rlist" id="rlist"><span class="mu sm">Загрузка…</span></div></aside>
  </section>
  ${seasPanel()}
  ${nyPanel()}
  ${ultraHTML()}
  <section class="panel setpanel">
    <details class="setts"><summary>Настройки драфта</summary>
    <div class="tplrow"><select id="tpl" aria-label="Шаблоны настроек">${tplOpts()}</select><input id="tpln" maxlength="30" placeholder="Название шаблона"><button class="small" data-a="tplsave">Сохранить шаблон</button><button class="small ghost" data-a="tpldel">Удалить</button></div>
    <div class="two"><label>Команда 1 (Amber)<input id="nA" maxlength="40" value="Amber Hand"></label><label>Команда 2 (Sapphire)<input id="nB" maxlength="40" value="Sapphire Flame"></label></div>
    <label>Формат<select id="fmt">${Object.entries(PRE).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join('')}<option value="custom">Свой порядок</option></select></label>
    <div class="seqbox"><div class="track" id="seqv"></div>
     <div class="seqed"><button class="small" data-a="sq" data-v="bA">+ Бан A</button><button class="small" data-a="sq" data-v="bB">+ Бан B</button><button class="small" data-a="sq" data-v="pA">+ Пик A</button><button class="small" data-a="sq" data-v="pB">+ Пик B</button><button class="small ghost" data-a="sqdel">Убрать последний</button><button class="small ghost" data-a="sqclr">Очистить</button></div>
     <span class="mu sm" id="seqi"></span></div>
    <label class="chk"><input type="checkbox" id="pdon" checked> Сначала капитаны выбирают игроков из лобби</label>
    <input type="checkbox" id="preg" checked hidden>
    <label class="chk"><input type="checkbox" id="imm"> Immortal Draft: капитанами станут два игрока с самым высоким рангом</label>
    <label>Порядок выбора игроков<select id="pord"><option value="alt" selected>По очереди: 1-1-1-1</option><option value="snake">Змейка: 1-2-2-2-2-1</option></select></label>
    <label>Время на ход<select id="tmr"><option value="0">Без таймера</option><option value="20">20 секунд</option><option value="30" selected>30 секунд</option><option value="45">45 секунд</option><option value="60">60 секунд</option><option value="90">90 секунд</option></select></label>
    <label>Запас времени на весь драфт (у каждой команды свой)<select id="rsv"><option value="0">Без запаса</option><option value="60">1 минута</option><option value="120">2 минуты</option><option value="180" selected>3 минуты</option><option value="300">5 минут</option></select></label>
    </details>
    <details class="how"><summary>Как это работает</summary><div class="steps">
   <div class="step"><b>1</b><span><strong>Создай комнату</strong>Скинь ссылку, игроки заходят и жмут «Готов».</span></div>
   <div class="step"><b>2</b><span><strong>Капитаны набирают</strong>По очереди берут игроков, видно ранг и статистику.</span></div>
   <div class="step"><b>3</b><span><strong>Драфт героев</strong>Баны и пики по очереди, с таймером на ход.</span></div>
   <div class="step"><b>4</b><span><strong>Лобби 6 × 6</strong>Составы, код лобби и статистика матча с MVP.</span></div>
  </div><p>Хост создаёт комнату и отправляет ссылку. Все игроки заходят и записываются. Когда список собран, хост создаёт лобби, и у каждого есть 2 минуты, чтобы подтвердить готовность: кто не успел или ушёл с сайта больше чем на 2 минуты, уступает место первому из запасных. Запасные — все, кто записался после первых 12: они ждут списком и заходят по порядку сами. Капитаны занимают места за Amber и Sapphire и по очереди набирают готовых игроков из общей таблицы, где видны ранг и статистика каждого. Потом идёт драфт героев. Ходы идут по очереди с таймером, сервер следит за очередью и сам доигрывает ход, если время вышло: бан пропускается, пик выбирается случайно. Если задан запас времени, у каждой команды он свой на весь драфт (и выбор игроков, и героев): когда время хода кончилось, сначала тратится запас, и только когда кончился и он, сайт ходит сам. После последнего пика открывается лобби: игроки занимают своих героев кнопкой «Это я», видят ранг и статистику друг друга, хост вставляет код приватного лобби из игры, и состав копируется в Discord.</p></details>
  </section>`;
  $('fmt').value = hPre; seqPaint(); hostGate(); nyScene(); sceneFit(); dialPaint(true);
  fitTitle(); try { document.fonts.ready.then(fitTitle); } catch (e) { /* без шрифтов */ }
}
function seqPaint() { if (!$('seqv')) return; $('seqv').innerHTML = hSeq.length ? chips(hSeq) : '<span class="mu sm">Добавьте ходы кнопками ниже</span>'; $('seqi').textContent = seqInfo(hSeq); }
async function loadList() {
  const j = await api('/api/rooms');
  const el = $('rlist'); if (!el || view !== 'home') return;
  if (j.error) { el.innerHTML = `<span class="mu sm">${esc(j.error)}</span>`; return; }
  const rs = Array.isArray(j.rooms) ? j.rooms : [];
  el.innerHTML = rs.length ? rs.map(r => `<a class="btn rrow" href="/r/${esc(r.code)}" data-link><b>#${esc(r.code)}</b><span>${esc(r.names && r.names.A)} vs ${esc(r.names && r.names.B)}<br><span class="mu sm">хост ${esc(r.hostNick)}${r.viewers ? ' · в комнате ' + Number(r.viewers) : ''}${r.imm ? ' · Immortal Draft' : ''}${r.startAt ? ' · ' + esc(mskTxt(r.startAt)) : ''}${r.status === 'reg' && r.n ? ' · записано ' + Number(r.n) : ''}</span></span><span class="st">${esc(ST[r.status] || '')} · ${esc(ago(r.createdAt))}</span></a>`).join('')
    : '<p class="mu">Комнат пока нет</p>';
  setNext(j); hostGate();
  const n = rs.length, c = $('rcnt');
  if (c) { c.hidden = !n; c.textContent = n; }
}

/* ---------- комната ---------- */
const eseq = () => { const s = (room && Array.isArray(room.seq) ? room.seq : []).filter(x => /^[bp][AB]$/.test(x)); return room && room.flip ? s.map(x => x[0] + (x[1] === 'A' ? 'B' : 'A')) : s; };
const acts = () => (room && Array.isArray(room.acts) ? room.acts : []).map(a => ({ s: a.s === 'p' ? 'p' : 'b', t: a.t === 'B' ? 'B' : 'A', h: HM[a.h] ? a.h : null }));
const curStep = () => eseq()[acts().length];
const taken = () => new Map(acts().filter(a => a.h).map(a => [a.h, a]));
const tname = t => String((room && room.names && room.names[t]) || (t === 'A' ? 'Amber Hand' : 'Sapphire Flame'));
const capOf = t => { const c = room && room.cap && room.cap[t]; return c && c.uid ? c : null; };
const isHost = () => !!room && (room.host === me.uid || !!me.admin);
const botCap = cp => !!(cp && String(cp.uid || '').startsWith('bot:'));
const isCap = t => { const c = capOf(t); return !!c && c.uid === me.uid; };
const lob = () => (room && room.lobby) || { slots: {}, ready: {} };
function canAct() { if (!room || room.status !== 'draft' || room.paused) return false; const c = curStep(); if (!c) return false; const cp = capOf(c[1]); return cp && !botCap(cp) ? cp.uid === me.uid : isHost(); }
const pdOn = () => !!(room && room.pd && room.pd.on);
const poolL = () => (room && Array.isArray(room.pool) ? room.pool : []);
const preReg = () => !!(room && room.status === 'reg');
const rcLeft = () => (room && room.status === 'gather' && room.rc && !room.rc.done ? Math.max(0, Number(room.rc.until) - (Date.now() + offset)) : 0);
const mmss = ms => { const t = Math.ceil(ms / 1000); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
const clock = t => new Date(t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
const mskTxt = t => new Date(t).toLocaleString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Moscow' }) + ' МСК';
function yours(t) { const x = new Date(t); if (x.getTimezoneOffset() === -180) return ''; const same = x.toLocaleDateString('ru-RU') === x.toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' }); return ` (у вас ${same ? '' : x.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }) + ' в '}${clock(t)})`; }
function inTxt(t) { const m = Math.round((t - Date.now() - offset) / 60000); if (m <= 0) return ''; const d = Math.floor(m / 1440), hh = Math.floor(m % 1440 / 60), mm = m % 60; return 'через ' + (d ? `${d} ${plural(d, 'день', 'дня', 'дней')}${hh ? ' ' + hh + ' ч' : ''}` : hh ? `${hh} ч${mm ? ' ' + mm + ' мин' : ''}` : `${mm} мин`); }
const whenTxt = t => mskTxt(t) + yours(t) + (inTxt(t) ? ', ' + inTxt(t) : '');
const ppicks = () => (room && room.pd && Array.isArray(room.pd.picks) ? room.pd.picks : []);
function pseq() {
  if (!room || !room.pd) return [];
  const f = eseq()[0], F = f && f[1] === 'A' ? 'B' : 'A', O = F === 'A' ? 'B' : 'A', out = [];
  for (let i = 0; i < 2 * ((room.pd.size || 6) - 1); i++) out.push(room.pd.order === 'alt' ? (i % 2 ? O : F) : (i % 4 === 0 || i % 4 === 3 ? F : O));
  return out;
}
const teamUids = t => [capOf(t) && capOf(t).uid, ...ppicks().filter(p => p.t === t).map(p => p.uid)].filter(Boolean);
const teamOf = uid => ['A', 'B'].find(t => teamUids(t).includes(uid)) || null;
const pcur = () => (room && room.status === 'pdraft' ? pseq()[ppicks().length] : null);
function canPick() { if (room && room.paused) return false; const t = pcur(); if (!t) return false; const cp = capOf(t); return cp && !botCap(cp) ? cp.uid === me.uid : isHost(); }
const myTeamT = () => (isCap('A') ? 'A' : isCap('B') ? 'B' : teamOf(me.uid));
const pcard = uid => poolL().find(p => p.uid === uid) || ['A', 'B'].map(capOf).find(c => c && c.uid === uid) || null;
const myP = () => poolL().find(p => p.uid === me.uid) || null;
const pdPhase = () => room && (room.status === 'reg' || room.status === 'gather' || room.status === 'pdraft');
const act = async b => { const j = await api('/api/rooms/' + code + '/act', b); if (j.error) toast(j.error); return j; };

function shell() {
  loadMeta();
  $('app').innerHTML = `<div class="top"><a href="/" class="btn ghost small" data-link>← Комнаты</a>
   <div class="code"><b>#${esc(code)}</b><button class="small" data-a="copylink">Скопировать приглашение</button></div><span class="pill" id="rstat"></span><span class="pill imm" id="rimm" hidden>Immortal Draft</span><button class="small ghost" data-a="mute" id="mutebtn" title="Звук, когда наступает ваш ход">${muted ? 'Звук выкл' : 'Звук вкл'}</button><button class="small ghost" data-a="copystream" id="strmb" title="Ссылка для OBS: пики, баны и таймер поверх игры" hidden>Экран для стрима</button><div class="viewers" id="viewers"></div></div>
  <div class="note" id="note">Подключаемся к комнате…</div>
  <div id="stepsC" hidden></div>
  <div id="fileC" hidden></div>
  <div class="tbar" id="tbar" hidden></div>
  <div id="pairsC" hidden></div>
  <div id="rmsgV" hidden></div>
  <details class="hostp" id="hostP" hidden><summary>Управление комнатой</summary>
  <div id="adregC" hidden></div>
  <div id="rmsgC" hidden></div></details>
  <div id="regC" hidden></div>
  <div class="board" id="board" hidden>
   <section class="team A" id="tA"></section>
   <section class="mid">
    <div id="draftC" class="mid">
     <div class="turn" id="turn"></div>
     <div class="track" id="track"></div>
     <div id="heroC" class="mid">
      <div id="sugg"></div>
      <div class="filters"><input id="q" type="search" placeholder="Поиск героя" aria-label="Поиск героя"><div class="chips" id="rch"></div></div>
      <div class="grid" id="grid"></div>
      <span class="mu sm" id="gridnote"></span>
     </div>
     <div id="pdC" class="mid" hidden></div>
     <div class="actbar" id="act"></div>
    </div>
    <div id="lobbyC" hidden></div>
   </section>
   <section class="team B" id="tB"></section>
  </div>`;
  const used = new Set(H.map(h => h.role));
  $('rch').innerHTML = [['all', 'Все'], ['pool', 'Пул команды'], ...Object.entries(ROLES).filter(([k]) => used.has(k)).map(([k, v]) => [k, v[0]])].map(([k, v]) => `<button class="chip${k === roleF ? ' on' : ''}" data-a="role" data-r="${k}">${v}</button>`).join('');
  $('q').value = q;
}
function connect() {
  let first = true;
  es = new EventSource('/api/rooms/' + code + '/events');
  es.addEventListener('state', e => {
    let d; try { d = JSON.parse(e.data); } catch (x) { return; }
    offset = (Number(d.serverNow) || Date.now()) - Date.now();
    room = d; note(''); first = false;
    benchAlert();
    render();
  });
  es.addEventListener('deleted', () => { toast('Хост удалил комнату'); go('/'); });
  es.onerror = async () => {
    if (first) {
      const j = await api('/api/rooms/' + code);
      if (j.error) { es && es.close(); es = null; note('Комната не найдена. Проверьте код или создайте новую.'); return; }
    }
    if (es) note('Связь прервалась, переподключаемся…');
  };
}
function note(m) { const n = $('note'); if (n) { n.textContent = m || ''; n.classList.toggle('warn', /прервалась|не найдена/.test(m || '')); } }

function seatHTML(t) {
  const cp = capOf(t), mine = isCap(t);
  if (cp) {
    if (cp.acc) loadStats(cp.acc);
    return `<div class="pl">${avatar(cp, 's')}<span>Капитан: ${pnick(cp)}${strB(cp.acc, true)}${mine ? ' (вы)' : ''}</span></div>${heroPool(cp.acc)}${(mine || isHost()) && room.status !== 'done' ? `<button class="small ghost" data-a="free" data-t="${t}">Освободить</button>` : ''}`;
  }
  if (room.imm && (room.status === 'gather' || room.status === 'reg')) return '<span class="mu">Капитана назначит сайт</span>';
  const p = myP(), spare = room.mainSize && (p ? p.reserve : poolL().length >= room.mainSize); // запасной капитаном быть не может
  return `<span class="mu">Место капитана свободно</span>${room.status !== 'done' && !spare ? `<button class="small" data-a="claim" data-t="${t}">Стать капитаном</button>` : ''}`;
}
function teamHTML(t) {
  const s = eseq(), A = acts(), cur = curStep(), on = (room.status === 'draft' && cur && cur[1] === t) || pcur() === t;
  const nb = s.filter(x => x === 'b' + t).length, np = s.filter(x => x === 'p' + t).length;
  const mb = A.filter(a => a.t === t && a.s === 'b'), mp = A.filter(a => a.t === t && a.s === 'p');
  $('t' + t).classList.toggle('on', !!on);
  const bans = Array.from({ length: nb }, (_, i) => { const a = mb[i]; if (a) return `<span class="bs f" title="${a.h ? esc(HM[a.h].name) : 'Бан пропущен'}">${a.h ? em(HM[a.h]) : '–'}</span>`; return `<span class="bs${on && cur[0] === 'b' && i === mb.length ? ' nx' : ''}">Б${i + 1}</span>`; }).join('');
  const picks = Array.from({ length: np }, (_, i) => { const a = mp[i]; if (a && a.h) { const h = HM[a.h]; return `<div class="ps f">${em(h)}<b>${esc(h.name)}</b></div>`; } return `<div class="ps${on && cur[0] === 'p' && i === mp.length ? ' nx' : ''}"><span class="e0"></span><span class="mu sm">Пик ${i + 1}</span></div>`; }).join('');
  let roster = '';
  if (pdOn()) {
    const mem = teamUids(t).map(pcard).filter(Boolean), size = (room.pd && room.pd.size) || 6, pc = pcur();
    roster = `<div class="picks"><div class="lbl">Состав ${mem.length}/${size}</div>${roleSum(t)}${Array.from({ length: size }, (_, i) => {
      const p = mem[i];
      if (p) { if (p.acc) loadStats(p.acc); return `<div class="ps f mem">${avatar(p, 's') || '<span class="av s"></span>'}<span class="mn">${pnick(p)}${strB(p.acc, true)}${i === 0 && capOf(t) ? ' <span class="mu sm">капитан</span>' : ''}${pairOf(t, p.uid) ? ' <span class="ptag" title="Пара игры">пара</span>' : ''}</span>${heroPool(p.acc)}</div>`; }
      return `<div class="ps mem${pc === t && i === mem.length ? ' nx' : ''}"><span class="av s"></span><span class="mu sm">Игрок ${i + 1}</span></div>`;
    }).join('')}</div>`;
  }
  return `<div><div class="tn">${esc(tname(t))}</div><div class="side">${SIDE[t]} · ${t === 'A' ? 'Amber' : 'Sapphire'}</div></div>
   <div class="seat">${seatHTML(t)}</div>
   ${pdPhase() ? '' : `<div class="picks"><div class="lbl">Пики</div>${picks}</div>
   ${nb ? `<div><div class="lbl">Баны</div><div class="bans">${bans}</div></div>` : ''}`}
   ${roster}`;
}
const XO = t => (t === 'A' ? '✕' : t === 'B' ? '◯' : '');
// Только для админа: тест без 12 живых людей
const botBtns = () => (me.admin && pdOn() ? `<button class="ghost small" data-a="bots" title="Тест: добить лобби ботами до 12 и занять пустые места капитанов. За ботов-капитанов ходит хост">+ Боты (тест)</button>${poolL().some(p => String(p.uid).startsWith('bot:')) ? '<button class="ghost small" data-a="unbots">Убрать ботов</button>' : ''}` : '');
function rcHTML() {
  if (!rcLeft()) return '';
  const pl = poolL().filter(p => !teamOf(p.uid) && !p.bench), ok = pl.filter(p => p.ready).length, mp = myP();
  return `<div class="rcbar"><span class="rct">Лобби открыто · подтвердили <b>${ok}</b> из ${pl.length}</span><span class="rcs" id="rcsec">${mmss(rcLeft())}</span>
    ${mp && !mp.ready && !teamOf(me.uid) ? '<button class="pri mfix" data-a="pready" data-v="1">Подтвердить готовность</button>' : mp ? '<span class="okc">Вы подтвердили</span>' : ''}
    <span class="mu sm">Кто не подтвердит, потеряет место.</span></div>`;
}
/* ---------- «Так Стоп»: повторное нажатие «Готов» у того, кто уже готов ---------- */
function closeTakStop() { const o = document.querySelector('.takstop'); if (o) o.remove(); }
function takStop() {
  closeTakStop();
  const n = document.createElement('div');
  n.className = 'takstop'; n.setAttribute('role', 'dialog'); n.setAttribute('aria-label', 'Так стоп');
  n.dataset.a = 'tsclose';
  n.innerHTML = '<div class="tslogo" data-a="tsclose"><span>Так</span><b>Стоп</b></div><p class="tssub">Ты уже готов. Ждём остальных.</p><button class="ghost small tsun" data-a="pready" data-v="0">Всё-таки снять готовность</button>';
  document.body.appendChild(n);
  try { navigator.vibrate && navigator.vibrate(120); } catch (e) { /* нет вибрации */ }
}
/* ---------- монетка: кто получает первый пик героя (как на исходном сайте-образце) ---------- */
let coinSeen = '', coinT = null;
function crest(t) {
  return t ? '<path d="M40 11 66 66H14Z" fill="none" stroke="currentColor" stroke-width="2.5"/><path d="M10 40Q40 13 70 40Q40 67 10 40Z" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="40" cy="40" r="13" fill="currentColor"/><circle cx="40" cy="40" r="6" fill="#394246"/><path d="M40 3v7M40 68v9M4 40h6M70 40h6" stroke="currentColor" stroke-width="2"/>'
    : '<path d="M8 22 24 33 40 10 56 33 72 22 64 58H16Z" fill="currentColor" stroke="currentColor" stroke-width="1.5"/><path d="M20 49 40 28 60 49 40 42Z" fill="#49412f"/><path d="M16 65H64M23 70H57" stroke="currentColor" stroke-width="3"/><circle cx="40" cy="10" r="4" fill="currentColor"/>';
}
function coinFace(t) {
  const id = t ? 'csil' : 'cgold', c = t ? ['#eef3ef', '#98b2bd', '#3b535e', '#d8e6e5'] : ['#fff0c1', '#c4a061', '#665034', '#e2c48a'];
  const ticks = Array.from({ length: 72 }, (_, i) => `<path d="M100 8v5" transform="rotate(${i * 5} 100 100)" stroke="${c[3]}" stroke-width="1.3"/>`).join('');
  return `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="${id}r" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${c[0]}"/><stop offset=".32" stop-color="${c[1]}"/><stop offset=".57" stop-color="${c[2]}"/><stop offset=".82" stop-color="${c[3]}"/><stop offset="1" stop-color="${c[2]}"/></linearGradient><radialGradient id="${id}f" cx=".35" cy=".25" r=".85"><stop stop-color="${c[1]}"/><stop offset="1" stop-color="${c[2]}"/></radialGradient></defs>
    <circle cx="100" cy="100" r="99" fill="url(#${id}r)" stroke="${c[2]}" stroke-width="2"/><circle cx="100" cy="100" r="92" fill="none" stroke="${c[2]}" stroke-width="2"/>${ticks}
    <circle cx="100" cy="100" r="83" fill="url(#${id}f)" stroke="${c[3]}" stroke-width="2"/><circle cx="100" cy="100" r="77" fill="none" stroke="${c[2]}" stroke-width="1"/><circle cx="100" cy="100" r="69" fill="none" stroke="${c[3]}" stroke-dasharray="1 5" opacity=".6"/>
    <g transform="translate(48 48) scale(1.3)" color="${c[2]}" opacity=".9">${crest(t)}</g><g transform="translate(46 45) scale(1.3)" color="${c[0]}">${crest(t)}</g>
    <path d="M40 43Q86 7 135 27" fill="none" stroke="${c[0]}" stroke-width="1.8" opacity=".85"/><path d="M58 167Q103 192 155 150" fill="none" stroke="${c[2]}" stroke-width="2.5"/></svg>`;
}
function coinAudioOn() { try { AC = AC || new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); } catch (e) { /* нет звука */ } }
function coinSound(off) {
  if (muted || !AC || AC.state !== 'running') return;
  const st = AC.currentTime;
  const note = (at, hz, du, vol, type) => { if (at < off) return; const o = AC.createOscillator(), g = AC.createGain(), t = st + at - off; o.type = type; o.frequency.value = hz; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + du); o.connect(g); g.connect(AC.destination); o.start(t); o.stop(t + du + 0.01); };
  for (let i = 0; i < 8; i++) note(0.08 + i * 0.18, 850 + i * 90, 0.12, 0.03, 'triangle');
  [480, 1090, 1820, 2760].forEach((hz, i) => note(2.94 + i * 0.025, hz, 0.35 + i * 0.08, 0.05 / (i + 1), 'sine'));
}
function closeCoin() { const o = document.querySelector('.coin-ov'); if (o) o.remove(); clearTimeout(coinT); }
function coinCheck() {
  const c = room && room.coin; if (!c || !c.at) return;
  const key = code + ':' + c.n; if (coinSeen === key) return;
  coinSeen = key;
  const el = (Date.now() + offset - c.at) / 1000;
  if (el > 12 || el < -5) return; // старый бросок: анимацию не показываем
  const e = Math.max(0, Math.min(3.2, el)), ti = c.team === 'B' ? 1 : 0;
  closeCoin();
  const n = document.createElement('div');
  n.className = 'coin-ov' + (e >= 3.2 ? ' static' : '');
  n.setAttribute('role', 'dialog'); n.setAttribute('aria-label', 'Монетка: первый пик героя');
  n.style.setProperty('--el', -e + 's'); n.style.setProperty('--spin-y', ti ? '3780deg' : '3600deg'); n.style.setProperty('--final-y', ti ? '180deg' : '0deg');
  const discs = Array.from({ length: 7 }, (_, i) => `<div class="coin-disc" style="--z:${(i - 3) * 2}px"></div>`).join('');
  n.innerHTML = `<div class="coin-cap">Драфт героев · первый пик</div>
    <div class="coin-cam"><div class="coin-shadow"></div><div class="coin-fly"><div class="coin-body">${discs}<div class="coin-face">${coinFace(0)}</div><div class="coin-face rev">${coinFace(1)}</div></div></div></div>
    <div class="coin-pair"><span class="${ti ? '' : 'on'}" style="--tc:var(--am)">${esc(tname('A'))}</span><span class="${ti ? 'on' : ''}" style="--tc:var(--sa)">${esc(tname('B'))}</span></div>
    <div class="coin-res"><strong style="color:${tc(c.team)}">${esc(tname(c.team))}</strong><span>получает первый пик героя</span></div>
    <button class="coin-x" data-a="coinclose" disabled>Закрыть</button>`;
  document.body.appendChild(n);
  coinSound(e);
  coinT = setTimeout(() => { const b = n.querySelector('.coin-x'); if (b) { b.disabled = false; b.focus(); } }, Math.max(0, 3250 - e * 1000));
  setTimeout(() => { if (document.body.contains(n)) { n.classList.add('out'); setTimeout(() => n.remove(), 400); } }, Math.max(0, 8000 - e * 1000)); // само закроется
}
/* ---------- пары игры: по два случайных игрока из каждой команды ---------- */
let pairsSeen = '';
const pairOf = (t, uid) => !!(room && room.pairs && (room.pairs[t] || []).includes(uid));
function pairsHTML() {
  const P = room && room.pairs;
  if (!P || !pdOn() || !['wait', 'draft', 'done'].includes(room.status)) return '';
  const who = uid => poolL().find(p => p.uid === uid) || ['A', 'B'].map(capOf).find(c => c && c.uid === uid) || { nick: '?' };
  const side = t => (P[t] && P[t].length === 2 ? `<div class="pr" style="--tc:${tc(t)}"><span class="lbl">Пара · ${esc(tname(t))}</span><span class="prn">${P[t].map(uid => { const x = who(uid); return `<span class="prp">${avatar(x, 's') || '<span class="av s"></span>'}<b>${esc(x.nick)}</b></span>`; }).join('<i>+</i>')}</span></div>` : '');
  return `<div class="pairs"><span class="prh">Пары игры</span>${side('A')}${side('B')}${isHost() && room.status !== 'done' ? '<button class="ghost small" data-a="pairs">Перебросить</button>' : ''}</div>`;
}
/* ---------- владелец записывает игроков сам ---------- */
let ADN = null;
function adregShow() {
  const el = $('adregC'); if (!el) return;
  const on = !!(me.admin && room && pdOn() && ['reg', 'gather', 'wait', 'pdraft'].includes(room.status));
  el.hidden = !on;
  if (!on || el.firstElementChild) return;
  el.innerHTML = `<div class="adreg"><span class="lbl">Записать игрока</span><input id="adregq" list="adregl" autocomplete="off" placeholder="Ник, ID или ссылка на Steam / StatLocker"><datalist id="adregl"></datalist><button class="small pri" data-a="adreg">Записать и занять место</button></div>`;
  if (!ADN) { ADN = []; api('/api/admin').then(j => { ADN = [...new Set((j.people || []).map(x => x.nick).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ru')); const dl = $('adregl'); if (dl) dl.innerHTML = ADN.map(n => `<option value="${esc(n)}">`).join(''); }); }
  else { const dl = $('adregl'); if (dl) dl.innerHTML = ADN.map(n => `<option value="${esc(n)}">`).join(''); }
}
/* сообщение всем в комнате: пишет хост или админ, видят все */
let msgSeen = '';
function rmsgShow() {
  const v = $('rmsgV'), c = $('rmsgC'); if (!v || !c) return;
  const m = room && room.msg && room.msg.text ? room.msg : null;
  const vh = m ? `<div class="rmsg"><span class="annic" aria-hidden="true">✉</span><span><b>${esc(m.by || 'Хост')}:</b> ${esc(m.text)}</span><span class="mu sm">${esc(clock(m.at))}</span></div>` : '';
  if (v.innerHTML !== vh) v.innerHTML = vh; v.hidden = !m;
  if (m) { const k = code + ':' + m.at; if (msgSeen !== k) { const fresh = msgSeen !== '' && Date.now() + offset - m.at < 60e3; msgSeen = k; if (fresh) { toast('Сообщение: ' + m.text); if (!muted) beep(); } } } else msgSeen = msgSeen || '-';
  const can = !!(room && (isHost() || me.mod));
  c.hidden = !can;
  if (!can) return;
  if (!c.firstElementChild) c.innerHTML = `<div class="adreg rmsgf"><span class="lbl">Сообщение всем</span><input id="rmsgq" maxlength="200" autocomplete="off" placeholder="Например: заходим в лобби, код в Discord"><button class="small pri" data-a="rmsg">Отправить</button><button class="small ghost" data-a="rmsgoff" hidden>Убрать</button></div>`;
  const off = c.querySelector('[data-a="rmsgoff"]'); if (off) off.hidden = !m;
}
async function rmsgDo(off) {
  const i = $('rmsgq'); const t = off ? '' : (i ? i.value.trim() : '');
  if (!off && !t) { toast('Напишите сообщение'); return; }
  const j = await act({ type: 'msg', text: t });
  if (!j.error) { toast(off ? 'Сообщение убрано' : 'Отправлено всем в комнате'); if (i && !off) i.value = ''; }
}
async function adregDo() {
  const i = $('adregq'); if (!i || !i.value.trim()) { toast('Введите ник, ID или ссылку'); return; }
  const j = await act({ type: 'adjoin', q: i.value.trim() });
  if (!j.error) { toast('Записан: ' + i.value.trim()); i.value = ''; i.focus(); }
}
// Закреплённая полоса хода с таймером: видна всегда, даже когда листаешь героев или игроков
/* запас времени: сколько осталось у команды прямо сейчас (у той, чей ход, он тает после конца обычного времени) */
const turnT = () => (room && room.status === 'pdraft' ? pcur() : room && room.status === 'draft' && curStep() ? curStep()[1] : null);
const nowS = () => (room && room.paused ? Number(room.paused.at) : Date.now() + offset);
function bankLeft(t) {
  if (!room || !room.bank || !room.timer) return 0;
  const b = Math.max(0, Number(room.bank[t]) || 0);
  if (t !== turnT()) return b;
  const over = nowS() - (Number(room.turnAt) || 0) - room.timer * 1000;
  return Math.max(0, b - Math.max(0, over));
}
const bankHTML = () => (room && room.bank && room.timer && room.reserve ? `<span class="tbank" title="Запас времени на весь драфт: тратится, когда время хода вышло">Запас ${['A', 'B'].map(t => `<span style="--tc:${tc(t)}"><i></i>${esc(tname(t))} <b id="bank${t}">${mmss(bankLeft(t))}</b></span>`).join('')}</span>` : '');
function tbarHTML() {
  let t, lbl, what, mine;
  if (room.status === 'pdraft') { t = pcur(); if (!t) return ''; lbl = `Выбор ${ppicks().length + 1} из ${pseq().length}`; what = 'выбирает игрока'; mine = canPick(); }
  else if (room.status === 'draft') { const c = curStep(); if (!c) return ''; t = c[1]; lbl = `Ход ${acts().length + 1} из ${eseq().length}`; what = c[0] === 'b' ? 'банит' : 'выбирает героя'; mine = canAct(); }
  else return '';
  const hv = room.status === 'draft' && room.hover && room.hover.step === acts().length && HM[room.hover.h] && !canAct() ? HM[room.hover.h] : null;
  const pz = room.paused, pzb = room.timer && (isHost() || me.mod) ? `<button class="small ${pz ? 'pri' : 'ghost'} pzb" data-a="pause" data-on="${pz ? 0 : 1}">${pz ? 'Продолжить' : 'Пауза'}</button>` : '';
  return `<div class="tbi${mine ? ' mine' : ''}${pz ? ' paused' : ''}" style="--tc:${tc(t)}">
    ${room.timer ? `<div class="tring"><svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="27" fill="none" stroke="rgba(255,255,255,.1)" stroke-width="6"/><circle id="tring" cx="32" cy="32" r="27" fill="none" stroke="${tc(t)}" stroke-width="6" stroke-linecap="round" stroke-dasharray="169.6"/></svg><span id="tsec"></span></div>` : ''}
    <div class="tbt"><span class="mu sm">${lbl}</span><b>${esc(tname(t))} <span>${what}</span></b></div>
    ${hv ? `<span class="hvl">${em(hv, 'xs')}<b>${esc(hv.name)}</b></span>` : ''}
    ${pz ? `<span class="tbpz">Пауза${pz.by ? `<span class="pzby"> · ${esc(pz.by)}</span>` : ''}</span>` : mine ? '<span class="tbme">Ваш ход</span>' : ''}${bankHTML()}${pzb}</div>`;
}
function turnHTML() {
  if (room.status === 'reg') {
    const pl = poolL(), n = Math.min(pl.length, room.mainSize || 12);
    return `<div class="wh"><span class="big">Запись на игру</span><span class="mu">Записано ${n} из ${room.mainSize || 12}</span></div>
     ${isHost() ? `<div class="btns"><button data-a="coin">Монетка</button><button class="pri" data-a="open">Открыть лобби</button>${botBtns()}</div>` : ''}`;
  }
  if (room.status === 'gather' && room.imm) {
    const pl = poolL().filter(p => !p.bench), rd = pl.filter(p => p.ready).length, ok = rd >= 3;
    return `<div class="wh"><span class="big">Immortal Draft</span><span class="mu">Готовы ${rd} из ${pl.length}.${ok ? '' : ' Нужно хотя бы 3 готовых игрока.'}</span></div>
     ${rcHTML()}${isHost() ? `<div class="btns"><button data-a="coin">Монетка</button><button class="pri" data-a="pstart" ${ok ? '' : 'disabled'}>Назначить капитанов и начать</button>${botBtns()}</div>` : ''}`;
  }
  if (room.status === 'gather') {
    const pl = poolL().filter(p => !p.bench), rd = pl.filter(p => p.ready).length, ok = capOf('A') && capOf('B'), F = pseq()[0] || 'A';
    return `<div class="wh"><span class="big">${rcLeft() ? 'Подтверждение готовности' : 'Сбор игроков'}</span><span class="mu">Готовы ${rd} из ${pl.length}. ${ok ? 'Капитаны на местах.' : 'Нужны два капитана.'} Первым игрока выбирает ${esc(tname(F))}.</span></div>
     ${rcHTML()}${isHost() ? `<div class="btns"><button data-a="coin">Монетка</button>${room.imm ? '' : '<button data-a="even">Ровные команды</button><button class="ghost" data-a="autocap" data-m="rand">Капитаны случайно</button><button class="ghost" data-a="autocap" data-m="rank">Капитаны по рангу</button>'}<button class="pri" data-a="pstart" ${ok ? '' : 'disabled'}>Начать выбор игроков</button><button class="pri" data-a="start">Сразу драфт героев</button>${botBtns()}</div>` : ''}`;
  }
  if (room.status === 'pdraft') {
    const t = pcur(); if (!t) return '';
    return `<div class="wh"><span class="mu sm">Выбор ${ppicks().length + 1} из ${pseq().length}${canPick() ? ' · ваш выбор' : ''}</span><span class="big" style="color:${tc(t)}">${esc(tname(t))} выбирает игрока</span></div>
`;
  }
  if (room.status === 'wait') {
    const ok = capOf('A') && capOf('B'), first = eseq()[0];
    return `<div class="wh"><span class="big">${pdOn() ? 'Составы собраны' : 'Ожидание старта'}</span><span class="mu">Первыми ходят ${esc(tname(first ? first[1] : 'A'))}.${ok ? '' : ' Пока место капитана пустое, за команду ходит хост.'}${room.even && room.even.a ? ` Сила команд: ${String(room.even.a).replace('.', ',')}% и ${String(Math.round((100 - room.even.a) * 10) / 10).replace('.', ',')}%.` : ''}</span></div>
     ${isHost() ? `<div class="btns"><button data-a="coin">${room.coin ? 'Бросить монетку ещё раз' : 'Монетка: первый пик героя'}</button>${room.even ? '<button data-a="even">Перемешать</button>' : ''}<button class="pri" data-a="start">Начать драфт героев</button></div>` : ''}`;
  }
  const c = curStep(); if (!c) return '';
  const t = c[1], n = acts().length + 1, hv = room.hover && room.hover.step === acts().length && HM[room.hover.h] && !canAct() ? HM[room.hover.h] : null;
  return `<div class="wh"><span class="mu sm">Ход ${n} из ${eseq().length}${canAct() ? ' · ваш ход' : ''}</span><span class="big" style="color:${tc(t)}">${esc(tname(t))} ${c[0] === 'b' ? 'банит' : 'выбирает'}</span>${hv ? `<span class="hvl">Присматривается: ${em(hv, 'xs')}<b>${esc(hv.name)}</b></span>` : ''}</div>
`;
}
function gridHTML() {
  const tk = taken(), able = canAct(), qq = q.trim().toLowerCase(), c = curStep();
  const pt = c ? c[1] : (myTeamT() || 'A'), pool = teamPool(pt);
  const hv = room && room.hover && room.hover.step === acts().length ? room.hover : null;
  const list = H.filter(h => (roleF === 'all' || (roleF === 'pool' ? pool[h.heroId] : h.role === roleF)) && (!qq || h.name.toLowerCase().includes(qq)));
  if (!list.length) return `<span class="mu">${roleF === 'pool' ? 'Пока нет данных: у игроков команды меньше 5 игр на героях или статистика ещё грузится.' : 'Никого не нашли.'}</span>`;
  const off = heroOffS();
  return list.map(h => {
    const a = tk.get(h.id), hoff = !a && off.has(h.id);
    const isHv = !a && hv && hv.h === h.id && !able;
    const cls = a ? (a.s === 'b' ? 'ban' : 'p' + a.t) : hoff ? 'off' : (sel === h.id ? 'sel' : isHv ? 'hov' : '');
    const s = able && !a ? heroStat(me.acc, h) : null;
    const pl = !a && pool[h.heroId] ? pool[h.heroId][0] : null;
    const w = META && META.wr && h.heroId && META.wr[h.heroId] ? META.wr[h.heroId].wr : null;
    const line = pl ? `<span class="pool">★ ${esc(pl.nick)} · ${pl.m}</span>` : s ? `<span class="hs">${s.m} игр · ${pct(s.w, s.m)}%</span>` : '';
    return `<button class="tile ${cls}" data-h="${esc(h.id)}" ${a || hoff ? 'disabled' : ''}${isHv ? ` style="--tc:${tc(hv.t)}"` : ''} title="${esc(h.name)} · ${(ROLES[h.role] || ROLES.new)[0]}${w != null ? ' · винрейт ' + w + '%' : ''}${pl ? ' · ' + esc(pool[h.heroId].map(x => x.nick + ': ' + x.m + ' игр, ' + pct(x.w, x.m) + '%').join('; ')) : ''}${a ? (a.s === 'b' ? ' · забанен' : ' · выбран') : ''}">${em(h)}${w != null && !a ? `<span class="wrb ${w >= 52 ? 'up' : w <= 48 ? 'dn' : ''}">${Math.round(w)}%</span>` : ''}<span class="nm">${esc(h.name)}</span>${line}</button>`;
  }).join('');
}
function actHTML() {
  const c = curStep();
  const undo = isHost() && acts().length ? '<button class="ghost" data-a="undo">Отменить ход</button>' : '';
  const del = isHost() ? `<button class="ghost small" data-a="del">${delArm > Date.now() ? 'Точно удалить?' : 'Удалить комнату'}</button>` : '';
  if (pdPhase()) {
    const pu = (isHost() && ppicks().length) ? '<button class="ghost" data-a="undo">Отменить выбор</button>' : '';
    const pe = isHost() && room.status === 'pdraft' ? '<button class="ghost small" data-a="pend">Закончить выбор</button>' : '';
    const t = pcur(), cp = t && capOf(t);
    const msg = room.status === 'reg' ? 'Идёт запись. Готовность подтверждается после открытия лобби.' : room.status === 'gather' ? (rcLeft() ? 'Ждём подтверждения готовности.' : 'Ждём готовности игроков.') : canPick() ? 'Нажмите «Взять» у игрока в таблице.' : `Ждём выбор: ${esc(tname(t))}${cp ? ' (' + esc(cp.nick) + ')' : ''}`;
    return `<span class="pv mu">${msg}</span>${pu}${pe}${del}`;
  }
  if (room.status === 'wait' && pdOn() && !acts().length && isHost() && ppicks().length) return `<span class="pv mu">Драфт героев ещё не начался.</span><button class="ghost" data-a="undo">Вернуть последний выбор игрока</button>${del}`;
  if (room.status !== 'draft' || !c) return `<span class="pv mu">${room.status === 'wait' ? 'Драфт ещё не начался.' : ''}</span>${del}`;
  if (!canAct()) { const cp = capOf(c[1]); return `<span class="pv mu">Ждём ход: ${esc(tname(c[1]))}${cp ? ' (' + esc(cp.nick) + ')' : ' (за команду ходит хост)'}</span>${undo}${del}`; }
  const h = sel && HM[sel];
  return `<span class="pv">${h ? em(h) + `<span><b>${esc(h.name)}</b><br><span class="mu sm">${(ROLES[h.role] || ROLES.new)[0]}</span></span>` : '<span class="mu">Выберите героя в сетке</span>'}</span>
   ${c[0] === 'b' ? '<button class="ghost" data-a="skip">Пропустить бан</button>' : ''}${undo}
   <button class="lock" style="--tc:${tc(c[1])}" data-a="lock" ${h ? '' : 'disabled'}>${c[0] === 'b' ? 'Забанить' : 'Выбрать'}</button>${del}`;
}
function slotHTML(t, i, a) {
  const h = HM[a.h], k = t + i, s = lob().slots && lob().slots[k];
  const manage = isHost() || isCap(t);
  let pl = '';
  if (s) {
    if (s.acc) loadStats(s.acc);
    const hs = s.acc ? heroStat(s.acc, h) : null, d = sd(s.acc);
    pl = `${avatar(s, 's')}${pnick(s)}${strB(s.acc, true)}${heroPool(s.acc)}${s.acc && d && d.statlocker ? `<a class="sm" href="${esc(safeUrl(d.statlocker))}" target="_blank" rel="noopener">StatLocker</a>` : ''}
      <span class="x">${(s.uid && s.uid === me.uid) || manage ? `<button class="small ghost" data-a="slot" data-k="${k}" data-m="clear">Убрать</button>` : ''}</span>
      ${s.acc ? `<span class="stat" style="flex-basis:100%">${hs ? `На ${esc(h.name)}: ${hs.m} игр, ${pct(hs.w, hs.m)}% побед, KDA ${((hs.k + hs.a) / Math.max(1, hs.d)).toFixed(1)}` : d ? `На ${esc(h.name)} ещё нет игр в статистике` : 'Загружаем статистику…'}</span>` : ''}`;
  } else {
    const mayMe = !pdOn() || teamOf(me.uid) === t;
    pl = `<span class="mu">Свободно</span><span class="x">${mayMe ? `<button class="small" data-a="slot" data-k="${k}" data-m="me">Это я</button>` : ''}${manage ? `<input data-slotname="${k}" maxlength="24" placeholder="Вписать ник" aria-label="Вписать игрока за ${esc(h.name)}">` : ''}</span>`;
  }
  return `<div class="rw">${em(h)}<div><div class="hn">${esc(h.name)}</div><div class="pl">${pl}</div></div></div>`;
}
/* голосование за MVP: после драфта игроки двух команд выбирают лучшего, голос копится в профиле */
function voteHTML() {
  if (!pdOn()) return '';
  const V = room.votes || {}, cnt = {}; for (const x of Object.values(V)) cnt[x] = (cnt[x] || 0) + 1;
  const mine = teamOf(me.uid), my = V[me.uid] || '', n = Object.keys(V).length, total = teamUids('A').length + teamUids('B').length;
  const top = Math.max(0, ...Object.values(cnt));
  const col = t => `<div class="vcol"><b style="color:${tc(t)}">${esc(tname(t))}</b>${teamUids(t).map(uid => { const p = pcard(uid); if (!p) return ''; const c = cnt[uid] || 0, me1 = uid === me.uid, on = my === uid;
    return `<div class="vrow${c && c === top ? ' lead' : ''}"><span class="vn">${esc(p.nick)}${c && c === top ? ' <span class="ptag">лидер</span>' : ''}</span><span class="vc">${c ? c + ' ' + plural(c, 'голос', 'голоса', 'голосов') : ''}</span>${mine && !me1 ? `<button class="small ${on ? 'pri' : 'ghost'}" data-a="vote" data-uid="${on ? '' : esc(uid)}">${on ? 'Ваш голос ✓' : 'Голос'}</button>` : ''}</div>`; }).join('')}</div>`;
  return `<section class="card vote"><h2>Кто MVP?</h2><p class="mu sm">Проголосовали ${n} из ${total}</p><div class="vgrid">${col('A')}${col('B')}</div></section>`;
}
function lobbyHTML() {
  const A = acts(), L = lob();
  const ros = t => {
    const P = A.filter(a => a.t === t && a.s === 'p' && a.h), Bn = A.filter(a => a.t === t && a.s === 'b');
    const on = !!(L.ready && L.ready[t]), can = isHost() || isCap(t);
    return `<div class="ros ${t}"><h3>${esc(tname(t))}</h3><span class="side">${SIDE[t]} · ${t === 'A' ? 'Amber' : 'Sapphire'}</span>
     ${P.map((a, i) => slotHTML(t, i, a)).join('')}
     ${pdOn() ? (() => { const used = new Set(Object.values(L.slots || {}).map(x => x && x.uid)); const rest = teamUids(t).filter(u => !used.has(u)).map(pcard).filter(Boolean); return rest.length ? `<span class="sm">Ещё не выбрали героя: ${rest.map(p => esc(p.nick)).join(', ')}</span>` : ''; })() : ''}
     <span class="mu sm">Баны: ${Bn.length ? Bn.map(a => (a.h ? esc(HM[a.h].name) : 'пропуск')).join(', ') : 'нет'}</span>
     <button class="rdy${on ? ' on' : ''}" data-a="ready" data-t="${t}" ${can ? '' : 'disabled'}>${on ? 'Команда готова' : 'Отметить готовность'}</button></div>`;
  };
  const edit = isHost() || isCap('A') || isCap('B');
  const nx = String(room.next || '');
  return `<div class="lob"><div class="lobhead"><div class="lht"><h2>Лобби готово</h2><span class="mu">${esc(tname('A'))} против ${esc(tname('B'))} · комната #${esc(code)}</span></div></div>
   ${/^[A-Z0-9]{4,6}$/.test(nx) ? `<div class="note"><span>Хост создал реванш: комната #${esc(nx)}</span><a class="btn pri small" href="/r/${esc(nx)}" data-link>Перейти</a></div>` : ''}
   ${L.code ? `<div class="lcodeb"><span class="lbl">Код лобби</span><b>${esc(L.code)}</b><button class="pri small" data-a="copycode">Скопировать код</button></div>` : ''}
   <div class="lset"><label>Код лобби из игры<input id="lcode" maxlength="24" placeholder="${edit ? 'Вставьте код приватного лобби' : 'Хост ещё не вставил код'}" value="${esc(L.code)}" ${edit ? '' : 'readonly'}></label>
    <label>Регион сервера<select id="lreg" ${edit ? '' : 'disabled'}>${Object.entries(REG).map(([k, v]) => `<option value="${k}"${L.region === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
    <label>Заметка<input id="lnote" maxlength="80" placeholder="Например: старт в 21:00, войс в Discord" value="${esc(L.note)}" ${edit ? '' : 'readonly'}></label></div>
   ${edit ? `<div class="note"><span>Лобби можно создать ботом: он сам создаст приватное лобби в Deadlock и вставит код сюда. Заходите по коду, жмите «Готов» и стартуйте в течение 15 минут (потом бот уходит). Или создайте лобби в игре сами и вставьте код.</span><button class="pri small" data-a="botlobby"${room.party && Date.now() - room.party.at < 14 * 60e3 ? ' disabled' : ''}>Создать лобби ботом</button></div>` : ''}
   ${room.party && room.party.match ? `<div class="note"><span>Матч начался: #${Number(room.party.match)}. Статистика появится через 5–120 минут после игры.</span><a class="btn small" href="/m/${Number(room.party.match)}" data-link>Статистика матча</a></div>` : ''}
   <div class="rosters">${ros('A')}${ros('B')}</div>
   ${rivalHTML()}
   <div class="btns"><button class="pri" data-a="copylobby">Скопировать для Discord</button><button data-a="card">Картинка для Discord</button>${isHost() ? '<button data-a="rematch">Реванш (первой ходит другая команда)</button><button class="ghost" data-a="undo">Отменить последний пик</button>' : ''}<a class="btn ghost" href="/" data-link>Новый драфт</a></div></div>`;
}

function pchips() {
  const P = ppicks(), cur = room.status === 'pdraft' ? P.length : -1;
  return pseq().map((t, i) => {
    const p = P[i] && pcard(P[i].uid);
    const lab = p ? String(p.nick).slice(0, 2).toUpperCase() : 'И';
    return `<span class="ch p ${t}${P[i] ? ' d' : ''}${i === cur ? ' c' : ''}" title="${p ? esc(p.nick) : 'Выбор игрока'} · ${esc(tname(t))}">${esc(lab)}</span>`;
  }).join('');
}
function topHeroes(acc) {
  const d = sd(acc); if (!d || !d.heroes) return '';
  return Object.entries(d.heroes).sort((a, b) => b[1].m - a[1].m).slice(0, 3).map(([id, s]) => { const h = H.find(x => x.heroId === Number(id)); return h ? `<span title="${esc(h.name)}: ${s.m} игр, ${pct(s.w, s.m)}%">${em(h, 'xs')}</span>` : ''; }).join('');
}
function poolHTML() {
  const pl = poolL().filter(p => !p.bench), mine = myP(), able = canPick(), host = isHost(), full = room.mainSize && pl.length >= room.mainSize;
  const tier = p => { const d = sd(p.acc); return d && d.rank ? d.rank.tier * 10 + d.rank.sub : 0; };
  const grp = p => (teamOf(p.uid) ? 2 : p.ready ? 0 : 1);
  const list = pl.slice().sort((a, b) => grp(a) - grp(b) || tier(b) - tier(a) || (a.at || 0) - (b.at || 0));
  const rd = pl.filter(p => p.ready).length;
  const myTeam = teamOf(me.uid);
  const pre = preReg();
  const ctl = !mine
    ? `<button class="pri" data-a="pjoin">${full ? 'Записаться в запас' : 'Записаться и подтвердить готовность'}</button>`
    : mine.bench ? ''
    : myTeam ? `<span class="mu">Вы в команде ${esc(tname(myTeam))}</span>`
    : `${mine.ready ? '<button class="rdy on" data-a="takstop" title="Вы уже готовы">Готов ✓</button>' : '<button class="pri" data-a="pready" data-v="1">Подтвердить готовность</button>'}<button class="ghost small" data-a="pleave">Выйти из списка</button>`;
  const rows = list.map(p => {
    if (p.acc) loadStats(p.acc);
    const d = sd(p.acc), t = teamOf(p.uid);
    const status = t ? `<span class="tag ${t}">${esc(tname(t))}</span>` : (p.ready ? '<span class="okc">Готов</span>' : rcLeft() ? '<span class="wtc">Ждём</span>' : '<span class="mu">Не готов</span>');
    const action = !t && able && p.ready ? `<button class="small pri" data-a="ppick" data-u="${esc(p.uid)}">Взять</button>` : !t && host && p.uid !== me.uid ? `<button class="small ghost" data-a="kick" data-u="${esc(p.uid)}">Убрать</button>` : '';
    const nm = nickB(p) + (p.byAdmin ? ' <span class="ptag" title="Место занял владелец сайта">записан админом</span>' : '') + roleT(p) + (p.note ? ` <span class="pnote" title="Пожелание игрока">${esc(p.note)}</span>` : '') + fileOk(p);
    const st = d && d.matches ? `<span class="pnum">${d.matches} игр · ${pct(d.wins, d.matches)}%</span>` : '';
    return `<div class="prow ${t ? 'in' : p.ready ? '' : 'nr'}">
      <div class="pc"><span class="avw">${avatar(p, 's') || '<span class="av s"></span>'}<i class="dot ${p.online ? 'on' : ''}" title="${p.online ? 'в сети' : 'не в сети'}"></i></span><span class="pnm">${nm}${p.uid === me.uid ? '<span class="mu sm">вы</span>' : ''}</span></div>
      <div class="prk">${heroPool(p.acc)}</div>
      <div class="pst">${st}</div>
      <div class="pact">${status}${action}</div></div>`;
  }).join('');
  const sched = room.startAt && room.startAt > Date.now() + offset ? `<div class="note"><span>Начало: <b>${esc(whenTxt(room.startAt))}</b></span></div>` : '';
  return `<div class="card pool">${sched}<div class="poolhead"><h2>${`Игроки: ${pl.length}${room.mainSize ? ' из ' + room.mainSize : ''} · готовы: ${rd}`}</h2><div class="btns">${ctl}</div></div>${mine && !myTeam && !mine.bench ? rolePick(mine) : ''}
    ${pl.length ? `<div class="plist">${rows}</div>` : '<p class="mu">Пока никто не записался</p>'}</div>`;
}
/* ---------- запасные: готовый список по порядку. Место освободилось — первый из него заходит сам ---------- */
let outArm = 0, benchKey = '';
function benchHTML() {
  if (!room.mainSize || room.status === 'reg') return '';
  const L = poolL().filter(p => p.bench).sort((x, y) => x.bench - y.bench), mine = myP(), host = isHost(), teams = !['gather', 'pdraft'].includes(room.status), my = teamOf(me.uid);
  const ctl = mine && mine.bench ? `${mine.ready ? `<span class="regok">Вы ${mine.bench}-й ✓</span>` : '<button class="pri" data-a="pready" data-v="1">Я здесь</button>'}<button class="ghost small" data-a="pleave">Выйти из списка</button>`
    : !mine && teams ? '<button class="small" data-a="pjoin">Записаться в запас</button>'
    : my && teams && room.nextUp ? `<button class="ghost small" data-a="outme">${outArm > Date.now() ? `Точно? Вместо вас зайдёт ${esc(room.nextUp)}` : 'Не смогу играть'}</button>` : '';
  if (!L.length && !ctl) return '';
  const sub = host && teams && L.length ? (room.nextUp ? `<div class="subrow"><select id="subw" aria-label="Кого заменить"><option value="">Кого заменить…</option>${['A', 'B'].map(t => `<optgroup label="${esc(tname(t))}">${teamUids(t).map(u => pcard(u)).filter(Boolean).map(p => `<option value="${esc(p.uid)}">${esc(p.nick)}</option>`).join('')}</optgroup>`).join('')}</select><button class="small" data-a="subgo">Заменить на ${esc(room.nextUp)}</button></div>` : '<p class="mu">Сейчас никто из запасных не на месте.</p>') : '';
  return `<section class="card bench"><div class="poolhead"><h2>Запасные: ${L.length}</h2><div class="btns">${ctl}</div></div>
    ${L.length ? `<ol class="bnl">${L.map(p => { if (p.acc) loadStats(p.acc); return `<li${p.uid === me.uid ? ' class="me"' : ''}><span class="rgn">${p.bench}</span><span class="avw">${avatar(p, 's') || '<span class="av s"></span>'}<i class="dot ${p.online ? 'on' : ''}"></i></span><span class="rgnm">${nickB(p)}${roleT(p)}${p.note ? ` <span class="pnote">${esc(p.note)}</span>` : ''}${fileOk(p)}</span><span class="prk">${p.acc ? rankHTML(p.acc) || '' : ''}</span><span class="${p.ready && p.online ? 'okc' : 'mu'}">${!p.online ? 'отошёл' : p.ready ? 'на месте' : 'не подтвердил'}</span>${host && p.uid !== me.uid ? `<button class="small ghost" data-a="kick" data-u="${esc(p.uid)}">Убрать</button>` : '<span></span>'}</li>`; }).join('')}</ol>` : '<p class="mu">Пока никого</p>'}${sub}</section>`;
}
function benchPaint() {
  let el = $('benchC'); if (!el) { el = document.createElement('div'); el.id = 'benchC'; $('board').insertAdjacentElement('afterend', el); benchKey = ''; }
  const x = benchHTML(); if (x !== benchKey) { benchKey = x; el.innerHTML = x; } el.hidden = !x;
}
/* роли: игрок отмечает сам, капитаны видят в списке. Выбор запоминается на следующие кастомки */
const PROLES = { carry: 'Керри', sup: 'Саппорт', tank: 'Танк', ini: 'Инициатор' };
const myRoles = () => { try { const v = JSON.parse(localStorage.getItem('dlk_roles') || '[]'); return Array.isArray(v) ? v.filter(r => PROLES[r]) : []; } catch (e) { return []; } };
const roleT = p => (p.roles || []).filter(r => PROLES[r]).map(r => ` <span class="rolt">${PROLES[r]}</span>`).join('');
const rolePick = p => `<div class="rolep" role="group" aria-label="Ваша роль">${Object.entries(PROLES).map(([k, l]) => { const on = (p.roles || []).includes(k); return `<button class="chip${on ? ' on' : ''}" data-a="prole" data-r="${k}" aria-pressed="${on}">${l}</button>`; }).join('')}</div>`;
async function roleDo(k) {
  const p = myP(); if (!p) return;
  const was = p.roles || [], roles = was.includes(k) ? was.filter(r => r !== k) : [...was, k];
  try { localStorage.setItem('dlk_roles', JSON.stringify(roles)); } catch (e) { /* нет хранилища */ }
  await act({ type: 'proles', roles });
}
function roleSum(t) {
  if (room.status !== 'pdraft' && room.status !== 'wait' || !poolL().some(p => (p.roles || []).length)) return '';
  const M = teamUids(t).map(pcard).filter(Boolean);
  return `<div class="rolsum">${Object.entries(PROLES).map(([k, l]) => { const n = M.filter(p => (p.roles || []).includes(k)).length; return `<span class="${n ? '' : 'no'}">${l} <b>${n}</b></span>`; }).join('')}</div>`;
}
/* ---------- запись: без команд и драфта, лобби создаёт хост ---------- */
let regDelArm = 0;
function regHTML() {
  const pl = poolL().slice().sort((a, b) => (a.at || 0) - (b.at || 0)), mine = myP(), host = isHost(), M = room.mainSize || 12;
  const spare = Math.max(0, pl.length - M);
  const st = room.startAt || 0, soon = st ? inTxt(st) : '';
  const gd = t => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const gcal = room.startAt ? 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent('Кастомка Deadlock · QissMe Customs') + '&dates=' + gd(room.startAt) + '/' + gd(room.startAt + 2 * 3600e3) + '&details=' + encodeURIComponent(location.origin + '/r/' + code) : '';
  const cal = room.startAt && room.startAt > Date.now() + offset ? `<div class="regcal"><a class="btn small ghost" href="/api/rooms/${esc(code)}.ics">Добавить в календарь</a><a class="btn small ghost" href="${esc(gcal)}" target="_blank" rel="noopener">Google Календарь</a>${'Notification' in window ? `<button class="small ${remGet()[code] ? 'pri' : 'ghost'}" data-a="remind">${remGet()[code] ? 'Напомню за 10 минут ✓' : 'Напомнить за 10 минут'}</button>` : ''}</div>` : '';
  const me1 = !mine
    ? '<button class="pri big mfix" data-a="pjoin">' + (pl.length >= M ? 'Записаться в запас' : 'Записаться') + '</button>'
    : `<span class="regok">${mine.bench ? `Вы ${mine.bench}-й в запасе ✓` : 'Вы записаны ✓'}</span><button class="ghost small" data-a="pleave">Отписаться</button>${rolePick(mine)}<label class="rgnote"><input id="pnote" maxlength="40" autocomplete="off" aria-label="Любимые герои или пожелания" placeholder="Герои: Виндикта, Айви" value="${esc(mine.note || '')}"></label>`;
  const hostBox = host ? `<div class="reghost"><div class="btns"><button class="pri" data-a="open" ${pl.length >= 2 ? '' : 'disabled'}>Создать лобби</button><button class="ghost small" data-a="reglist" ${pl.length ? '' : 'disabled'}>Скопировать список для Discord</button>${FLAGS.tg && !room.tg && st ? '<button class="ghost small" data-a="tgsend">Отправить в Telegram</button>' : ''}${!room.file && canHostReg() ? '<button class="ghost small" data-a="fileedit">Добавить файл для игры</button>' : ''}${botBtns()}<button class="ghost small" data-a="regdel">${regDelArm > Date.now() ? 'Точно отменить?' : 'Отменить запись'}</button></div></div>` : '';
  let rows = '', n = 0;
  for (const p of pl) {
    if (!n || n === M) rows += `<div class="rgsep">${n ? 'Запасные' : 'Основной состав'}</div>`;
    n++;
    if (p.acc) loadStats(p.acc);
    const d = sd(p.acc);
    const nm = nickB(p) + (p.byAdmin ? ' <span class="ptag" title="Место занял владелец сайта">записан админом</span>' : '') + roleT(p) + (p.note ? ` <span class="pnote" title="Пожелание игрока">${esc(p.note)}</span>` : '') + fileOk(p);
    rows += `<div class="rgrow"><span class="rgn">${n > M ? n - M : n}</span><span class="avw">${avatar(p, 's') || '<span class="av s"></span>'}<i class="dot ${p.online ? 'on' : ''}"></i></span>
      <span class="rgnm">${nm}${p.uid === me.uid ? ' <span class="mu sm">вы</span>' : ''}</span>
      <span class="prk">${p.acc ? rankHTML(p.acc) || (d ? '<span class="mu sm">нет ранга</span>' : '<span class="mu sm">…</span>') : '<span class="mu sm">гость</span>'}</span>
      <span class="pst">${d && d.matches ? `<span class="pnum">${d.matches} игр · ${pct(d.wins, d.matches)}%</span>` : ''}<span class="tops">${topHeroes(p.acc)}</span></span>
      <span>${host && p.uid !== me.uid ? `<button class="small ghost" data-a="kick" data-u="${esc(p.uid)}">Убрать</button>` : ''}</span></div>`;
  }
  return `<section class="card regpage">
    <div class="reghead"><div><h1>${st ? esc(mskTxt(st)) : esc(room.hostNick) + ' собирает игру'}</h1>
      <div class="regmeta"><span>Записано: <b>${Math.min(pl.length, M)}</b> из ${M}${spare ? ` · в запасе: <b>${spare}</b>` : ''}</span>${soon ? `<span>${esc(soon + yours(st))}</span>` : yours(st) && st ? `<span>${esc(yours(st).trim())}</span>` : ''}<span>Хост: <b>${esc(room.hostNick)}</b></span>${room.tg ? '<span>Карточка в Telegram отправлена</span>' : ''}</div>${room.text ? `<p class="regtext">${esc(room.text)}</p>` : ''}</div>
      <div class="regme">${me1}</div>${cal}</div>
    ${hostBox}
    ${pl.length ? `<div class="rglist">${rows}</div>` : '<div class="empty"><span>Пока никто не записался</span></div>'}
  </section>`;
}
/* полоса шагов: где мы сейчас и что делать именно мне */
function stepsHTML() {
  if (!room) return '';
  const S = room.status, pd = pdOn(), reg = !!room.reg || S === 'reg', mp = myP(), host = isHost(), rc = rcLeft();
  const L = [reg ? ['reg', 'Запись'] : null, pd ? ['gather', 'Готовность'] : null, pd ? ['pdraft', 'Выбор игроков'] : null, ['draft', 'Драфт героев'], ['done', 'Лобби']].filter(Boolean);
  const cur = { reg: 'reg', gather: 'gather', pdraft: 'pdraft', wait: 'draft', draft: 'draft', done: 'done' }[S] || 'draft';
  const ci = L.findIndex(x => x[0] === cur);
  let h = '';
  if (S === 'reg') h = host ? 'Когда все записались, нажмите «Создать лобби».' : mp ? 'Вы записаны. Ждём, когда хост создаст лобби.' : 'Нажмите «Записаться», чтобы занять место.';
  else if (S === 'gather') h = rc ? (mp && !mp.ready && !teamOf(me.uid) ? 'Подтвердите готовность, пока идёт отсчёт.' : mp ? 'Вы готовы. Ждём остальных.' : 'Идёт подтверждение готовности.') : host ? 'Назначьте капитанов и нажмите «Начать выбор игроков».' : 'Ждём, пока хост запустит выбор игроков.';
  else if (S === 'pdraft') h = canPick() ? 'Ваш ход: выберите игрока в свою команду.' : 'Капитаны по очереди выбирают игроков.';
  else if (S === 'wait') h = host ? 'Нажмите «Начать драфт», когда все готовы.' : 'Скоро начнётся драфт героев.';
  else if (S === 'draft') h = room.paused ? 'Драфт на паузе.' : canAct() ? 'Ваш ход: выберите героя и подтвердите.' : 'Идёт драфт героев.';
  if (mp && mp.bench && S !== 'reg') h = `Вы ${mp.bench}-й в запасе. ${mp.ready ? 'Освободится место, и вы зайдёте автоматически.' : 'Подтвердите, что вы здесь.'}`;
  else if (S === 'done') h = 'Нажмите «Это я» у своего героя и заходите по коду.';
  return `<nav class="stepsb" aria-label="Этапы комнаты"><ol>${L.map((x, i) => `<li class="${i < ci ? 'past' : i === ci ? 'now' : ''}"${i === ci ? ' aria-current="step"' : ''}><span>${i + 1}</span>${x[1]}</li>`).join('')}</ol><p class="stepsh${/^Ваш ход|Подтвердите/.test(h) ? ' me' : ''}">${h}</p></nav>`;
}
/* мини-карточка игрока по нажатию на ник в комнате */
const PCC = {};
async function pcardShow(a, acc) {
  pcardClose();
  const r = a.getBoundingClientRect(), box = document.createElement('div');
  box.className = 'pcpop'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Карточка игрока');
  box.style.top = (window.scrollY + r.bottom + 8) + 'px'; box.style.left = Math.max(8, Math.min(window.scrollX + r.left, window.scrollX + document.documentElement.clientWidth - 308)) + 'px';
  const paint = () => {
    const d = sd(acc) || {}, j = PCC[acc], T = j && j.total, g = T ? T.g : 0;
    const fav = j ? (j.fav || []).map(id => HID[id] ? em(HID[id], 'xs') : '').join('') : '';
    box.innerHTML = `<div class="pch"><b>${esc(a.textContent)}</b>${d.rank ? `<span class="mu sm">${esc(d.rank.name)}</span>` : ''}</div>
      ${j ? (g ? `<div class="pcs"><span><b class="${pct(T.w, g) >= 50 ? 'okc' : 'bad'}">${pct(T.w, g)}%</b><i>побед</i></span><span><b>${g}</b><i>${plural(g, 'игра', 'игры', 'игр')}</i></span><span><b>${kdaOf(T)}</b><i>KDA</i></span><span><b>${T.mvp || 0}</b><i>MVP</i></span></div>` : '<p class="mu sm">В кастомках ещё не играл.</p>') + (fav ? `<div class="pcf"><span class="mu sm">Любимые</span><span class="tops">${fav}</span></div>` : '') : '<p class="mu sm">Загружаем…</p>'}
      <a class="btn small" href="/p/${acc}" target="_blank" rel="noopener">Открыть профиль</a>`;
  };
  paint(); document.body.appendChild(box);
  if (!PCC[acc]) { const j = await api('/api/stats/player/' + acc); if (j && !j.error) PCC[acc] = j; if (box.isConnected) paint(); }
}
function pcardClose() { document.querySelectorAll('.pcpop').forEach(x => x.remove()); }
function regList() {
  const pl = poolL().slice().sort((a, b) => (a.at || 0) - (b.at || 0)), M = room.mainSize || 12;
  const out = [`Запись на кастомку #${code}${room.startAt ? ' · ' + mskTxt(room.startAt) : ''}`];
  pl.forEach((p, i) => {
    if (!i || i === M) out.push('', i ? 'Запасные:' : 'Основной состав:');
    out.push(`${i >= M ? i - M + 1 : i + 1}. ${p.nick}${p.note ? ' (' + p.note + ')' : ''}`);
  });
  out.push('', 'Записаться: ' + location.origin + '/r/' + code);
  return out.join('\n');
}
function render() {
  if (view !== 'room') return;
  const B = $('board'); if (!B) return;
  if (!room) { B.hidden = true; return; }
  const ae = document.activeElement;
  if (ae && ae.tagName === 'INPUT' && ae.closest('#lobbyC, #regC')) { pending = true; return; }
  pending = false;
  $('rstat').textContent = ST[room.status] || '';
  if (document.body.dataset.st === 'draft' && room.status === 'done') { window.scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' }); if (document.body.classList.contains('ny')) nyCheer(3500); }
  document.body.dataset.st = room.status;
  if ($('rimm')) $('rimm').hidden = !room.imm;
  if ($('strmb')) $('strmb').hidden = !(canHostReg() || (me.acc && FLAGS.streamers[me.acc]));
  turnAlert();
  const vs = Array.isArray(room.viewers) ? room.viewers : [];
  $('viewers').innerHTML = vs.slice(0, 8).map(v => (safeUrl(v.avatar) ? `<img class="av" src="${esc(v.avatar)}" alt="" title="${esc(v.nick)}">` : '')).join('') + `<span class="n">на странице: ${vs.length}</span>`;
  coinCheck(); adregShow(); rmsgShow();
  { const hp = $('hostP'); if (hp) hp.hidden = $('adregC').hidden && $('rmsgC').hidden; }
  { const sh = stepsHTML(); const sc = $('stepsC'); if (sc && sc.innerHTML !== sh) sc.innerHTML = sh; if (sc) sc.hidden = !sh; }
  { const fh = fileHTML(), fc = $('fileC'); if (fc) { if (fc.innerHTML !== fh) fc.innerHTML = fh; fc.hidden = !fh; } fileAsk(); }
  const tb = tbarHTML(); $('tbar').innerHTML = tb; $('tbar').hidden = !tb;
  const ph = pairsHTML(); if ($('pairsC').innerHTML !== ph) $('pairsC').innerHTML = ph; $('pairsC').hidden = !ph;
  if (ph && room.pairs) { const k = code + ':' + room.pairs.n; if (pairsSeen !== k) { pairsSeen = k; if (Date.now() + offset - room.pairs.at < 15e3) { const el = $('pairsC').firstElementChild; if (el) { el.classList.remove('fresh'); void el.offsetWidth; el.classList.add('fresh'); } } } }
  const isReg = room.status === 'reg';
  $('regC').hidden = !isReg; B.hidden = isReg; benchPaint();
  if (isReg) { $('regC').innerHTML = regHTML(); return; }
  $('tA').innerHTML = teamHTML('A'); $('tB').innerHTML = teamHTML('B');
  const done = room.status === 'done';
  $('draftC').hidden = done; $('lobbyC').hidden = !done; $('board').classList.toggle('dn', !!done);
  if (done) { $('lobbyC').innerHTML = lobbyHTML() + voteHTML(); return; }
  const pdp = pdPhase();
  $('heroC').hidden = pdp; $('pdC').hidden = !pdp; $('board').classList.toggle('gp', !!pdp);
  if (pdp) {
    const ps = ppicks().length;
    if (ps !== lastPSeen) { if (lastPSeen >= 0 && room.lastAutoP === ps - 1 && ps > lastPSeen) toast('Время вышло: игрок выбран случайно'); lastPSeen = ps; }
    const th = room.status === 'pdraft' ? '' : turnHTML(); $('turn').innerHTML = th; $('turn').hidden = !th;
    $('track').innerHTML = pchips();
    $('pdC').innerHTML = poolHTML();
    $('act').innerHTML = actHTML(); $('act').classList.toggle('myturn', canPick());
    paintTimer();
    return;
  }
  const step = acts().length;
  if (step !== lastStepSeen) { hoverSent = null; if (sel && taken().has(sel)) sel = null; if (lastStepSeen >= 0 && room.lastAuto === step - 1) toast('Время вышло: ход сделан автоматически'); lastStepSeen = step; }
  if (!canAct()) sel = null;
  const th = room.status === 'draft' ? '' : turnHTML(); $('turn').innerHTML = th; $('turn').hidden = !th;
  $('track').innerHTML = chips(eseq(), acts(), acts().length);
  $('grid').innerHTML = gridHTML();
  $('sugg').innerHTML = suggestHTML();
  $('act').innerHTML = actHTML(); $('act').classList.toggle('myturn', canAct());
  $('gridnote').textContent = 'Двойной клик по герою сразу подтверждает ход.'; if (false) $('gridnote').textContent = ` Героев: ${H.length}. Двойной клик по герою сразу подтверждает ход. Процент в углу — винрейт героя в обычных матчах, ★ — кто из команды на нём играет.${me.steam && canAct() ? ' Под героями ваша статистика из Deadlock API.' : ''}`;
  paintTimer();
}
function paintTimer() {
  const rs = $('rcsec'); if (rs) { const l = rcLeft(); rs.textContent = mmss(l); rs.classList.toggle('low', l < 30e3); if (!l && room && room.rc && !room.rc.done) rs.textContent = '0:00'; }
  if (!room || (room.status !== 'draft' && room.status !== 'pdraft') || !room.timer) return;
  const tot = room.timer * 1000, left = Math.max(0, (Number(room.turnAt) || 0) + tot - nowS());
  const r = $('tring'), s = $('tsec'), t = turnT(), bl = left > 0 ? 0 : bankLeft(t), full = (room.reserve || 0) * 1000, inRes = left <= 0 && bl > 0;
  if (r) r.style.strokeDashoffset = String(169.6 * (1 - (inRes ? bl / (full || 1) : left / tot)));
  if (s) s.textContent = inRes ? mmss(bl) : Math.ceil(left / 1000);
  const bi = document.querySelector('.tbi'); if (bi) { bi.classList.toggle('res', inRes); bi.classList.toggle('low', inRes ? bl <= 15e3 : left <= 10e3 && !(room.bank && bankLeft(t) > 0)); }
  for (const x of ['A', 'B']) { const e = $('bank' + x); if (e) { const v = bankLeft(x); e.textContent = mmss(v); e.parentElement.classList.toggle('on', inRes && x === t); e.parentElement.classList.toggle('out', v <= 0); } }
}
setInterval(() => { if (view === 'room') paintTimer(); }, 250);
function hdrH() { const b = document.querySelector('body>.bar'); if (b) document.documentElement.style.setProperty('--hdrh', b.offsetHeight + 'px'); }
window.addEventListener('resize', hdrH); setTimeout(hdrH, 0); setTimeout(hdrH, 1500);
function lock(h) { if (!canAct()) return; const c = curStep(); if (!c || (c[0] === 'p' && !h)) return; act({ type: 'lock', hero: h || null, step: acts().length }); sel = null; }
function summary() {
  const A = acts(), L = lob(), out = [`Deadlock: ${tname('A')} против ${tname('B')} (комната #${code})`, location.origin + '/r/' + code, ''];
  for (const t of ['A', 'B']) {
    out.push(`${tname(t)} (${SIDE[t]}):`);
    A.filter(a => a.t === t && a.s === 'p' && a.h).forEach((a, i) => { const s = L.slots && L.slots[t + i]; const d = s && sd(s.acc); out.push(`  ${HM[a.h].name}: ${s ? s.nick : '—'}${d && d.rank ? ' (' + d.rank.name + ')' : ''}`); });
    if (pdOn()) { const used = new Set(Object.values(L.slots || {}).map(x => x && x.uid)); const rest = teamUids(t).filter(u => !used.has(u)).map(pcard).filter(Boolean); if (rest.length) out.push(`  Без героя: ${rest.map(p => p.nick).join(', ')}`); }
    const b = A.filter(a => a.t === t && a.s === 'b'); if (b.length) out.push(`  Баны: ${b.map(a => (a.h ? HM[a.h].name : 'пропуск')).join(', ')}`);
    out.push('');
  }
  out.push(`Код лобби: ${L.code || '—'}`, `Регион: ${REG[L.region] || REG.eu}`); if (L.note) out.push(L.note);
  return out.join('\n');
}
async function copy(text, ok) { try { await navigator.clipboard.writeText(text); toast(ok); } catch (e) { $('mtext').value = text; $('modal').hidden = false; $('mtext').select(); } }
/* приглашение для Telegram: ссылка спрятана под названием. Где форматирование не вставляется, останется текст и ссылка */
async function copyInvite() {
  const url = location.origin + '/r/' + code, st = room && room.startAt, rg = room && room.reg;
  const name = rg ? 'Кастомка Deadlock' + (room.status === 'reg' ? ': запись открыта' : '') : 'Драфт Deadlock: заходите в комнату', when = rg && st ? mskTxt(st) : '';
  const tx = (rg && room.text) || '', text = [name, when, tx, url].filter(Boolean).join('\n'), html = `<a href="${esc(url)}">${esc(name)}</a>${when ? '<br>' + esc(when) : ''}${tx ? '<br>' + esc(tx) : ''}`, ok = 'Приглашение скопировано, вставьте его в Telegram';
  try { await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]); toast(ok); } catch (e) { copy(text, ok); }
}
async function saveNick(v) {
  const n = v.trim().slice(0, 24); if (!n || n === me.nick) return;
  const j = await api('/api/me', { nick: n });
  if (j.error) { toast(j.error); return; }
  me = j.user; toast('Ник сохранён');
}
async function needNick() {
  if (me.nick) return true;
  toast(me.steam ? 'Не удалось получить ник' : 'Введите ник вверху или войдите через Steam');
  const i = $('mynick'); if (i) i.focus();
  return false;
}

/* ---------- события ---------- */
document.addEventListener('click', async e => {
  const link = e.target.closest('a[data-link]');
  if (link && !e.ctrlKey && !e.metaKey && link.origin === location.origin) { e.preventDefault(); go(link.pathname + link.search); return; }
  const pn = view === 'room' ? e.target.closest('#app a.pnick') : null;
  if (pn && !e.ctrlKey && !e.metaKey) { const m2 = /\/p\/(\d+)/.exec(pn.getAttribute('href') || ''); if (m2) { e.preventDefault(); pcardShow(pn, Number(m2[1])); return; } }
  if (!e.target.closest('.pcpop')) pcardClose();
  const tile = e.target.closest('.tile[data-h]');
  if (tile && !tile.disabled) {
    if (!canAct()) { toast('Сейчас не ваш ход'); return; }
    sel = tile.dataset.h;
    document.querySelectorAll('.tile.sel').forEach(x => x.classList.remove('sel'));
    tile.classList.add('sel'); $('act').innerHTML = actHTML(); $('sugg').innerHTML = suggestHTML(); sendHover(sel); return;
  }
  const sgb = e.target.closest('[data-sg]');
  if (sgb) {
    if (!canAct()) { toast('Сейчас не ваш ход'); return; }
    sel = sgb.dataset.sg; $('grid').innerHTML = gridHTML(); $('sugg').innerHTML = suggestHTML(); $('act').innerHTML = actHTML(); sendHover(sel);
    const t = document.querySelector('.tile.sel'); if (t) t.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return;
  }
  const b = e.target.closest('[data-a]'); if (!b || b.disabled) return;
  const a = b.dataset.a, t = b.dataset.t;
  if (a === 'sq') { hSeq.push(b.dataset.v); hPre = 'custom'; $('fmt').value = 'custom'; seqPaint(); }
  else if (a === 'sqdel') { hSeq.pop(); hPre = 'custom'; $('fmt').value = 'custom'; seqPaint(); }
  else if (a === 'sqclr') { hSeq = []; hPre = 'custom'; $('fmt').value = 'custom'; seqPaint(); }
  else if (a === 'regopen') { if (await needNick()) regOpen(); }
  else if (a === 'regclose') regClose();
  else if (a === 'fileclose') fileClose();
  else if (a === 'gift') giftOpen();
  else if (a === 'giftclose') giftClose();
  else if (a === 'gifttap') giftTap();
  else if (a === 'giftmore') giftOpen();
  else if (a === 'yflip') yFlip(b);
  else if (a === 'yall') { const L = [...document.querySelectorAll('.yaw:not(.on)')]; L.forEach((x, i) => setTimeout(() => yFlip(x), calm() ? 0 : i * 70)); b.hidden = true; }
  else if (a === 'ypic') yearPic(b);
  else if (a === 'ylink') copy(location.origin + '/year/' + Number(b.dataset.acc), 'Ссылка скопирована');
  else if (a === 'ultracopy') copy('Game citadel/addons', 'Строка скопирована');
  else if (a === 'ultrafill') { $('furl').value = location.origin + ULTRA.file; $('fhow').value = ULTRA.how; $('fhow').hidden = false; }
  else if (a === 'prole') roleDo(b.dataset.r);
  else if (a === 'even') { b.disabled = true; const j = await act({ type: 'even' }); b.disabled = false; if (!j.error) toast('Команды собраны'); }
  else if (a === 'copystream') copy(location.origin + '/stream', 'Ссылка для OBS скопирована. Она одна на все кастомки');
  else if (a === 'fileedit') fileEdit();
  else if (a === 'filegot') { b.disabled = true; const j = await act({ type: 'gotfile' }); b.disabled = false; if (!j.error) { fileClose(); toast('Отмечено: файл установлен'); } }
  else if (a === 'filesave' || a === 'filedel') {
    const f = a === 'filedel' ? { url: '' } : fileVal(); b.disabled = true;
    const j = await api('/api/rooms/' + code + '/act', { type: 'file', file: f }); b.disabled = false;
    if (j.error) { $('fileerr').textContent = j.error; $('fileerr').hidden = false; } else { fileClose(); toast(f.url ? 'Файл приложен к игре' : 'Файл убран'); }
  }
  else if (a === 'regcreate') {
    const t = Number($('satt').value);
    if (t <= Date.now() + hoff) { $('satd').innerHTML = satDays(); satPaint(); $('regerr').textContent = 'Это время уже прошло, выберите другое'; $('regerr').hidden = false; return; }
    await createRoom(b, { reg: true, startAt: t, text: $('regtext').value.trim(), file: fileVal(), tg: !!($('regtg') && $('regtg').checked) });
  }
  else if (a === 'tgsend') { b.disabled = true; const j = await act({ type: 'tg' }); if (!j.error) toast('Карточка отправлена в Telegram'); }
  else if (a === 'tgcheck') { b.disabled = true; const j = await api('/api/admin/tg', {}); b.disabled = false; $('tgst').textContent = j.error || 'Бот подключён и может писать в «' + j.title + '»'; }
  else if (a === 'create') {
    const ni = $('mynick'); if (ni && ni.value.trim() && ni.value.trim() !== me.nick) await saveNick(ni.value);
    if (!(await needNick())) return;
    await createRoom(b, { reg: false });
  }
  else if (a === 'logout') { await api('/api/logout', {}); const j = await api('/api/me'); if (j.user) me = j.user; renderHeader(); render(); toast('Вы вышли из Steam-аккаунта'); }
  else if (a === 'role') { roleF = b.dataset.r; document.querySelectorAll('#rch .chip').forEach(x => x.classList.toggle('on', x.dataset.r === roleF)); $('grid').innerHTML = gridHTML(); }
  else if (a === 'copylink') copyInvite();
  else if (a === 'claim') { if (await needNick()) act({ type: 'claim', team: t }); }
  else if (a === 'free') act({ type: 'free', team: t });
  else if (a === 'coin') { coinAudioOn(); await act({ type: 'coin' }); }
  else if (a === 'start') act({ type: 'start' });
  else if (a === 'pstart') { const im = room && room.imm && room.status === 'gather'; if (im) b.disabled = true; const j = await act({ type: 'pstart' }); if (im) { b.disabled = false; if (!j.error) toast('Капитаны назначены по рангу'); } }
  else if (a === 'pend') act({ type: 'pend' });
  else if (a === 'pjoin') { if (await needNick()) act(preReg() ? { type: 'join', roles: myRoles() } : { type: 'pready', ready: true, roles: myRoles() }); }
  else if (a === 'open') { b.disabled = true; const j = await act({ type: 'open' }); if (!j.error) toast('Лобби создано: игроки подтверждают готовность'); else b.disabled = false; }
  else if (a === 'regdel') {
    if (regDelArm > Date.now()) { const j = await act({ type: 'delete' }); if (!j.error) go('/'); }
    else { regDelArm = Date.now() + 3000; render(); setTimeout(() => { if (view === 'room') render(); }, 3100); }
  }
  else if (a === 'bots') { const j = await act({ type: 'bots' }); if (!j.error) toast('Боты добавлены: за ботов-капитанов ходите вы'); }
  else if (a === 'unbots') act({ type: 'unbots' });
  else if (a === 'pairs') act({ type: 'pairs' });
  else if (a === 'adreg') adregDo();
  else if (a === 'tplsave') {
    const nm = (($('tpln') || {}).value || '').trim() || 'Шаблон ' + (tplGet().length + 1);
    const arr = tplGet().filter(t => t.name !== nm); arr.unshift({ name: nm, ...tplRead() }); tplSet(arr);
    $('tpl').innerHTML = tplOpts(); $('tpl').value = '0'; toast('Шаблон «' + nm + '» сохранён в этом браузере');
  }
  else if (a === 'tpldel') {
    const i = ($('tpl') || {}).value; if (i === '' || i == null) { toast('Сначала выберите шаблон'); return; }
    const arr = tplGet(); const [x] = arr.splice(Number(i), 1); tplSet(arr); $('tpl').innerHTML = tplOpts(); if ($('tpln')) $('tpln').value = ''; if (x) toast('Шаблон «' + x.name + '» удалён');
  }
  else if (a === 'autocap') { b.disabled = true; const j = await act({ type: 'autocap', mode: b.dataset.m }); b.disabled = false; if (!j.error) toast(b.dataset.m === 'rank' ? 'Капитаны: два самых высоких ранга' : 'Капитаны выбраны случайно'); }
  else if (a === 'vote') { const j = await act({ type: 'vote', uid: b.dataset.uid || '' }); if (!j.error) toast(b.dataset.uid ? 'Голос принят' : 'Голос снят'); }
  else if (a === 'adhero') { const id = ($('adheroq') || {}).value; if (!id) { toast('Выберите героя'); return; } const j = await adminAct('/api/admin/hero', { id, off: true }); if (j) { toast('Герой выключен на всём сайте'); loadFlags(); } }
  else if (a === 'adheroon') { const j = await adminAct('/api/admin/hero', { id: b.dataset.id, off: false }); if (j) { toast('Герой снова доступен'); loadFlags(); } }
  else if (a === 'adhost') { const j = await adminAct('/api/admin/hosts', { acc: Number(b.dataset.acc), nick: b.dataset.nick || '', on: b.dataset.on === '1' }); if (j) { toast(b.dataset.on === '1' ? 'Право хоста выдано' : 'Право хоста снято'); loadFlags(); } }
  else if (a === 'copycode') copy(lob().code || '', 'Код лобби скопирован');
  else if (a === 'seas') seasSet(b.dataset.s);
  else if (a === 'stdays') { stDays = Number(b.dataset.d) || 0; stS = ''; const q = ++stSeq, j = await api('/api/stats' + seasQ('days=' + stDays)); if (q === stSeq && j && !j.error) { SV = j; paintStats(); } }
  else if (a === 'adtab') { adTab = b.dataset.t; adTabsApply(); }
  else if (a === 'snowt') winterToggle();
  else if (a === 'sttab') { stTab = b.dataset.t; history.replaceState(null, '', '/stats' + (stTab === 'p' ? '' : '?t=' + stTab)); paintStats(); }
  else if (a === 'stsort') { const k = b.dataset.k; if (stSort === k) { if (stDir < 0) stDir = 1; else { stSort = ''; stDir = -1; } } else { stSort = k; stDir = -1; } paintStats(); }
  else if (a === 'favedit') { favEdit = true; paintProfile(); }
  else if (a === 'favcancel') { favEdit = false; paintProfile(); }
  else if (a === 'favsave') {
    const ids = [0, 1, 2].map(i => Number(($('fav' + i) || {}).value) || 0).filter(Boolean);
    const j = await api('/api/me/fav', { heroes: ids }); if (j.error) { toast(j.error); return; }
    PV.fav = j.fav.length ? j.fav : (PV.heroes || []).slice(0, 3).map(h => h.id); PV.favAuto = !j.fav.length; favEdit = false; paintProfile(); toast('Витрина сохранена');
  }
  else if (a === 'pause') { const on = b.dataset.on === '1'; act({ type: 'pause', on }).then(j => { if (j && !j.error) toast(on ? 'Драфт на паузе: таймер стоит' : 'Драфт продолжается'); }); }
  else if (a === 'remind') remindToggle();
  else if (a === 'nsreset') { const j = await adminAct('/api/admin/noshow', { acc: Number(b.dataset.acc), nick: b.dataset.nick || '' }); if (j) { toast('Неявки сброшены'); if (view === 'admin' && AD) paintAdmin(); if (view === 'stats' && PV) { PV.noshow = 0; if (PV.admin) PV.admin.nsUntil = 0; paintProfile(); } } }
  else if (a === 'rmsg') rmsgDo(false);
  else if (a === 'rmsgoff') rmsgDo(true);
  else if (a === 'reglist') copy(regList(), 'Список скопирован: вставьте его в Discord');
  else if (a === 'annx') { try { localStorage.setItem('annx', b.dataset.at); } catch (e) { /* нет хранилища */ } paintAnn(); }
  else if (a === 'annpub' || a === 'annoff') {
    const j = await adminAct('/api/admin/ann', a === 'annoff' ? { text: '' } : { text: ($('annt') || {}).value || '', url: ($('annu') || {}).value || '', days: Number(($('annd') || {}).value) || 0 });
    if (j) { toast(a === 'annoff' ? 'Объявление убрано' : 'Объявление опубликовано'); try { localStorage.removeItem('annx'); } catch (e) { /* нет хранилища */ } loadFlags(); }
  }
  else if (a === 'adbango') {
    const acc = Number(b.dataset.acc) || null, uid = b.dataset.uid || '', key = acc ? 'a:' + acc : 'u:' + uid;
    const sk = key.replace(/[^\w]/g, '_');
    const j = await adminAct('/api/admin/ban', { acc, uid, nick: b.dataset.nick || '', on: true, reason: ($('abr_' + sk) || {}).value || '', days: Number(($('abd_' + sk) || {}).value) || 0 });
    adBanArm = ''; if (view === 'admin' && AD) paintAdmin();
    if (j) toast('Игрок заблокирован на сайте');
  }
  else if (a === 'adbancancel') { adBanArm = ''; paintAdmin(); }
  else if (a === 'roomsback') { const n = await roomsRestore(true); toast(n ? 'Возвращено комнат: ' + n : 'Все комнаты из копии уже на сайте'); }
  else if (a === 'takstop') takStop();
  else if (a === 'tsclose') closeTakStop();
  else if (a === 'pready') { closeTakStop(); if (await needNick()) act({ type: 'pready', ready: b.dataset.v === '1' }); }
  else if (a === 'pleave') act({ type: 'leave' });
  else if (a === 'outme') { if (outArm > Date.now()) { outArm = 0; const j = await act({ type: 'leave' }); if (!j.error) toast('Вы вышли, вместо вас зашёл запасной'); } else { outArm = Date.now() + 5000; benchPaint(); setTimeout(() => { if (view === 'room' && room) benchPaint(); }, 5100); } }
  else if (a === 'subgo') { const u = $('subw').value; if (!u) { toast('Выберите, кого заменить'); return; } const who = $('subw').selectedOptions[0].text, nx = room.nextUp, j = await act({ type: 'sub', uid: u }); if (!j.error) toast(`${nx} играет вместо ${who}`); }
  else if (a === 'kick') act({ type: 'kick', uid: b.dataset.u });
  else if (a === 'ppick') act({ type: 'ppick', uid: b.dataset.u, step: ppicks().length });
  else if (a === 'lock') lock(sel);
  else if (a === 'skip') lock(null);
  else if (a === 'undo') act({ type: 'undo' });
  else if (a === 'del') {
    if (delArm > Date.now()) { const j = await act({ type: 'delete' }); if (!j.error) go('/'); }
    else { delArm = Date.now() + 3000; $('act').innerHTML = actHTML(); setTimeout(() => { if (view === 'room' && room && room.status !== 'done') $('act').innerHTML = actHTML(); }, 3100); }
  }
  else if (a === 'slot') { if (b.dataset.m === 'me' && !(await needNick())) return; act({ type: 'slot', key: b.dataset.k, mode: b.dataset.m }); }
  else if (a === 'ready') act({ type: 'ready', team: t });
  else if (a === 'copylobby') copy(summary(), 'Состав скопирован');
  else if (a === 'card') shareCard(b);
  else if (a === 'mute') { muted = !muted; try { localStorage.setItem('mute', muted ? '1' : '0'); } catch (e) { /* без сохранения */ } b.textContent = muted ? 'Звук выкл' : 'Звук вкл'; if (!muted) beep(); toast(muted ? 'Звук хода выключен' : 'Звук хода включён'); }
  else if (a === 'botlobby') { b.disabled = true; const j = await api('/api/rooms/' + code + '/botlobby', {}); if (j.error) { toast(j.error); b.disabled = false; } else toast('Лобби создано, код: ' + j.code); }
  else if (a === 'coinclose') closeCoin();
  else if (a === 'pmore') { pvN += 15; if (PV) paintProfile(); }
  else if (a === 'ptab') { const up = b.classList.contains('achr'); pvTab = b.dataset.t; if (PV) paintProfile(); if (up) document.querySelector('.pmainc').scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' }); }
  else if (a === 'adban') {
    const acc = Number(b.dataset.acc) || null, uid = b.dataset.uid || '', key = acc ? 'a:' + acc : 'u:' + uid, on = b.dataset.on === '1';
    if (on && view === 'admin') { adBanArm = key; paintAdmin(); const ri = $('abr_' + key.replace(/[^\w]/g, '_')); if (ri) ri.focus(); return; }
    adBanArm = '';
    const j = await adminAct('/api/admin/ban', { acc, uid, nick: b.dataset.nick || '', on });
    if (j) toast(on ? 'Игрок заблокирован на сайте' : 'Блокировка снята');
  }
  else if (a === 'closeall') {
    if (adCloseArm <= Date.now()) { adCloseArm = Date.now() + 4000; paintAdmin(); setTimeout(() => { if (view === 'admin' && AD) paintAdmin(); }, 4100); return; }
    adCloseArm = 0;
    const j = await api('/api/admin/closeall', {});
    if (j.error) { toast(j.error); return; }
    roomsBackup(); paintAdmin(); toast(j.closed ? 'Закрыто комнат: ' + j.closed : 'Открытых комнат не было');
  }
  else if (a === 'admod') { const on = b.dataset.on === '1'; const j = await adminAct('/api/admin/mod', { acc: Number(b.dataset.acc), nick: b.dataset.nick || '', on }); if (j) toast(on ? 'Админка выдана' : 'Админка снята'); }
  else if (a === 'adnickset') { adNickEdit = b.dataset.k; adStrEdit = ''; const l = document.querySelector('.adl'); if (l) l.innerHTML = adList(); const i = document.querySelector('.adl .adb input'); if (i) { i.focus(); i.select(); } }
  else if (a === 'adnickcancel') { adNickEdit = ''; const l = document.querySelector('.adl'); if (l) l.innerHTML = adList(); }
  else if (a === 'adnicksave') {
    const src = $(b.dataset.src), acc = Number(b.dataset.acc);
    const j = await api('/api/admin/nick', { acc, nick: src ? src.value : '' });
    if (j.error) { toast(j.error); return; }
    keepAdmin(j.state); adNickEdit = '';
    for (const x of AD.people || []) if (x.acc === acc) { x.siteNick = j.nick; x.nick = j.nick || x.steamName || x.nick; }
    if (stats[acc]) delete stats[acc];
    paintAdmin(); toast(j.nick ? 'Ник на сайте: ' + j.nick : 'Ник на сайте сброшен');
  }
  else if (a === 'adstrset') { adStrEdit = b.dataset.k; paintAdmin(); const i = document.querySelector('.adb input'); if (i) i.focus(); }
  else if (a === 'adstrsave') { const src = $(b.dataset.src); const j = await adminAct('/api/admin/streamer', { acc: Number(b.dataset.acc), nick: b.dataset.nick || '', url: src ? src.value : '', on: true }); if (j) { adStrEdit = ''; if (view === 'admin') paintAdmin(); toast('Статус стримера сохранён'); } }
  else if (a === 'adstroff') { const j = await adminAct('/api/admin/streamer', { acc: Number(b.dataset.acc), on: false }); if (j) toast('Статус стримера снят'); }
  else if (a === 'addmatch') { const v = ($('addmid') || {}).value || ''; b.disabled = true; const j = await api('/api/stats/add', { id: v }); b.disabled = false; if (j.error) toast(j.error); else go('/m/' + j.id); }
  else if (a === 'rematch') { b.disabled = true; const j = await api('/api/rooms/' + code + '/rematch', {}); b.disabled = false; if (j.error) toast(j.error); else go('/r/' + j.code); }
  else if (a === 'mclose') $('modal').hidden = true;
});
document.addEventListener('dblclick', e => { const tile = e.target.closest('.tile'); if (tile && !tile.disabled && canAct()) { sel = tile.dataset.h; lock(sel); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape') pcardClose(); });
document.addEventListener('focusin', e => { if (e.target && e.target.id === 'hsearch') hsLoad(); });
document.addEventListener('submit', e => { if (e.target && e.target.id === 'hsf') { e.preventDefault(); hsGo(); } });
document.addEventListener('change', e => { if (e.target && e.target.id === 'hsearch' && HSN && HSN.some(x => x.nick === e.target.value)) hsGo(); });
document.addEventListener('input', e => { if (e.target.id === 'furl' && e.target.value.trim()) $('fhow').hidden = false; if (e.target.id === 'q') { q = e.target.value; $('grid').innerHTML = gridHTML(); } if (e.target.id === 'stq' && SV) { stQ = e.target.value; const sb = $('stbody'); if (sb) sb.innerHTML = stPlayersRows(); } if (e.target.id === 'adq' && AD) { adQ = e.target.value; const l = document.querySelector('.adl'); if (l) l.innerHTML = adList(); } });
document.addEventListener('change', e => {
  /* выбор дня и времени — в окне записи */
  const el = e.target, id = el.id;
  if (id === 'mynick') saveNick(el.value);
  else if (id === 'satd') satPaint();
  else if (id === 'satt') satCard();
  else if (id === 'tpl') { const t = tplGet()[Number(el.value)]; if (el.value !== '' && t) { tplApply(t); if ($('tpln')) $('tpln').value = t.name; toast('Шаблон «' + t.name + '» применён'); } }
  else if (id === 'fmt') { hPre = el.value; if (PRE[hPre]) { hSeq = PRE[hPre][1].split(' '); seqPaint(); } }
  else if (el.dataset.slotname) act({ type: 'slot', key: el.dataset.slotname, mode: 'name', nick: el.value });
  else if (id === 'lcode') act({ type: 'lobby', code: el.value });
  else if (id === 'lreg') act({ type: 'lobby', region: el.value });
  else if (id === 'lnote') act({ type: 'lobby', note: el.value });
  else if (id === 'stmin') { stMin = el.checked; $('stbody').innerHTML = stPlayersRows(); }
  else if (id === 'stfa') { stFA = el.value; paintStats(); }
  else if (id === 'stfh') { stFH = el.value; paintStats(); }
  else if (id === 'pnote') act({ type: 'pnote', note: el.value }).then(j => { if (j && !j.error) toast(el.value.trim() ? 'Пожелание сохранено' : 'Пожелание убрано'); });
});
document.addEventListener('focusout', () => { setTimeout(() => { if (pending) render(); }, 0); });
document.addEventListener('submit', e => {
  if (e.target.id === 'joinf') { e.preventDefault(); const c = $('jcode').value.trim().toUpperCase().replace(/^#/, ''); if (/^[A-Z0-9]{4,6}$/.test(c)) go('/r/' + c); else toast('Код из 4–6 букв и цифр'); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && sel && canAct() && !/INPUT|SELECT|TEXTAREA|BUTTON|A/.test((document.activeElement && document.activeElement.tagName) || '')) { e.preventDefault(); lock(sel); }
  if (e.key === 'Enter' && e.target && e.target.id === 'adregq') { e.preventDefault(); adregDo(); }
  if (e.key === 'Enter' && e.target && e.target.id === 'rmsgq') { e.preventDefault(); rmsgDo(false); }
  if (e.key === 'Enter' && e.target && e.target.id === 'pnote') { e.preventDefault(); e.target.blur(); }
  if (e.key === 'Enter' && e.target && /^adn_/.test(e.target.id || '')) { const sb = e.target.parentElement.querySelector('[data-a="adnicksave"]'); if (sb) sb.click(); }
  if (e.key === 'Escape') { closeTakStop(); $('modal').hidden = true; const cx = document.querySelector('.coin-x'); if (cx && !cx.disabled) closeCoin(); }
});
window.addEventListener('popstate', route);

(async () => {
  const [m, h] = await Promise.all([api('/api/me'), api('/api/heroes')]);
  if (m.user) me = m.user;
  loadFlags(); setInterval(loadFlags, 60e3); setInterval(() => { if (NEXT && NEXT.mine && view !== 'room') loadFlags(); }, 15e3);
  try { if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {}); } catch (e) { /* без установки */ }
  if (me.admin) { syncAdmin(); roomsRestore(false).then(() => setInterval(roomsBackup, 45e3)); }
  H = (Array.isArray(h.heroes) ? h.heroes : []).map(x => ({ ...x, i: inits(x.name) })).sort((a, b) => a.name.replace(/^The /, '').localeCompare(b.name.replace(/^The /, '')));
  HM = Object.fromEntries(H.map(x => [x.id, x]));
  HID = Object.fromEntries(H.filter(x => x.heroId).map(x => [x.heroId, x]));
  const sp = new URLSearchParams(location.search);
  if (sp.get('login')) { toast(sp.get('login') === 'ok' ? 'Вы вошли через Steam' : 'Не удалось войти через Steam, попробуйте ещё раз'); history.replaceState(null, '', location.pathname); }
  route();
})();
/* ---------- Новый год и зима ----------
   Зима (снег, снежные шапки): декабрь — февраль. Новый год (ёлка, еловая гирлянда, салют): 1 декабря — 14 января.
   Кнопка со снежинкой в шапке выключает всё сразу. */
function isWinter() { const m = new Date().getMonth(); return m === 11 || m <= 1; }
function isNY() { const d = new Date(), m = d.getMonth(); return m === 11 || (m === 0 && d.getDate() <= 14); }
function winterOn() { try { return localStorage.getItem('dlk_winter') !== '0'; } catch (e) { return true; } }
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
var snowRaf = 0, snowSized = false, dialKey = '', fwHome = null;
function winterApply() {
  const on = isWinter() && winterOn(), ny = on && isNY();
  document.body.classList.toggle('winter', on); document.body.classList.toggle('ny', ny);
  const btn = $('snowt'); if (btn) { const l = isNY() ? 'новогоднее' : 'зимнее'; btn.setAttribute('aria-pressed', String(on)); btn.title = (on ? 'Выключить ' : 'Включить ') + l + ' оформление'; }
  const bar = document.querySelector('body>.bar'), gar = document.querySelector('.garland');
  if (ny && !gar && bar) bar.insertAdjacentHTML('beforeend', '<div class="garland" aria-hidden="true"></div>'); else if (!ny && gar) gar.remove();
  let cv = $('snow');
  if (!on) { if (cv) cv.remove(); cancelAnimationFrame(snowRaf); snowRaf = 0; }
  else if (!cv) { cv = document.createElement('canvas'); cv.id = 'snow'; cv.setAttribute('aria-hidden', 'true'); const bd = document.querySelector('body>.backdrop'); if (bd) bd.after(cv); else document.body.prepend(cv); snowStart(cv); }
  nyScene(); dialPaint(true); hdrH(); giftSpot();
}
function winterToggle() {
  const on = !(isWinter() && winterOn()), l = isNY() ? 'Новогоднее' : 'Зимнее';
  try { localStorage.setItem('dlk_winter', on ? '1' : '0'); } catch (e) { /* нет хранилища */ }
  winterApply(); toast(l + (on ? ' оформление включено' : ' оформление выключено'));
}
/* гирлянда прячется, когда страницу листают: она не должна закрывать полосу хода */
let scrAt = 0, scrOn = false;
window.addEventListener('scroll', () => { scrAt = performance.now(); const on = window.scrollY > 24; if (on !== scrOn) { scrOn = on; document.body.classList.toggle('scr', on); } }, { passive: true });
const moving = () => performance.now() - scrAt < 140; // страницу листают прямо сейчас: рисовать в это время ничего не нужно

/* ёлка и салют стоят внутри картины с клубом: слой повторяет размеры фона, поэтому всё остаётся на своих местах при любой ширине */
function nyScene() {
  const bd = document.querySelector('body>.backdrop'); if (!bd) return;
  let sc = bd.querySelector('.nysc');
  if (view !== 'home' || !document.body.classList.contains('ny')) { if (sc) sc.remove(); if (fwHome) { fwHome.stop(); fwHome = null; } return; }
  if (sc) return;
  bd.insertAdjacentHTML('beforeend', '<div class="nysc"><canvas id="fw"></canvas><i class="nytree"></i><i class="nytree gl"></i></div>');
  if (!calm()) { fwHome = fireworks($('fw'), true); fwHome.loop(); }
}

/* часы до ближайшей кастомки. Если открыта запись с назначенным временем, считаем до неё; иначе до ближайшего воскресенья, 16:00 МСК.
   Круг — это неделя: 7 дней по 4 деления. Шар идёт по кругу и встаёт наверх к началу игры. */
const GAME_DAY = 0, GAME_HOUR = 16; // 0 — воскресенье; час по Москве
const MSK = 3 * 3600e3, WEEK = 7 * 864e5;
function gameTarget() {
  const now = Date.now() + hoff;
  if (NEXT && NEXT.startAt) return { at: NEXT.startAt, left: NEXT.startAt - now };
  const m = new Date(now + MSK); // часы Москвы в полях UTC
  let at = Date.UTC(m.getUTCFullYear(), m.getUTCMonth(), m.getUTCDate() + (GAME_DAY - m.getUTCDay() + 7) % 7, GAME_HOUR) - MSK;
  if (now >= at + (24 - GAME_HOUR) * 3600e3) at += WEEK;
  return { at, left: at - now };
}
/* Часы: латунный механизм в духе ар-деко. Двадцать восемь пластин — неделя по шесть часов, прошедшие заряжены зелёным светом, его несёт огонёк */
function dialSVG(p) {
  const P = (r, d) => { const t = (d - 90) * Math.PI / 180; return (200 + r * Math.cos(t)).toFixed(1) + ' ' + (200 + r * Math.sin(t)).toFixed(1); };
  const W = (r1, r2, x, y, k = 0) => `M${P(r2, x)}A${r2} ${r2} 0 0 1 ${P(r2, y)}L${P(r1, y - k)}A${r1} ${r1} 0 0 0 ${P(r1, x + k)}Z`; // пластина между двумя радиусами
  const N = 28, st = 360 / N, lit = Math.round(p * N), D = [0, 1, 2, 3, 4, 5, 6].map(n => n * 360 / 7);
  let on = '', off = '', rays = '', tick = '', crown = '', groove = '', studs = '', sig = '';
  for (let n = 0; n < N; n++) { const d = W(160.5, 175, n * st + 1.5, (n + 1) * st - 1.5, .25); if (n < lit) on += `<path d="${d}" opacity="${(.38 + .62 * (n + 1) / lit).toFixed(2)}"/>`; else off += d; }
  for (let n = 0; n < 36; n += 2) rays += W(30, 152, n * 10, n * 10 + 10);
  for (let n = 0; n < 84; n++) if (n % 12) tick += `M${P(n % 3 ? 150.5 : 147, n * 360 / 84)}L${P(154, n * 360 / 84)}`;
  // корона: длинные и короткие лучи, как на шпилях того времени; по бокам — сложенные крылья
  const ray = (d, h, w) => { crown += `M${P(188, d - w)}L${P(190 + h * .72, d - w * .55)}L${P(190 + h, d)}L${P(190 + h * .72, d + w * .55)}L${P(188, d + w)}Z`; groove += `M${P(192, d)}L${P(188 + h, d)}`; };
  [[0, 36, 3.1], [6, 19, 2.6], [11.6, 28, 2.8], [17.2, 15, 2.4], [22.4, 21, 2.5], [27.4, 11, 2.2], [31.8, 14, 2.1], [35.8, 7, 1.8]].forEach(([d, h, w], n) => { ray(d, h, w); if (n) ray(-d, h, w); });
  for (const s of [-1, 1]) for (let n = 0; n < 4; n++) { const y = 200 + (n - 1.5) * 9.5, h = [15, 24, 24, 15][n], x = 200 + s * 190; crown += `M${x} ${y - 3.4}L${x + s * h} ${y - 1.6}L${x + s * (h + 4)} ${y}L${x + s * h} ${y + 1.6}L${x} ${y + 3.4}Z`; }
  for (const d of D) studs += `<path transform="translate(${P(183.5, d)}) rotate(${d})" d="M0-7.5L5 0 0 7.5-5 0Z"/>`;
  // знаки между днями: простые фигуры, как гравировка
  const eye = 'M-7 0Q0-7 7 0 0 7-7 0M-2 0A2 2 0 1 0 2 0A2 2 0 1 0-2 0', tri = 'M-6 4.5L0-6 6 4.5ZM-3.4 1H3.4', G = [tri, '', '', eye, '', '', tri];
  D.forEach((d, n) => { if (![0, 3, 6].includes(n)) return; const m = d + 360 / 14; // только там, где нет текста
    sig += `<path transform="translate(${P(141, m)}) rotate(${m.toFixed(1)})" d="${G[n]}"/>`; });
  const o = p * 360, tail = Math.min(o, 34), T = (r, w) => `M${P(r, o)}A${r} ${r} 0 0 0 ${P(r + w, o - tail)}`;
  return `<defs>
    <radialGradient id="dlb"><stop offset="0" stop-color="#0b1512" stop-opacity=".93"/><stop offset=".7" stop-color="#08100d" stop-opacity=".9"/><stop offset="1" stop-color="#050a08" stop-opacity=".95"/></radialGradient>
    <linearGradient id="dlm" x1=".15" y1="0" x2=".85" y2="1"><stop offset="0" stop-color="#f0dba6"/><stop offset=".22" stop-color="#a27a3c"/><stop offset=".45" stop-color="#dcb974"/><stop offset=".7" stop-color="#5d431c"/><stop offset="1" stop-color="#b98f4b"/></linearGradient>
    <radialGradient id="dls" gradientUnits="userSpaceOnUse" cx="200" cy="200" r="177"><stop offset=".905" stop-color="#2c4a17"/><stop offset=".95" stop-color="#b7d865"/><stop offset=".975" stop-color="#7ea63a"/><stop offset="1" stop-color="#2c4a17"/></radialGradient>
    <radialGradient id="dlg"><stop offset="0" stop-color="#e4f7b4" stop-opacity=".9"/><stop offset=".3" stop-color="#a6d352" stop-opacity=".5"/><stop offset="1" stop-color="#6fa832" stop-opacity="0"/></radialGradient>
    <radialGradient id="dll" cx=".5" cy="1" r=".75"><stop offset="0" stop-color="#9cc552" stop-opacity=".15"/><stop offset="1" stop-color="#9cc552" stop-opacity="0"/></radialGradient></defs>
    <path d="${crown}" fill="url(#dlm)" stroke="#2a1c08" stroke-width=".8"/><path d="${groove}" stroke="#3a270c" stroke-width="1.1" opacity=".75"/>
    <circle cx="200" cy="200" r="191" fill="url(#dlb)"/><path d="${rays}" fill="#e2bb6c" opacity=".045"/><circle cx="200" cy="200" r="152" fill="url(#dll)"/>
    <circle cx="200" cy="200" r="183.5" fill="none" stroke="url(#dlm)" stroke-width="13"/><g fill="none" stroke="#2a1c08"><circle cx="200" cy="200" r="190" stroke-width="1"/><circle cx="200" cy="200" r="187" stroke-width=".7" opacity=".7"/><circle cx="200" cy="200" r="180" stroke-width=".7" opacity=".7"/><circle cx="200" cy="200" r="177" stroke-width="1.2"/></g>
    <circle cx="200" cy="200" r="168" fill="none" stroke="#060b09" stroke-width="18"/><path d="${off}" fill="#1d2a24" stroke="#8f7440" stroke-width=".8" stroke-opacity=".7"/>
    <g fill="#9fdc4c" stroke="#a5d84f" stroke-width="8" stroke-linejoin="round" opacity=".1">${on}</g><g fill="url(#dls)" stroke="#d3ec8f" stroke-width=".5" stroke-opacity=".5">${on}</g>
    <circle cx="200" cy="200" r="157.5" fill="none" stroke="url(#dlm)" stroke-width="2.6"/><path d="${tick}" stroke="#d9b56f" stroke-width="1" opacity=".55"/>
    <g fill="#1a1207" stroke="#fbe9b7" stroke-width="1.3">${studs}</g><g fill="none" stroke="#d9b56f" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" opacity=".5">${sig}</g>
    <g fill="none" stroke="#dcff97" stroke-linecap="round"><path d="${T(167.5, 0)}" stroke-width="9" opacity=".16"/><path d="${T(170, 9)}" stroke-width="2.4" opacity=".55"/><path d="${T(164, -6)}" stroke-width="1.6" opacity=".4"/></g>
    <g transform="translate(${P(168, o)})"><circle r="30" fill="url(#dlg)"/><circle r="12.5" fill="#101a10" stroke="url(#dlm)" stroke-width="3"/><circle r="8.6" fill="#6f9c33"/><circle r="6" fill="#cfe98a"/><circle cx="-1.6" cy="-1.8" r="2.8" fill="#fbffe6"/></g>`;
}
function dialPaint(force) {
  const dl = $('nydial'), cd = $('nycd'); if (!dl || !cd) return;
  const g = gameTarget(), p = Math.min(1, Math.max(0, 1 - g.left / WEEK)), live = g.left <= 0;
  const key = [g.at, live, Math.round(p * 400)].join();
  if (force || key !== dialKey) {
    dialKey = key; dl.innerHTML = dialSVG(p);
    const when = new Date(g.at).toLocaleString('ru-RU', { timeZone: 'Europe/Moscow', weekday: 'short', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).replace(' в ', ', ') + ' МСК';
    cd.innerHTML = live ? `<span>Кастомка</span><b>началась</b><small>${esc(when)}</small>` : `<span>До кастомки</span><b id="nyt" role="timer" aria-live="off"></b><small>${esc(when)}</small>`;
  }
  const t = $('nyt'); if (!t) return;
  const x = Math.max(0, Math.floor(g.left / 1000)), d = Math.floor(x / 86400), p2 = v => String(v).padStart(2, '0');
  // каждая цифра в своей ячейке: шрифт с цифрами разной ширины не дёргается каждую секунду
  const hms = [Math.floor(x % 86400 / 3600), Math.floor(x % 3600 / 60), x % 60].map(v => p2(v).split('').map(n => `<i>${n}</i>`).join('')).join('<u>:</u>');
  t.classList.toggle('w', d > 9);
  t.innerHTML = (d ? `${d} <em>${plural(d, 'день', 'дня', 'дней')}</em> ` : '') + hms;
}
/* если страница открыта в новогоднюю полночь, гремит большой салют */
let nyYear = new Date().getFullYear();
setInterval(() => {
  if (view === 'home') dialPaint();
  const y = new Date().getFullYear(); if (y !== nyYear) { nyYear = y; if (document.body.classList.contains('ny')) { toast(`С Новым ${y} годом!`); nyCheer(14000); } }
}, 1000);

/* салют. На главной он взлетает из-за крыш (контур неба снят с картины), в комнате — поверх страницы, когда драфт закончен */
const SKY = [441, 74, 857, 62, 857, 176, 845, 166, 832, 206, 795, 212, 778, 214, 776, 176, 769, 152, 757, 134, 752, 108, 748, 68, 744, 108, 738, 134, 726, 154, 722, 200, 712, 226, 700, 200, 686, 204, 670, 224, 668, 246, 652, 252, 645, 236, 632, 232, 620, 240, 617, 270, 592, 270, 578, 262, 566, 276, 558, 296, 538, 318, 522, 318, 518, 290, 507, 285, 492, 300, 478, 300, 474, 262, 460, 246, 446, 262, 441, 288];
const FWC = [['#FFE9B0', '#F2B84B'], ['#FFD0C8', '#E2364A'], ['#D9FFE9', '#3FBF86'], ['#FFFFFF', '#C9DDEA']];
function fireworks(cv, scene) {
  const x = cv.getContext('2d'); let W = 0, H = 0, k = 1, S = [], raf = 0, last = 0, tm = 0, end = 0;
  const size = () => { const r = cv.getBoundingClientRect(); W = cv.width = Math.max(1, Math.round(r.width)); H = cv.height = Math.max(1, Math.round(r.height)); k = scene ? W / 417 : 1; };
  const clip = () => { x.beginPath(); for (let i = 0; i < SKY.length; i += 2) x.lineTo((SKY[i] - 441) * k, (SKY[i + 1] - 62) * k); x.closePath(); x.clip(); };
  const burst = (X, Y, c, sc) => {
    const n = Math.round(46 + Math.random() * 26), v0 = (1.5 + Math.random() * 0.7) * sc, ring = Math.random() < 0.25, willow = !ring && Math.random() < 0.35;
    for (let i = 0; i < n; i++) { const a = i / n * 6.283 + Math.random() * 0.1, v = v0 * (ring ? 1 : Math.sqrt(0.12 + 0.88 * Math.random())); S.push({ x: X, y: Y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: willow ? 0.022 : 0.013, d: willow ? 0.972 : 0.965, l: 1, f: (willow ? 0.0085 : 0.0125) * (0.8 + Math.random() * 0.5), c: Math.random() < 0.3 ? c[0] : c[1], w: scene ? 1.3 : 2 }); }
  };
  const rocket = () => { const sc = scene ? 0.62 * k : Math.min(3, Math.max(1.5, W / 480)), X = scene ? (470 + Math.random() * 235 - 441) * k : W * (0.12 + Math.random() * 0.76), Y = scene ? (102 + Math.random() * 72 - 62) * k : H * (0.12 + Math.random() * 0.33), y0 = scene ? 230 * k : H, t = 46; S.push({ x: X + (Math.random() - 0.5) * 16, y: y0, vx: 0, vy: -(y0 - Y) / t, g: 0, d: 1, l: 1, f: 1 / t, c: '#FFE2A6', w: 1.2, up: () => burst(X, Y, FWC[Math.floor(Math.random() * FWC.length)], sc) }); };
  const step = t => {
    raf = 0; if (!cv.isConnected) return;
    if (scene && moving()) { last = 0; raf = requestAnimationFrame(step); return; }
    const dt = last ? Math.min(2.5, (t - last) / 16.7) : 1; last = t;
    x.save(); if (scene) clip();
    x.globalCompositeOperation = 'destination-out'; x.fillStyle = `rgba(0,0,0,${1 - Math.pow(0.9, dt)})`; x.fillRect(0, 0, W, H);
    x.globalCompositeOperation = 'lighter'; x.lineCap = 'round';
    const N = [];
    for (const p of S) {
      const ox = p.x, oy = p.y, dr = Math.pow(p.d, dt); p.vx *= dr; p.vy = p.vy * dr + p.g * dt * (scene ? 1 : 2); p.x += p.vx * dt; p.y += p.vy * dt; p.l -= p.f * dt;
      if (p.l <= 0) { if (p.up) p.up(); continue; }
      x.globalAlpha = p.up ? 0.55 : Math.min(1, p.l * 1.5) * (p.l < 0.35 ? 0.45 + Math.random() * 0.55 : 1); x.strokeStyle = p.c; x.lineWidth = p.w; x.beginPath(); x.moveTo(ox, oy); x.lineTo(p.x, p.y); x.stroke(); N.push(p);
    }
    S = N; x.restore();
    if (S.length) raf = requestAnimationFrame(step); else { last = 0; x.clearRect(0, 0, W, H); if (end && Date.now() > end) cv.remove(); }
  };
  const fire = n => { if (!cv.isConnected || document.hidden) return; if (!S.length) size(); for (let i = 0; i < n; i++) setTimeout(() => { rocket(); if (!raf) raf = requestAnimationFrame(step); }, i * 260); };
  return {
    loop() { const go = () => { if (!cv.isConnected) return; if (window.scrollY < 420) fire(1 + Math.floor(Math.random() * 2.4)); tm = setTimeout(go, 2600 + Math.random() * 3400); }; tm = setTimeout(go, 700); },
    show(ms) { end = Date.now() + ms; const go = () => { if (Date.now() > end - 1200) return; fire(2); tm = setTimeout(go, 620); }; go(); },
    stop() { clearTimeout(tm); cancelAnimationFrame(raf); raf = 0; S = []; },
  };
}
function nyCheer(ms) {
  if (calm() || document.querySelector('.fwfull')) return;
  const c = document.createElement('canvas'); c.className = 'fwfull'; c.setAttribute('aria-hidden', 'true'); document.body.appendChild(c);
  fireworks(c, false).show(ms); setTimeout(() => c.remove(), ms + 4000);
}
/* снег: дальние мелкие снежинки, ближние крупные и мягкие, лёгкий ветер */
function snowStart(cv) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const x = cv.getContext('2d'); let W = 0, H = 0, F = [];
  const sp = document.createElement('canvas'); sp.width = sp.height = 32;
  { const g = sp.getContext('2d'), rg = g.createRadialGradient(16, 16, 0, 16, 16, 16); rg.addColorStop(0, 'rgba(236,242,248,1)'); rg.addColorStop(0.45, 'rgba(226,234,242,.7)'); rg.addColorStop(1, 'rgba(220,230,240,0)'); g.fillStyle = rg; g.fillRect(0, 0, 32, 32); }
  const mk = any => { const z = Math.pow(Math.random(), 1.8); return { x: Math.random() * (W + 80) - 40, y: any ? Math.random() * H : -12, z, r: 0.7 + z * 1.6, v: 0.25 + z * 0.6, s: Math.random() * 6.28, sw: 0.15 + Math.random() * 0.35, a: 0.22 + z * 0.4 }; };
  const size = () => {
    const dpr = Math.min(1.25, window.devicePixelRatio || 1); W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); x.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round(Math.min(110, Math.max(30, W * H / 14000)));
    while (F.length < n) F.push(mk(true)); F.length = n;
    if (reduce) frame(0);
  };
  const frame = () => { x.clearRect(0, 0, W, H); for (const f of F) { x.globalAlpha = f.a; const d = f.r * 2; x.drawImage(sp, f.x - d, f.y - d, d * 2, d * 2); } x.globalAlpha = 1; };
  size(); if (!snowSized) { snowSized = true; window.addEventListener('resize', () => { const c = $('snow'); if (c && c._size) c._size(); }); }
  cv._size = size;
  if (reduce) return;
  let last = 0;
  const step = t => {
    snowRaf = requestAnimationFrame(step);
    if (document.hidden || moving()) { last = 0; return; }
    if (last && t - last < 30) return; // снегу хватает 30 кадров в секунду
    const dt = last ? Math.min(3, (t - last) / 16.7) : 1; last = t;
    const wind = Math.sin(t / 6000) * 0.25 + Math.sin(t / 2300) * 0.08;
    for (const f of F) { f.y += f.v * dt; f.s += 0.018 * dt; f.x += (Math.sin(f.s) * f.sw + wind * (0.4 + f.z)) * dt; if (f.y > H + 12 || f.x < -50 || f.x > W + 50) Object.assign(f, mk(false)); }
    frame();
  };
  snowRaf = requestAnimationFrame(step);
}

})();
