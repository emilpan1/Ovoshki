{
const APP_VER = '2026-12-17 · 2';
const { SPECIES, GROUPS, PLAN, ACT, PARTS, SYM, DIS } = DATA;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const pISO = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const MON = ['януари', 'февруари', 'март', 'април', 'май', 'юни', 'юли', 'август', 'септември', 'октомври', 'ноември', 'декември'];
const MONS = ['яну', 'фев', 'мар', 'апр', 'май', 'юни', 'юли', 'авг', 'сеп', 'окт', 'ное', 'дек'];
const WD = ['неделя', 'понеделник', 'вторник', 'сряда', 'четвъртък', 'петък', 'събота'];
const nice = s => { const d = pISO(s); const w = WD[d.getDay()]; return w[0].toUpperCase() + w.slice(1) + ', ' + d.getDate() + ' ' + MON[d.getMonth()] + (d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''); };
const short = s => { const d = pISO(s); return d.getDate() + ' ' + MON[d.getMonth()]; };
const addDays = (s, n) => { const d = pISO(s); d.setDate(d.getDate() + n); return iso(d); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
function toast(t, ms = 2600) { const el = document.createElement('div'); el.className = 'toast'; el.textContent = t; document.body.appendChild(el); setTimeout(() => el.remove(), ms); }
const LS = { get(k, d) { try { const v = localStorage.getItem('ovoshki.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('ovoshki.' + k, JSON.stringify(v)); } catch (e) { toast('Паметта е пълна — свали копие и изтрий стари снимки.'); } } };

/* ---------- данни ---------- */
let entries = LS.get('entries', []);
let myTrees = LS.get('trees', null);          // масив от id на видове; null = още не са избрани
let custom = LS.get('custom', []);            // [{id, name}] — други дървета
let mine = LS.get('mine', {});                // { stageId: 'моят препарат и доза' }
let vars = LS.get('vars', {});                // { speciesId: ['Попска', ...] } — сортове
// Градината на стопанина — зарежда се веднъж (добавя се към вече избраното)
if (!LS.get('preset1', false)) {
  const P1 = { kru: ['Попска', 'Пакхамс Триумф', 'Уилямс', 'Хардепондова масловка', 'Петровка', 'Калиманец'],
    yab: ['Грени Смит', 'Роял Гала', 'Фуджи', 'Златна превъзходна', 'Джонаголд', 'Карастоянка', 'Молиз Делишес', 'Муцу'],
    ore: [], les: [], bad: [], mus: [], sli: [], che: ['Ърли Лори', 'Лори Блум', 'Суитхарт'], pra: [], kai: [], smo: [], hur: ['Хира Таненаши'], dyu: [], kes: [], loz: [] };
  myTrees = [...new Set([...(myTrees || []), ...Object.keys(P1)])];
  for (const [k, l] of Object.entries(P1)) vars[k] = [...new Set([...(vars[k] || []), ...l])];
  LS.set('trees', myTrees); LS.set('vars', vars); LS.set('preset1', true);
}
const saveE = () => LS.set('entries', entries);
const allTrees = () => [...SPECIES, ...custom.map(c => ({ id: c.id, name: c.name, g: null }))];
const treeOf = id => allTrees().find(t => t.id === id);
const treeName = id => (treeOf(id) || { name: '?' }).name;
const mineTrees = () => (myTrees || []).map(treeOf).filter(Boolean);
const myGroups = () => { const g = [...new Set(mineTrees().map(t => t.g).filter(Boolean))]; return g.length ? g : Object.keys(GROUPS); };
const treesOfGroup = g => mineTrees().filter(t => t.g === g);
const groupLabel = g => { const t = treesOfGroup(g); return t.length ? t.map(x => x.name).join(', ') : GROUPS[g]; };

/* снимки — IndexedDB */
let dbp = null;
function db() { return dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open('ovoshki', 1); r.onupgradeneeded = () => r.result.createObjectStore('photos'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); })); }
async function phPut(id, blob) { const d = await db(); return new Promise((res, rej) => { const t = d.transaction('photos', 'readwrite'); t.objectStore('photos').put(blob, id); t.oncomplete = res; t.onerror = () => rej(t.error); }); }
async function phGet(id) { const d = await db(); return new Promise(res => { const r = d.transaction('photos').objectStore('photos').get(id); r.onsuccess = () => res(r.result || null); r.onerror = () => res(null); }); }
async function phDel(id) { const d = await db(); return new Promise(res => { const t = d.transaction('photos', 'readwrite'); t.objectStore('photos').delete(id); t.oncomplete = res; t.onerror = res; }); }
const urls = {};
async function phURL(id) { if (urls[id]) return urls[id]; const b = await phGet(id); return b ? (urls[id] = URL.createObjectURL(b)) : ''; }
// намалява снимката (по-малко място и по-бързо изпращане)
async function shrink(file, max, q) {
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(img.src);
  return new Promise(res => c.toBlob(res, 'image/jpeg', q));
}
const b64 = blob => new Promise(res => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.readAsDataURL(blob); });

/* ---------- навигация (бутонът „назад“ на телефона работи) ---------- */
let view = 'home', calM = new Date(), selDay = iso(new Date()), planSeg = 'spr', planG = null, filt = 'all', showN = 40;
const TITLES = { home: 'Дневник', cal: 'Календар', plan: 'Пръскане и дейности', dis: 'Болести', set: 'Настройки' };
function go(v, push = true) {
  view = v; if (push) history.pushState({ v }, ''); stopRec(); render(); window.scrollTo(0, 0);
}
history.replaceState({ v: 'home' }, '');
addEventListener('popstate', e => { if ($('sheetHost').innerHTML) { closeSheet(true); return; } go((e.state && e.state.v) || 'home', false); });
$('nav').querySelectorAll('button').forEach(b => b.onclick = () => go(b.dataset.v));
function render() {
  $('nav').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === view));
  $('title').textContent = TITLES[view];
  const mt = mineTrees(); $('sub').textContent = view === 'home' && mt.length ? (mt.length > 4 ? 'Овошки и лозе · ' + mt.length + ' вида' : mt.map(t => t.name).join(' · ')) : 'Овошки и лозе';
  ({ home: rHome, cal: rCal, plan: rPlan, dis: rDis, set: rSet })[view]();
}

/* ---------- диктовка ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, recBtn = null;
function stopRec() { if (rec) { try { rec.stop(); } catch (e) {} } rec = null; if (recBtn) recBtn.classList.remove('rec'); recBtn = null; }
const MIC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>';
function addMics(root) {
  root.querySelectorAll('[data-mic]').forEach(f => {
    const w = document.createElement('div'); w.className = 'mw'; f.parentNode.insertBefore(w, f); w.appendChild(f);
    if (!SR) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'mic'; b.innerHTML = MIC; b.setAttribute('aria-label', 'Диктувай'); w.appendChild(b);
    b.onclick = () => {
      if (recBtn === b) { stopRec(); return; }
      stopRec(); rec = new SR(); rec.lang = 'bg-BG'; rec.interimResults = false; rec.continuous = false; recBtn = b; b.classList.add('rec');
      rec.onresult = e => { const t = [...e.results].map(r => r[0].transcript).join(' ').trim(); if (t) { f.value = (f.value ? f.value.replace(/\s+$/, '') + ' ' : '') + t; f.dispatchEvent(new Event('input')); } };
      rec.onerror = ev => { if (ev.error === 'not-allowed') toast('Разреши микрофона за сайта.'); else if (ev.error === 'network') toast('За диктовка трябва интернет.'); };
      rec.onend = () => { if (recBtn === b) { b.classList.remove('rec'); recBtn = null; rec = null; } };
      try { rec.start(); } catch (e) { stopRec(); }
    };
  });
}

/* ---------- лист (форма отдолу) ---------- */
function openSheet(html, onReady) {
  $('sheetHost').innerHTML = `<div class="sheetbg"><div class="sheet">${html}</div></div>`;
  history.pushState({ v: view, sheet: 1 }, '');
  $('sheetHost').querySelector('.sheetbg').onclick = e => { if (e.target.classList.contains('sheetbg')) closeSheet(); };
  onReady && onReady($('sheetHost').querySelector('.sheet'));
}
function closeSheet(fromPop) { stopRec(); if (!$('sheetHost').innerHTML) return; $('sheetHost').innerHTML = ''; if (!fromPop) history.back(); }

/* ---------- кое е по план сега ---------- */
const curM = () => new Date().getMonth() + 1;
function stagesFor(month) { const out = []; for (const g of myGroups()) for (const s of PLAN[g]) if (s.m.includes(month)) out.push({ ...s, g }); return out; }
function actsFor(month) { const gs = myGroups(); return ACT[month].filter(([, g]) => !g.length || g.some(x => gs.includes(x))).map(([t]) => t); }
const mTags = m => m.map(x => `<span class="tag m${x === curM() ? ' cur' : ''}">${MONS[x - 1]}</span>`).join('');

/* ---------- ДНЕВНИК ---------- */
const TYPE = { spr: 'Пръскане', act: 'Дейност', obs: 'Наблюдение' };
const ICON = { spr: '💧', act: '✂️', obs: '🔍' };
function entHead(e) {
  if (e.type === 'spr') return ICON.spr + ' ' + (e.product || 'Пръскане') + (e.dose ? ' · ' + e.dose : '');
  if (e.type === 'act') return ICON.act + ' ' + (e.activity || 'Дейност');
  return ICON.obs + ' ' + (e.disease || 'Наблюдение');
}
const varsOf = (e, id) => (e.vars || []).filter(v => v.startsWith(id + '|')).map(v => v.split('|')[1]);
const treesText = e => e.trees.map(id => { const v = varsOf(e, id); return treeName(id) + (v.length ? ' (' + v.join(', ') + ')' : ''); }).join(', ');
function entBody(e) {
  const L = [treesText(e)];
  if (e.type === 'spr' && e.against) L.push('Срещу: ' + e.against);
  if (e.type === 'spr' && +e.phi > 0) L.push('Карантинен срок ' + e.phi + ' дни — бране след ' + short(addDays(e.date, +e.phi)));
  if (e.note) L.push(e.note);
  return L.join('\n');
}
function entHTML(e) { return `<div class="ent ${e.type}" data-id="${e.id}"><div class="tx"><div class="h">${esc(entHead(e))}</div><div class="d">${esc(entBody(e))}</div></div>${e.photo ? `<img data-ph="${e.photo}" alt="">` : ''}</div>`; }
function bindEnts(root) {
  root.querySelectorAll('.ent').forEach(el => el.onclick = () => entryForm(entries.find(x => x.id === el.dataset.id)));
  root.querySelectorAll('img[data-ph]').forEach(async im => { im.src = await phURL(im.dataset.ph); });
}
function treePicker(sel, onlyMine) {
  const all = allTrees(), mineIds = myTrees || [];
  const shown = onlyMine && mineIds.length ? all.filter(t => mineIds.includes(t.id) || sel.includes(t.id)) : all;
  const rest = all.filter(t => !shown.includes(t));
  const chip = (t, x) => `<button type="button" class="chip${sel.includes(t.id) ? ' on' : ''}${x ? ' hide xtra' : ''}" data-t="${t.id}">${esc(t.name)}</button>`;
  return `<div class="chips" id="tp">${shown.map(t => chip(t)).join('')}${rest.map(t => chip(t, 1)).join('')}${rest.length ? '<button type="button" class="chip" id="tpMore" style="border-style:dashed">+ други</button>' : ''}</div>`;
}
function bindPicker(root, onChange) {
  root.querySelectorAll('#tp .chip[data-t]').forEach(b => b.onclick = () => { b.classList.toggle('on'); onChange && onChange(); });
  const m = root.querySelector('#tpMore'); if (m) m.onclick = () => { root.querySelectorAll('#tp .xtra').forEach(x => x.classList.remove('hide')); m.remove(); };
}
function rHome() {
  const v = $('view'), today = iso(new Date());
  let h = '';
  if (!myTrees) {
    h += `<div class="card now"><h3>Добре дошъл!</h3><p class="tip" style="margin-bottom:10px">Избери какви дръвчета имаш — по тях ще ти показвам кога и с какво да пръскаш.</p>${treePicker([])}<div class="row"><button class="btn pri" id="saveT">Запази</button></div></div>`;
  }
  h += `<div class="quick"><button class="q-spr" data-new="spr"><i>💧</i>Пръскане</button><button class="q-act" data-new="act"><i>✂️</i>Дейност</button><button class="q-obs" data-new="obs"><i>🔍</i>Наблюдение</button></div>`;
  // карантинни срокове, които още текат
  const phis = entries.filter(e => e.type === 'spr' && +e.phi > 0 && addDays(e.date, +e.phi) > today).sort((a, b) => addDays(a.date, +a.phi).localeCompare(addDays(b.date, +b.phi)));
  if (phis.length) h += `<div class="warnbox">⚠️ ${phis.map(e => `<b>${esc(treesText(e))}</b> — не бери до ${short(addDays(e.date, +e.phi))} (${esc(e.product || 'пръскане')} на ${short(e.date)})`).join('<br>')}</div>`;
  if (myTrees) {
    const st = stagesFor(curM()), ac = actsFor(curM());
    h += `<div class="card now"><h3>Сега е време за (${MON[curM() - 1]})</h3>`;
    h += st.length ? st.map(s => `<div class="pl"><b>💧 ${esc(groupLabel(s.g))}: ${esc(s.phase)}</b><div class="vs">Срещу: ${esc(s.vs)}</div><div class="w">С: ${esc(mine[s.id] || s.with)}</div></div>`).join('') : '<div class="pl"><b>Няма пръскания по програмата този месец.</b></div>';
    if (ac.length) h += `<div class="pl"><b>✂️ Дейности</b>${ac.slice(0, 4).map(t => `<div class="w">• ${esc(t)}</div>`).join('')}</div>`;
    h += `<div class="row"><button class="btn sm" id="toPlan">Цялата програма</button></div></div>`;
  }
  const used = [...new Set(entries.flatMap(e => e.trees))];
  if (used.length > 1) h += `<div class="chips" style="margin:4px 0 4px"><button class="chip${filt === 'all' ? ' on' : ''}" data-f="all">Всички</button>${used.map(id => `<button class="chip${filt === id ? ' on' : ''}" data-f="${id}">${esc(treeName(id))}</button>`).join('')}</div>`;
  const list = entries.filter(e => filt === 'all' || e.trees.includes(filt)).sort((a, b) => b.date.localeCompare(a.date) || (b.ts || 0) - (a.ts || 0));
  if (!list.length) h += '<div class="empty">Още няма записи. Добави първото пръскане, дейност или наблюдение с бутоните горе.</div>';
  let last = '';
  for (const e of list.slice(0, showN)) { if (e.date !== last) { h += `<div class="dayh">${nice(e.date)}</div>`; last = e.date; } h += entHTML(e); }
  if (list.length > showN) h += `<div class="row"><button class="btn ghost" id="more">Покажи още (${list.length - showN})</button></div>`;
  v.innerHTML = h;
  v.querySelectorAll('[data-new]').forEach(b => b.onclick = () => entryForm(null, { type: b.dataset.new }));
  v.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { filt = b.dataset.f; rHome(); });
  if ($('more')) $('more').onclick = () => { showN += 40; rHome(); };
  if ($('toPlan')) $('toPlan').onclick = () => go('plan');
  if ($('saveT')) { bindPicker(v);
    $('saveT').onclick = () => { const s = [...v.querySelectorAll('#tp .chip.on')].map(b => b.dataset.t); if (!s.length) { toast('Избери поне едно.'); return; } myTrees = s; LS.set('trees', myTrees); render(); }; }
  bindEnts(v);
}

/* ---------- форма за запис ---------- */
const ACTS = ['Резитба', 'Торене', 'Поливане', 'Беритба', 'Присаждане', 'Окопаване', 'Засаждане', 'Варосване', 'Прореждане на плодовете', 'Друго'];
function entryForm(e, pre = {}) {
  const isNew = !e;
  e = e ? { ...e } : { id: uid(), type: pre.type || 'spr', date: pre.date || iso(new Date()), trees: pre.trees || (mineTrees().length === 1 ? [mineTrees()[0].id] : []), product: pre.product || '', dose: pre.dose || '', against: pre.against || '', phi: '', activity: '', disease: pre.disease || '', note: pre.note || '', photo: pre.photo || null };
  let photoBlob = pre.photoBlob || null;
  const disList = '<datalist id="dl-dis">' + DIS.map(d => `<option value="${esc(d.name)}">`).join('') + '</datalist>';
  openSheet(`<h2>${isNew ? 'Нов запис' : 'Запис'}</h2>
    <div class="seg" id="fType">${Object.keys(TYPE).map(k => `<button type="button" data-k="${k}" class="${e.type === k ? 'on' : ''}">${TYPE[k]}</button>`).join('')}</div>
    <div class="f"><label>Дата</label><input type="date" id="fDate" value="${e.date}"></div>
    <div class="f"><label>Дръвчета</label>${treePicker(e.trees, true)}</div>
    <div class="f" id="vpW"><label>Сортове (по желание — ако е само за някои)</label><div id="vp"></div></div>
    <div data-for="spr"><div class="f"><label>С какво (препарат)</label><input id="fProd" data-mic value="${esc(e.product)}" placeholder="напр. Бордолезов разтвор"></div>
      <div class="two"><div class="f"><label>Колко (доза)</label><input id="fDose" data-mic value="${esc(e.dose)}" placeholder="напр. 100 г на 10 л"></div>
      <div class="f"><label>Карантинен срок (дни)</label><input id="fPhi" type="number" inputmode="numeric" min="0" value="${esc(e.phi)}" placeholder="от етикета"></div></div>
      <div class="f"><label>Срещу какво</label><input id="fAg" data-mic list="dl-dis" value="${esc(e.against)}" placeholder="напр. струпясване, въшки"></div></div>
    <div data-for="act"><div class="f"><label>Дейност</label><select id="fAct">${ACTS.map(a => `<option${a === e.activity ? ' selected' : ''}>${a}</option>`).join('')}</select></div></div>
    <div data-for="obs"><div class="f"><label>Какво забеляза (болест, неприятел)</label><input id="fDis" data-mic list="dl-dis" value="${esc(e.disease)}" placeholder="напр. къдравост"></div>
      <div class="f"><label>Снимка</label><input type="file" id="fPh" accept="image/*"><img class="photo hide" id="fPrev" alt=""></div></div>
    <div class="f"><label>Бележка</label><textarea id="fNote" data-mic placeholder="по желание">${esc(e.note)}</textarea></div>${disList}
    <div class="row"><button class="btn pri" id="fSave">Запази</button><button class="btn ghost" id="fCancel">Откажи</button></div>
    ${isNew ? '' : '<div class="row"><button class="btn danger" id="fDel">Изтрий записа</button></div>'}`, sh => {
    addMics(sh);
    const showType = () => sh.querySelectorAll('[data-for]').forEach(d => d.classList.toggle('hide', d.dataset.for !== e.type));
    showType();
    sh.querySelectorAll('#fType button').forEach(b => b.onclick = () => { e.type = b.dataset.k; sh.querySelectorAll('#fType button').forEach(x => x.classList.toggle('on', x === b)); showType(); });
    let selV = new Set(e.vars || []);
    const drawV = () => {
      sh.querySelectorAll('#vp .chip.on').forEach(b => selV.add(b.dataset.v)); sh.querySelectorAll('#vp .chip:not(.on)').forEach(b => selV.delete(b.dataset.v));
      const ids = [...sh.querySelectorAll('#tp .chip.on')].map(b => b.dataset.t).filter(id => (vars[id] || []).length);
      $('vpW').classList.toggle('hide', !ids.length);
      $('vp').innerHTML = ids.map(id => `<div style="margin-bottom:6px"><div class="tip" style="font-style:normal;margin-bottom:3px">${esc(treeName(id))}</div><div class="chips">${vars[id].map(n => { const k = id + '|' + n; return `<button type="button" class="chip${selV.has(k) ? ' on' : ''}" data-v="${esc(k)}">${esc(n)}</button>`; }).join('')}</div></div>`).join('');
      sh.querySelectorAll('#vp .chip').forEach(b => b.onclick = () => b.classList.toggle('on'));
    };
    bindPicker(sh, drawV); drawV();
    const prev = $('fPrev');
    if (photoBlob) { prev.src = URL.createObjectURL(photoBlob); prev.classList.remove('hide'); }
    else if (e.photo) phURL(e.photo).then(u => { if (u) { prev.src = u; prev.classList.remove('hide'); } });
    $('fPh').onchange = async () => { const f = $('fPh').files[0]; if (!f) return; photoBlob = await shrink(f, 900, .75); prev.src = URL.createObjectURL(photoBlob); prev.classList.remove('hide'); };
    $('fCancel').onclick = () => closeSheet();
    if ($('fDel')) $('fDel').onclick = async () => { if (!confirm('Да изтрия ли записа?')) return; if (e.photo) await phDel(e.photo); entries = entries.filter(x => x.id !== e.id); saveE(); closeSheet(); render(); toast('Изтрит.'); };
    $('fSave').onclick = async () => {
      e.date = $('fDate').value || iso(new Date());
      e.trees = [...sh.querySelectorAll('#tp .chip.on')].map(b => b.dataset.t);
      if (!e.trees.length) { toast('Избери поне едно дръвче.'); return; }
      e.vars = [...sh.querySelectorAll('#vp .chip.on')].map(b => b.dataset.v).filter(v => e.trees.includes(v.split('|')[0]));
      e.product = $('fProd').value.trim(); e.dose = $('fDose').value.trim(); e.phi = $('fPhi').value.trim(); e.against = $('fAg').value.trim();
      e.activity = $('fAct').value; e.disease = $('fDis').value.trim(); e.note = $('fNote').value.trim();
      if (e.type === 'spr' && !e.product && !e.against) { toast('Напиши с какво или срещу какво си пръскал.'); return; }
      if (photoBlob && e.type === 'obs') { const pid = e.photo || 'p' + uid(); await phPut(pid, photoBlob); delete urls[pid]; e.photo = pid; }
      if (e.type !== 'obs' && e.photo) { await phDel(e.photo); e.photo = null; }
      e.ts = Date.now();
      const i = entries.findIndex(x => x.id === e.id); if (i >= 0) entries[i] = e; else entries.push(e);
      saveE(); closeSheet(); selDay = e.date; render(); toast('Записано.');
    };
  });
}

/* ---------- КАЛЕНДАР ---------- */
function rCal() {
  const v = $('view'), y = calM.getFullYear(), m = calM.getMonth(), today = iso(new Date());
  const first = new Date(y, m, 1), off = (first.getDay() + 6) % 7, n = new Date(y, m + 1, 0).getDate();
  const byDay = {}; for (const e of entries) (byDay[e.date] = byDay[e.date] || []).push(e);
  let g = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'нд'].map(w => `<div class="wd">${w}</div>`).join('');
  for (let i = 0; i < off; i++) g += '<button class="day out"></button>';
  for (let d = 1; d <= n; d++) {
    const s = y + '-' + pad(m + 1) + '-' + pad(d), es = byDay[s] || [];
    const types = [...new Set(es.map(e => e.type))];
    g += `<button class="day${s === today ? ' today' : ''}${s === selDay ? ' sel' : ''}" data-d="${s}">${d}<span class="dots">${types.map(t => `<i class="d-${t}"></i>`).join('')}</span></button>`;
  }
  const dl = (byDay[selDay] || []).sort((a, b) => (a.ts || 0) - (b.ts || 0));
  const st = myTrees ? stagesFor(m + 1) : [];
  v.innerHTML = `<div class="card"><div class="calh"><button id="pm">‹</button><b>${MON[m]} ${y}</b><button id="nm">›</button></div><div class="grid">${g}</div>
    <div class="legend"><span><i class="d-spr"></i>пръскане</span><span><i class="d-act"></i>дейност</span><span><i class="d-obs"></i>наблюдение</span></div></div>
    <div class="dayh">${nice(selDay)}</div>${dl.map(entHTML).join('') || '<div class="empty" style="padding:10px">Няма записи за този ден.</div>'}
    <div class="row" style="margin-bottom:14px"><button class="btn pri" id="addD">+ Добави за този ден</button></div>
    ${st.length ? `<div class="card"><h3>По програмата през ${MON[m]}</h3>${st.map(s => `<div class="pl"><b>${esc(groupLabel(s.g))}: ${esc(s.phase)}</b><div class="vs">Срещу: ${esc(s.vs)}</div><div class="w">С: ${esc(mine[s.id] || s.with)}</div></div>`).join('')}</div>` : ''}`;
  $('pm').onclick = () => { calM = new Date(y, m - 1, 1); rCal(); };
  $('nm').onclick = () => { calM = new Date(y, m + 1, 1); rCal(); };
  v.querySelectorAll('.day[data-d]').forEach(b => b.onclick = () => { selDay = b.dataset.d; rCal(); });
  $('addD').onclick = () => entryForm(null, { date: selDay });
  bindEnts(v);
}

/* ---------- ПРОГРАМА ЗА ПРЪСКАНЕ И ДЕЙНОСТИ ---------- */
function rPlan() {
  const v = $('view'), gs = myGroups();
  if (!planG || !gs.includes(planG)) planG = gs[0];
  let h = `<div class="seg"><button data-s="spr" class="${planSeg === 'spr' ? 'on' : ''}">Пръскания</button><button data-s="act" class="${planSeg === 'act' ? 'on' : ''}">Дейности</button></div>`;
  if (planSeg === 'spr') {
    h += `<div class="chips" style="margin-bottom:12px">${gs.map(g => `<button class="chip${g === planG ? ' on' : ''}" data-g="${g}">${esc(groupLabel(g))}</button>`).join('')}</div>`;
    h += PLAN[planG].map(s => `<div class="stage${s.m.includes(curM()) ? ' cur' : ''}"><div>${mTags(s.m)}</div><div class="ph">${esc(s.phase)}</div>
      <dl><dt>Срещу</dt><dd>${esc(s.vs)}</dd><dt>С какво</dt><dd>${esc(s.with)}</dd><dt>Колко</dt><dd>${esc(s.dose)}</dd>${s.note ? `<dt>Важно</dt><dd>${esc(s.note)}</dd>` : ''}</dl>
      ${mine[s.id] ? `<div class="mine"><b>Моят препарат и доза:</b> ${esc(mine[s.id])}</div>` : ''}
      <div class="row"><button class="btn sm" data-mine="${s.id}">${mine[s.id] ? 'Промени моя' : 'Моят препарат'}</button><button class="btn sm pri" data-do="${s.id}">Отбележи пръскане</button></div></div>`).join('');
    h += `<p class="tip" style="margin:6px 2px 14px">Програмата е ориентировъчна — фазата зависи от сорта и времето. Използвай само разрешени в България препарати, дозата и карантинният срок са на етикета. Не пръскай с инсектициди по време на цъфтеж — пазим пчелите.</p>`;
  } else {
    const gsAll = myGroups();
    h += Array.from({ length: 12 }, (_, i) => i + 1).map(mn => { const it = ACT[mn].filter(([, g]) => !g.length || g.some(x => gsAll.includes(x)));
      return `<details class="mon${mn === curM() ? ' cur' : ''}"${mn === curM() ? ' open' : ''}><summary><span style="text-transform:capitalize">${MON[mn - 1]}</span><span class="tag">${it.length}</span></summary><ul>${it.map(([t, g]) => `<li>${esc(t)}${g.length ? ' <span class="tag">' + g.map(x => esc(groupLabel(x).split(',')[0].split(' (')[0])).join(', ') + '</span>' : ''}</li>`).join('')}</ul></details>`; }).join('');
  }
  v.innerHTML = h;
  v.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { planSeg = b.dataset.s; rPlan(); });
  v.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { planG = b.dataset.g; rPlan(); });
  v.querySelectorAll('[data-mine]').forEach(b => b.onclick = () => {
    const s = PLAN[planG].find(x => x.id === b.dataset.mine);
    openSheet(`<h2>${esc(s.phase)}</h2><p class="tip" style="margin-bottom:10px">Запиши с какъв препарат и каква доза пръскаш ти — ще ги виждаш в програмата и в „Сега е време за“.</p>
      <div class="f"><label>Моят препарат и доза</label><textarea id="mTx" data-mic placeholder="напр. Шампион 30 г на 10 л">${esc(mine[s.id] || '')}</textarea></div>
      <div class="row"><button class="btn pri" id="mSave">Запази</button><button class="btn ghost" id="mCan">Откажи</button></div>`, sh => {
      addMics(sh); $('mCan').onclick = () => closeSheet();
      $('mSave').onclick = () => { const t = $('mTx').value.trim(); if (t) mine[s.id] = t; else delete mine[s.id]; LS.set('mine', mine); closeSheet(); rPlan(); };
    });
  });
  v.querySelectorAll('[data-do]').forEach(b => b.onclick = () => {
    const s = PLAN[planG].find(x => x.id === b.dataset.do), my = mine[s.id] || '';
    entryForm(null, { type: 'spr', trees: treesOfGroup(planG).map(t => t.id), product: my, against: s.vs.replace(/[A-ZА-Я]{4,}/g, w => w.toLowerCase()) });
  });
}

/* ---------- БОЛЕСТИ ---------- */
let dState = { blob: null, tree: '', extra: '', res: null, busy: false, err: '' };
let sState = { g: null, part: 'lis', sym: [] , q: '' };
const gkey = () => LS.get('gkey', '');
function rDis() {
  const v = $('view');
  if (!sState.g) sState.g = myGroups()[0];
  const r = dState.res;
  let h = `<div class="card"><h3>📷 Разпознай по снимка</h3>
    ${gkey() ? '<p class="tip">Снимай отблизо болното листо, плод или клонка, на светло.</p>' : '<div class="warnbox" style="margin:0 0 8px">За разпознаване по снимка трябва безплатен ключ от Google Gemini — виж <b>Настройки</b>. Дотогава ползвай „Определи по признаци“ по-долу.</div>'}
    <div class="row"><button class="btn pri" id="dCam">Снимай</button><button class="btn" id="dPick">Избери снимка</button></div>
    <input type="file" id="dCamF" accept="image/*" capture="environment" class="hide"><input type="file" id="dPickF" accept="image/*" class="hide">
    ${dState.blob ? `<img class="photo" id="dImg" alt="">
      <div class="f"><label>Кое дръвче е (по желание)</label><select id="dTree"><option value="">— не знам / друго —</option>${allTrees().map(t => `<option value="${t.id}"${dState.tree === t.id ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div>
      <div class="f"><label>Какво забелязваш (по желание)</label><input id="dExtra" data-mic value="${esc(dState.extra)}" placeholder="напр. от седмица, само по долните клони"></div>
      <div class="row"><button class="btn pri" id="dGo"${dState.busy ? ' disabled' : ''}>${dState.busy ? '<span class="spin"></span>Разпознавам…' : 'Разпознай'}</button></div>` : ''}
    ${dState.err ? `<div class="warnbox" style="margin:10px 0 0">${esc(dState.err)}</div>` : ''}
    ${r ? `<div class="res card" style="margin:12px 0 0;background:var(--soft);border-color:#cfe5c4"><h4>${esc(r.болест || 'Не е разпознато')}</h4><div class="sure">${esc(r.растение || '')}${r.сигурност ? ' · сигурност: ' + esc(r.сигурност) : ''}</div>
      ${r.признаци ? `<p><b>Признаци:</b> ${esc(r.признаци)}</p>` : ''}${r.причина ? `<p><b>Причина:</b> ${esc(r.причина)}</p>` : ''}
      ${r.какво_да_направя ? `<p><b>Какво да направиш:</b> ${esc(r.какво_да_направя)}</p>` : ''}${r.с_какво_да_пръскам ? `<p><b>С какво да пръскаш:</b> ${esc(r.с_какво_да_пръскам)}</p>` : ''}
      ${r.кога ? `<p><b>Кога:</b> ${esc(r.кога)}</p>` : ''}${r.внимание ? `<p><b>Внимание:</b> ${esc(r.внимание)}</p>` : ''}
      <p class="tip">Това е предположение по снимка. При съмнение покажи дървото на агроном. Дозата и карантинният срок — от етикета на препарата.</p>
      <div class="row"><button class="btn pri sm" id="dSave">Запази като наблюдение</button><button class="btn sm" id="dSpr">Запиши пръскане</button></div></div>` : ''}
  </div>`;
  // по признаци
  const syms = SYM[sState.part];
  h += `<div class="card"><h3>🌿 Определи по признаци</h3>
    <div class="lbl">Дръвче</div><div class="chips">${Object.keys(GROUPS).map(g => `<button class="chip${sState.g === g ? ' on' : ''}" data-sg="${g}">${esc(GROUPS[g].split(' (')[0])}</button>`).join('')}</div>
    <div class="lbl">Къде е проблемът</div><div class="chips">${Object.keys(PARTS).map(p => `<button class="chip${sState.part === p ? ' on' : ''}" data-sp="${p}">${PARTS[p]}</button>`).join('')}</div>
    <div class="lbl">Какво виждаш (избери едно или повече)</div><div class="chips">${syms.map(([k, t]) => `<button class="chip${sState.sym.includes(k) ? ' on' : ''}" data-ss="${k}">${t}</button>`).join('')}</div>
    <div id="sRes" style="margin-top:12px"></div></div>`;
  h += `<div class="card"><h3>📖 Всички болести и неприятели</h3><div class="f"><input id="dq" placeholder="Търси…" value="${esc(sState.q)}"></div><div id="dAll"></div></div>`;
  v.innerHTML = h;
  addMics(v);
  if (dState.blob) $('dImg').src = URL.createObjectURL(dState.blob);
  const pick = async inp => { const f = inp.files[0]; if (!f) return; dState.blob = await shrink(f, 1280, .82); dState.res = null; dState.err = ''; inp.value = ''; rDis(); };
  $('dCam').onclick = () => $('dCamF').click(); $('dPick').onclick = () => $('dPickF').click();
  $('dCamF').onchange = () => pick($('dCamF')); $('dPickF').onchange = () => pick($('dPickF'));
  if ($('dTree')) { $('dTree').onchange = () => dState.tree = $('dTree').value; $('dExtra').oninput = () => dState.extra = $('dExtra').value; }
  if ($('dGo')) $('dGo').onclick = diagnose;
  if ($('dSave')) $('dSave').onclick = () => entryForm(null, { type: 'obs', trees: dState.tree ? [dState.tree] : [], disease: r.болест || '', note: [r.с_какво_да_пръскам ? 'Пръскане: ' + r.с_какво_да_пръскам : '', r.кога ? 'Кога: ' + r.кога : ''].filter(Boolean).join('\n'), photoBlob: dState.blob });
  if ($('dSpr')) $('dSpr').onclick = () => entryForm(null, { type: 'spr', trees: dState.tree ? [dState.tree] : [], against: r.болест || '' });
  v.querySelectorAll('[data-sg]').forEach(b => b.onclick = () => { sState.g = b.dataset.sg; rDis(); });
  v.querySelectorAll('[data-sp]').forEach(b => b.onclick = () => { sState.part = b.dataset.sp; rDis(); });
  v.querySelectorAll('[data-ss]').forEach(b => b.onclick = () => { const k = b.dataset.ss; sState.sym = sState.sym.includes(k) ? sState.sym.filter(x => x !== k) : [...sState.sym, k]; b.classList.toggle('on'); symResults(); });
  symResults();
  const all = () => { const q = $('dq').value.trim().toLowerCase(); sState.q = q;
    $('dAll').innerHTML = DIS.filter(d => !q || (d.name + ' ' + d.d + ' ' + d.type).toLowerCase().includes(q)).map(d => `<details class="mon"${q ? ' open' : ''}><summary>${esc(d.name)}<span class="tag">${esc(d.type)}</span></summary><div style="padding:0 12px 4px">${disHTML(d).replace('class="dis"', 'class="dis" style="border:0;padding:6px 0"')}</div></details>`).join('') || '<p class="tip">Няма такава.</p>'; };
  $('dq').oninput = all; all();
}
function disHTML(d, score) {
  const hosts = d.g.length >= 12 ? 'всички' : d.g.map(g => GROUPS[g].split(' (')[0]).join(', ');
  return `<div class="dis">${score != null ? `<span class="score">${score}</span>` : ''}<h4>${esc(d.name)}</h4><div class="ty">${esc(d.type)} · ${esc(hosts)}</div>
    <p>${esc(d.d)}</p><p><b>Какво да правиш:</b> ${esc(d.t)}</p>${d.p ? `<p><b>Профилактика:</b> ${esc(d.p)}</p>` : ''}</div>`;
}
function symResults() {
  const el = $('sRes'); if (!el) return;
  if (!sState.sym.length) { el.innerHTML = '<p class="tip">Избери признаците, които виждаш.</p>'; return; }
  const res = DIS.map(d => { const hit = sState.sym.filter(s => d.s.includes(s)).length; return { d, hit, sc: hit / sState.sym.length + (d.g.includes(sState.g) ? .01 : 0) }; })
    .filter(x => x.hit && x.d.g.includes(sState.g)).sort((a, b) => b.sc - a.sc).slice(0, 4);
  el.innerHTML = res.length ? '<div class="lbl">Най-вероятно</div>' + res.map(x => disHTML(x.d, x.hit === sState.sym.length ? 'съвпада' : x.hit + ' от ' + sState.sym.length)).join('')
    : '<p class="tip">Не намерих болест с тези признаци за това дръвче. Пробвай с по-малко признаци или по снимка.</p>';
}

/* ---------- Google Gemini: разпознаване по снимка ---------- */
const GURL = 'https://generativelanguage.googleapis.com/v1beta/';
async function gModels(key) {
  const saved = LS.get('gmodel', '');
  let list = [];
  try {
    const r = await fetch(GURL + 'models?pageSize=200', { headers: { 'x-goog-api-key': key } });
    if (r.status === 400 || r.status === 401 || r.status === 403) throw new Error('KEY');
    const j = await r.json();
    list = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => m.name.replace('models/', ''))
      .filter(n => /flash/.test(n) && !/(live|tts|image|audio|omni|embed|translate|robot|computer|exp)/.test(n));
    const ver = n => parseFloat((n.match(/(\d+(?:\.\d+)?)/) || [0, 0])[1]);
    const pen = n => (/preview/.test(n) ? 2 : 0) + (/lite/.test(n) ? 1 : 0) + (/-\d{3}$|-\d{2}-\d{4}/.test(n) ? 1 : 0);
    list.sort((a, b) => pen(a) - pen(b) || ver(b) - ver(a));
  } catch (e) { if (e.message === 'KEY') throw e; }
  if (!list.length) list = ['gemini-3.5-flash', 'gemini-2.5-flash'];
  if (saved && list.includes(saved)) list = [saved, ...list.filter(x => x !== saved)];
  return list.slice(0, 5);
}
async function diagnose() {
  const key = gkey();
  if (!key) { dState.err = 'Няма ключ за Gemini. Добави го в Настройки — безплатен е.'; rDis(); return; }
  if (!navigator.onLine) { dState.err = 'Няма интернет. Използвай „Определи по признаци“.'; rDis(); return; }
  dState.busy = true; dState.err = ''; dState.res = null; rDis();
  const t = dState.tree ? treeOf(dState.tree) : null;
  const prompt = `Ти си опитен агроном и специалист по растителна защита в България. На снимката е част от овощно дърво или лоза${t ? ' (по думите на стопанина: ' + t.name + ')' : ''}.${dState.extra ? ' Стопанинът добавя: „' + dState.extra + '“.' : ''}
Днес е ${nice(iso(new Date()))}. Определи най-вероятната болест, неприятел или проблем (може да е и хранителен недостиг, слана, изгаряне от препарат или здраво растение).
Отговори САМО с JSON обект на български с полетата:
{"растение": "какво растение виждаш", "болест": "име на болестта/неприятеля или „Здраво растение“ или „Не е разпознато“", "сигурност": "висока, средна или ниска", "признаци": "какво виждаш на снимката, 1–2 изречения", "причина": "какво я причинява, кратко", "какво_да_направя": "практични мерки сега, 2–3 изречения", "с_какво_да_пръскам": "групи препарати или активни вещества, разрешени в ЕС (напр. меден препарат, сяра, дитианон); без търговски дози", "кога": "кога и колко пъти, според фазата на дървото", "внимание": "кратко напомняне — етикет, карантинен срок, пчели при цъфтеж; или при ниска сигурност — какво да снима още"}
Ако снимката не е на растение, кажи го в „болест“. Пиши кратко и ясно, като за човек, който не е специалист.`;
  try {
    const models = await gModels(key);
    const data = await b64(dState.blob);
    let res = null, lastErr = '';
    for (const m of models) {
      const r = await fetch(GURL + 'models/' + m + ':generateContent', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: 'image/jpeg', data } }] }], generationConfig: { temperature: 0.2, responseMimeType: 'application/json' } }) });
      if (r.ok) {
        const j = await r.json(); const txt = ((j.candidates || [])[0]?.content?.parts || []).map(p => p.text || '').join('');
        try { res = JSON.parse(txt.replace(/^```(json)?|```$/g, '').trim()); } catch (e) { res = { болест: 'Отговор', признаци: txt }; }
        LS.set('gmodel', m); break;
      }
      if (r.status === 400 || r.status === 401 || r.status === 403) { const j = await r.json().catch(() => ({})); lastErr = /key/i.test(JSON.stringify(j)) ? 'KEY' : 'Gemini отказа снимката.'; if (lastErr === 'KEY') break; continue; }
      lastErr = r.status === 429 ? 'Достигнат е безплатният лимит за момента. Опитай пак след малко (или утре).' : 'Gemini не отговори (' + r.status + ').';
    }
    if (!res) throw new Error(lastErr || 'Gemini не отговори.');
    dState.res = res;
  } catch (e) {
    dState.err = e.message === 'KEY' ? 'Ключът не е валиден. Провери го в Настройки.' : /fetch|network/i.test(e.message) ? 'Няма връзка с Gemini. Провери интернета.' : e.message;
  }
  dState.busy = false; rDis();
}

/* ---------- НАСТРОЙКИ ---------- */
function rSet() {
  const v = $('view'), sel = myTrees || [];
  v.innerHTML = `<div class="card set"><h3>Моите дръвчета</h3><p>По тях се показват програмата за пръскане и дейностите.</p>${treePicker(sel)}
      <div class="f inl" style="margin-top:10px"><input id="cName" placeholder="Друго дръвче (напр. Смокиня)"><button class="btn sm" id="cAdd">Добави</button></div>
      <div class="row"><button class="btn pri" id="tSave">Запази</button></div></div>
    <div class="card set"><h3>Сортове</h3><p>Сортовете ги избираш при записа, ако пръскането или дейността е само за някои от тях.</p>
      ${mineTrees().filter(t => (vars[t.id] || []).length).map(t => `<div style="margin:8px 0"><b style="font-size:14px">${esc(t.name)}</b><div class="chips" style="margin-top:4px">${vars[t.id].map((n, i) => `<button class="chip" data-dv="${t.id}" data-i="${i}">${esc(n)} ✕</button>`).join('')}</div></div>`).join('') || '<p>Още няма въведени сортове.</p>'}
      <div class="two" style="margin-top:8px"><div class="f"><select id="vSp">${mineTrees().map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select></div><div class="f"><input id="vName" data-mic placeholder="Нов сорт"></div></div>
      <div class="row" style="margin-top:0"><button class="btn sm" id="vAdd">Добави сорт</button></div></div>
    <div class="card set"><h3>Разпознаване по снимка (Google Gemini)</h3>
      <p>Безплатно е, нужен е само ключ. Как да си го вземеш:</p>
      <ol><li>Отвори <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a></li><li>Влез с Google (Gmail) акаунта си</li><li>Натисни <b>Create API key</b> (Създай ключ)</li><li>Копирай ключа и го постави тук</li></ol>
      <div class="f"><input id="gk" type="password" autocomplete="off" placeholder="AIza…" value="${gkey() ? '••••••••••' : ''}"></div>
      <div class="row"><button class="btn pri" id="gSave">Запази ключа</button><button class="btn" id="gTest">Провери</button><button class="btn ghost" id="gDel">Премахни</button></div>
      <p id="gMsg" style="margin-top:8px"></p>
      <p>Ключът остава само на този телефон. Снимките се изпращат към Google за разпознаване; при безплатния план Google може да ги използва за подобряване на услугите си.</p></div>
    <div class="card set"><h3>Резервно копие</h3><p>Записите и снимките са само на този телефон. Сваляй копие от време на време — с него ги прехвърляш и на друг телефон.</p>
      <div class="row"><button class="btn" id="exp">Свали копие</button><button class="btn" id="imp">Възстанови от копие</button></div><input type="file" id="impF" accept=".json,application/json" class="hide"><p id="bMsg" style="margin-top:8px"></p></div>
    <div class="card set"><h3>Важно</h3><p>Програмите и съветите са ориентировъчни. Използвай само препарати, разрешени в България, и спазвай дозата и карантинния срок от етикета.</p></div>
    <p class="ver">Версия ${APP_VER}</p>`;
  bindPicker(v); addMics(v);
  v.querySelectorAll('[data-dv]').forEach(b => b.onclick = () => { const id = b.dataset.dv, n = vars[id][+b.dataset.i]; if (!confirm('Да махна ли сорта „' + n + '“?')) return; vars[id].splice(+b.dataset.i, 1); LS.set('vars', vars); rSet(); });
  $('vAdd').onclick = () => { const id = $('vSp').value, n = $('vName').value.trim(); if (!id || !n) { toast('Напиши името на сорта.'); return; } vars[id] = [...new Set([...(vars[id] || []), n])]; LS.set('vars', vars); rSet(); toast('Добавен: ' + n); };
  $('cAdd').onclick = () => { const n = $('cName').value.trim(); if (!n) return; const on = [...v.querySelectorAll('#tp .chip.on')].map(b => b.dataset.t); const c = { id: 'c' + uid(), name: n }; custom.push(c); LS.set('custom', custom); myTrees = [...on, c.id]; LS.set('trees', myTrees); rSet(); toast('Добавено: ' + n); };
  $('tSave').onclick = () => { const s = [...v.querySelectorAll('#tp .chip.on')].map(b => b.dataset.t); if (!s.length) { toast('Избери поне едно.'); return; } myTrees = s; LS.set('trees', myTrees); toast('Запазено.'); render(); };
  $('gSave').onclick = () => { const k = $('gk').value.trim(); if (!k || /^•+$/.test(k)) { $('gMsg').textContent = 'Постави ключа в полето.'; return; } if (!/^AIza[\w-]{20,}$/.test(k)) { $('gMsg').textContent = 'Ключът трябва да започва с „AIza“.'; return; } LS.set('gkey', k); LS.set('gmodel', ''); $('gk').value = '••••••••••'; $('gMsg').textContent = 'Ключът е запазен на този телефон.'; };
  $('gDel').onclick = () => { LS.set('gkey', ''); $('gk').value = ''; $('gMsg').textContent = 'Ключът е премахнат.'; };
  $('gTest').onclick = async () => { const k = gkey(); if (!k) { $('gMsg').textContent = 'Първо запази ключ.'; return; } $('gMsg').innerHTML = '<span class="spin"></span>Проверявам…';
    try { const m = await gModels(k); $('gMsg').textContent = '✅ Ключът работи (модел: ' + m[0] + ').'; } catch (e) { $('gMsg').textContent = e.message === 'KEY' ? '❌ Ключът не е валиден.' : '❌ Няма връзка — провери интернета.'; } };
  $('exp').onclick = exportAll; $('imp').onclick = () => $('impF').click(); $('impF').onchange = importAll;
}
async function exportAll() {
  const photos = {};
  for (const e of entries) if (e.photo) { const b = await phGet(e.photo); if (b) photos[e.photo] = await b64(b); }
  const blob = new Blob([JSON.stringify({ app: 'ovoshki', v: 1, entries, trees: myTrees, custom, mine, vars, photos })], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'ovoshki-' + iso(new Date()) + '.json'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000); $('bMsg').textContent = 'Копието е свалено в „Изтегляния“. Не го качвай в GitHub или публични сайтове.';
}
async function importAll() {
  const f = $('impF').files[0]; if (!f) return;
  try {
    const j = JSON.parse(await f.text()); if (j.app !== 'ovoshki') throw 0;
    let n = 0; for (const e of j.entries || []) { const i = entries.findIndex(x => x.id === e.id); if (i >= 0) entries[i] = e; else entries.push(e); n++; }
    for (const [id, d] of Object.entries(j.photos || {})) { const bin = atob(d), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); await phPut(id, new Blob([u], { type: 'image/jpeg' })); }
    for (const c of j.custom || []) if (!custom.some(x => x.id === c.id)) custom.push(c);
    if (j.trees) myTrees = [...new Set([...(myTrees || []), ...j.trees])];
    mine = { ...(j.mine || {}), ...mine };
    for (const [k, l] of Object.entries(j.vars || {})) vars[k] = [...new Set([...(vars[k] || []), ...l])]; LS.set('vars', vars);
    saveE(); LS.set('custom', custom); LS.set('trees', myTrees); LS.set('mine', mine); render(); toast('Възстановени ' + n + ' записа.');
  } catch (e) { toast('Файлът не е валидно копие.'); }
  $('impF').value = '';
}

/* ---------- офлайн и обновяване ---------- */
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => {});
  let reloaded = false; const hadSW = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloaded || !hadSW) return; reloaded = true; location.reload(); });
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
render();
}
