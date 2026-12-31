'use strict';
/* ============================================================
   Jogo em dupla pela internet: cooperativo, dois jogadores.
   Um jogador abre a sala (anfitrião) e o outro entra com o código (convidado).
   Os dois aparelhos se ligam direto um ao outro (WebRTC, pela biblioteca PeerJS);
   um serviço público só apresenta um ao outro no começo.

   Quem decide o quê:
   - anfitrião: inimigos, itens caídos, baús, porta, missões e a jornada salva;
   - cada aparelho: o seu herói (movimento, golpes, vida) e o dano que ele leva;
   - convidado: joga com o herói dele na jornada do anfitrião e leva de volta XP, ouro e itens.

   Dois canais: "ev" entrega tudo na ordem (golpes, abates, recompensas);
   "st" leva a posição dos heróis e dos inimigos várias vezes por segundo e,
   se um pacote atrasar, o seguinte passa na frente.
   ============================================================ */

const NET = {
  proto: 3,                      // muda quando as mensagens mudam: aparelhos com versões diferentes do jogo não se misturam
  prefix: 'brasas-aldervane-',   // nome da sala no serviço de apresentação = prefixo + código
  peer: {},                      // opções do PeerJS (vazio = serviço público padrão)
  stateHz: 15, snapHz: 12,       // envios por segundo: herói do convidado · mundo do anfitrião
  quiet: 4, drop: 15, away: 180  // segundos sem notícia: aviso na tela · ligação dada como perdida · tolerância com o jogo fora da tela
};
const ROOM_ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // sem I, O, 0 e 1, que se confundem
const E_STATES = ['idle', 'chase', 'hop', 'rest', 'windup', 'lunge', 'recover', 'circle', 'slamWind', 'chargeWind', 'charge', 'sweepWind', 'shardWind', 'blinkOut', 'blinkIn', 'ashWind', 'fade', 'appear', 'leapWind', 'leap', 'spitWind'];
const E_TYPES = Object.keys(ENEMIES);
const SHOT_KINDS = ['arrow', 'bolt', 'fire', 'pierce', 'shard', 'holy', 'thorn', 'shade', 'dagger', 'glob'];
const ITEM_MODELS = ['Espada', 'Machado', 'Escudo', 'Gema'];
const NET_ERR = {
  'peer-unavailable': 'Sala não encontrada. Confira o código com o seu parceiro.',
  'browser-incompatible': 'Este navegador não consegue ligar dois aparelhos. Tente pelo Chrome, Edge, Firefox ou Safari atualizados.',
  full: 'Essa sala já está com dois jogadores.',
  old: 'Os dois aparelhos estão com versões diferentes do jogo. Fechem e abram o jogo de novo nos dois.',
  lib: 'O jogo em dupla não carregou neste aparelho. Feche e abra o jogo de novo.',
  slow: 'O serviço de salas não respondeu. Verifique a internet e tente de novo.',
  net: 'Não foi possível falar com o serviço de salas. Verifique a internet e tente de novo.',
  join: 'A sala existe, mas a ligação entre os dois aparelhos não fechou. Tente de novo; se continuar, experimente pelo Wi-Fi.'
};

// tudo que chega pela rede é conferido antes de usar
const nnum = (v, lo, hi, def) => typeof v === 'number' && isFinite(v) ? clamp(v, lo, hi) : def;
const nint = (v, lo, hi, def) => Math.round(nnum(v, lo, hi, def));
const nhex = v => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : '#f6ead0';
const roomCode = s => String(s || '').toUpperCase().split('').filter(c => ROOM_ABC.includes(c)).join('').slice(0, 5);
function makeCode() { let c = ''; for (let i = 0; i < 5; i++) c += ROOM_ABC[Math.floor(Math.random() * ROOM_ABC.length)]; return c; }
// item que viaja pela rede: só o essencial; o aparelho que recebe monta o item de novo com as tabelas dele
const netItem = it => [it.slot, it.tier, it.rar, +(it.q == null ? 0.5 : it.q).toFixed(3), it.name];
let _netItemSeq = 0;
function cleanItem(a) {
  if (!Array.isArray(a) || typeof a[0] !== 'string' || !Object.prototype.hasOwnProperty.call(ITEM_NAMES, a[0])) return null;
  const slot = a[0], tier = nint(a[1], 1, 3, 1), rar = nint(a[2], 0, 3, 0), q = nnum(a[3], 0, 1, 0.5), names = rar >= 3 ? LEGEND_NAMES[slot] : ITEM_NAMES[slot][tier - 1];
  let name, model;
  if (slot === 'arma') { const f = names.find(n => n[0] === a[4]) || names[0]; name = f[0]; model = f[1]; }
  else { name = names.includes(a[4]) ? a[4] : names[0]; model = slot === 'armadura' ? 'Escudo' : 'Gema'; }
  return setItemStats({ id: 'i' + Date.now().toString(36) + 'n' + (_netItemSeq++).toString(36), slot, tier, rar, q, name, model, dmg: 0, def: 0, hp: 0, mp: 0, crit: 0, value: 0 });
}

const Net = {
  role: null,            // null (jogo solo) · 'host' (abriu a sala) · 'guest' (entrou na sala de outro)
  status: 'off',         // off · opening · waiting (sala aberta, sem parceiro) · joining · linked · lost (ligação caiu) · ended (a sala fechou)
  code: '', err: '', note: '',
  peer: null, ev_: null, st_: null, mateId: null, conns: {},
  out: [], seq: 0, lastSeq: -1, acc: 0, pingT: 0, saveT: 20, lastRx: 0, rtt: 0, quietOn: false,
  wiped: false, tries: 0, timer: 0, hero: null, rejoin: false, redial: 0, gotBye: false,
  reps: new Map(), paid: new Set(),
  score: { dmg: 0, kills: 0, falls: 0 },

  get on() { return this.role !== null; },
  get host() { return this.role === 'host'; },
  get guest() { return this.role === 'guest'; },

  /* ----- envio ----- */
  send(conn, msg) { try { if (conn && conn.open) { conn.send(msg); return true; } } catch (e) { /* canal fechando */ } return false; },
  // evento garantido: vai junto com os outros no fim do quadro
  ev(...a) { if (M.on) this.out.push(a); },
  flush() {
    const l = this.out; if (!l.length) return;
    this.out = [];
    for (let i = 0; i < l.length; i += 40) this.send(this.ev_, ['E', l.slice(i, i + 40)]);
  },
  // posição e estado: pelo canal que não espera pacote atrasado; se ele não abriu, vai pelo outro
  state(msg) {
    const c = this.st_;
    if (c && c.open) { const dc = c.dataChannel; if (!dc || dc.bufferedAmount < 60000) this.send(c, msg); }
    else this.send(this.ev_, msg);
  },
  act(k, a, b, c) { this.ev('a', k, a == null ? 0 : a, b == null ? 0 : b, c == null ? 0 : c); },
  shot(s) {
    if (!M.on) return;
    this.ev('sh', s.id, SHOT_KINDS.indexOf(s.kind), Math.round(s.x), Math.round(s.y), Math.round(s.vx), Math.round(s.vy), +s.life.toFixed(2), s.r,
      (s.enemy ? 1 : 0) | (s.pierce ? 2 : 0) | (s.heavy ? 4 : 0), s.enemy ? +s.dmg.toFixed(1) : 0, s.lvl || 0, s.aoe || 0, +s.ang.toFixed(2));
  },
  hazard(h) {
    if (!M.on) return;
    this.ev('hz', h.id, Math.round(h.x), Math.round(h.y), h.r, +h.dur.toFixed(2), +h.dmg.toFixed(1), h.lvl || 1, h.kb || 0, h.ash ? 1 : h.tox ? 2 : 0, h.owner ? h.owner.id : 0);
  },
  // o parceiro apanhou um item caído (quem decide é o anfitrião)
  give(p) {
    if (p.kind === 'gold') this.ev('go', p.amount, 1);
    else if (p.kind === 'potion') this.ev('pk', 'p');
    else this.ev('pk', 'i', netItem(p.item));
  },

  /* ----- placar da dupla ----- */
  dealt(n) { this.score.dmg += n; },
  fell() { this.score.falls++; },
  killed(e, base, mine) {
    if (mine) this.score.kills++;
    if (!M.on) return;
    this.ev('k', e.id, Math.round(e.x), Math.round(e.y), E_TYPES.indexOf(e.type), +base.toFixed(1), e.lvl, mine ? 0 : 1);
    if (e.def.boss && e.dmgBy) {   // quanto do chefe cada um derrubou
      const tot = e.dmgBy[0] + e.dmgBy[1] || 1, mineP = Math.round(e.dmgBy[0] / tot * 100), name = e.def.name.split(',')[0], prize = 20 + 10 * e.lvl;
      this.bossTally(name, mineP, prize); this.ev('bs', name, 100 - mineP, prize);
    }
  },
  /* Destaque: quem rende mais leva um prêmio em ouro e uma estrela no placar.
     Na missão de caça vale o número de abates; no chefe, a parte do dano. Empate não premia ninguém. */
  star(won, prize, what) {
    if (won) { this.score.stars++; P.gold += prize; UI.toast('Destaque ' + what + ': você! +' + prize + ' de ouro.', 'gold'); Sfx.play('coin'); sparkle(P.x, P.y, 12, PAL.gold); }
    else UI.toast('Destaque ' + what + ': o seu parceiro.');
  },
  bossTally(name, mineP, prize) {
    UI.toast(name + ' caiu. Dano na luta: você ' + mineP + '% · parceiro ' + (100 - mineP) + '%.', 'gold');
    if (prize && mineP !== 50) this.star(mineP > 50, prize, 'da luta');
  },
  missionTally(mine, mate, prize) {
    UI.toast('Abates na missão: você ' + mine + ' · parceiro ' + mate + '.');
    if (prize && mine !== mate) this.star(mine > mate, prize, 'da missão');
  },
  tally(name, qk, lvl) {
    if (!M.on) return;
    const prize = 10 + 5 * (lvl || 1);
    this.missionTally(qk[0], qk[1], prize);
    this.ev('ms', qk[1], qk[0], prize);
  },

  /* ----- abrir, entrar e sair ----- */
  changed() { if (typeof UI !== 'undefined' && UI.netChanged) UI.netChanged(); },
  fail(key) {
    this.err = NET_ERR[key] || NET_ERR.net;
    const was = this.role;
    this.shutdown();
    if (was === 'guest' && this.rejoin) { this.role = 'guest'; this.status = 'lost'; }   // estava jogando: fica na tela de ligação perdida
    this.changed();
  },
  // desfaz a ligação sem mexer na tela
  shutdown() {
    clearTimeout(this.timer); clearTimeout(this.redial);
    const p = this.peer; this.peer = null; this.ev_ = null; this.st_ = null; this.mateId = null; this.conns = {};
    if (p) setTimeout(() => { try { p.destroy(); } catch (e) { /* já fechado */ } }, 250);
    const wasHost = this.role === 'host';
    this.role = null; this.status = 'off'; this.out = []; this.quietOn = false; this.wiped = false;
    this.reps.clear();
    if (M.on) { resetMate(); if (wasHost) { scaleEnemies(); G.shots = G.shots.filter(s => !s.ghost); } }
  },
  // sair da sala por vontade própria
  close() {
    if (!this.role) return;
    if (M.on) { this.flush(); this.send(this.ev_, ['bye']); }
    this.shutdown(); this.err = ''; this.code = '';
    this.changed();
  },
  open() {
    if (typeof Peer === 'undefined') { this.err = NET_ERR.lib; this.changed(); return; }
    this.shutdown();
    this.role = 'host'; this.status = 'opening'; this.err = ''; this.tries = 0; this.score = { dmg: 0, kills: 0, falls: 0, stars: 0 };
    this.tryOpen(); this.changed();
  },
  tryOpen() {
    const code = makeCode();
    let peer;
    try { peer = new Peer(NET.prefix + code.toLowerCase(), NET.peer); } catch (e) { this.fail('browser-incompatible'); return; }
    this.peer = peer; this.code = code;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { if (this.peer === peer && this.status === 'opening') this.fail('slow'); }, 20000);
    peer.on('open', () => { if (this.peer !== peer) return; clearTimeout(this.timer); this.status = 'waiting'; this.changed(); });
    peer.on('error', err => {
      if (this.peer !== peer) return;
      const t = err && err.type;
      if (this.status !== 'opening') return;   // com a sala aberta, falha na apresentação não derruba a ligação já feita com o parceiro
      if (t === 'unavailable-id' && this.tries++ < 5) { try { peer.destroy(); } catch (e) { } this.tryOpen(); return; }
      this.fail(t);
    });
    // se a conversa com o serviço cair, a sala continua valendo para quem já entrou; tenta voltar para aceitar um reencontro
    peer.on('disconnected', () => { setTimeout(() => { try { if (this.peer === peer && !peer.destroyed && peer.disconnected) peer.reconnect(); } catch (e) { } }, 3000); });
    peer.on('connection', c => {
      if (this.peer !== peer) return;
      const k = this.conns[c.peer] || (this.conns[c.peer] = {});
      c.on('open', () => { if (c.label === 'st') { k.st = c; if (c.peer === this.mateId) this.st_ = c; } else k.ev = c; });
      c.on('data', m => { if (this.peer === peer) this.rx(c, m); });
      c.on('close', () => {
        if (this.peer !== peer) return;
        if (c === this.st_) this.st_ = null;
        if (c === this.ev_) this.mateGone(this.gotBye ? 'Seu parceiro saiu da sala.' : 'A ligação com o seu parceiro caiu. A sala continua aberta para ele voltar.');
        if (k.ev === c || k.st === c) delete this.conns[c.peer];
      });
      c.on('error', () => { });
    });
  },
  // hero: { save } (herói salvo) ou { cls } (herói novo)
  join(code, hero) {
    if (typeof Peer === 'undefined') { this.err = NET_ERR.lib; this.changed(); return; }
    this.shutdown();
    this.role = 'guest'; this.status = 'joining'; this.err = ''; this.code = roomCode(code); this.hero = hero; this.rejoin = false;
    this.score = { dmg: 0, kills: 0, falls: 0, stars: 0 }; this.paid.clear();
    this.dial(); this.changed();
  },
  dial() {
    let peer;
    try { peer = new Peer(NET.peer); } catch (e) { this.fail('browser-incompatible'); return; }
    this.peer = peer; this.gotBye = false; this.lastSeq = -1;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { if (this.peer === peer && this.status === 'joining') this.fail(peer.open ? 'join' : 'slow'); }, 25000);
    peer.on('open', () => {
      if (this.peer !== peer) return;
      const id = NET.prefix + this.code.toLowerCase();
      const ev = peer.connect(id, { label: 'ev', reliable: true, serialization: 'json' });
      const st = peer.connect(id, { label: 'st', reliable: false, serialization: 'json' });
      this.ev_ = ev; this.st_ = st;
      const h = this.hero || {}, lvl = this.rejoin ? P.lvl : h.save ? h.save.p.lvl : 1, cls = this.rejoin ? P.cls : h.save ? h.save.p.cls : h.cls;
      ev.on('open', () => this.send(ev, ['hello', NET.proto, cls, lvl]));
      ev.on('data', m => { if (this.peer === peer) this.rx(ev, m); });
      st.on('data', m => { if (this.peer === peer) this.rx(st, m); });
      ev.on('close', () => { if (this.peer === peer && this.status === 'linked') this.linkLost(); });
      ev.on('error', () => { }); st.on('error', () => { });
    });
    peer.on('error', err => { if (this.peer === peer && this.status === 'joining') this.fail(err && err.type); });
  },
  invite() { return location.origin + location.pathname + '?sala=' + this.code; },

  /* ----- quedas de ligação ----- */
  // anfitrião: o parceiro saiu ou caiu. O jogo segue solo e a sala continua aberta.
  mateGone(text) {
    if (!M.on) return;
    resetMate(); scaleEnemies();
    G.shots = G.shots.filter(s => !s.ghost);
    this.ev_ = null; this.st_ = null; this.mateId = null; this.out = []; this.gotBye = false; this.quietOn = false;
    this.status = 'waiting';
    UI.toast(text, 'warn');
    this.changed();
  },
  // convidado: a ligação caiu sem aviso. Tenta voltar sozinho algumas vezes.
  linkLost() {
    if (this.host) { this.mateGone('A ligação com o seu parceiro caiu. A sala continua aberta para ele voltar.'); return; }
    saveGame();
    resetMate(); this.out = []; this.quietOn = false;
    const p = this.peer; this.peer = null; this.ev_ = null; this.st_ = null;
    if (p) setTimeout(() => { try { p.destroy(); } catch (e) { } }, 250);
    if (this.gotBye) { this.status = 'ended'; this.changed(); return; }
    this.status = 'lost'; this.tries = 0; this.err = '';
    this.changed();
    this.retry();
  },
  retry() {
    if (this.role !== 'guest' || (this.status !== 'lost' && this.status !== 'joining')) return;
    this.rejoin = true; this.status = 'joining'; this.err = '';
    this.dial(); this.changed();
  },

  /* ----- chegada de mensagens ----- */
  rx(conn, m) {
    if (!Array.isArray(m)) return;
    const t = m[0];
    if (this.host) {
      if (t === 'hello') { this.hello(conn, m); return; }
      if (!M.on || conn.peer !== this.mateId) return;
      this.lastRx = performance.now();
      if (t === 'p') { if (m[1] > this.lastSeq) { this.lastSeq = m[1]; this.mateState(m, 2); } }
      else if (t === 'E') this.events(m[1]);
      else if (t === 'bye') this.gotBye = true;
      return;
    }
    this.lastRx = performance.now();
    if (t === 'no') {
      if (m[1] === 'full' && this.rejoin && this.tries++ < 5) {   // voltando à sala: o anfitrião ainda não deu a ligação antiga por perdida
        const p = this.peer; this.peer = null; this.ev_ = null; this.st_ = null;
        setTimeout(() => { try { p.destroy(); } catch (e) { } }, 250);
        clearTimeout(this.redial); this.redial = setTimeout(() => { if (this.role === 'guest' && this.status === 'joining' && !this.peer) this.dial(); }, 4000);
      } else this.fail(m[1] === 'full' ? 'full' : 'old');
      return;
    }
    if (t === 'welcome') { this.enter(m[1]); return; }
    if (!M.on) return;
    if (t === 's') this.snap(m);
    else if (t === 'E') this.events(m[1]);
    else if (t === 'bye') { this.gotBye = true; this.linkLost(); }
  },
  // anfitrião: alguém bateu na porta
  hello(conn, m) {
    const k = this.conns[conn.peer] || {};
    if (m[1] !== NET.proto) { this.send(conn, ['no', 'old']); return; }
    if (G.state === 'title') return;
    if (M.on && conn.peer !== this.mateId) {
      // lugar ocupado. Se o parceiro atual está mudo há alguns segundos, quem chega fica com o lugar: quase sempre é ele mesmo voltando.
      if ((performance.now() - this.lastRx) / 1000 < NET.quiet) { this.send(conn, ['no', 'full']); return; }
      const old = this.conns[this.mateId]; delete this.conns[this.mateId];
      this.ev_ = null; this.st_ = null;
      if (old) for (const c of [old.ev, old.st]) { try { if (c) c.close(); } catch (e) { } }
      G.shots = G.shots.filter(s => !s.ghost);
    }
    resetMate();
    M.on = true; M.cls = CLASSES[m[2]] ? m[2] : 'cavaleiro'; M.lvl = nint(m[3], 1, 99, 1);
    const spot = freeSpotNear(P.x, P.y, 70, 10) || { x: P.x, y: P.y };
    M.x = M.nx = spot.x; M.y = M.ny = spot.y;
    this.mateId = conn.peer; this.ev_ = conn; this.st_ = k.st || null;
    this.status = 'linked'; this.lastRx = performance.now(); this.lastSeq = -1; this.seq = 0; this.out = []; this.gotBye = false; this.wiped = false;
    scaleEnemies();
    const broken = []; for (const b of G.barrels) if (b.broken) broken.push(b.i);
    this.send(conn, ['welcome', {
      cls: P.cls, lvl: P.lvl, x: Math.round(spot.x), y: Math.round(spot.y), hx: Math.round(P.x), hy: Math.round(P.y),
      flags: G.flags, step: G.quest.step, n: G.quest.n, chests: Object.keys(G.chests), ways: Object.keys(G.ways),
      rx: Math.round(G.respawn.x), ry: Math.round(G.respawn.y), barrels: broken
    }]);
    sparkle(M.x, M.y, 16, PAL.mint);
    UI.toast('Seu parceiro entrou na sala: ' + CLASSES[M.cls].name + ', nível ' + M.lvl + '.', 'gold');
    Sfx.play('quest');
    this.changed();
  },
  // convidado: o anfitrião abriu a porta. Monta aqui o mundo dele e entra com o herói.
  enter(w) {
    if (!w || typeof w !== 'object' || this.status !== 'joining') return;
    clearTimeout(this.timer);
    const again = this.rejoin && G.state !== 'title';
    resetState(); resetMate(); this.reps.clear();
    const f = w.flags || {};
    G.flags = { key: !!f.key, door: !!f.door, ogro: !!f.ogro, boss: !!f.boss, lodo: !!f.lodo, rei: !!f.rei };
    setStep(nint(w.step, 0, QUESTS.length - 1, 0), true); G.quest.n = nint(w.n, 0, 99, 0);
    for (const c of CHESTS) if (Array.isArray(w.chests) && w.chests.includes(c.id)) G.chests[c.id] = 1;
    for (const s of WAYSTONES) if (Array.isArray(w.ways) && w.ways.includes(s.id)) G.ways[s.id] = 1;
    buildWorld();
    G.enemies = []; G.pickups = [];
    if (Array.isArray(w.barrels)) for (const i of w.barrels) { const b = G.barrels[i]; if (b) { b.broken = true; World.block[tIdx(b.tx, b.ty)] = B_NONE; } }
    const ok = (x, y) => typeof x === 'number' && typeof y === 'number' && x > 0 && y > 0 && x < MAP_W * TILE && y < MAP_H * TILE && !circleSolid(x, y, 10);
    if (ok(w.rx, w.ry)) G.respawn = { x: w.rx, y: w.ry };
    if (!again) { const h = this.hero || {}; if (h.save) applyHero(h.save.p); else newPlayer(h.cls); }
    if (!again || !ok(P.x, P.y)) { if (ok(w.x, w.y)) { P.x = w.x; P.y = w.y; } else { P.x = G.respawn.x; P.y = G.respawn.y; } }
    M.on = true; M.cls = CLASSES[w.cls] ? w.cls : 'cavaleiro'; M.lvl = nint(w.lvl, 1, 99, 1);
    M.x = M.nx = nnum(w.hx, 0, MAP_W * TILE, P.x); M.y = M.ny = nnum(w.hy, 0, MAP_H * TILE, P.y);
    G.zone = zoneAt(P.x, P.y); G.dark = ZONES[G.zone].dark;
    this.status = 'linked'; this.rejoin = true; this.lastRx = performance.now(); this.seq = 0; this.out = []; this.tries = 0;
    UI.enterGame();
    UI.toast(again ? 'Você voltou à sala.' : 'Você entrou na sala ' + this.code + '. A jornada é a do seu parceiro; o herói é o seu.', 'gold');
    Sfx.play('quest');
    saveGame();
    this.changed();
  },

  /* ----- estado dos heróis ----- */
  self() {
    const f = (P.dead ? 1 : 0) | (G.state !== 'play' ? 2 : 0) | (P.moving ? 4 : 0) | (P.inv > 0 && !P.dead ? 8 : 0) | (P.bag.length >= BAG_SIZE ? 16 : 0) | (P.potions >= POTION_MAX ? 32 : 0) | (P.hideT > 0 && !P.dead ? 64 : 0);
    const al = [];   // aliados deste herói (lobo, sombra): o parceiro só desenha
    for (const a of G.allies) al.push(E_TYPES.indexOf(a.type), Math.round(a.x), Math.round(a.y), Math.round(clamp(a.hp / a.maxHp, 0, 1) * 100), Math.round(a.ang * 100), (a.kind === 'wolf' ? 0 : 1) | (a.moving ? 2 : 0) | (a.strikeT > 0 ? 4 : 0) | (a.kind === 'sov' ? 8 : 0));
    return [Math.round(P.x), Math.round(P.y), +P.aim.toFixed(2), Math.ceil(P.hp), G.ps.maxHp, P.lvl, f, Math.round(this.score.dmg), this.score.kills, this.score.falls, al, this.score.stars];
  },
  mateState(a, i) {
    if (!Array.isArray(a)) return;
    const x = nnum(a[i], 0, MAP_W * TILE, null), y = nnum(a[i + 1], 0, MAP_H * TILE, null);
    if (x == null || y == null) return;
    M.nx = x; M.ny = y;
    if (dist(M.x, M.y, x, y) > 260) { M.x = x; M.y = y; }   // voltou ao marco ou a ligação engasgou: não desliza pelo mapa
    M.aim = nnum(a[i + 2], -7, 7, M.aim); M.maxHp = nint(a[i + 4], 1, 99999, 1); M.hp = nnum(a[i + 3], 0, M.maxHp, 0); M.lvl = nint(a[i + 5], 1, 99, 1);
    const f = nint(a[i + 6], 0, 255, 0), was = M.dead;
    M.dead = !!(f & 1); M.busy = !!(f & 2); M.moving = !!(f & 4); M.inv = f & 8 ? 0.2 : 0; M.bagFull = !!(f & 16); M.potFull = !!(f & 32); M.hide = !!(f & 64);
    const al = Array.isArray(a[i + 10]) ? a[i + 10] : [], list = [];
    for (let k = 0; k + 5 < al.length && list.length < 3; k += 6) {
      const type = E_TYPES[al[k]]; if (!type) continue;
      const x = nnum(al[k + 1], 0, MAP_W * TILE, 0), y = nnum(al[k + 2], 0, MAP_H * TILE, 0), old = M.allies[list.length];
      const o = old && old.type === type ? old : { type, x, y, walk: 0, t: 0, strikeT: 0, maxHp: 1 };
      o.nx = x; o.ny = y; if (dist(o.x, o.y, x, y) > 200) { o.x = x; o.y = y; }
      o.hp = nnum(al[k + 3], 0, 100, 100) / 100; o.ang = nnum(al[k + 4], -1e4, 1e4, 0) / 100;
      const b = nint(al[k + 5], 0, 15, 0); o.kind = b & 8 ? 'sov' : b & 1 ? 'shade' : 'wolf'; o.moving = !!(b & 2); if (b & 4 && o.strikeT <= 0) o.strikeT = 0.2;
      list.push(o);
    }
    M.allies = list;
    M.score = [nint(a[i + 7], 0, 1e9, 0), nint(a[i + 8], 0, 1e6, 0), nint(a[i + 9], 0, 1e6, 0), nint(a[i + 11], 0, 999, 0)];
    if (M.dead && !was) { puff(M.x, M.y, 14, '#5b4a58'); UI.toast('Seu parceiro tombou.', 'warn'); M.swing = null; M.dashT = 0; M.spinT = 0; }
    if (!M.dead && was) { sparkle(M.x, M.y, 16, PAL.gold); UI.toast('Seu parceiro está de pé outra vez.'); }
  },
  // gestos do parceiro: o boneco dele repete aqui o que ele fez lá
  mateAnim(dt) {
    const k = 1 - Math.exp(-16 * dt);
    M.x += (M.nx - M.x) * k; M.y += (M.ny - M.y) * k;
    for (const key of ['hurtT', 'dashT', 'spinT', 'castT', 'novaT', 'inv', 'rageT']) if (M[key] > 0) M[key] -= dt;
    for (const o of M.allies) { o.x += (o.nx - o.x) * k; o.y += (o.ny - o.y) * k; o.t += dt; if (o.moving) o.walk += dt * 15; if (o.strikeT > 0) o.strikeT -= dt; }
    if (M.dashT <= 0) M.chargeHit = null;
    if (M.swing) { M.swing.t += dt; if (M.swing.t >= M.swing.dur) M.swing = null; }
    if (M.moving) M.walkT += dt;
  },
  mateAct(a) {
    if (M.dead) return;
    switch (a[1]) {
      case 'sw': {
        const heavy = !!a[3], w = CLASSES[M.cls].swing, i = heavy ? 1 : 0;
        M.aim = nnum(a[2], -7, 7, M.aim);
        M.swing = { ang: M.aim, heavy, dir: a[4] < 0 ? -1 : 1, t: 0, dur: w ? w.dur[i] : heavy ? 0.24 : 0.19, arc: w ? w.arc[i] : heavy ? 2.7 : 2.0, reach: w ? w.reach[i] : heavy ? 76 : 64 };
        break;
      }
      // técnicas das classes novas: aqui só o efeito; o dano vem de quem usou
      case 'qk': M.novaT = 0.3; ringFx(M.x, M.y, 115, PAL.gold); burst(M.x, M.y, 18, '#cdbfa2', 280, 20); sfxAt(M.x, M.y, 'boom'); shakeAt(M.x, M.y, 6); break;
      case 'rg': M.rageT = 6; ringFx(M.x, M.y, 60, '#e62e60'); burst(M.x, M.y, 14, '#e62e60', 220, 22); sfxAt(M.x, M.y, 'roar'); break;
      case 'hl': M.castT = 0.2; ringFx(M.x, M.y, 150, '#7fe08f'); sparkle(M.x, M.y, 10, '#7fe08f'); break;
      case 'vn': puff(M.x, M.y, 14, '#27304a'); break;
      case 'wf': M.castT = 0.2; break;
      case 'sm': case 'rt': case 'cu': {
        const x = nnum(a[2], 0, MAP_W * TILE, M.x), y = nnum(a[3], 0, MAP_H * TILE, M.y);
        M.castT = 0.2; areaFx(x, y, a[1] === 'sm' ? 85 : a[1] === 'rt' ? 105 : 110, a[1] === 'sm' ? '#ffe08a' : a[1] === 'rt' ? '#93d349' : '#c47bff');
        break;
      }
      case 'da': M.dashDx = nnum(a[2], -1, 1, 0); M.dashDy = nnum(a[3], -1, 1, 1); M.dashT = 0.17; M.chargeHit = null; M.swing = null; break;
      case 'ch': M.dashDx = nnum(a[2], -1, 1, 0); M.dashDy = nnum(a[3], -1, 1, 1); M.dashT = 0.26; M.chargeHit = true; M.swing = null; break;
      case 'sp': M.spinT = 0.36; M.swing = null; break;
      case 'no': M.novaT = 0.3; ringFx(M.x, M.y, 125, '#b48cff'); burst(M.x, M.y, 16, '#b48cff', 260, 20); sfxAt(M.x, M.y, 'boom'); break;
      case 'po': sparkle(M.x, M.y, 10, '#7fe08f'); break;
      case 'hu': M.hurtT = 0.3; burst(M.x, M.y, 8, PAL.potion, 170, 22); break;
      case 'lv': sparkle(M.x, M.y, 24, PAL.gold); ringFx(M.x, M.y, 70, PAL.gold); break;
    }
  },

  /* ----- retrato do mundo (anfitrião envia, convidado aplica) ----- */
  world() {
    const es = [];
    for (const e of G.act || []) {
      if (e.dead || es.length >= 11 * 48) continue;
      const bits = (e.aggro ? 1 : 0) | (e.tgt === M ? 2 : 0) | (e.summoned ? 4 : 0) | (e.dizzy > 0 ? 8 : 0) | (e.phase === 2 ? 16 : 0) | (Math.round(clamp(e.alpha, 0, 1) * 7) << 5) | (e.rootT > 0 ? 256 : 0) | (e.curseT > 0 ? 512 : 0) | (e.fury ? 1024 : 0);
      es.push(e.id, E_TYPES.indexOf(e.type), e.lvl, Math.round(e.x), Math.round(e.y), Math.max(1, Math.ceil(e.hp)), e.maxHp, Math.max(0, E_STATES.indexOf(e.state)),
        Math.round(clamp(e.t || 0, -9, 9) * 100), Math.round((e.ang || 0) * 100), bits);
    }
    const pk = [];
    for (const p of G.pickups) {
      if (pk.length >= 6 * 60) break;
      pk.push(p.id, p.kind === 'gold' ? 0 : p.kind === 'potion' ? 1 : 2, Math.round(p.x), Math.round(p.y), p.kind === 'item' ? Math.max(0, ITEM_MODELS.indexOf(p.item.model)) : 0, p.kind === 'item' ? p.item.rar : 0);
    }
    const f = G.flags, fb = (f.key ? 1 : 0) | (f.door ? 2 : 0) | (f.ogro ? 4 : 0) | (f.boss ? 8 : 0) | (f.lodo ? 16 : 0) | (f.rei ? 32 : 0) | (f.corv ? 64 : 0) | (f.vorg ? 128 : 0);
    return ['s', ++this.seq, this.self(), es, G.quest.step, G.quest.n, fb, G.bossRef && !G.bossRef.dead ? G.bossRef.id : 0, pk, riftsPack(), G.quest.got || 0];
  },
  replica(id, type, lvl, x, y) {
    const e = spawnEnemy(type, x, y, { lvl });
    G.enemies.pop();
    e.id = id; e.nx = x; e.ny = y; e.keepT = 0; e.hpHold = 0; e.state = 'idle'; e.t = 0;
    this.reps.set(id, e);
    return e;
  },
  snap(m) {
    if (!(m[1] > this.lastSeq)) return;   // retrato mais velho que o último aplicado
    this.lastSeq = m[1];
    this.mateState(m[2], 0);
    const a = Array.isArray(m[3]) ? m[3] : [], seen = new Set();
    for (let i = 0; i + 10 < a.length; i += 11) {
      const id = nint(a[i], 1, 1e9, 0), type = E_TYPES[a[i + 1]];
      if (!id || !type) continue;
      const x = nnum(a[i + 3], 0, MAP_W * TILE, 0), y = nnum(a[i + 4], 0, MAP_H * TILE, 0);
      let e = this.reps.get(id);
      if (!e || e.type !== type) e = this.replica(id, type, nint(a[i + 2], 1, 99, 1), x, y);
      seen.add(id); e.miss = 0;
      if (e.dead) continue;   // o abate já chegou: retrato atrasado não levanta ninguém
      e.nx = x; e.ny = y;
      if (dist(e.x, e.y, x, y) > 150) { e.x = x; e.y = y; }   // sumiu e reapareceu em outro ponto: não desliza
      e.maxHp = nint(a[i + 6], 1, 1e6, e.maxHp);
      const hp = nnum(a[i + 5], 1, e.maxHp, e.hp);
      e.hp = e.hpHold > 0 ? Math.min(e.hp, hp) : hp;
      const st = E_STATES[a[i + 7]] || 'idle';
      if (st !== e.state) { e.state = st; e.hitMe = false; }
      e.t = nnum(a[i + 8], -900, 900, 0) / 100;
      if (e.strikeT <= 0) e.ang = nnum(a[i + 9], -1e5, 1e5, 0) / 100;
      const b = nint(a[i + 10], 0, 2047, 0);
      e.aggro = !!(b & 1); e.tgt = b & 2 ? P : M; e.summoned = !!(b & 4); e.dizzy = b & 8 ? 0.3 : 0; e.phase = b & 16 ? 2 : 1; e.alpha = ((b >> 5) & 7) / 7;
      e.rootT = b & 256 ? 0.3 : 0; e.curseT = b & 512 ? 0.3 : 0; e.fury = !!(b & 1024);
    }
    // quem saiu do retrato foi para longe ou voltou ao seu canto. Espera meio segundo antes de tirar da tela:
    // se foi abatido, a notícia do abate pode chegar logo depois do retrato, e a queda precisa aparecer.
    for (const [id, e] of this.reps) if (!seen.has(id) && !e.dead && (e.miss = (e.miss || 0) + 1) > 6) this.reps.delete(id);
    G.enemies = Array.from(this.reps.values());
    const step = nint(m[4], 0, QUESTS.length - 1, G.quest.step);
    const got = nint(m[10], 0, 255, 0), moved = step !== G.quest.step;
    if (moved) { G.quest.step = step; G.quest.n = nint(m[5], 0, 99, 0); placeNpcs(true); stepNotice(); }
    else G.quest.n = nint(m[5], 0, 99, 0);
    if (moved || got !== G.quest.got) { G.quest.got = got; syncQuestInter(); }   // objetos de missão que ainda estão no chão
    const fb = nint(m[6], 0, 255, 0);
    G.flags.key = !!(fb & 1); G.flags.ogro = !!(fb & 4); G.flags.boss = !!(fb & 8); G.flags.lodo = !!(fb & 16); G.flags.rei = !!(fb & 32); G.flags.corv = !!(fb & 64); G.flags.vorg = !!(fb & 128);
    riftsApply(m[9]);
    if (fb & 2) openDoor();
    const br = this.reps.get(nint(m[7], 0, 1e9, 0));
    if (br && !br.dead && br !== G.bossRef) { sfxAt(br.x, br.y, 'roar'); bossWarn(br); }
    G.bossRef = br && !br.dead ? br : null;
    const pk = Array.isArray(m[8]) ? m[8] : [], old = new Map(), list = [];
    for (const p of G.pickups) old.set(p.id, p);
    for (let i = 0; i + 5 < pk.length; i += 6) {
      const id = nint(pk[i], 1, 1e9, 0), k = pk[i + 1];
      const p = old.get(id) || { id, t: 0, kind: k === 0 ? 'gold' : k === 1 ? 'potion' : 'item', amount: 0, item: { model: ITEM_MODELS[pk[i + 4]] || 'Gema', rar: nint(pk[i + 5], 0, 3, 0) } };
      p.x = nnum(pk[i + 2], 0, MAP_W * TILE, 0); p.y = nnum(pk[i + 3], 0, MAP_H * TILE, 0);
      list.push(p);
    }
    for (const p of G.pickups) if (p.local) list.push(p);   // o que é só deste aparelho não vem no retrato
    G.pickups = list;
  },
  // convidado: os inimigos deslizam até a posição mais recente e os encontrões são conferidos contra o herói daqui
  guestWorld(dt) {
    const k = 1 - Math.exp(-14 * dt), live = !M.away;   // com o anfitrião fora do jogo o mundo fica parado e ninguém apanha
    let gone = false;
    for (const [id, e] of this.reps) {
      e.anim += dt;
      if (e.flash > 0) e.flash -= dt; if (e.strikeT > 0) e.strikeT -= dt; if (e.touchCd > 0) e.touchCd -= dt; if (e.hpHold > 0) e.hpHold -= dt;
      if (e.dead) { e.keepT -= dt; if (e.keepT <= 0) { this.reps.delete(id); gone = true; } continue; }
      const mx = (e.nx - e.x) * k, my = (e.ny - e.y) * k;
      e.x += mx; e.y += my; e.walk += Math.hypot(mx, my) * 0.085; e.t -= dt;
      statusFx(e, dt);
      if (!live) continue;
      if (e.def.ai === 'hop') touchHit(e);
      else if (e.state === 'lunge') ramHit(e, 2, 1);
      else if (e.state === 'charge') ramHit(e, 0, 1.15, 480);
      if (e.def.ai === 'boss') bossSparks(e, dt);
    }
    if (gone) G.enemies = Array.from(this.reps.values());
  },
  find(id) { return this.guest ? this.reps.get(id) : G.enemies.find(e => e.id === id); },

  /* ----- eventos ----- */
  events(list) {
    if (!Array.isArray(list)) return;
    for (const a of list) { if (Array.isArray(a)) { try { this.event(a); } catch (e) { /* evento malformado: ignora e segue */ } } }
  },
  event(a) {
    const host = this.host;
    switch (a[0]) {
      case 'a': this.mateAct(a); return;
      case 'sh': {   // projétil criado no outro aparelho
        const kind = SHOT_KINDS[a[2]], fl = nint(a[9], 0, 7, 0), enemy = !!(fl & 1);
        if (!kind || (enemy && host)) return;
        const lag = Math.min(this.rtt / 2, 0.12), vx = nnum(a[5], -1200, 1200, 0), vy = nnum(a[6], -1200, 1200, 0);
        const s = { id: nint(a[1], -1e9, 1e9, 0), kind, enemy, x: nnum(a[3], 0, MAP_W * TILE, 0) + vx * lag, y: nnum(a[4], 0, MAP_H * TILE, 0) + vy * lag, vx, vy,
          life: nnum(a[7], 0, 4, 0.5) - lag, r: nnum(a[8], 2, 14, 6), pierce: !!(fl & 2), heavy: !!(fl & 4), dmg: nnum(a[10], 0, 999, 0), lvl: nint(a[11], 1, 99, 1), aoe: nnum(a[12], 0, 120, 0), ang: nnum(a[13], -7, 7, 0) };
        if (!enemy) { s.ghost = true; M.castT = 0.16; if (kind !== 'dagger') M.aim = s.ang; sfxAt(s.x, s.y, kind === 'arrow' || kind === 'pierce' || kind === 'thorn' || kind === 'dagger' ? 'arrow' : kind === 'fire' ? 'fire' : 'bolt'); }
        if (G.shots.length < 160) G.shots.push(s);
        return;
      }
      case 'sx': { const id = a[1]; G.shots = G.shots.filter(s => s.id !== id); return; }
      case 'ba': { const b = G.barrels[nint(a[1], 0, 999, -1)]; if (b) breakBarrel(b, true); return; }
      case 'ch': { const it = G.inter.find(o => o.kind === 'chest' && o.id === a[1]); if (it) openChest(it, true); return; }
      case 'wy': { const it = G.inter.find(o => o.kind === 'way' && o.id === a[1]); if (it && !it.lit) { it.lit = true; G.ways[it.id] = 1; if (host) saveGame(); } return; }
      case 'dr': if (!host || G.flags.key) openDoor(); return;
      case 'hd': {
        const away = !!a[1]; if (away === M.away) return;
        M.away = away;
        UI.toast(away ? 'Seu parceiro saiu da tela do jogo.' + (host ? '' : ' O mundo espera por ele.') : 'Seu parceiro voltou.', away ? 'warn' : '');
        return;
      }
      case 'hp': {   // Luz Curativa da Clériga parceira: vale para o herói daqui se ele estiver por perto
        const n = nint(a[1], 1, 9999, 0);
        if (n && !P.dead && dist(P.x, P.y, nnum(a[2], 0, MAP_W * TILE, -9999), nnum(a[3], 0, MAP_H * TILE, -9999)) < 280) healSelf(Math.min(n, Math.round(G.ps.maxHp * 0.6)));
        return;
      }
      case 'pg': this.ev('pr', a[1]); return;
      case 'pr': this.rtt = clamp((performance.now() - nnum(a[1], 0, 1e12, 0)) / 1000, 0, 2); return;
    }
    if (host) {
      switch (a[0]) {
        case 'hit': {   // golpe do parceiro num inimigo
          const e = this.find(a[1]); if (!e || e.dead) return;
          const amt = nint(a[2], 1, 9999, 1);
          hitFx(e, amt, !!a[6], nhex(a[7]), false);
          applyHit(e, amt, nnum(a[3], 0, MAP_W * TILE, e.x), nnum(a[4], 0, MAP_H * TILE, e.y), nnum(a[5], 0, 600, 190), M);
          return;
        }
        case 'adv': advanceTalk(nint(a[1], 0, QUESTS.length, -1)); return;
        case 'col': takeObj(nint(a[1], 0, QUESTS.length - 1, -1), nint(a[2], 0, 7, -1), false); return;   // o convidado recolheu um objeto de missão
        case 'rin': { const r = G.rifts.find(f => f.id === nint(a[1], 1, 1e9, 0)); if (r && !r.sealed) startRun(r); return; }   // o convidado entrou numa fenda
        case 'fx': {   // Raízes ou Maldição lançadas pelo parceiro
          const kind = a[1] === 0 ? 'root' : 'curse', dur = nnum(a[2], 0, 8, 0);
          for (let i = 3; i < a.length && i < 27; i++) { const e = this.find(a[i]); if (e && !e.dead) setStatus(e, kind, dur); }
          return;
        }
      }
      return;
    }
    switch (a[0]) {
      case 'h': { const e = this.reps.get(a[1]); if (e && !e.dead) hitFx(e, nint(a[2], 1, 9999, 1), !!a[3], nhex(a[4]), false); return; }
      case 'k': {   // abate: quem decide é o anfitrião; o XP cada um soma o seu
        const type = E_TYPES[a[4]]; if (!type) return;
        const e = this.reps.get(a[1]), x = e ? e.x : nnum(a[2], 0, MAP_W * TILE, P.x), y = e ? e.y : nnum(a[3], 0, MAP_H * TILE, P.y);
        if (e) { if (e.dead) return; e.dead = true; e.keepT = 1.2; e.aggro = false; }
        killFx(x, y, type);
        if (a[7]) {
          G.stats.kills++; this.score.kills++;
          const lvl = nint(a[6], 1, 99, 1);
          if (!(e && e.allyHit)) pact(type, lvl, x, y, e ? e.maxHp : enemyStats(type, lvl).hp, e ? e.summoned : false);
          bindBoss(type, lvl);
        }
        killXp(x, y, nnum(a[5], 0, 5000, 0), nint(a[6], 1, 99, 1));
        const u = ENEMIES[type].unique;
        if (ENEMIES[type].boss && (u || ENEMIES[type].guard)) {   // chefe da trilha ou guardião de fenda: o que ele chamou some com ele
          for (const s of this.reps.values()) if (s.summoned && !s.dead) { s.dead = true; s.keepT = 1; puff(s.x, s.y, 8, '#6b6480'); }
          G.hazards = []; G.shots = G.shots.filter(s => !s.enemy);
          G.slow = 1.8; G.shake = 16;
          const q = curStep();
          if (ENEMIES[type].finale && (u === 'boss' || (q.t === 'boss' && q.unique === u))) { G.victoryT = 3; G.finale = ENEMIES[type].finale; }
        }
        return;
      }
      case 'st': {   // fim do aviso: o inimigo desfere o golpe
        const e = this.reps.get(a[1]); if (!e || e.dead) return;
        e.ang = nnum(a[6], -7, 7, e.ang); e.strikeT = nnum(a[2], 0, 0.5, 0.2);
        const reach = nnum(a[3], 0, 220, 0);
        if (reach) { sfxAt(e.x, e.y, 'enemySwing'); arcHit(e, reach, nnum(a[4], 0, 3.2, 1), nnum(a[5], 0, 600, 0)); }
        return;
      }
      case 'hz':
        if (G.hazards.length < 40) G.hazards.push({ id: nint(a[1], 1, 1e9, 0), x: nnum(a[2], 0, MAP_W * TILE, 0), y: nnum(a[3], 0, MAP_H * TILE, 0), r: nnum(a[4], 10, 200, 60), dur: nnum(a[5], 0.2, 4, 1),
          dmg: nnum(a[6], 0, 999, 0), lvl: nint(a[7], 1, 99, 1), kb: nnum(a[8], 0, 600, 0), ash: a[9] === 1, tox: a[9] === 2, owner: this.reps.get(a[10]) || null, t: Math.min(this.rtt / 2, 0.12) });
        return;
      case 'rw': {   // recompensa de missão: cada passo paga uma vez
        const i = nint(a[1], 0, QUESTS.length - 1, -1), q = QUESTS[i];
        if (q && q.reward && !this.paid.has(i)) { this.paid.add(i); giveReward(q.reward); saveGame(); }
        return;
      }
      case 't': if (typeof a[1] === 'string') UI.toast(a[1].slice(0, 160), a[2] === 'gold' || a[2] === 'warn' ? a[2] : ''); return;
      case 'go': { const n = nint(a[1], 1, 9999, 0); if (!n) return; P.gold += n; floatText(P.x, P.y, '+' + n, 'gold', 40); if (a[2]) Sfx.play('coin'); return; }
      case 'pk': {   // o anfitrião entregou o que o herói daqui apanhou
        if (a[1] === 'p') {
          if (P.potions < POTION_MAX) { P.potions++; UI.toast('Poção de vida.'); Sfx.play('pick'); }
          else { P.gold += 10; UI.toast('A poção não coube e virou 10 de ouro.'); }
          return;
        }
        const it = cleanItem(a[2]); if (!it) return;
        if (P.bag.length < BAG_SIZE) { P.bag.push(it); UI.toast(it.name + ' (' + RARITY[it.rar].name + ')', 'rar' + it.rar); Sfx.play('pick'); sparkle(P.x, P.y, 6, RARITY[it.rar].color); }
        else { P.gold += it.value; UI.toast('Bolsa cheia: ' + it.name + ' virou ' + it.value + ' de ouro.'); }
        return;
      }
      case 'wipe': G.shots = []; G.hazards = []; G.riseT = 0; UI.toast('Os dois caíram. Os inimigos se recompõem.', 'warn'); return;
      case 'rs': if (inRift(P)) { riftPrize(nint(a[1], 0, RIFT.ranks.length - 1, 0), !!a[2]); G.hazards = []; G.shots = G.shots.filter(s => !s.enemy); saveGame(); } return;   // fenda selada: o prêmio é de quem estava lá dentro
      case 'ms': this.missionTally(nint(a[1], 0, 999, 0), nint(a[2], 0, 999, 0), nint(a[3], 0, 200, 0)); return;
      case 'bs': if (typeof a[1] === 'string') this.bossTally(a[1].slice(0, 40), nint(a[2], 0, 100, 50), nint(a[3], 0, 400, 0)); return;
    }
  },

  /* ----- a cada quadro ----- */
  tick(dt) {
    if (!M.on) return;
    const now = performance.now();
    this.mateAnim(dt);
    this.acc += dt;
    if (this.host) { if (this.acc >= 1 / NET.snapHz) { this.acc = 0; this.state(this.world()); } }
    else if (this.acc >= 1 / NET.stateHz) { this.acc = 0; this.state(['p', ++this.seq].concat(this.self())); }
    this.pingT -= dt;
    if (this.pingT <= 0) { this.pingT = 2; this.ev('pg', Math.round(now)); }
    if (this.guest) { this.saveT -= dt; if (this.saveT <= 0) { this.saveT = 20; saveGame(); } }   // o que o convidado ganha fica guardado mesmo se o aparelho apagar
    this.flush();
    if (this.host) {   // os dois caídos: os inimigos se recompõem e os dois podem se levantar
      if (P.dead && M.dead) { if (!this.wiped) { this.wiped = true; resetEnemies(); G.shots = []; G.hazards = []; G.riseT = 0; this.ev('wipe'); UI.toast('Os dois caíram. Os inimigos se recompõem.', 'warn'); } }
      else this.wiped = false;
    }
    const idle = (now - this.lastRx) / 1000;
    this.quietOn = idle > NET.quiet && !M.away;
    if (idle > (M.away ? NET.away : NET.drop)) this.linkLost();
  },
  // o jogo saiu da tela (ou voltou): avisa o parceiro, porque daqui em diante este aparelho para de mandar notícia
  hidden(h) {
    if (!M.on) return;
    this.lastRx = performance.now();
    this.flush();
    this.send(this.ev_, ['E', [['hd', h ? 1 : 0]]]);
  }
};
