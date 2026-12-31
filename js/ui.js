'use strict';
/* ============================================================
   Interface: teclado, mouse e toque; barras e botões do HUD;
   diálogos e painéis (ficha, ferreiro, pausa, derrota, vitória);
   tela de título e escolha de classe; laço principal.
   ============================================================ */

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---------- entrada ---------- */
const MOVE_KEYS = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' };
const Input = {
  mx: 0, my: 0, attack: false,
  buf: { dash: 0, s1: 0, s2: 0, potion: 0, interact: 0, attack: 0, sov: 0 },
  mode: 'keys',            // 'mouse': mira no cursor · 'keys': mira automática (teclado e toque)
  sx: 0, sy: 0, keys: new Set(), mouseDown: false, btnAttack: false, touch: false,
  joy: { id: null, x: 0, y: 0, ox: 0, oy: 0 },
  press(a) { this.buf[a] = 0.2; },
  take(a) { if (this.buf[a] > 0) { this.buf[a] = 0; return true; } return false; },
  tick(dt) {
    const k = this.keys;
    let x = (k.has('right') ? 1 : 0) - (k.has('left') ? 1 : 0), y = (k.has('down') ? 1 : 0) - (k.has('up') ? 1 : 0);
    if (x || y) { const l = Math.hypot(x, y); x /= l; y /= l; }
    else if (this.joy.id !== null) { x = this.joy.x; y = this.joy.y; }
    this.mx = x; this.my = y;
    this.attack = k.has('attack') || this.mouseDown || this.btnAttack || this.buf.attack > 0;   // o toque rápido fica guardado um instante
    for (const a in this.buf) if (this.buf[a] > 0) this.buf[a] -= dt;
  },
  clear() {
    this.keys.clear(); this.mouseDown = false; this.btnAttack = false; this.mx = this.my = 0;
    for (const a in this.buf) this.buf[a] = 0;
    this.joy.id = null; this.joy.x = this.joy.y = 0;
    const b = $('joy-base'); if (b) b.classList.remove('on');
  }
};

/* ---------- tela cheia e aplicativo instalável ---------- */
const Full = {
  ok() { return !!(document.fullscreenEnabled || document.webkitFullscreenEnabled); },
  on() { return !!(document.fullscreenElement || document.webkitFullscreenElement); },
  toggle() {
    const el = document.documentElement;
    try {
      if (this.on()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      else { const p = (el.requestFullscreen || el.webkitRequestFullscreen).call(el, { navigationUI: 'hide' }); if (p && p.catch) p.catch(() => { }); }
    } catch (e) { /* sem tela cheia neste navegador */ }
  },
  label() { return this.on() ? 'Sair da tela cheia' : 'Tela cheia'; },
  sync() { $('btn-full').textContent = Full.label(); if (UI.panel && UI.panel.kind === 'pause') UI.renderPanel(); }
};
const App = {
  evt: null,
  top() { try { return window.top === window; } catch (e) { return false; } },
  installed() { try { return navigator.standalone === true || matchMedia('(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui)').matches; } catch (e) { return false; } },
  ios() { return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); },
  init() {
    const btn = $('btn-install');
    // Chrome, Edge e Android avisam quando o jogo pode ser instalado
    window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); this.evt = e; btn.hidden = false; });
    window.addEventListener('appinstalled', () => { this.evt = null; btn.hidden = true; $('install-hint').hidden = true; });
    // o Safari do iPhone não avisa: o botão mostra o caminho
    if (this.ios() && this.top() && !this.installed()) btn.hidden = false;
    // guarda os arquivos para o jogo abrir mesmo sem internet
    if ('serviceWorker' in navigator && this.top() && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => { });
  },
  install() {
    if (this.evt) { const e = this.evt; this.evt = null; $('btn-install').hidden = true; e.prompt(); return; }
    const h = $('install-hint'); h.hidden = !h.hidden;
  }
};

function setTouch() {
  if (Input.touch) return;
  Input.touch = true; Input.mode = 'keys'; document.body.classList.add('touch');
}

function bindInput() {
  try { if (matchMedia('(hover: none) and (pointer: coarse)').matches) setTouch(); } catch (e) {}
  window.addEventListener('keydown', e => {
    const c = e.code;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    Sfx.resume();
    if (G.state === 'dialog') { if (['KeyF', 'Enter', 'Space', 'KeyJ', 'Escape'].includes(c)) { if (!e.repeat) UI.dialogNext(); e.preventDefault(); } return; }
    if (G.state === 'panel') {
      const k = UI.panel;
      if (k && k.closable && !e.repeat && (c === 'Escape' || (k.kind === 'char' && ['KeyC', 'KeyI', 'Tab'].includes(c)) || (k.kind === 'pause' && c === 'KeyP'))) { UI.closePanel(); e.preventDefault(); }
      else if (c === 'Tab') e.preventDefault();
      return;
    }
    if (G.state !== 'play') return;
    if (MOVE_KEYS[c]) { Input.keys.add(MOVE_KEYS[c]); if (c.startsWith('Arrow')) Input.mode = 'keys'; e.preventDefault(); return; }
    if (e.repeat) { if (['Space', 'Tab', 'Enter'].includes(c)) e.preventDefault(); return; }
    switch (c) {
      case 'KeyJ': case 'Space': Input.keys.add('attack'); Input.press('attack'); Input.mode = 'keys'; break;
      case 'ShiftLeft': case 'ShiftRight': case 'KeyK': Input.press('dash'); break;
      case 'KeyQ': case 'Digit1': Input.press('s1'); break;
      case 'KeyE': case 'Digit2': Input.press('s2'); break;
      case 'KeyR': case 'KeyH': Input.press('potion'); break;
      case 'KeyT': case 'Digit3': Input.press('sov'); break;
      case 'KeyF': case 'Enter': Input.press('interact'); break;
      case 'KeyC': case 'KeyI': case 'Tab': UI.openChar(); break;
      case 'Escape': case 'KeyP': UI.openPause(); break;
      case 'KeyM': UI.toggleSound(); break;
      default: return;
    }
    e.preventDefault();
  });
  window.addEventListener('keyup', e => {
    if (MOVE_KEYS[e.code]) Input.keys.delete(MOVE_KEYS[e.code]);
    if (e.code === 'KeyJ' || e.code === 'Space') Input.keys.delete('attack');
  });
  window.addEventListener('blur', () => Input.clear());

  // primeiro toque na tela liga os controles de toque
  window.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch') setTouch();
  }, true);

  const canvas = $('game');
  canvas.addEventListener('pointerdown', e => {
    Sfx.resume();
    if (e.pointerType === 'touch' || G.state !== 'play') return;
    Input.mode = 'mouse'; Input.sx = e.clientX; Input.sy = e.clientY;
    if (e.button === 0) { Input.mouseDown = true; Input.press('attack'); }
    else if (e.button === 2) Input.press('dash');
  });
  window.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return;
    if (Math.abs(e.clientX - Input.sx) + Math.abs(e.clientY - Input.sy) > 3) Input.mode = 'mouse';
    Input.sx = e.clientX; Input.sy = e.clientY;
  });
  window.addEventListener('pointerup', e => { if (e.pointerType !== 'touch' && e.button === 0) Input.mouseDown = false; });
  window.addEventListener('contextmenu', e => e.preventDefault());
  // o zoom do navegador atrapalha o jogo: bloqueia a pinça (tela e touchpad), Ctrl+roda e o toque duplo
  window.addEventListener('wheel', e => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
  for (const t of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(t, e => e.preventDefault(), { passive: false });
  document.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  document.addEventListener('dblclick', e => e.preventDefault());
  // nos controles do jogo o toque não vira gesto do navegador (toque duplo, lupa, arrastar a página)
  for (const id of ['game', 'joy', 'actions']) $(id).addEventListener('touchstart', e => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  // se mesmo assim a tela ampliar, volta sozinha ao tamanho normal
  const vv = window.visualViewport, meta = document.querySelector('meta[name="viewport"]');
  if (vv && meta) {
    let wait = 0;
    vv.addEventListener('resize', () => {
      if (vv.scale < 1.02) return;
      clearTimeout(wait);
      wait = setTimeout(() => { const c = meta.content; meta.content = 'width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=1, user-scalable=no'; requestAnimationFrame(() => { meta.content = c; }); Input.clear(); }, 180);
    });
  }

  // alavanca virtual: nasce onde o dedo encosta, na metade esquerda da tela
  const joy = $('joy'), base = $('joy-base'), knob = $('joy-knob'), J = Input.joy, MAX = 52;
  const joyEnd = e => { if (e.pointerId !== J.id) return; J.id = null; J.x = J.y = 0; base.classList.remove('on'); knob.style.transform = ''; };
  joy.addEventListener('pointerdown', e => {
    if (J.id !== null) return;
    e.preventDefault(); Sfx.resume();
    J.id = e.pointerId; J.ox = e.clientX; J.oy = e.clientY;
    try { joy.setPointerCapture(e.pointerId); } catch (err) { }
    const r = joy.getBoundingClientRect();
    base.style.left = (e.clientX - r.left) + 'px'; base.style.top = (e.clientY - r.top) + 'px'; base.classList.add('on');
  });
  joy.addEventListener('pointermove', e => {
    if (e.pointerId !== J.id) return;
    let dx = e.clientX - J.ox, dy = e.clientY - J.oy; const l = Math.hypot(dx, dy);
    if (l > MAX) { dx *= MAX / l; dy *= MAX / l; }
    knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    const m = Math.min(1, l / MAX);
    if (m < 0.18) { J.x = J.y = 0; } else { J.x = dx / (l || 1) * m; J.y = dy / (l || 1) * m; }
  });
  joy.addEventListener('pointerup', joyEnd); joy.addEventListener('pointercancel', joyEnd);

  // botões de ação (servem para toque e para clique)
  for (const b of document.querySelectorAll('.slot')) {
    const act = b.dataset.act;
    b.addEventListener('pointerdown', e => {
      e.preventDefault(); Sfx.resume();
      if (G.state !== 'play') return;
      if (act === 'attack') { Input.btnAttack = true; Input.press('attack'); Input.mode = 'keys'; try { b.setPointerCapture(e.pointerId); } catch (err) { } }
      else Input.press(act);
    });
    if (act === 'attack') for (const ev of ['pointerup', 'pointercancel']) b.addEventListener(ev, () => { Input.btnAttack = false; });
  }
  $('prompt').addEventListener('click', () => { if (G.state === 'play') Input.press('interact'); });
  $('btn-crest').addEventListener('click', () => UI.openChar());
  $('btn-char').addEventListener('click', () => UI.openChar());
  $('btn-pause').addEventListener('click', () => UI.openPause());
  $('btn-sound').addEventListener('click', () => UI.toggleSound());
  $('btn-music').addEventListener('click', () => { Sfx.resume(); UI.toggleMusic(); Sfx.play('ui'); });
  $('dialog').addEventListener('click', () => UI.dialogNext());
  $('btn-new').addEventListener('click', () => { Sfx.resume(); Sfx.play('ui'); UI.afterClass = null; UI.showClasses(); });
  $('btn-back').addEventListener('click', () => {
    Sfx.play('ui');
    if (UI.afterClass) { UI.afterClass = null; UI.coopShow(); } else { $('class-select').hidden = true; $('title-main').hidden = false; }
  });
  // jogo em dupla: abrir sala ou entrar com o código
  $('btn-coop').addEventListener('click', () => { Sfx.resume(); Sfx.play('ui'); $('coop-msg').textContent = ''; UI.coopShow(); });
  $('btn-coop-back').addEventListener('click', () => { Sfx.play('ui'); Net.close(); $('coop').hidden = true; $('title-main').hidden = false; });
  $('btn-host').addEventListener('click', () => { Sfx.resume(); Sfx.play('ui'); UI.coopHost(); });
  $('btn-join').addEventListener('click', () => { Sfx.resume(); Sfx.play('ui'); UI.coopJoin(); });
  $('room-code').addEventListener('input', e => { e.target.value = roomCode(e.target.value); });
  $('room-code').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); UI.coopJoin(); } });
  $('btn-continue').addEventListener('click', () => {
    Sfx.resume(); const s = loadSave(); if (!s) return;
    applySave(s, false); UI.enterGame();
  });
  $('btn-full').hidden = !Full.ok();
  $('btn-full').addEventListener('click', () => { Sfx.play('ui'); Full.toggle(); });
  document.addEventListener('fullscreenchange', Full.sync); document.addEventListener('webkitfullscreenchange', Full.sync);
  $('btn-install').addEventListener('click', () => { Sfx.play('ui'); App.install(); });
  App.init();
  $('class-cards').addEventListener('click', e => {
    const card = e.target.closest('[data-cls]'); if (!card) return;
    Sfx.resume(); Sfx.play('quest');
    const after = UI.afterClass; UI.afterClass = null;
    if (after) after(card.dataset.cls); else { startNew(card.dataset.cls); UI.enterGame(); }
  });
  $('panel-body').addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (b) UI.panelDo(b.dataset.do); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { if (G.state !== 'title') saveGame(); if (G.state === 'play' && !P.dead) UI.openPause(); }
    Net.hidden(document.hidden);
  });
  window.addEventListener('pagehide', () => { if (G.state !== 'title') saveGame(); });
}

/* ---------- ícones das ações ---------- */
const ICON = {
  melee: '<path d="M20 4l-1 4.500L9.500 18 6 14.500 15.500 5z"/><path d="M5 13l6 6M4 20l3.500-3.500"/>',
  bolt: '<path d="M12 3l2.200 6.800L21 12l-6.800 2.200L12 21l-2.200-6.800L3 12l6.800-2.200z"/>',
  arrow: '<path d="M6 3c6 3 6 15 0 18"/><path d="M6 3v18"/><path d="M4 12h16M16 8l4 4-4 4"/>',
  dash: '<path d="M3 12h10M5 7.500h7M5 16.500h7M14 6l6 6-6 6"/>',
  spin: '<path d="M20 12a8 8 0 1 1-3-6.200"/><path d="M17.500 2.500v4h-4"/><path d="M12 9v6M9 12h6"/>',
  charge: '<path d="M4 5l7-2 7 2v6c0 5-3.500 8-7 10-3.500-2-7-5-7-10z"/><path d="M8 12h7M12.500 9l3 3-3 3"/>',
  nova: '<circle cx="12" cy="12" r="3.500"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l2.800 2.800M16.200 16.200L19 19M19 5l-2.800 2.800M7.800 16.200L5 19"/>',
  fire: '<path d="M12 3c1 4 5 5.500 5 10.500a5 5 0 0 1-10 0c0-2 1-3.200 2-4.200 0 2 1 3 2 3 0-3-1-5.300 1-9.300z"/>',
  volley: '<path d="M4 20L20 12M4 20L18 5M4 20L20 19"/><path d="M17 10.500l3 1.500-2 2.700M14.500 5.500L18 5l-.5 3.500M17 17l3 2-3 1.500"/>',
  pierce: '<path d="M2 12h20M17 7l5 5-5 5"/><path d="M6 7v10M10 8.500v7"/>',
  // classes novas: ataques
  holy: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
  thorn: '<path d="M5 19C5 9 11 4 20 4c0 9-5 15-15 15z"/><path d="M5 19L14 10"/>',
  shade: '<path d="M20 14.500A8.500 8.500 0 1 1 9.500 4a7 7 0 0 0 10.500 10.500z"/>',
  // classes novas: técnicas
  quake: '<path d="M12 3v8M8 7l4 4 4-4"/><path d="M3 15h18"/><path d="M6 21l2.500-3 3.500 3 3.500-3 2.500 3"/>',
  rage: '<path d="M12 2l2 5.500L19.500 5l-2 5.500L22 12l-4.500 1.500 2 5.500-5.500-2.500L12 22l-2-5.500L4.500 19l2-5.500L2 12l4.500-1.500L4.500 5 10 7.500z"/>',
  heal: '<circle cx="12" cy="12" r="9"/><path d="M12 7v10M7 12h10"/>',
  smite: '<path d="M9 3h6l-1 11h-4z"/><path d="M5 20h14M8 17l-2 3M16 17l2 3M12 17v3"/>',
  vanish: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z"/><path d="M4 4l16 16"/>',
  fan: '<path d="M12 12V3M12 12l6.400-6.400M12 12h9M12 12l6.400 6.400M12 12v9M12 12l-6.400 6.400M12 12H3M12 12L5.600 5.600"/>',
  roots: '<path d="M12 3v9"/><path d="M12 12c-1 4-5 3-6 8M12 12c1 4 5 3 6 8M12 12c0 4-1 5 0 9"/>',
  wolf: '<circle cx="6.500" cy="9.500" r="1.800"/><circle cx="12" cy="6.500" r="1.800"/><circle cx="17.500" cy="9.500" r="1.800"/><path d="M12 12c-3 0-5 3-5 5.500 0 2 2 2.500 5 2.500s5-.500 5-2.500C17 15 15 12 12 12z"/>',
  drain: '<path d="M12 3c3 4.500 6 7.500 6 11a6 6 0 0 1-12 0c0-3.500 3-6.500 6-11z"/><path d="M9.500 14.500h5M12 12v5"/>',
  curse: '<path d="M5 11a7 7 0 0 1 14 0c0 2.500-1 4-2.500 5v3h-9v-3C6 15 5 13.500 5 11z"/><circle cx="9.500" cy="11.500" r="1.300"/><circle cx="14.500" cy="11.500" r="1.300"/>',
  sov: '<path d="M4 8l4 4 4-7 4 7 4-4-1.500 10h-13z"/><path d="M9 15.500h.01M15 15.500h.01"/>'
};
const svg = k => '<svg viewBox="0 0 24 24">' + ICON[k] + '</svg>';

/* ---------- interface ---------- */
const UI = {
  cache: {}, dlg: null, panel: null, shopMsg: '', afterClass: null, wantRoom: false, roomMsg: '', deadK: '',
  set(id, prop, val) { const k = id + prop; if (this.cache[k] === val) return; this.cache[k] = val; const el = $(id); if (prop === 'text') el.textContent = val; else if (prop === 'hidden') el.hidden = val; else el.style.setProperty(prop, val); },

  toast(text, cls) {
    const box = $('toasts'), el = document.createElement('div');
    el.className = 'toast ' + (cls || ''); el.textContent = text; box.appendChild(el);
    while (box.querySelectorAll('.toast').length > 4) box.querySelector('.toast').remove();   // o indicador de efeitos fica
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, 3200);
  },
  hurtFlash() { const h = $('hurt'); h.classList.remove('on'); void h.offsetWidth; h.classList.add('on'); },
  zoneBanner(name) { const z = $('zone-banner'); z.textContent = name; z.classList.remove('on'); void z.offsetWidth; z.classList.add('on'); },
  levelUp(lvl) {
    const l = $('levelup'); l.firstElementChild.textContent = 'Nível ' + lvl;
    l.lastElementChild.textContent = '+2 pontos de atributo · abra a Ficha'; l.classList.remove('on'); void l.offsetWidth; l.classList.add('on');
  },
  toggleSound() { Sfx.muted = !Sfx.muted; Music.save(); this.syncSound(); },
  toggleMusic() { Music.on = !Music.on; Music.save(); this.syncSound(); },
  // botões de som e de música espelham o que está ligado
  syncSound() {
    const b = $('btn-sound'); b.setAttribute('aria-pressed', String(!Sfx.muted)); b.textContent = Sfx.muted ? 'Mudo' : 'Som';
    const m = $('btn-music'); m.setAttribute('aria-pressed', String(Music.on)); m.textContent = 'Música: ' + (Music.on ? 'ligada' : 'desligada');
    if (this.panel && this.panel.kind === 'pause') this.renderPanel();
  },

  // barras, contadores e recargas: só toca no DOM quando o valor muda
  hud() {
    if (G.state === 'title') return;
    const ps = G.ps, c = CLASSES[P.cls], pct = v => (clamp(v, 0, 1) * 100).toFixed(1) + '%';
    this.set('hp-fill', 'width', pct(P.hp / ps.maxHp)); this.set('hp-txt', 'text', Math.ceil(P.hp) + ' / ' + ps.maxHp);
    this.set('mp-fill', 'width', pct(P.mp / ps.maxMp)); this.set('mp-txt', 'text', Math.floor(P.mp) + ' / ' + ps.maxMp);
    this.set('st-fill', 'width', pct(P.st / 100)); this.set('xp-fill', 'width', pct(P.xp / xpForLevel(P.lvl)));
    this.set('lvl', 'text', String(P.lvl)); this.set('pts-badge', 'hidden', P.pts <= 0);
    this.set('gold', 'text', String(P.gold)); this.set('pots', 'text', String(P.potions)); this.set('slot-pots', 'text', String(P.potions));
    this.set('quest-txt', 'text', questText());
    const qh = questHead(), low = P.lvl < qh.lvl;
    this.set('quest-name', 'text', qh.name); this.set('quest-lvl', 'hidden', !qh.lvl);
    if (qh.lvl) { this.set('quest-lvl', 'text', 'Nível ' + qh.lvl); if (this.cache.qlow !== low) { this.cache.qlow = low; $('quest-lvl').classList.toggle('low', low); } }
    // efeitos com tempo: Fúria, Sumiço, aliados e a recarga do Pacto das Sombras
    const fx = [], sec = v => Math.ceil(v) + ' s';
    if (P.rageT > 0) fx.push('<b class="r">Fúria ' + sec(P.rageT) + '</b>');
    if (P.hideT > 0) fx.push('<b class="h">Sumiço ' + sec(P.hideT) + '</b>');
    for (const a of G.allies) fx.push('<b class="' + (a.kind === 'wolf' ? 'w' : 's') + '">' + (a.kind === 'sov' ? 'Sombra de chefe ' : a.kind === 'shade' ? 'Sombra ' : 'Lobo ') + sec(a.life) + '</b>');
    if (P.cls === 'necromante') fx.push(P.pactCd > 0 ? '<b class="off">Pacto em ' + sec(P.pactCd) + '</b>' : '<b class="s">Pacto pronto</b>');
    const fxs = P.dead ? '' : fx.join('');
    if (this.cache.fx !== fxs) { this.cache.fx = fxs; const el = $('buffs'); el.innerHTML = fxs; el.hidden = !fxs; }
    for (const s of [1, 2]) {
      const sk = SKILLS[c['s' + s]], locked = P.lvl < SKILL_UNLOCK['s' + s], id = 'slot-s' + s, el = $(id);
      const st = locked ? 'locked' : P['cd' + s] > 0 ? 'cool' : P.mp < sk.cost ? 'nomana' : 'ok';
      if (this.cache[id + 'st'] !== st) { this.cache[id + 'st'] = st; el.dataset.st = st; el.querySelector('.lock').textContent = locked ? 'Nv ' + SKILL_UNLOCK['s' + s] : ''; }
      this.set(id, '--cd', pct(locked ? 0 : P['cd' + s] / sk.cd));
    }
    const sov = P.cls === 'necromante' && !!P.sov;   // botão da sombra de chefe: só aparece para o Necromante que já prendeu uma
    this.set('slot-sov', 'hidden', !sov);
    if (sov) {
      const st = P.sovCd > 0 ? 'cool' : 'ok';
      if (this.cache.sovst !== st + P.sov.type) { this.cache.sovst = st + P.sov.type; const el = $('slot-sov'); el.dataset.st = st; el.title = 'Chamar a sombra de ' + bossShort(P.sov.type) + ' (nível ' + P.sov.lvl + ')'; el.setAttribute('aria-label', el.title); }
      this.set('slot-sov', '--cd', pct(P.sovCd / SOV.cd));
    }
    this.set('slot-dash', '--cd', pct(P.dashCd / 0.38));
    this.set('slot-potion', '--cd', pct(P.potCd / 1));
    const b = G.bossRef, showBoss = !!b && !b.dead;
    this.set('bossbar', 'hidden', !showBoss);
    if (showBoss) { this.set('boss-name', 'text', b.def.name + ' · Nv ' + b.lvl + (b.fury ? ' · em fúria' : '')); this.set('boss-fill', 'width', pct(b.hp / b.maxHp)); }
    const n = G.state === 'play' ? G.near : null;
    this.set('prompt', 'hidden', !n);
    if (n) this.set('prompt-txt', 'text', promptLabel(n));
    // jogo em dupla: quadro do parceiro (ou da sala, enquanto ele não chega)
    this.set('mate', 'hidden', !Net.on);
    if (Net.on) {
      if (M.on) {
        this.set('mate-name', 'text', CLASSES[M.cls].name + ' · Nv ' + M.lvl);
        this.set('mate-bar', 'hidden', false);
        this.set('mate-fill', 'width', pct(M.dead ? 0 : M.hp / M.maxHp));
        this.set('mate-note', 'text', M.dead ? 'caído' : M.away ? 'fora do jogo' : Net.quietOn ? 'sem sinal…' : M.busy ? 'em pausa' : 'parceiro');
        // placar ao vivo: abates e destaques de cada um (você × parceiro)
        const sc = Net.score, ms = M.score, lead = sc.stars !== ms[3] ? sc.stars - ms[3] : sc.kills - ms[1];
        const sk = sc.kills + ':' + ms[1] + ':' + sc.stars + ':' + ms[3];   // dois blocos: em tela estreita quebram a linha entre eles
        if (this.cache.msc !== sk) { this.cache.msc = sk; $('mate-score').innerHTML = '<span>Abates ' + sc.kills + ' × ' + ms[1] + '</span> <span>Destaques ' + sc.stars + ' × ' + ms[3] + '</span>'; }
        const lk = lead > 0 ? 'win' : lead < 0 ? 'lose' : '';
        if (this.cache.lead !== lk) { this.cache.lead = lk; $('mate-score').className = lk; }
        this.set('mate-score', 'hidden', false);
      } else {
        this.set('mate-score', 'hidden', true);
        const st = Net.status;
        this.set('mate-name', 'text', st === 'opening' ? 'Abrindo sala…' : st === 'waiting' ? 'Sala ' + Net.code : 'Sem ligação');
        this.set('mate-bar', 'hidden', true);
        this.set('mate-note', 'text', st === 'waiting' ? 'esperando parceiro' : '');
      }
      if (this.panel && this.panel.kind === 'dead' && M.on) {   // a espera para se levantar muda sozinha
        const k = riseWait() + '|' + M.dead;
        if (k !== this.deadK) { this.deadK = k; this.renderPanel(); }
      }
    }
  },
  setupSlots() {
    const c = CLASSES[P.cls];
    $('slot-attack').querySelector('.ico').innerHTML = svg(c.attack);
    $('slot-dash').querySelector('.ico').innerHTML = svg('dash');
    $('slot-sov').querySelector('.ico').innerHTML = svg('sov');
    for (const s of [1, 2]) { const el = $('slot-s' + s), sk = SKILLS[c['s' + s]]; el.querySelector('.ico').innerHTML = svg(c['s' + s]); el.setAttribute('aria-label', sk.name); el.title = sk.name + ': ' + sk.desc; }
    if (window.THUMBS) { $('slot-pot-img').src = THUMBS.Pocao; $('purse-pot').src = THUMBS.Pocao; }
    this.cache = {};
  },

  /* ----- diálogo ----- */
  dialog(name, lines, onDone) {
    this.dlg = { lines, i: 0, onDone };
    G.state = 'dialog'; Input.clear();
    $('dlg-name').textContent = name; $('dlg-text').textContent = lines[0];
    $('dlg-next').textContent = lines.length > 1 ? 'Continuar' : 'Fechar';
    $('dialog').hidden = false;
  },
  dialogNext() {
    const d = this.dlg; if (!d) return;
    Sfx.play('ui');
    if (++d.i < d.lines.length) { $('dlg-text').textContent = d.lines[d.i]; $('dlg-next').textContent = d.i < d.lines.length - 1 ? 'Continuar' : 'Fechar'; return; }
    $('dialog').hidden = true; this.dlg = null; G.state = 'play';
    if (d.onDone) d.onDone();
  },

  /* ----- painéis ----- */
  openPanel(kind, closable) {
    if (G.state !== 'play' && G.state !== 'panel') return;
    this.panel = { kind, closable }; G.state = 'panel'; Input.clear(); G.ps = pStats();
    $('panel').hidden = false; $('panel').dataset.kind = kind;
    this.renderPanel(); $('panel-body').scrollTop = 0;
  },
  closePanel() { $('panel').hidden = true; this.panel = null; if (G.state === 'panel') G.state = 'play'; Input.clear(); },
  renderPanel() {
    const body = $('panel-body'), top = body.scrollTop;
    body.innerHTML = this['html_' + this.panel.kind]();
    body.scrollTop = top;
  },
  openChar() { if (G.state === 'play' && !P.dead) { Sfx.play('ui'); this.openPanel('char', true); } },
  openShop() { this.shopMsg = ''; this.openPanel('shop', true); },
  openPause() { if (G.state === 'play') { Sfx.play('ui'); this.openPanel('pause', true); } },
  showDeath(lost) { this.lost = lost; G.state = 'play'; this.openPanel('dead', false); },
  showVictory() { this.openPanel('victory', true); },
  panelDo(cmd) {
    const [a, b] = cmd.split(':');
    switch (a) {
      case 'close': this.closePanel(); return;
      case 'attr': spendPoint(b); break;
      case 'equip': equipItem(b); break;
      case 'sell': sellItem(b); this.shopMsg = ''; break;
      case 'potion': this.shopMsg = buyPotion(); break;
      case 'forge': this.shopMsg = buyForge(b); break;
      case 'sound': this.toggleSound(); return;
      case 'music': this.toggleMusic(); return;
      case 'full': Full.toggle(); return;
      case 'respawn': if (riseWait() !== 0) return; $('panel').hidden = true; this.panel = null; respawnPlayer(); return;
      case 'title': saveGame(); this.closePanel(); this.showTitle(); return;
      // jogo em dupla
      case 'host': this.wantRoom = true; this.roomMsg = ''; Net.open(); this.openPanel('room', true); return;
      case 'room': this.roomMsg = ''; this.openPanel('room', true); return;
      case 'copy': this.copyInvite(); return;
      case 'share': this.shareInvite(); return;
      case 'leave': Net.close(); if (this.panel) this.renderPanel(); UI.toast('A sala foi fechada. Você segue na jornada sozinho.'); return;
      case 'retry': Net.retry(); return;
    }
    if (this.shopMsg) Sfx.play('deny');
    G.ps = pStats();
    this.renderPanel();
  },
  itemIcon(it) { return '<img class="thumb" src="' + (window.THUMBS ? THUMBS[it.model] || THUMBS.Gema : '') + '" alt="">'; },
  // cmp: compara o Poder com o do item equipado no mesmo espaço
  itemCard(it, action, cmp) {
    const pw = itemPower(it), eq = cmp ? itemPower(P.equip[it.slot]) : pw;
    const mark = !cmp ? '' : pw > eq ? ' <i class="cmp up">▲ melhor</i>' : pw < eq ? ' <i class="cmp down">▼ pior</i>' : ' <i class="cmp">= igual</i>';
    return '<li class="item rar' + it.rar + '">' + this.itemIcon(it) + '<div><b>' + esc(it.name) + '</b><small>' + RARITY[it.rar].name + ' · ' + SLOT_LABEL[it.slot] + ' · <em>Poder ' + pw + '</em>' + mark + '</small><span>' + itemStatsText(it) + '</span></div>' + (action || '') + '</li>';
  },
  html_char() {
    const c = CLASSES[P.cls], ps = G.ps, need = xpForLevel(P.lvl);
    const attrs = ATTRS.map(a => '<li><div><b>' + a.name + '</b><small>' + a.desc + '</small></div><em>' + P.attr[a.id] + '</em><button class="plus" data-do="attr:' + a.id + '"' + (P.pts > 0 ? '' : ' disabled') + ' aria-label="Aumentar ' + a.name + '">+</button></li>').join('');
    const stats = [['Vida', Math.ceil(P.hp) + ' / ' + ps.maxHp], ['Mana', Math.floor(P.mp) + ' / ' + ps.maxMp], ['Dano', ps.dmg.toFixed(1)], ['Poder das técnicas', ps.spell.toFixed(1)], ['Defesa', ps.def], ['Crítico', ps.crit.toFixed(1) + '%']]
      .map(([k, v]) => '<li><span>' + k + '</span><b>' + v + '</b></li>').join('');
    const skills = [1, 2].map(s => { const sk = SKILLS[c['s' + s]], lv = SKILL_UNLOCK['s' + s]; return '<li class="' + (P.lvl >= lv ? '' : 'off') + '"><span class="ico">' + svg(c['s' + s]) + '</span><div><b>' + sk.name + '</b><small>' + (P.lvl >= lv ? sk.cost + ' de mana · recarga ' + sk.cd + ' s' : 'Libera no nível ' + lv) + '</small><span>' + sk.desc + '</span></div></li>'; }).join('');
    const equip = ['arma', 'armadura', 'amuleto'].map(s => { const it = P.equip[s]; return it ? this.itemCard(it) : '<li class="item empty"><div><b>' + SLOT_LABEL[s] + '</b><span>vazio</span></div></li>'; }).join('');
    const bag = P.bag.length ? P.bag.map(it => this.itemCard(it, '<button class="btn sm" data-do="equip:' + it.id + '">Equipar</button>', true)).join('') : '<li class="item empty"><div><span>Nada na bolsa. Baús e inimigos deixam equipamento cair.</span></div></li>';
    return '<header><h2>Ficha do herói</h2><button class="x" data-do="close" aria-label="Fechar">×</button></header><div class="cols"><div>' +
      '<div class="hero"><img src="' + (window.THUMBS ? THUMBS[c.model] : '') + '" alt=""><div><h3>' + c.name + '</h3><p>Nível ' + P.lvl + ' · ' + P.xp + ' / ' + need + ' XP</p><p class="gold"><i class="coin"></i>' + P.gold + '</p></div></div>' +
      '<h4>Atributos' + (P.pts > 0 ? ' <em class="pts">' + P.pts + ' ponto' + (P.pts > 1 ? 's' : '') + ' para gastar</em>' : '') + '</h4><ul class="attrs">' + attrs + '</ul>' +
      '<ul class="stats">' + stats + '</ul><h4>Técnicas</h4><ul class="skills">' + skills + '</ul>' +
      (c.passive ? '<h4>Dom da classe</h4><p class="passive"><b>' + c.passive[0] + '.</b> ' + c.passive[1] + (P.cls === 'necromante' && P.pactCd > 0 ? ' <em>Pronto em ' + Math.ceil(P.pactCd) + ' s.</em>' : '') + '</p>' +
        '<p class="passive"><b>Selador de fendas.</b> ' + (P.seal.n ? 'Grau ' + RIFT.ranks[P.seal.best].id + ' · ' + P.seal.n + (P.seal.n > 1 ? ' fendas seladas' : ' fenda selada') + '.' : 'Nenhuma fenda selada ainda. As fendas aparecem a partir do nível 2.') + '</p>' +
        (P.cls === 'necromante' ? '<p class="passive"><b>Sombra de chefe.</b> ' + (P.sov ? bossShort(P.sov.type) + ', nível ' + P.sov.lvl + '.' + (P.sovCd > 0 ? ' <em>Pronta em ' + Math.ceil(P.sovCd) + ' s.</em>' : ' <em>Pronta: tecla T.</em>') : 'Nenhuma ainda. Cada chefe que você abate tem 1 chance em 10 de deixar a sombra.') + '</p>' : '') : '') + '</div><div>' +
      '<h4>Equipado</h4><ul class="items">' + equip + '</ul><h4>Bolsa <small>' + P.bag.length + ' / ' + BAG_SIZE + '</small></h4><ul class="items">' + bag + '</ul>' +
      '<p class="hint">Épico vale mais que Raro, e Raro vale mais que Comum. O número de Poder resume a força de cada item; as setas comparam com o que está equipado.</p></div></div>';
  },
  html_shop() {
    const fd = P.forgeDmg, ff = P.forgeDef;
    const row = (title, sub, price, cmd, off) => '<li class="offer"><div><b>' + title + '</b><span>' + sub + '</span></div><button class="btn sm" data-do="' + cmd + '"' + (off ? ' disabled' : '') + '>' + price + '</button></li>';
    const sell = P.bag.length ? P.bag.map(it => this.itemCard(it, '<button class="btn sm alt" data-do="sell:' + it.id + '">Vender +' + it.value + '</button>', true)).join('') : '<li class="item empty"><div><span>Sua bolsa está vazia.</span></div></li>';
    return '<header><h2>Bento, o Ferreiro</h2><button class="x" data-do="close" aria-label="Fechar">×</button></header>' +
      '<p class="say">“' + NPC_LINES.bento + '”</p><p class="gold big"><i class="coin"></i>' + P.gold + ' de ouro</p>' +
      (this.shopMsg ? '<p class="warn">' + esc(this.shopMsg) + '</p>' : '') +
      '<div class="cols"><div><h4>Serviços</h4><ul class="offers">' +
      row('Poção de vida', 'Recupera 45% da vida. Você tem ' + P.potions + ' de ' + POTION_MAX + '.', POTION_PRICE + ' ouro', 'potion', P.potions >= POTION_MAX) +
      row('Afiar a arma', '+2 de dano permanente. Nível ' + fd + ' de ' + FORGE_MAX + '.', fd >= FORGE_MAX ? 'Máximo' : forgeCost(fd) + ' ouro', 'forge:dmg', fd >= FORGE_MAX) +
      row('Reforçar a proteção', '+1 de defesa permanente. Nível ' + ff + ' de ' + FORGE_MAX + '.', ff >= FORGE_MAX ? 'Máximo' : forgeCost(ff) + ' ouro', 'forge:def', ff >= FORGE_MAX) +
      '</ul></div><div><h4>Vender da bolsa</h4><ul class="items">' + sell + '</ul></div></div>';
  },
  // placar da dupla: os dois são aliados, mas o jogo mostra quem fez mais
  scoreHtml() {
    const me = Net.score, mt = M.score;
    const row = (label, a, b, low) => '<li><span>' + label + '</span><b' + ((low ? a < b : a > b) ? ' class="win"' : '') + '>' + a + '</b><b' + ((low ? b < a : b > a) ? ' class="win"' : '') + '>' + b + '</b></li>';
    return '<h4>Placar da dupla</h4><ul class="score"><li class="head"><span></span><b>Você</b><b>Parceiro</b></li>' + row('Dano causado', Math.round(me.dmg), mt[0]) + row('Abates', me.kills, mt[1]) + row('Destaques', me.stars, mt[3]) + row('Quedas', me.falls, mt[2], true) + '</ul>' +
      '<p class="hint">Destaque: quem abate mais numa missão de caça, ou causa mais dano num chefe, leva um prêmio em ouro.</p>';
  },
  coopHtml() {
    if (Net.guest) return this.scoreHtml() + '<p class="hint">Você está na sala ' + esc(Net.code) + ', na jornada do seu parceiro. O herói e tudo o que ele ganhar são seus.</p>';
    if (!Net.on) return '<h4>Jogo em dupla <em class="beta">beta</em></h4><div class="stack"><button class="btn alt" data-do="host">Abrir sala para um parceiro</button></div>';
    return (M.on ? this.scoreHtml() : '<h4>Jogo em dupla <em class="beta">beta</em></h4>') +
      '<div class="stack"><button class="btn alt" data-do="room">' + (Net.status === 'opening' ? 'Abrindo sala…' : 'Sala ' + esc(Net.code) + ': convidar') + '</button><button class="btn alt" data-do="leave">Fechar a sala</button></div>';
  },
  html_pause() {
    const c = CLASSES[P.cls];
    return '<header><h2>' + (M.on ? 'Menu' : 'Pausa') + '</h2><button class="x" data-do="close" aria-label="Fechar">×</button></header>' +
      (M.on ? '<p class="hint first">Em dupla o jogo não para. Com este menu aberto o seu herói fica parado e os inimigos não o perseguem.</p>' : '') +
      '<div class="stack"><button class="btn" data-do="close">Voltar ao jogo</button><button class="btn alt" data-do="sound">Som: ' + (Sfx.muted ? 'desligado' : 'ligado') + '</button><button class="btn alt" data-do="music">Música: ' + (Music.on ? 'ligada' : 'desligada') + '</button>' + (Full.ok() ? '<button class="btn alt" data-do="full">' + Full.label() + '</button>' : '') + '<button class="btn alt" data-do="title">' + (Net.guest ? 'Sair da sala e ir ao título' : Net.on ? 'Salvar, fechar a sala e ir ao título' : 'Salvar e ir ao título') + '</button></div>' +
      this.coopHtml() +
      '<h4>Controles</h4><dl class="controls"><dt>Mover</dt><dd><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> ou setas</dd><dt>Atacar</dt><dd>clique, <kbd>J</kbd> ou <kbd>Espaço</kbd></dd><dt>Rolar</dt><dd><kbd>Shift</kbd>, <kbd>K</kbd> ou botão direito</dd>' +
      '<dt>Técnicas</dt><dd><kbd>Q</kbd> ' + SKILLS[c.s1].name + ' · <kbd>E</kbd> ' + SKILLS[c.s2].name + '</dd><dt>Poção</dt><dd><kbd>R</kbd></dd><dt>Interagir</dt><dd><kbd>F</kbd></dd><dt>Ficha</dt><dd><kbd>C</kbd></dd><dt>Som</dt><dd><kbd>M</kbd></dd></dl>' +
      '<p class="hint">O nível sobre a cabeça das criaturas mostra a força delas: acima do seu, batem mais forte e aguentam mais. Cada missão indica o nível recomendado.</p>' +
      '<p class="hint">O progresso é salvo nos marcos de pedra, ao subir de nível e ao avançar nas missões.</p>';
  },
  html_room() {
    if (Net.status === 'opening') return '<header><h2>Sala em dupla</h2><button class="x" data-do="close" aria-label="Fechar">×</button></header><p class="say">Abrindo a sala…</p>';
    if (!Net.on) return '<header><h2>Sala em dupla</h2><button class="x" data-do="close" aria-label="Fechar">×</button></header><p class="say">' + esc(Net.err || 'A sala não está aberta.') + '</p><div class="stack"><button class="btn" data-do="host">Tentar de novo</button><button class="btn alt" data-do="close">Voltar ao jogo</button></div>';
    return '<header><h2>Sala em dupla</h2><button class="x" data-do="close" aria-label="Fechar">×</button></header>' +
      '<p class="say">Passe este código para o seu parceiro. Ele abre o jogo, toca em “Jogar em dupla” e entra com o código.</p>' +
      '<p class="roomcode" aria-label="Código da sala">' + esc(Net.code) + '</p>' +
      '<div class="stack"><button class="btn" data-do="copy">Copiar o convite</button>' + (navigator.share ? '<button class="btn alt" data-do="share">Compartilhar</button>' : '') + '<button class="btn alt" data-do="close">' + (M.on ? 'Voltar ao jogo' : 'Jogar enquanto espero') + '</button></div>' +
      (this.roomMsg ? '<p class="hint first">' + esc(this.roomMsg) + '</p>' : '') +
      '<p class="hint">A jornada é a sua: as missões e o mundo são os seus, e cada um fica com o XP, o ouro e os itens que ganhar. Com dois heróis os inimigos aguentam mais.</p>' +
      '<p class="hint">Os dois aparelhos se ligam direto um ao outro pela internet. Passe o código só para quem você conhece.</p>';
  },
  html_lost() {
    const st = Net.status;
    const msg = st === 'ended' ? 'O seu parceiro fechou a sala.' : st === 'joining' ? 'A ligação com a sala caiu. Tentando voltar…' : (Net.err || 'A ligação com a sala caiu.');
    return '<header><h2>' + (st === 'ended' ? 'A sala fechou' : 'Ligação perdida') + '</h2></header><p class="say">' + esc(msg) + '</p><p class="say">O seu herói está salvo com tudo o que ganhou.</p>' +
      '<div class="stack">' + (st === 'lost' ? '<button class="btn" data-do="retry">Tentar de novo</button>' : '') + '<button class="btn alt" data-do="title">Ir ao título</button></div>';
  },
  copyInvite() {
    const text = 'Vem jogar Brasas de Aldervane comigo. Sala ' + Net.code + ': ' + Net.invite();
    const done = ok => { this.roomMsg = ok ? 'Convite copiado. Cole na conversa com o seu parceiro.' : 'Não deu para copiar aqui. Passe o código ' + Net.code + ' para o seu parceiro.'; if (this.panel && this.panel.kind === 'room') this.renderPanel(); };
    try { navigator.clipboard.writeText(text).then(() => done(true), () => done(false)); } catch (e) { done(false); }
  },
  shareInvite() {
    try { const p = navigator.share({ title: 'Brasas de Aldervane', text: 'Vem jogar Brasas de Aldervane comigo. Sala ' + Net.code + '.', url: Net.invite() }); if (p && p.catch) p.catch(() => { }); } catch (e) { /* compartilhamento cancelado */ }
  },
  // a ligação mudou de estado (net.js avisa): atualiza a tela que estiver aberta
  netChanged() {
    const st = Net.status;
    if (G.state === 'title') {
      $('btn-join').disabled = $('btn-host').disabled = st === 'joining';
      if (st === 'joining') $('coop-msg').textContent = 'Procurando a sala ' + Net.code + '…';
      else if (Net.err) { $('coop-msg').textContent = Net.err; this.coopShow(); }
      return;
    }
    if (Net.guest && !M.on) {   // convidado sem ligação: o jogo espera numa tela própria
      if (this.dlg) { $('dialog').hidden = true; this.dlg = null; G.state = 'play'; }
      if (!this.panel || this.panel.kind !== 'lost') { this.panel = null; G.state = 'play'; this.openPanel('lost', false); } else this.renderPanel();
      return;
    }
    if (this.wantRoom && Net.host && st === 'waiting') { this.wantRoom = false; if (G.state === 'play' || G.state === 'panel') this.openPanel('room', true); return; }
    if (this.wantRoom && !Net.on && Net.err) { this.wantRoom = false; if (!this.panel || this.panel.kind !== 'room') this.toast(Net.err, 'warn'); }
    if (this.panel && ['room', 'pause', 'dead'].includes(this.panel.kind)) this.renderPanel();
  },
  html_dead() {
    if (M.on) {
      const w = riseWait();
      const why = w < 0 ? 'A luta com o chefe continua: você volta quando ela terminar, ou se o seu parceiro também cair.' : w > 0 ? 'Você se levanta em ' + w + ' s, no último marco de pedra em que descansou.' : 'Você pode se levantar no último marco de pedra em que descansou.';
      return '<header><h2>Você tombou</h2></header><p class="say">' + (M.dead ? 'Os dois caíram, e os inimigos se recompõem.' : 'O seu parceiro segue de pé.') + (this.lost ? ' Você perdeu ' + this.lost + ' de ouro.' : '') + '</p><p class="say">' + why + '</p>' +
        '<div class="stack"><button class="btn" data-do="respawn"' + (w === 0 ? '' : ' disabled') + '>Levantar-se</button></div>';
    }
    return '<header><h2>Você tombou</h2></header><p class="say">As brasas não deixam você partir. Você desperta no último marco de pedra' + (this.lost ? ', ' + this.lost + ' de ouro mais leve.' : '.') + '</p>' +
      '<div class="stack"><button class="btn" data-do="respawn">Levantar-se</button></div>';
  },
  html_victory() {
    const s = G.stats, m = Math.floor(s.time / 60), sec = Math.floor(s.time % 60);
    const f = G.finale;   // 1: fim do primeiro capítulo (Morvath) · 2: fim do segundo (Hrimgar) · 3: fim da jornada (Vorgrath)
    return (f === 3 ? '<header><h2>O martelo se calou</h2></header><p class="say">Vorgrath esfriou na caldeira, e as fendas grandes param de nascer. Leve a notícia à Anciã Ysolde, na vila.</p>'
      : f === 2 ? '<header><h2>A serra em silêncio</h2></header><p class="say">O pântano respira e a serra se calou. Leve a notícia à Anciã Ysolde, na vila: ela anda de olho no céu.</p>'
      : '<header><h2>Morvath enfim descansa</h2></header><p class="say">As brasas se apagam sobre Aldervane, mas a sombra do Barão deixou filhotes. Volte à Anciã Ysolde: ela sabe para onde a estrada continua.</p>') +
      '<ul class="stats wide"><li><span>Tempo de jornada</span><b>' + m + ' min ' + String(sec).padStart(2, '0') + ' s</b></li><li><span>Inimigos derrotados</span><b>' + s.kills + '</b></li><li><span>Quedas</span><b>' + s.deaths + '</b></li><li><span>Nível alcançado</span><b>' + P.lvl + '</b></li></ul>' + (M.on ? this.scoreHtml() : '') +
      '<div class="stack"><button class="btn" data-do="close">Continuar explorando</button></div>';
  },

  /* ----- título e escolha de classe ----- */
  showTitle() {
    G.state = 'title'; Input.clear();
    Net.close(); this.afterClass = null; this.wantRoom = false; $('coop-msg').textContent = '';
    $('hud').hidden = true; $('title').hidden = false; $('title-main').hidden = false; $('class-select').hidden = true; $('coop').hidden = true;
    $('loading').hidden = true; document.querySelector('.title-actions').hidden = false;
    $('btn-continue').hidden = !loadSave();
  },
  showClasses() {
    const bar = (label, v) => '<li><span>' + label + '</span><i style="--v:' + v + '"></i></li>';
    $('class-cards').innerHTML = Object.keys(CLASSES).map(id => {
      const c = CLASSES[id], m = c.meta;
      return '<button class="card" data-cls="' + id + '"><img src="' + (window.THUMBS ? THUMBS[c.model] : '') + '" alt=""><h3>' + c.name + '</h3><p>' + c.desc + '</p>' +
        '<ul class="pips">' + bar('Resistência', m[0]) + bar('Dano', m[1]) + bar('Alcance', m[2]) + '</ul>' +
        '<p class="tech"><span>' + svg(c.s1) + SKILLS[c.s1].name + '</span><span>' + svg(c.s2) + SKILLS[c.s2].name + '</span></p><em>Jogar</em></button>';
    }).join('');
    $('class-warn').hidden = !loadSave();
    $('title-main').hidden = true; $('coop').hidden = true; $('class-select').hidden = false;
  },
  /* ----- jogo em dupla: telas do título ----- */
  coopShow() {
    const s = loadSave(), c = s && CLASSES[s.p.cls];
    $('coop-hero').textContent = c ? 'Você joga com o seu herói salvo: ' + c.name + ', nível ' + s.p.lvl + '.' : 'Você ainda não tem herói: a escolha da classe vem em seguida.';
    $('title-main').hidden = true; $('class-select').hidden = true; $('coop').hidden = false;
  },
  pickClass(fn) { this.afterClass = fn; this.showClasses(); $('class-warn').hidden = true; },
  // abre a sala na jornada salva; sem jornada, começa uma
  coopHost() {
    const go = () => { this.wantRoom = true; this.roomMsg = ''; this.enterGame(); Net.open(); };
    const s = loadSave();
    if (s) { applySave(s, false); go(); } else this.pickClass(cls => { startNew(cls); go(); });
  },
  // entra na sala de outro jogador com o herói salvo; sem herói, escolhe a classe
  coopJoin() {
    const code = roomCode($('room-code').value);
    $('room-code').value = code;
    if (code.length !== 5) { $('coop-msg').textContent = 'O código da sala tem 5 letras ou números.'; return; }
    const s = loadSave();
    if (s) Net.join(code, { save: s }); else this.pickClass(cls => { this.coopShow(); Net.join(code, { cls }); });
  },
  enterGame() {
    $('title').hidden = true; $('hud').hidden = false; $('panel').hidden = true; $('dialog').hidden = true;
    this.panel = null; this.dlg = null; G.state = 'play'; Input.clear();
    this.setupSlots(); snapCam();
    this.zoneBanner(ZONES[G.zone].name);
  }
};

/* ---------- início e laço principal (chamado pelo render3d.js quando os modelos carregam) ---------- */
function boot() {
  bindInput();
  Music.load(); UI.syncSound(); Music.start();
  const start = data => {
    if (data && data.save && data.save.p) { try { applySave(data.save, true); UI.enterGame(); } catch (e) { UI.showTitle(); } }
    else {
      UI.showTitle();
      // convite: o link com ?sala=CÓDIGO abre direto na tela de entrar
      let code = '';
      try { code = roomCode(new URLSearchParams(location.search).get('sala')); } catch (e) { /* sem endereço legível */ }
      if (code.length === 5) { $('room-code').value = code; UI.coopShow(); $('coop-msg').textContent = 'Convite para a sala ' + code + '. Toque em Entrar.'; }
    }
    let last = performance.now();
    const loop = now => {
      requestAnimationFrame(loop);
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
      Input.tick(dt);
      update(dt);
      Net.tick(dt);
      Render.frame(dt);
      UI.hud();
    };
    requestAnimationFrame(loop);
  };
  const hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(() => (G.state === 'title' ? {} : { save: serialize() }));
  if (hot && hot.ready) hot.ready(start); else start((hot && hot.data) || {});
}
