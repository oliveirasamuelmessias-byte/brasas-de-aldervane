'use strict';
/* ============================================================
   Lógica do jogo: herói e classes, combate, IA dos inimigos,
   saque, missões e salvamento. Tudo acontece num plano 2D
   (x para leste, y para sul, em px de jogo); o render3d.js só
   desenha esse estado em 3D.
   ============================================================ */

const SAVE_KEY = 'aldervane.save.v2';

const G = {
  state: 'title',           // title | play | dialog | panel | dead | victory
  time: 0, enemies: [], shots: [], hazards: [], pickups: [], parts: [], texts: [], inter: [], barrels: [],
  flags: { key: false, door: false, ogro: false, boss: false, lodo: false, rei: false, corv: false, vorg: false },   // lodo e rei: chefes do segundo capítulo · corv e vorg: do terceiro
  quest: { step: 0, n: 0 }, chests: {}, ways: {},   // step: passo atual da trilha (QUESTS) · n: abates contados no passo
  respawn: { x: 14.5 * TILE, y: 33.5 * TILE },
  stats: { kills: 0, deaths: 0, time: 0 },
  hitstop: 0, shake: 0, slow: 0, zone: 'vila', dark: 0, flowT: 0, eid: 0, sid: 0, pid: 0, hid: 0,
  near: null, bossRef: null, deathT: 0, victoryT: 0, tomeIdx: 0, ps: null, bagWarn: 0,
  riseT: 0, qk: [0, 0],     // jogo em dupla: espera para se levantar · abates de cada um na missão em curso
  allies: [], aid: 0        // aliados do herói deste aparelho (lobo do Druida, sombra do Necromante)
};
const P = { cls: 'cavaleiro' };

/* ---------- parceiro (jogo em dupla) ----------
   M é o herói do outro jogador visto deste aparelho. Posição, vida e gestos chegam pela rede (net.js);
   aqui ele só é desenhado e, no aparelho do anfitrião, serve de alvo para os inimigos. */
const M = { on: false };
function resetMate() {
  Object.assign(M, {
    on: false, cls: 'cavaleiro', x: 0, y: 0, nx: 0, ny: 0, r: 12, cr: 10, aim: Math.PI / 2, lvl: 1, hp: 1, maxHp: 1,
    dead: false, away: false, busy: false, inv: 0, hurtT: 0, moving: false, walkT: 0,
    dashT: 0, dashDx: 0, dashDy: 1, chargeHit: null, spinT: 0, swing: null, castT: 0, novaT: 0,
    bagFull: false, potFull: false, score: [0, 0, 0, 0], hide: false, rageT: 0, allies: []
  });
}
resetMate();
// parceiro em condição de lutar: na sala, de pé, com o jogo na frente e sem painel aberto
const mateUp = () => M.on && !M.dead && !M.away && !M.busy && !M.hide;
// com dois heróis no mundo os inimigos aguentam mais (quem faz essa conta é o aparelho do anfitrião)
const coopHp = d => M.on && !Net.guest ? (d.boss ? COOP.bossHp : COOP.hp) : 1;
function scaleEnemies() {
  for (const e of G.enemies) {
    const max = Math.round(e.baseHp * coopHp(e.def));
    if (max !== e.maxHp) { e.hp = Math.max(1, Math.round(e.hp * max / e.maxHp)); e.maxHp = max; }
  }
}
// distância até o herói mais próximo que está no mundo, de pé ou caído
function heroDist(x, y) { const d = dist(x, y, P.x, P.y); return M.on ? Math.min(d, dist(x, y, M.x, M.y)) : d; }
// aviso que os dois jogadores leem
function sayAll(text, cls) { UI.toast(text, cls); Net.ev('t', text, cls || ''); }
// som de coisa do mundo: só toca se acontece perto do herói deste aparelho
function sfxAt(x, y, name) { if (dist(x, y, P.x, P.y) < 720) Sfx.play(name); }
function shakeAt(x, y, v) { if (dist(x, y, P.x, P.y) < 720) G.shake = Math.max(G.shake, v); }

/* ---------- herói ---------- */
function newPlayer(cls) {
  Object.assign(P, {
    cls: CLASSES[cls] ? cls : 'cavaleiro',
    x: World.start.x, y: World.start.y, r: 12, cr: 10, aim: Math.PI / 2, mdx: 0, mdy: 1,
    lvl: 1, xp: 0, pts: 0, attr: { forca: 0, vigor: 0, arcano: 0, agil: 0 },
    gold: 0, potions: 3,
    equip: { arma: { ...START_GEAR.arma }, armadura: { ...START_GEAR.armadura }, amuleto: null },
    bag: [], forgeDmg: 0, forgeDef: 0,
    hp: 100, mp: 40, st: 100,
    atkCd: 0, atkAnim: 0, atkAng: 0, combo: 0, comboT: 0, swing: null, castT: 0,
    dashT: 0, dashCd: 0, dashDx: 0, dashDy: 0, chargeHit: null, inv: 0, hurtT: 0,
    cd1: 0, cd2: 0, potCd: 0, spinT: 0, spinHit: null, novaT: 0,
    walkT: 0, moving: false, dead: false, kbx: 0, kby: 0, stDelay: 0, combatT: 0,
    rageT: 0, hideT: 0, ambush: 0, pactCd: 0,  // Fúria · Sumiço · golpe crítico garantido ao sair do Sumiço · recarga do Pacto das Sombras
    sov: null, sovCd: 0,                        // sombra de chefe presa pelo Necromante { type, lvl } · recarga para chamá-la
    seal: { n: 0, best: -1 }                    // fendas seladas · maior grau já selado (-1: nenhum)
  });
  G.allies = [];
  G.ps = pStats();
  P.hp = G.ps.maxHp; P.mp = G.ps.maxMp;
}
// Atributos derivados (recalculados a cada quadro)
function pStats() {
  const a = P.attr, c = CLASSES[P.cls];
  let dmg = 0, def = 0, hp = 0, mp = 0, crit = 0;
  for (const k in P.equip) { const it = P.equip[k]; if (it) { dmg += it.dmg; def += it.def; hp += it.hp; mp += it.mp; crit += it.crit; } }
  return {
    maxHp: Math.round(c.hp + a.vigor * 14 + (P.lvl - 1) * LEVEL_GAIN.hp + hp),
    maxMp: Math.round(c.mp + a.arcano * 8 + mp),
    dmg: c.dmg + a.forca * 2.2 + (P.lvl - 1) * LEVEL_GAIN.dmg + dmg + P.forgeDmg * 2,
    spell: 16 + a.arcano * 4 + (P.lvl - 1) * LEVEL_GAIN.spell,
    def: c.def + def + P.forgeDef,
    crit: c.crit + a.agil * 1.5 + crit,
    spd: (c.spd + a.agil * 3) * (P.rageT > 0 ? 1.15 : 1) * (P.hideT > 0 ? 1.3 : 1),
    stRegen: 30 + a.agil * 2,
    mpRegen: c.mpRegen + a.arcano * 0.25
  };
}

/* ---------- montagem do mundo ---------- */
function openDoorTiles() { for (const [x, y] of World.doorTiles) World.block[tIdx(x, y)] = B_NONE; }
function buildWorld() {
  placeNpcs();
  genWorld();
  if (G.flags.door) openDoorTiles();
  G.enemies = []; G.shots = []; G.hazards = []; G.pickups = []; G.parts = []; G.texts = [];
  G.bossRef = null;
  for (const [type, tx, ty, lvl] of SPAWNS) {
    const d = ENEMIES[type];
    if (d.unique && G.flags[d.unique]) continue;
    spawnEnemy(type, (tx + 0.5) * TILE, (ty + 0.5) * TILE, { lvl });
  }
  G.inter = [];
  const c = o => ({ x: (o.tx + 0.5) * TILE, y: (o.ty + 0.5) * TILE });
  for (const n of NPCS) G.inter.push({ kind: 'npc', id: n.id, name: n.name, ...c(n) });
  for (const o of CHESTS) G.inter.push({ kind: 'chest', id: o.id, tier: o.tier, minRar: o.minRar, open: !!G.chests[o.id], ...c(o) });
  for (const w of WAYSTONES) G.inter.push({ kind: 'way', id: w.id, name: w.name, tx: w.tx, ty: w.ty, lit: !!G.ways[w.id], ...c(w) });
  G.inter.push({ kind: 'door', id: 'door', x: 73.5 * TILE, y: 41.5 * TILE, open: G.flags.door });
  G.barrels = World.barrels.map((b, i) => ({ i, tx: b.tx, ty: b.ty, broken: false, ...c(b) }));
  syncRiftInter(); syncQuestInter();
}
function spawnEnemy(type, x, y, opts) {
  const d = ENEMIES[type], st = enemyStats(type, opts && opts.lvl), hp = Math.round(st.hp * coopHp(d));
  const e = {
    id: ++G.eid, type, def: d, x, y, sx: x, sy: y, lvl: st.lvl, hp, maxHp: hp, baseHp: st.hp, dmg: st.dmg, xp: st.xp, r: d.r, cr: Math.min(d.r, 15),
    state: 'idle', t: rand(0, 1.5), flash: 0, kbx: 0, kby: 0,
    aggro: false, cd: rand(0.3, 1), cd2: rand(2, 4), touchCd: 0, anim: rand(0, 6), walk: 0,
    dead: false, respawnT: 0, alpha: 1, ang: rand(0, 6.28), losT: 0, los: false, strikeT: 0,
    wx: x, wy: y, summoned: !!(opts && opts.summoned), pending: 0, tgt: null, hitMe: false
  };
  G.enemies.push(e);
  return e;
}

/* ---------- efeitos ----------
   x, y: posição no chão · z: altura · vz: velocidade vertical (px) */
function part(o) { if (G.parts.length < 420) G.parts.push(o); }
function burst(x, y, n, color, spd, z) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = rand(40, spd || 170);
    part({ k: 'dot', x, y, z: z == null ? 18 : z, vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(70, 210), g: 560, life: rand(0.3, 0.55), max: 0.55, size: rand(3, 5.5), color });
  }
}
function puff(x, y, n, color, z) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = rand(10, 60);
    part({ k: 'puff', x: x + rand(-6, 6), y: y + rand(-6, 6), z: (z == null ? 14 : z) + rand(-4, 8), vx: Math.cos(a) * s, vy: Math.sin(a) * s, vz: rand(15, 55), g: 0, life: rand(0.35, 0.7), max: 0.7, size: rand(8, 14), color });
  }
}
function ringFx(x, y, r, color) { part({ k: 'ring', x, y, z: 2, vx: 0, vy: 0, vz: 0, g: 0, life: 0.4, max: 0.4, size: r, color }); }
function sparkle(x, y, n, color, z) {
  for (let i = 0; i < n; i++) part({ k: 'spark', x: x + rand(-14, 14), y: y + rand(-12, 12), z: (z == null ? 8 : z) + rand(0, 26), vx: rand(-20, 20), vy: rand(-20, 20), vz: rand(40, 120), g: 0, life: rand(0.5, 1), max: 1, size: rand(3, 5), color });
}
function floatText(x, y, text, kind, z) { const l = kind === 'crit' ? 0.9 : 0.7; G.texts.push({ x: x + rand(-8, 8), y, z: z == null ? 50 : z, vz: 70, life: l, max: l, text, kind }); }

/* ---------- barris ---------- */
// remote: quem quebrou foi o parceiro (o aviso veio pela rede)
function breakBarrel(b, remote) {
  if (b.broken) return;
  b.broken = true;
  World.block[tIdx(b.tx, b.ty)] = B_NONE;
  burst(b.x, b.y, 12, PAL.woodLight, 210, 16); burst(b.x, b.y, 5, PAL.navy, 180, 16);
  puff(b.x, b.y, 5, '#8a6a52', 10);
  shakeAt(b.x, b.y, 3); sfxAt(b.x, b.y, 'crate');
  if (!remote) Net.ev('ba', b.i);
  if (Net.guest) return;   // o que cai do barril é sorteado no aparelho do anfitrião
  const tier = ZONES[zoneAt(b.x, b.y)].tier, r = Math.random();
  if (r < 0.55) { const n = randi(1, 2); for (let i = 0; i < n; i++) spawnPickup('gold', b.x, b.y, { amount: randi(2, 4) * tier }); }
  else if (r < 0.68) spawnPickup('potion', b.x, b.y);
}
function hitBarrels(x, y, reach, ang, arc) {
  for (const b of G.barrels) {
    if (b.broken) continue;
    const d = dist(x, y, b.x, b.y);
    if (d > reach + 15) continue;
    if (arc != null && d > 24 && Math.abs(angDiff(ang, Math.atan2(b.y - y, b.x - x))) > arc / 2) continue;
    breakBarrel(b);
  }
}

/* ---------- ações do herói ---------- */
function computeAim() {
  if (Input.mode === 'mouse') {
    const w = screenToWorld(Input.sx, Input.sy);
    if (w) return Math.atan2(w.y - P.y, w.x - P.x);
  }
  // teclado e toque: mira no inimigo mais próximo, senão segue o movimento
  const ranged = CLASSES[P.cls].attack !== 'melee';
  let best = null, bd = ranged ? 430 : 175;
  for (const e of G.enemies) {
    if (e.dead) continue;
    const d = dist(P.x, P.y, e.x, e.y);
    if (d >= bd || !(e.aggro || d < 130)) continue;
    if (ranged && !hasLOS(P.x, P.y, e.x, e.y, true)) continue;
    bd = d; best = e;
  }
  if (best) return Math.atan2(best.y - P.y, best.x - P.x);
  return Math.atan2(P.mdy, P.mdx);
}
function playerShot(kind, ang, spd, o) {
  const c = Math.cos(ang), s = Math.sin(ang);
  const sh = Object.assign({ id: nextSid(), kind, enemy: false, x: P.x + c * 18, y: P.y + s * 18, vx: c * spd, vy: s * spd, r: 6, dmg: G.ps.dmg, life: 0.8, ang }, o);
  G.shots.push(sh); Net.shot(sh);
}
// cada aparelho numera os seus projéteis: positivos no anfitrião, negativos no convidado
const nextSid = () => Net.guest ? -(++G.sid) : ++G.sid;
// Ataque básico: três golpes em sequência, o terceiro mais forte
function tryAttack() {
  if (P.atkCd > 0 || P.dashT > 0 || P.spinT > 0) return;
  const kind = CLASSES[P.cls].attack, ps = G.ps;
  P.combo = P.comboT > 0 ? P.combo % 3 + 1 : 1;
  P.comboT = 0.8;
  const heavy = P.combo === 3, c = Math.cos(P.aim), s = Math.sin(P.aim);
  P.atkAng = P.aim; P.atkAnim = 0.26; P.hideT = 0;
  if (kind === 'melee') {
    const w = CLASSES[P.cls].swing, i = heavy ? 1 : 0;   // Bárbaro e Ladino têm o seu próprio corte
    P.swing = { ang: P.aim, arc: w ? w.arc[i] : heavy ? 2.7 : 2.0, reach: w ? w.reach[i] : heavy ? 76 : 64, mult: w ? w.mult[i] : heavy ? 1.6 : 1, hit: new Set(), t: 0, dur: w ? w.dur[i] : heavy ? 0.24 : 0.19, dir: P.combo === 2 ? -1 : 1, heavy };
    P.atkCd = w ? w.cd[i] : heavy ? 0.46 : 0.3;
    const lunge = heavy ? 150 : 90; P.kbx += c * lunge; P.kby += s * lunge;
    Sfx.play(heavy ? 'swing2' : 'swing'); Net.act('sw', +P.aim.toFixed(2), heavy ? 1 : 0, P.swing.dir);
  } else if (kind === 'bolt') {
    playerShot('bolt', P.aim, 470, { r: heavy ? 10 : 7, dmg: ps.dmg * (heavy ? 1.7 : 1), life: 0.85, aoe: heavy ? 46 : 0, heavy });
    P.atkCd = heavy ? 0.5 : 0.4; P.castT = 0.16; P.kbx -= c * 40; P.kby -= s * 40;
    Sfx.play(heavy ? 'bolt2' : 'bolt');
  } else if (SHOT_ATK[kind]) {   // luz da Clériga, espinho do Druida, sombra do Necromante
    const a = SHOT_ATK[kind], i = heavy ? 1 : 0;
    playerShot(kind, P.aim, a.spd, { r: a.r[i], dmg: ps.dmg * a.mult[i], life: a.life, aoe: a.aoe[i], heavy });
    P.atkCd = a.cd[i]; P.castT = 0.15; P.kbx -= c * a.kb; P.kby -= s * a.kb;
    Sfx.play(kind === 'thorn' ? 'arrow' : heavy ? 'bolt2' : 'bolt');
  } else {
    playerShot('arrow', P.aim, 660, { r: 5, dmg: ps.dmg * (heavy ? 1.7 : 0.95), life: 0.72, heavy });
    P.atkCd = heavy ? 0.44 : 0.33; P.castT = 0.13; P.kbx -= c * 30; P.kby -= s * 30;
    Sfx.play('arrow');
  }
}
function tryDash() {
  if (P.dashCd > 0 || P.dashT > 0) return false;
  if (P.st < 26) { Sfx.play('deny'); return true; }
  let dx = Input.mx, dy = Input.my; const l = Math.hypot(dx, dy);
  if (l < 0.2) { if (Input.mode === 'mouse') { dx = Math.cos(P.aim); dy = Math.sin(P.aim); } else { dx = P.mdx; dy = P.mdy; } }
  else { dx /= l; dy /= l; }
  P.dashDx = dx; P.dashDy = dy; P.dashT = 0.17; P.dashCd = 0.38; P.chargeHit = null;
  P.inv = Math.max(P.inv, 0.27); P.st -= 26; P.stDelay = 0.5;
  P.swing = null;
  Sfx.play('dash'); Net.act('da', +dx.toFixed(2), +dy.toFixed(2));
  return true;
}
// Técnicas de classe (slot 1 ou 2). Devolve false se ainda está em recarga.
function trySkill(slot) {
  const id = CLASSES[P.cls]['s' + slot], sk = SKILLS[id], cdKey = 'cd' + slot, ps = G.ps;
  if (P.lvl < SKILL_UNLOCK['s' + slot]) { UI.toast(sk.name + ' libera no nível ' + SKILL_UNLOCK['s' + slot] + '.'); return true; }
  if (P[cdKey] > 0 || P.dashT > 0) return false;
  if (P.mp < sk.cost) { UI.toast('Mana insuficiente.'); Sfx.play('deny'); return true; }
  P.mp -= sk.cost; P[cdKey] = sk.cd; P.atkAng = P.aim; P.atkAnim = 0.26;
  if (id !== 'vanish') P.hideT = 0;
  const c = Math.cos(P.aim), s = Math.sin(P.aim);
  switch (id) {
    case 'quake':   // Bárbaro
      P.novaT = 0.3; Net.act('qk');
      for (const e of G.enemies) if (!e.dead && dist(P.x, P.y, e.x, e.y) < 115 + e.r) damageEnemy(e, ps.dmg * 1.7, P.x, P.y, { kb: 520, color: PAL.gold });
      hitBarrels(P.x, P.y, 115);
      ringFx(P.x, P.y, 115, PAL.gold); burst(P.x, P.y, 18, '#cdbfa2', 280, 20);
      G.shake = Math.max(G.shake, 10); Sfx.play('boom'); break;
    case 'rage':
      P.rageT = 6; Net.act('rg');
      ringFx(P.x, P.y, 60, '#e62e60'); burst(P.x, P.y, 14, '#e62e60', 220, 22); Sfx.play('roar'); break;
    case 'heal': {   // Clériga: cura a si e, em dupla, o parceiro por perto
      const h = Math.round(ps.maxHp * 0.28 + ps.spell * 1.2);
      healSelf(h); Net.act('hl'); Net.ev('hp', h, Math.round(P.x), Math.round(P.y));
      ringFx(P.x, P.y, 150, '#7fe08f'); P.castT = 0.2; Sfx.play('potion'); break;
    }
    case 'smite': {
      const t = aimPoint(175);
      Net.act('sm', Math.round(t.x), Math.round(t.y));
      for (const e of G.enemies) if (!e.dead && dist(t.x, t.y, e.x, e.y) < 85 + e.r) damageEnemy(e, ps.spell * 1.6 + ps.dmg * 0.5, t.x, t.y, { spell: true, kb: 260, color: '#ffe08a' });
      hitBarrels(t.x, t.y, 85);
      areaFx(t.x, t.y, 85, '#ffe08a'); P.castT = 0.2; G.shake = Math.max(G.shake, 5); Sfx.play('boom'); break;
    }
    case 'vanish':   // Ladino
      P.hideT = 3; P.ambush = 8; P.swing = null; Net.act('vn');
      puff(P.x, P.y, 14, '#27304a'); Sfx.play('dash'); break;
    case 'fan':
      for (let i = 0; i < 8; i++) playerShot('dagger', P.aim + i * Math.PI / 4, 620, { r: 5, dmg: ps.dmg * 0.9, life: 0.4 });
      P.castT = 0.16; Sfx.play('arrow'); Sfx.play('swing2'); break;
    case 'roots': {   // Druida
      const t = aimPoint(175);
      Net.act('rt', Math.round(t.x), Math.round(t.y));
      for (const e of G.enemies) if (!e.dead && dist(t.x, t.y, e.x, e.y) < 105 + e.r) damageEnemy(e, ps.spell * 0.5, t.x, t.y, { spell: true, kb: 0.01, color: '#93d349' });
      statusArea(t.x, t.y, 105, 'root', 2.6);
      areaFx(t.x, t.y, 105, '#93d349'); P.castT = 0.2; Sfx.play('spin'); break;
    }
    case 'wolf':
      addAlly({ kind: 'wolf', type: 'lobo', x: P.x + c * 30, y: P.y + s * 30, hp: 50 + P.lvl * 14, dmg: ps.dmg * 0.6 + ps.spell * 0.25, life: 20, rate: 0.8, spd: 215, color: '#93d349' });
      Net.act('wf'); P.castT = 0.2; Sfx.play('roar'); break;
    case 'drain':   // Necromante
      playerShot('shade', P.aim, 480, { r: 10, dmg: ps.spell * 1.3 + ps.dmg * 0.5, life: 1, drain: 0.5, heavy: true });
      P.castT = 0.18; Sfx.play('bolt2'); break;
    case 'curse': {
      const t = aimPoint(175);
      Net.act('cu', Math.round(t.x), Math.round(t.y));
      statusArea(t.x, t.y, 110, 'curse', 6);
      areaFx(t.x, t.y, 110, '#c47bff'); P.castT = 0.2; Sfx.play('bolt2'); break;
    }
    case 'spin': P.spinT = 0.36; P.spinHit = new Set(); P.swing = null; Sfx.play('spin'); Net.act('sp'); break;
    case 'charge':
      P.dashDx = c; P.dashDy = s; P.dashT = 0.26; P.dashCd = 0.3; P.chargeHit = new Set();
      P.inv = Math.max(P.inv, 0.4); P.swing = null; Sfx.play('dash'); Sfx.play('swing2'); Net.act('ch', +c.toFixed(2), +s.toFixed(2)); break;
    case 'nova':
      P.novaT = 0.3; Net.act('no');
      for (const e of G.enemies) if (!e.dead && dist(P.x, P.y, e.x, e.y) < 125 + e.r) damageEnemy(e, ps.spell * 1.2 + ps.dmg * 0.4, P.x, P.y, { spell: true, kb: 470, color: '#b48cff' });
      hitBarrels(P.x, P.y, 125);
      ringFx(P.x, P.y, 125, '#b48cff'); burst(P.x, P.y, 16, '#b48cff', 260, 20);
      G.shake = Math.max(G.shake, 6); Sfx.play('boom'); break;
    case 'fire':
      playerShot('fire', P.aim, 520, { r: 9, dmg: ps.spell * 1.5 + ps.dmg * 0.3, life: 1.1, aoe: 60 });
      P.castT = 0.18; Sfx.play('fire'); break;
    case 'volley':
      for (let i = -2; i <= 2; i++) playerShot('arrow', P.aim + i * 0.16, 640, { r: 5, dmg: ps.dmg * 0.85, life: 0.6 });
      P.castT = 0.18; P.kbx -= c * 70; P.kby -= s * 70; Sfx.play('arrow'); Sfx.play('swing2'); break;
    case 'pierce':
      playerShot('pierce', P.aim, 800, { r: 9, dmg: ps.dmg * 2.3 + ps.spell * 0.3, life: 0.75, pierce: true, hit: new Set() });
      P.castT = 0.22; P.kbx -= c * 110; P.kby -= s * 110; Sfx.play('arrow'); Sfx.play('crit'); break;
  }
  return true;
}
function healSelf(n) {
  if (P.dead || n <= 0) return;
  P.hp = Math.min(G.ps.maxHp, P.hp + n);
  floatText(P.x, P.y, '+' + n, 'heal');
  sparkle(P.x, P.y, 10, '#7fe08f');
}
// Ponto onde cai uma técnica de área: o inimigo mais próximo na direção da mira, ou um pouco à frente do herói
function aimPoint(range) {
  let best = null, bd = range + 70;
  for (const e of G.enemies) {
    if (e.dead) continue;
    const d = dist(P.x, P.y, e.x, e.y);
    if (d < bd && Math.abs(angDiff(P.aim, Math.atan2(e.y - P.y, e.x - P.x))) < 0.6) { bd = d; best = e; }
  }
  if (best) return { x: best.x, y: best.y };
  return { x: P.x + Math.cos(P.aim) * range * 0.8, y: P.y + Math.sin(P.aim) * range * 0.8 };
}
function areaFx(x, y, r, color) { ringFx(x, y, r, color); burst(x, y, 14, color, 220, 26); sfxAt(x, y, 'boom'); }
// Raízes (o inimigo fica preso e não age) e Maldição (sofre mais dano). Quem aplica é o anfitrião; o convidado pede.
function setStatus(e, kind, dur) {
  if (kind === 'root') { if (e.state !== 'leap') e.rootT = Math.max(e.rootT || 0, e.def.boss ? dur * 0.4 : dur); }   // chefe no meio do salto não é preso
  else e.curseT = Math.max(e.curseT || 0, dur);
}
function statusArea(x, y, r, kind, dur) {
  const ids = [];
  for (const e of G.enemies) if (!e.dead && dist(x, y, e.x, e.y) < r + e.r) { if (Net.guest) ids.push(e.id); else setStatus(e, kind, dur); }
  if (Net.guest && ids.length) Net.ev('fx', kind === 'root' ? 0 : 1, dur, ...ids.slice(0, 24));
}
function statusFx(e, dt) {
  if (e.rootT > 0 && Math.random() < dt * 14) part({ k: 'spark', x: e.x + rand(-e.r, e.r), y: e.y + rand(-e.r, e.r), z: rand(2, 14), vx: 0, vy: 0, vz: rand(10, 40), g: 0, life: 0.5, max: 0.5, size: rand(4, 7), color: '#93d349' });
  if (e.curseT > 0 && Math.random() < dt * 10) part({ k: 'spark', x: e.x + rand(-e.r, e.r), y: e.y + rand(-e.r, e.r), z: rand(24, 44), vx: 0, vy: 0, vz: rand(-30, -8), g: 0, life: 0.5, max: 0.5, size: rand(4, 7), color: '#c47bff' });
}

/* ---------- aliados: lobo do Druida e sombra do Necromante ----------
   Quem simula o aliado é o aparelho do dono; o parceiro só vê. O aliado procura o inimigo mais próximo
   do dono, morde em intervalos e se desgasta enquanto houver inimigo encostado nele. */
function addAlly(o) {
  G.allies = G.allies.filter(a => a.kind !== o.kind);   // um de cada tipo por vez
  const a = Object.assign({ id: ++G.aid, r: 12, cr: 9, ang: P.aim, walk: 0, atkCd: 0.3, strikeT: 0, moving: false, t: 0 }, o);
  a.maxHp = a.hp = Math.max(1, Math.round(a.hp)); a.max = a.life;
  const s = freeSpotNear(a.x, a.y, 40, 9); if (s) { a.x = s.x; a.y = s.y; }
  G.allies.push(a);
  puff(a.x, a.y, 12, a.color); ringFx(a.x, a.y, 44, a.color);
  return a;
}
function updateAllies(dt) {
  for (let i = G.allies.length - 1; i >= 0; i--) {
    const a = G.allies[i];
    a.life -= dt; a.atkCd -= dt; a.t += dt; if (a.strikeT > 0) a.strikeT -= dt;
    let tg = null, bd = 1e9;
    for (const e of G.enemies) {
      if (e.dead || e.alpha < 0.3 || dist(P.x, P.y, e.x, e.y) > 330) continue;
      const d = dist(a.x, a.y, e.x, e.y);
      if (d < bd) { bd = d; tg = e; }
      if (d < e.r + a.r + 8) a.hp -= e.dmg * 0.5 * dt;   // desgaste de quem luta colado no inimigo
    }
    const tx = tg ? tg.x : P.x - Math.cos(P.aim) * 36, ty = tg ? tg.y : P.y - Math.sin(P.aim) * 36, stop = tg ? tg.r + a.r + 2 : 14;
    const dx = tx - a.x, dy = ty - a.y, d = Math.hypot(dx, dy) || 1;
    a.moving = d > stop;
    if (a.moving) { const sp = Math.min(a.spd, (d - stop) / dt); moveBody(a, dx / d * sp * dt, dy / d * sp * dt); a.walk += dt * sp * 0.085; a.ang = Math.atan2(dy, dx); }
    if (dist(a.x, a.y, P.x, P.y) > 480) { const s = freeSpotNear(P.x, P.y, 50, 9); if (s) { a.x = s.x; a.y = s.y; } }   // ficou para trás: reaparece ao lado do dono
    if (tg && d <= stop + 10 && a.atkCd <= 0) {
      a.atkCd = a.rate; a.strikeT = 0.2; a.ang = Math.atan2(dy, dx);
      damageEnemy(tg, a.dmg, a.x, a.y, { kb: 110, color: a.color, ally: true });
    }
    if (a.life <= 0 || a.hp <= 0 || P.dead) { puff(a.x, a.y, 10, a.color); G.allies.splice(i, 1); }
  }
}
// Pacto das Sombras: o Necromante ergue a sombra de um inimigo comum que ele mesmo abateu
function pact(type, lvl, x, y, maxHp, summoned) {
  const d = ENEMIES[type];
  if (P.cls !== 'necromante' || P.dead || P.pactCd > 0 || !d || d.boss || d.unique || summoned) return;
  if (lvl > P.lvl + PACT.gap || G.allies.some(a => a.kind === 'shade')) return;
  P.pactCd = PACT.cd;   // a recarga conta a partir de quando a sombra se ergue, mesmo que ela caia antes do tempo
  addAlly({ kind: 'shade', type, x, y, hp: Math.ceil(maxHp * PACT.hp), dmg: Math.max(1, Math.round(enemyStats(type, lvl).dmg * PACT.dmg)), life: PACT.life, rate: 0.8, spd: Math.max(150, d.spd + 40), color: '#c47bff' });
  floatText(x, y, 'Sombra erguida', 'xp', 70);
  Sfx.play('quest'); Net.act('wf');
}
// Sombra de chefe: 1 chance em 10 a cada chefe que o Necromante abate. A sombra presa fica com ele (vai no salvamento); só a mais forte é guardada.
const bossShort = type => ENEMIES[type].name.split(',')[0];
function bindBoss(type, lvl) {
  const d = ENEMIES[type];
  if (P.cls !== 'necromante' || P.dead || !d || !d.boss || Math.random() >= SOV.chance) return;
  if (P.sov && P.sov.lvl > lvl) { UI.toast('A sombra de ' + bossShort(type) + ' quis se erguer, mas a de ' + bossShort(P.sov.type) + ' é mais forte e segue com você.'); return; }
  P.sov = { type, lvl }; P.sovCd = 0;
  UI.toast('A sombra de ' + bossShort(type) + ' agora obedece a você! Chame-a com T ou pelo botão da coroa.', 'gold');
  sparkle(P.x, P.y, 26, '#c47bff'); ringFx(P.x, P.y, 90, '#c47bff'); Sfx.play('quest');
  saveGame();
}
function trySov() {
  if (P.cls !== 'necromante' || !P.sov || P.dead) return false;
  if (P.sovCd > 0) { if (G.time - (G.sovWarn || -9) > 1.5) { G.sovWarn = G.time; UI.toast('A sombra de chefe volta em ' + Math.ceil(P.sovCd) + ' s.'); } return false; }
  const d = ENEMIES[P.sov.type], st = enemyStats(P.sov.type, P.sov.lvl);
  P.sovCd = SOV.cd; P.castT = 0.25;
  addAlly({ kind: 'sov', type: P.sov.type, x: P.x + Math.cos(P.aim) * 46, y: P.y + Math.sin(P.aim) * 46, r: Math.min(d.r, 22), hp: Math.ceil(st.hp * SOV.hp), dmg: Math.max(1, Math.round(st.dmg * SOV.dmg)),
    life: SOV.life, rate: 0.8, spd: Math.max(170, d.spd + 70), color: '#c47bff' });
  floatText(P.x, P.y, 'Sombra de ' + bossShort(P.sov.type), 'xp', 80);
  Sfx.play('roar'); G.shake = Math.max(G.shake, 6); Net.act('wf');
  return true;
}

function tryPotion() {
  if (P.potCd > 0) return false;
  if (P.potions <= 0) { UI.toast('Sem poções. Bento vende na vila.'); return true; }
  if (P.hp >= G.ps.maxHp) { UI.toast('Sua vida já está cheia.'); return true; }
  P.potions--; P.potCd = 1;
  const heal = Math.round(G.ps.maxHp * 0.45);
  P.hp = Math.min(G.ps.maxHp, P.hp + heal);
  floatText(P.x, P.y, '+' + heal, 'heal');
  sparkle(P.x, P.y, 10, '#7fe08f');
  Sfx.play('potion'); Net.act('po');
  return true;
}

function updatePlayer(dt) {
  const ps = G.ps;
  for (const k of ['atkCd', 'atkAnim', 'comboT', 'castT', 'dashCd', 'inv', 'hurtT', 'cd1', 'cd2', 'potCd', 'stDelay', 'combatT', 'novaT', 'rageT', 'hideT', 'ambush', 'pactCd', 'sovCd']) if (P[k] > 0) P[k] -= dt;
  if (P.dead) return;
  const idle = G.state !== 'play';   // em dupla o mundo segue com painel ou diálogo aberto: o herói só fica parado
  const mx = idle ? 0 : Input.mx, my = idle ? 0 : Input.my, ml = Math.hypot(mx, my);
  P.moving = ml > 0.15;
  if (P.moving) { P.mdx = mx / ml; P.mdy = my / ml; }
  if (P.dashT > 0) {
    P.dashT -= dt;
    moveBody(P, P.dashDx * 660 * dt, P.dashDy * 660 * dt);
    if (Math.random() < 0.7) part({ k: 'puff', x: P.x, y: P.y, z: 4, vx: rand(-15, 15), vy: rand(-15, 15), vz: rand(5, 25), g: 0, life: 0.3, max: 0.3, size: rand(6, 10), color: '#cdbfa2' });
    if (P.chargeHit) {   // Investida: atropela quem estiver no caminho
      for (const e of G.enemies) {
        if (e.dead || P.chargeHit.has(e.id) || dist(P.x, P.y, e.x, e.y) > 32 + e.r) continue;
        P.chargeHit.add(e.id); damageEnemy(e, ps.dmg * 1.5, P.x - P.dashDx * 20, P.y - P.dashDy * 20, { kb: 480 });
      }
      hitBarrels(P.x, P.y, 30);
      if (P.dashT <= 0) P.chargeHit = null;
    }
  } else {
    const slow = P.swing ? 0.4 : P.spinT > 0 ? 0.65 : P.castT > 0 ? 0.5 : 1;
    moveBody(P, mx * ps.spd * slow * dt + P.kbx * dt, my * ps.spd * slow * dt + P.kby * dt);
    if (P.moving) P.walkT += dt;
  }
  const k = Math.exp(-11 * dt); P.kbx *= k; P.kby *= k;
  if (!idle) {
    P.aim = computeAim();
    // o toque fica "na memória" por um instante: se a ação ainda está em recarga, sai assim que puder
    if (Input.buf.dash > 0 && tryDash()) Input.buf.dash = 0;
    if (Input.buf.s1 > 0 && trySkill(1)) Input.buf.s1 = 0;
    if (Input.buf.s2 > 0 && trySkill(2)) Input.buf.s2 = 0;
    if (Input.take('potion')) tryPotion();
    if (Input.take('sov')) trySov();
    if (Input.take('interact')) interact();
    if (Input.attack) tryAttack();
  }

  // corte da espada
  if (P.swing) {
    const s = P.swing; s.t += dt;
    const kk = s.t / s.dur;
    if (kk > 0.12 && kk < 0.85) {
      for (const e of G.enemies) {
        if (e.dead || s.hit.has(e.id)) continue;
        const d = dist(P.x, P.y, e.x, e.y);
        if (d > s.reach + e.r) continue;
        if (d > 22 && Math.abs(angDiff(s.ang, Math.atan2(e.y - P.y, e.x - P.x))) > s.arc / 2) continue;
        s.hit.add(e.id);
        damageEnemy(e, ps.dmg * s.mult, P.x, P.y, { kb: s.heavy ? 330 : 190 });
      }
      hitBarrels(P.x, P.y, s.reach, s.ang, s.arc);
    }
    if (s.t >= s.dur) P.swing = null;
  }
  // redemoinho
  if (P.spinT > 0) {
    P.spinT -= dt;
    for (const e of G.enemies) {
      if (e.dead || P.spinHit.has(e.id)) continue;
      if (dist(P.x, P.y, e.x, e.y) < 90 + e.r) { P.spinHit.add(e.id); damageEnemy(e, ps.dmg * 1.5, P.x, P.y, { kb: 400 }); }
    }
    hitBarrels(P.x, P.y, 90);
  }
  // fôlego, mana e descanso fora de combate
  if (P.stDelay <= 0) P.st = Math.min(100, P.st + ps.stRegen * dt);
  P.mp = Math.min(ps.maxMp, P.mp + ps.mpRegen * dt);
  if (P.combatT <= 0 && P.hp < ps.maxHp) P.hp = Math.min(ps.maxHp, P.hp + ps.maxHp * 0.02 * dt);
  else if (P.cls === 'cleriga' && P.hp < ps.maxHp) P.hp = Math.min(ps.maxHp, P.hp + ps.maxHp * 0.01 * dt);   // Graça
  if (P.hp > ps.maxHp) P.hp = ps.maxHp;
}

function hurtPlayer(dmg, sx, sy, kb) {
  if (P.dead || P.inv > 0 || G.state !== 'play' || G.god) return false;
  if (P.cls === 'druida') dmg *= 0.88;   // Pele de Casca
  const final = Math.max(1, Math.round(dmg * 100 / (100 + G.ps.def * 6) * rand(0.92, 1.08)));
  P.hp -= final; P.inv = 0.5; P.hurtT = 0.3; P.combatT = 6;
  const a = Math.atan2(P.y - sy, P.x - sx), f = kb || 260;
  P.kbx += Math.cos(a) * f; P.kby += Math.sin(a) * f;
  G.shake = Math.max(G.shake, 8); G.hitstop = Math.max(G.hitstop, 0.05);
  floatText(P.x, P.y, '-' + final, 'hurt');
  burst(P.x, P.y, 8, PAL.potion, 170, 22);
  Sfx.play('hurt'); UI.hurtFlash(); Net.act('hu');
  if (P.hp <= 0) { P.hp = 0; playerDie(); }
  return true;
}
function playerDie() {
  P.dead = true; P.swing = null; P.spinT = 0; P.dashT = 0; P.chargeHit = null; P.rageT = 0; P.hideT = 0; P.ambush = 0;
  G.stats.deaths++; Net.fell();
  G.deathLost = Math.floor(P.gold * 0.15); P.gold -= G.deathLost;
  G.deathT = 1.3; G.riseT = COOP.wait;
  puff(P.x, P.y, 14, '#5b4a58');
  Sfx.play('death');
}
function respawnPlayer() {
  P.dead = false; P.x = G.respawn.x; P.y = G.respawn.y; G.myRift = null;
  G.ps = pStats(); P.hp = G.ps.maxHp; P.mp = G.ps.maxMp; P.st = 100;
  P.inv = 1.2; P.kbx = P.kby = 0; P.combatT = 0;
  if (!M.on) { resetEnemies(); G.shots = []; G.hazards = []; }   // em dupla o mundo só volta atrás quando os dois caem
  G.state = 'play';
  snapCam();
  sparkle(P.x, P.y, 16, PAL.gold);
  saveGame();
}
// Em dupla: quem cai espera uns segundos. Em luta de chefe só volta quando ela acaba, ou quando os dois caem.
// Devolve 0 (pode se levantar), os segundos que faltam, ou -1 (preso pela luta do chefe).
function riseWait() {
  if (!M.on) return 0;
  if (M.dead) return 0;
  if (G.bossRef && !G.bossRef.dead) return -1;
  return Math.max(0, Math.ceil(G.riseT));
}
function resetEnemies() {
  G.enemies = G.enemies.filter(e => !e.summoned);
  for (const e of G.enemies) {
    if (e.dead && (e.def.unique || e.temp)) continue;
    e.dead = false; e.x = e.sx; e.y = e.sy; e.hp = e.maxHp; e.aggro = false; e.state = 'idle';
    e.alpha = 1; e.kbx = e.kby = 0; e.sum1 = e.sum2 = false; e.pending = 0; e.home = false; e.dmgBy = null; e.fury = false;
  }
  G.bossRef = null;
}

/* ---------- dano em inimigos, morte e saque ---------- */
// Diferença de nível: bicho acima do herói apanha menos e bate mais forte; abaixo, o contrário
const gapOf = lvl => clamp(lvl - P.lvl, LEVEL_GAP.min, LEVEL_GAP.max);
const lvlGap = e => gapOf(e.lvl);
// dano de um inimigo desse nível no herói deste aparelho (em dupla, cada jogador faz a conta com o seu nível)
const gapDmg = (dmg, lvl) => dmg * (1 + LEVEL_GAP.take * gapOf(lvl));
const eDmg = e => gapDmg(e.dmg, e.lvl);
function bossWarn(e) {
  if (e.lvl > P.lvl && G.time - (e.warnT || -99) > 20) { e.warnT = G.time; UI.toast(e.def.name.split(',')[0] + ' é nível ' + e.lvl + ' e você está no ' + P.lvl + '. Os golpes dele vão pesar mais.', 'warn'); }
}
function wakeEnemy(e) {
  if (e.aggro) return;
  e.aggro = true; e.state = 'chase'; e.home = false;
  if (e.def.boss) { G.bossRef = e; sfxAt(e.x, e.y, 'roar'); bossWarn(e); }
}
// Golpe do herói deste aparelho. Em dupla, o convidado mostra o golpe na hora e avisa o anfitrião, que é quem tira a vida do inimigo.
function damageEnemy(e, amt, sx, sy, o) {
  if (e.dead) return;
  o = o || {};
  let crit = !o.ally && Math.random() * 100 < G.ps.crit;
  amt *= 1 - LEVEL_GAP.deal * lvlGap(e);
  if (!o.ally) {   // o que vale só para o golpe do próprio herói
    if (P.ambush > 0) { crit = true; amt *= 1.5; P.ambush = 0; }                                         // primeiro golpe depois do Sumiço
    if (P.cls === 'barbaro') amt *= 1 + 0.4 * clamp(1 - P.hp / G.ps.maxHp, 0, 1);                        // Sangue Quente
    if (P.rageT > 0) amt *= 1.35;                                                                        // Fúria
    P.combatT = 6;
  }
  if (e.curseT > 0) amt *= 1.3;                                                                          // Maldição
  if (crit) amt *= P.cls === 'ladino' ? 2.2 : 1.8;
  amt = Math.max(1, Math.round(amt * rand(0.92, 1.08)));
  e.allyHit = !!o.ally;
  const color = o.color || (o.spell ? '#ff9a3c' : e.type === 'gosma' ? '#b48cff' : '#f6ead0'), kb = o.kb || 190;
  hitFx(e, amt, crit, color, !o.ally);
  Net.dealt(Math.min(amt, Math.max(0, e.hp)));   // o placar conta só a vida que o golpe tirou de verdade
  if (Net.guest) { e.hp = Math.max(1, e.hp - amt); e.hpHold = 0.4; Net.ev('hit', e.id, amt, Math.round(sx), Math.round(sy), kb, crit ? 1 : 0, color); return amt; }
  Net.ev('h', e.id, amt, crit ? 1 : 0, color);
  applyHit(e, amt, sx, sy, kb, P, o.ally);
  return amt;
}
// mine: golpe do herói deste aparelho (treme a tela e faz som); o do parceiro só aparece
function hitFx(e, amt, crit, color, mine) {
  e.flash = 0.12;
  floatText(e.x, e.y, String(amt), crit ? 'crit' : mine ? 'dmg' : 'dmg2', e.def.boss ? 96 : 56);
  burst(e.x, e.y, crit ? 10 : 6, color, 170, 20);
  if (!mine) return;
  G.hitstop = Math.max(G.hitstop, crit ? 0.07 : 0.04);
  G.shake = Math.max(G.shake, crit ? 7 : 3.5);
  Sfx.play(crit ? 'crit' : 'hit');
}
// by: quem bateu (P ou M). Só roda no jogo solo e no aparelho do anfitrião.
function applyHit(e, amt, sx, sy, kb, by, ally) {
  if (e.dead) return;
  if (e.def.boss) { if (!e.dmgBy) e.dmgBy = [0, 0]; e.dmgBy[by === M ? 1 : 0] += Math.min(amt, Math.max(0, e.hp)); }
  e.hp -= amt; e.flash = 0.12;
  wakeEnemy(e);
  const a = Math.atan2(e.y - sy, e.x - sx), k = kb * (e.def.boss ? 0.12 : 1);
  e.kbx += Math.cos(a) * k; e.kby += Math.sin(a) * k;
  if (e.def.light && (e.state === 'windup' || e.state === 'circle')) { e.state = 'recover'; e.t = 0.32; }
  if (e.hp <= 0) killEnemy(e, by, ally);
}
function killFx(x, y, type) {
  const d = ENEMIES[type];
  puff(x, y, d.boss ? 30 : 10, type === 'gosma' ? '#8a4fe0' : '#6b6480', d.boss ? 30 : 16);
  ringFx(x, y, d.r * 2.2, PAL.cream);
  sfxAt(x, y, 'kill');
}
// XP de um abate para o herói deste aparelho: rende conforme a diferença de nível
function killXp(x, y, base, lvl) {
  const xp = xpGain(base, lvl, P.lvl);
  floatText(x, y, '+' + xp + ' XP', 'xp', 74);
  gainXp(xp);
}
function killEnemy(e, by, ally) {
  e.dead = true; e.respawnT = RESPAWN_TIME; e.aggro = false; e.rootT = 0; e.curseT = 0;
  const d = e.def, base = e.summoned ? e.xp / 3 : e.xp, mine = by !== M;
  killFx(e.x, e.y, e.type);
  if (mine) G.stats.kills++;
  Net.killed(e, base, mine);   // conta no placar e avisa o parceiro, que soma o XP dele
  killXp(e.x, e.y, base, e.lvl);
  if (!e.summoned) dropLoot(e);
  if (mine && !ally) pact(e.type, e.lvl, e.x, e.y, e.maxHp, e.summoned);
  if (mine) bindBoss(e.type, e.lvl);
  const q = curStep();
  if (q.t === 'kill' && !e.summoned && q.kinds.includes(e.type)) {
    G.quest.n++; G.qk[mine ? 0 : 1]++;
    if (G.quest.n >= q.n) { sayAll('Missão cumprida: ' + q.name + '.', 'gold'); Net.tally(q.name, G.qk, q.lvl); setStep(G.quest.step + 1); }
  }
  if (d.unique === 'ogro') {
    G.flags.ogro = true; G.flags.key = true; G.bossRef = null;
    sayAll(M.on ? 'Vocês tomaram a Chave do Carcereiro.' : 'Você tomou a Chave do Carcereiro.', 'gold');
    if (q.t === 'boss' && q.unique === 'ogro') { questReward(); setStep(G.quest.step + 1); }
    saveGame();
  }
  if (d.unique === 'boss') {
    G.flags.boss = true; G.bossRef = null;
    for (const s of G.enemies) if (s.summoned && !s.dead) { s.dead = true; puff(s.x, s.y, 8, '#6b6480'); }
    G.hazards = []; G.shots = G.shots.filter(s => !s.enemy);
    G.slow = 1.8; G.victoryT = 3; G.finale = 1; G.shake = 16;
    if (G.quest.step < stepIndex('volta')) setStep(stepIndex('volta')); else saveGame();
  }
  if (d.unique === 'lodo' || d.unique === 'rei' || d.unique === 'corv' || d.unique === 'vorg') {   // chefes do segundo e do terceiro capítulo
    G.flags[d.unique] = true; G.bossRef = null;
    for (const s of G.enemies) if (s.summoned && !s.dead) { s.dead = true; puff(s.x, s.y, 8, { lodo: '#93d349', rei: '#bfe9f5', corv: '#6fa8a0', vorg: '#ff9a3c' }[d.unique]); }
    G.hazards = []; G.shots = G.shots.filter(s => !s.enemy);
    G.slow = 1.6; G.shake = 14;
    sayAll({ lodo: 'A Mãe do Lodo se desfaz. O pântano volta a respirar.', rei: 'Hrimgar tombou. A serra está em silêncio.',
      corv: 'Corvane afunda de vez. A costa volta a ter dono.', vorg: 'Vorgrath racha e esfria. O martelo se calou.' }[d.unique], 'gold');
    const inOrder = q.t === 'boss' && q.unique === d.unique;   // fora de ordem o chefe cai, mas a trilha segue de onde estava
    if (d.finale && inOrder) { G.victoryT = 3; G.finale = d.finale; }
    if (inOrder) { questReward(); setStep(G.quest.step + 1); } else saveGame();
  } else if (d.burst) addHazard({ x: e.x, y: e.y, r: 62, dur: 0.8, dmg: e.dmg * 0.9, lvl: e.lvl, kb: 320, tox: d.burst !== 'ash', ash: d.burst === 'ash' });   // a Gosma do Lodo e o Diabrete estouram depois de mortos
  if (d.guard && e.rift) sealRift();
}
function spawnPickup(kind, x, y, o) {
  const a = Math.random() * Math.PI * 2, s = rand(60, 150);
  // no aparelho do convidado só cai o que é dele (recompensa que não coube na bolsa): fica marcado para o retrato do anfitrião não apagar
  G.pickups.push(Object.assign({ id: Net.guest ? -(++G.pid) : ++G.pid, kind, x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, local: Net.guest }, o));
}
function dropLoot(e) {
  const d = e.def, gold = randi(d.gold[0], d.gold[1]);
  const n = d.boss ? 8 : clamp(Math.round(gold / 4), 1, 3);
  for (let i = 0; i < n; i++) spawnPickup('gold', e.x, e.y, { amount: Math.max(1, Math.round(gold / n)) });
  if (d.boss) {
    spawnPickup('item', e.x, e.y, { item: d.guard && G.run ? riftLoot(G.run) : makeItem(d.tier, { boss: 2, lodo: 2, rei: 3, corv: 3, vorg: 3 }[d.unique] || 1) });   // Hrimgar e os chefes do terceiro capítulo largam um Lendário
    spawnPickup('potion', e.x, e.y); spawnPickup('potion', e.x, e.y);
  } else {
    if (Math.random() < 0.1) spawnPickup('potion', e.x, e.y);
    if (Math.random() < 0.13) spawnPickup('item', e.x, e.y, { item: makeItem(d.tier, 0) });
  }
}
function gainXp(n) {
  P.xp += n;
  let up = false;
  while (P.xp >= xpForLevel(P.lvl)) {
    P.xp -= xpForLevel(P.lvl); P.lvl++; P.pts += 2; up = true;
    for (const s of [1, 2]) if (P.lvl === SKILL_UNLOCK['s' + s]) UI.toast('Nova técnica: ' + SKILLS[CLASSES[P.cls]['s' + s]].name + '.', 'gold');
  }
  if (up) {
    G.ps = pStats(); P.hp = G.ps.maxHp; P.mp = G.ps.maxMp;
    sparkle(P.x, P.y, 24, PAL.gold); ringFx(P.x, P.y, 70, PAL.gold);
    Sfx.play('level'); UI.levelUp(P.lvl); Net.act('lv');
    saveGame();
  }
}

/* ---------- IA dos inimigos ----------
   T é o herói que o inimigo da vez persegue; em dupla pode ser o parceiro (M).
   Cada aparelho confere os golpes só contra o seu próprio herói (P): assim cada jogador
   é atingido pelo que vê na própria tela, e não por onde o outro aparelho achava que ele estava. */
let T = P;
// Persegue o herói mais próximo; só troca de alvo quando o outro está bem mais perto, para não ficar indeciso
function pickTarget(e) {
  if (!M.on) return P.dead || P.hideT > 0 ? null : P;
  // em dupla só vale quem está de pé, jogando e ao alcance: ninguém atravessa o mapa atrás do outro herói
  const reach = e.def.boss ? 900 : 760;
  let best = null, bd = 1e9;
  if (!P.dead && G.state === 'play' && !(P.hideT > 0)) { const d = dist(e.x, e.y, P.x, P.y); if (d < reach) { best = P; bd = d * (e.tgt === P ? 0.75 : 1); } }
  if (mateUp()) { const d = dist(e.x, e.y, M.x, M.y); if (d < reach && d * (e.tgt === M ? 0.75 : 1) < bd) best = M; }
  return best;
}
function chaseDir(e, ux, uy) { return e.los ? { x: ux, y: uy } : (flowDir(e) || { x: 0, y: 0 }); }
function stepE(e, dir, spd, dt) {
  if (e.fury) spd *= BOSS_FURY.spd;
  moveBody(e, dir.x * spd * dt, dir.y * spd * dt);
  e.walk += dt * spd * 0.085;
}
// contato (gosma), encontrão (bote do lobo, investida do ogro) e golpe em arco, sempre contra o herói deste aparelho
function touchHit(e, mult) {
  if (e.touchCd <= 0 && dist(e.x, e.y, P.x, P.y) < e.r + P.r - 3) e.touchCd = hurtPlayer(eDmg(e) * (mult || 1), e.x, e.y) ? 0.8 : 0.12;
}
function ramHit(e, pad, mult, kb) {
  if (!e.hitMe && dist(e.x, e.y, P.x, P.y) < e.r + P.r + pad && hurtPlayer(eDmg(e) * mult, e.x, e.y, kb)) e.hitMe = true;
}
function arcHit(e, reach, arc, kb) {
  if (dist(e.x, e.y, P.x, P.y) < reach + P.r && Math.abs(angDiff(e.ang, Math.atan2(P.y - e.y, P.x - e.x))) < arc) hurtPlayer(eDmg(e), e.x, e.y, kb || 0);
}
// Fim do aviso: o inimigo desfere o golpe. t é a duração do gesto; reach e arc só existem quando o golpe acerta em arco.
function strike(e, t, reach, arc, kb) {
  e.strikeT = t;
  if (reach) { sfxAt(e.x, e.y, 'enemySwing'); arcHit(e, reach, arc, kb); }
  Net.ev('st', e.id, t, reach || 0, arc || 0, kb || 0, +e.ang.toFixed(2));
}
// mult: fração do dano do inimigo que o projétil carrega
function fireShot(e, x, y, ang, spd, mult, kind) {
  const s = { id: nextSid(), kind, enemy: true, x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, r: kind === 'shard' ? 7 : kind === 'glob' || kind === 'fire' ? 8 : 5, dmg: e.dmg * mult, lvl: e.lvl, life: 2.4, ang };
  G.shots.push(s); Net.shot(s);
}
function addHazard(h) { h.t = 0; h.id = ++G.hid; G.hazards.push(h); Net.hazard(h); return h; }
function startSlam(e, ux, uy, dur) {
  e.state = 'slamWind'; e.t = dur; e.again = false; e.ang = Math.atan2(uy, ux);
  addHazard({ x: e.x + ux * 48, y: e.y + uy * 48, r: 96, dur, dmg: e.dmg, lvl: e.lvl, owner: e, kb: 420 });
}
function shardRing(e, n, off) {
  const kind = e.def.tide ? 'arrow' : e.def.ember ? 'fire' : 'shard';   // lascas de gelo, arpões do Almirante ou brasas
  for (let i = 0; i < n; i++) fireShot(e, e.x, e.y, off + i * Math.PI * 2 / n, 250, 0.57, kind);
  sfxAt(e.x, e.y, 'shard');
}
function summon(e, n, type, lvl, msg, color) {
  for (let i = 0; i < n; i++) {
    const s = freeSpotNear(e.x, e.y, 95 + Math.max(0, e.r - 24), 13) || { x: e.x, y: e.y };   // chefes maiores espalham mais longe
    const m = spawnEnemy(type || 'esqueleto', s.x, s.y, { summoned: true, lvl: lvl || SUMMON_LVL });
    m.aggro = true; m.state = 'chase';
    puff(s.x, s.y, 10, color || '#7b5cc4');
  }
  sayAll(msg || 'Morvath ergue os caídos!');
  sfxAt(e.x, e.y, 'roar');
}
function globFan(e, n, fan, spd) {
  for (let i = 0; i < n; i++) fireShot(e, e.x + Math.cos(e.ang) * e.r * 0.6, e.y + Math.sin(e.ang) * e.r * 0.6, e.ang + (i - (n - 1) / 2) * fan, spd, 0.6, e.def.ember ? 'fire' : 'glob');
  sfxAt(e.x, e.y, 'shard');
}
const LEAP = { wind: 0.6, air: 0.55, max: 300 };   // salto da Mãe do Lodo: aviso, tempo no ar e alcance

const AI = {
  // Gosma: pula em direção ao herói e machuca no contato
  hop(e, dt, d, ux, uy) {
    e.t -= dt; touchHit(e);
    if (e.state === 'hop') {
      moveBody(e, e.dx * e.def.spd * 2.5 * dt, e.dy * e.def.spd * 2.5 * dt);
      if (e.t <= 0) { e.state = 'rest'; e.t = rand(0.35, 0.7); }
    } else if (e.t <= 0) {
      const dir = chaseDir(e, ux, uy);
      e.dx = dir.x; e.dy = dir.y;
      e.state = 'hop'; e.t = 0.36;
    }
  },
  // Lobo: rodeia, arma o bote e salta em linha reta
  lunge(e, dt, d, ux, uy) {
    switch (e.state) {
      case 'windup': e.t -= dt; if (e.t <= 0) { e.state = 'lunge'; e.t = 0.3; e.hitMe = false; sfxAt(e.x, e.y, 'growl'); } break;
      case 'lunge':
        e.t -= dt; e.walk += dt * 22;
        if (moveBody(e, Math.cos(e.ang) * 520 * dt, Math.sin(e.ang) * 520 * dt)) e.t = Math.min(e.t, 0.04);
        ramHit(e, 2, 1);
        if (e.t <= 0) { e.state = 'recover'; e.t = 0.65; }
        break;
      case 'recover': e.t -= dt; if (e.t <= 0) e.state = 'chase'; break;
      case 'circle': {
        e.t -= dt;
        const rad = (d - 125) / 125;
        let vx = -uy * e.side + ux * rad * 1.3, vy = ux * e.side + uy * rad * 1.3;
        const l = Math.hypot(vx, vy) || 1; vx /= l; vy /= l;
        if (moveBody(e, vx * e.def.spd * 0.85 * dt, vy * e.def.spd * 0.85 * dt)) e.side *= -1;
        e.walk += dt * 12;
        if (!e.los) { e.state = 'chase'; break; }
        if (e.t <= 0) { e.state = 'windup'; e.t = 0.42; e.ang = Math.atan2(uy, ux); }
        break;
      }
      default:
        if (d > 165 || !e.los) stepE(e, chaseDir(e, ux, uy), e.def.spd, dt);
        else { e.state = 'circle'; e.t = rand(0.5, 1.2); e.side = Math.random() < 0.5 ? 1 : -1; }
    }
  },
  // Goblin e cavaleiro caído: chegam perto, erguem a arma (aviso) e golpeiam
  melee(e, dt, d, ux, uy) {
    const def = e.def;
    switch (e.state) {
      case 'windup':
        e.t -= dt;
        if (e.t <= 0) { strike(e, 0.18, def.reach, 1.05); e.state = 'recover'; e.t = 0.55; }
        break;
      case 'recover': e.t -= dt; if (e.t <= 0) { e.state = 'chase'; e.cd = rand(0.25, 0.7); } break;
      default:
        if (d < def.reach * 0.82 + T.r && e.cd <= 0 && e.los) { e.state = 'windup'; e.t = def.windup; e.ang = Math.atan2(uy, ux); }
        else if (d > e.r + T.r + 4) stepE(e, chaseDir(e, ux, uy), def.spd, dt);
    }
  },
  // Arqueiro: mantém distância, mira (linha de aviso) e dispara
  ranged(e, dt, d, ux, uy) {
    switch (e.state) {
      case 'windup':
        e.t -= dt;
        if (e.t > 0.18) e.ang = Math.atan2(uy, ux);
        if (e.t <= 0) {   // por padrão uma flecha; bruxas e xamãs disparam vários de uma vez, em leque
          const def = e.def, n = def.volley || 1, kind = def.shot || 'arrow';
          for (let i = 0; i < n; i++) fireShot(e, e.x + Math.cos(e.ang) * 14, e.y + Math.sin(e.ang) * 14, e.ang + (i - (n - 1) / 2) * (def.fan || 0), def.shotSpd || 400, n > 1 ? 0.75 : 1, kind);
          sfxAt(e.x, e.y, kind === 'arrow' ? 'arrow' : 'shard'); strike(e, 0.15); e.state = 'recover'; e.t = 0.45; e.cd = rand(1.5, 2.3);
        }
        break;
      case 'recover': e.t -= dt; if (e.t <= 0) e.state = 'chase'; break;
      default:
        if (e.cd <= 0 && d < 370 && e.los) { e.state = 'windup'; e.t = 0.62; e.ang = Math.atan2(uy, ux); }
        else if (!e.los || d > 300) stepE(e, chaseDir(e, ux, uy), e.def.spd, dt);
        else if (d < 165) stepE(e, { x: -ux, y: -uy }, e.def.spd * 0.9, dt);
    }
  },
  // Aparição: some, reaparece ao lado do herói e explode em volta de si
  blink(e, dt, d, ux, uy) {
    if (e.state === 'fade') {
      e.t -= dt; e.alpha = clamp(e.t / 0.3, 0.05, 1);
      if (e.t <= 0) {
        const s = freeSpotNear(T.x, T.y, 70, e.cr); if (s) { e.x = s.x; e.y = s.y; }
        e.state = 'appear'; e.t = 0.6;
        addHazard({ x: e.x, y: e.y, r: 58, dur: 0.6, dmg: e.dmg, lvl: e.lvl, owner: e });
      }
      return;
    }
    if (e.state === 'appear') {
      e.t -= dt; e.alpha = clamp(1 - e.t / 0.6, 0.15, 1);
      if (e.t <= 0) { e.alpha = 1; e.state = 'recover'; e.t = 0.5; e.cd2 = rand(3.5, 5.5); }
      return;
    }
    if (e.state === 'chase' && e.cd2 <= 0 && d < 330 && d > 70) { e.state = 'fade'; e.t = 0.3; return; }
    AI.melee(e, dt, d, ux, uy);
  },
  // Grumak: machado em área e investida; enfurece abaixo de metade da vida
  ogre(e, dt, d, ux, uy) {
    const def = e.def, rage = e.hp < e.maxHp * 0.5;
    switch (e.state) {
      case 'slamWind':
        e.t -= dt;
        if (e.t <= 0) {
          strike(e, 0.22); e.state = 'recover';
          if (rage && !e.combo) { e.combo = true; e.again = true; e.t = 0.3; } else { e.combo = false; e.again = false; e.t = 0.85; }
        }
        break;
      case 'chargeWind': e.t -= dt; if (e.t <= 0) { e.state = 'charge'; e.t = 0.8; e.hitMe = false; sfxAt(e.x, e.y, 'roar'); } break;
      case 'charge':
        e.t -= dt; e.walk += dt * 20;
        if (moveBody(e, Math.cos(e.ang) * 450 * dt, Math.sin(e.ang) * 450 * dt)) {
          e.state = 'recover'; e.t = 1.3; e.cd2 = rand(4, 6.5); e.dizzy = 1.3;
          shakeAt(e.x, e.y, 10); sfxAt(e.x, e.y, 'slam'); burst(e.x, e.y, 12, '#8f9bb3', 220, 30);
        } else {
          ramHit(e, 0, 1.15, 480);
          if (e.t <= 0) { e.state = 'recover'; e.t = 0.7; e.cd2 = rand(4, 6.5); }
        }
        break;
      case 'recover':
        e.t -= dt; if (e.dizzy > 0) e.dizzy -= dt;
        if (e.t <= 0) { if (e.again) startSlam(e, ux, uy, 0.5); else { e.state = 'chase'; e.cd = rand(0.5, 1.1); } }
        break;
      default:
        if (d < 112 && e.cd <= 0) startSlam(e, ux, uy, 0.85);
        else if (d > 190 && d < 420 && e.cd2 <= 0 && e.los) { e.state = 'chargeWind'; e.t = 0.75; e.ang = Math.atan2(uy, ux); }
        else stepE(e, chaseDir(e, ux, uy), def.spd * (rage ? 1.2 : 1), dt);
    }
  },
  // Morvath: varrida, anel de estilhaços, salto pelas sombras e, na 2ª fase, chuva de cinzas
  boss(e, dt, d, ux, uy) {
    const def = e.def, p2 = e.hp < e.maxHp * 0.5;
    e.phase = p2 ? 2 : 1;
    const call = () => def.brood ? summon(e, 2, def.brood, Math.max(1, e.lvl - 2), bossShort(e.type) + ' chama reforços!', def.tide ? '#6fa8a0' : '#7b5cc4') : summon(e, 2);
    if (!e.sum1 && e.hp < e.maxHp * 0.66) { e.sum1 = true; call(); }
    if (!e.sum2 && e.hp < e.maxHp * 0.33) { e.sum2 = true; call(); }
    bossSparks(e, dt);
    switch (e.state) {
      case 'sweepWind':
        e.t -= dt;
        if (e.t <= 0) { strike(e, 0.22, 118, 1.9, 400); e.state = 'recover'; e.t = 0.6; }
        break;
      case 'shardWind':
        e.t -= dt;
        if (e.t <= 0) { e.shOff = rand(0, 1); shardRing(e, p2 ? 12 : 10, e.shOff); if (p2) e.pending = 0.4; e.state = 'recover'; e.t = p2 ? 0.9 : 0.6; }
        break;
      case 'blinkOut':
        e.t -= dt; e.alpha = clamp(e.t / 0.35, 0.05, 1);
        if (e.t <= 0) {
          const s = freeSpotNear(T.x, T.y, 92, e.cr); if (s) { e.x = s.x; e.y = s.y; }
          e.state = 'blinkIn'; e.t = 0.62;
          addHazard({ x: e.x, y: e.y, r: 92, dur: 0.62, dmg: e.dmg * 0.9, lvl: e.lvl, owner: e, kb: 380 });
        }
        break;
      case 'blinkIn': e.t -= dt; e.alpha = clamp(1 - e.t / 0.62, 0.2, 1); if (e.t <= 0) { e.alpha = 1; strike(e, 0.2); e.state = 'recover'; e.t = 0.55; } break;
      case 'ashWind':
        e.t -= dt;
        if (e.t <= 0) {
          if (def.tide) {   // Corvane: uma onda corre em linha reta até onde o herói está; saia de lado
            for (let i = 0; i < (p2 ? 8 : 6); i++) addHazard({ x: e.x + ux * (70 + i * 62), y: e.y + uy * (70 + i * 62), r: 56, dur: 0.55 + i * 0.12, dmg: e.dmg * 0.8, lvl: e.lvl, kb: 340 });
          } else for (let i = 0; i < 5; i++) {
            const a = rand(0, Math.PI * 2), r = i === 0 ? 0 : rand(60, 170);
            addHazard({ x: T.x + Math.cos(a) * r, y: T.y + Math.sin(a) * r, r: 60, dur: 0.9 + i * 0.13, dmg: e.dmg * 0.79, lvl: e.lvl, kb: 300, ash: true });
          }
          e.state = 'recover'; e.t = 0.8;
        }
        break;
      case 'recover':
        e.t -= dt;
        if (e.pending > 0) { e.pending -= dt; if (e.pending <= 0) shardRing(e, 12, e.shOff + 0.26); }
        if (e.t <= 0) { e.state = 'chase'; e.cd = p2 ? rand(0.45, 0.85) : rand(0.9, 1.4); }
        break;
      default:
        if (e.cd <= 0) {
          let c;
          if (d < 120) c = 'sweep';
          else {
            const opts = ['shard']; if (d > 150) opts.push('blink'); if (p2 || def.tide) opts.push('ash'); if (p2) opts.push('ash');
            c = pick(opts.filter(o => o !== e.last).concat(opts.length < 2 ? opts : []));
          }
          e.last = c;
          if (c === 'sweep') { e.state = 'sweepWind'; e.t = p2 ? 0.45 : 0.6; e.ang = Math.atan2(uy, ux); }
          else if (c === 'shard') { e.state = 'shardWind'; e.t = 0.55; }
          else if (c === 'blink') { e.state = 'blinkOut'; e.t = 0.35; }
          else { e.state = 'ashWind'; e.t = 0.5; }
        } else stepE(e, chaseDir(e, ux, uy), def.spd * (p2 ? 1.3 : 1), dt);
    }
  }
};
// Mãe do Lodo: salta e esmaga onde cai (o chão avisa), cospe bolhas em leque e pare gosmas quando se fere
AI.brood = function (e, dt, d, ux, uy) {
  const def = e.def, p2 = e.hp < e.maxHp * 0.5;
  e.phase = p2 ? 2 : 1;
  const call = () => summon(e, 3, def.brood, Math.max(1, e.lvl - 2), def.unique === 'lodo' ? 'A Mãe do Lodo pare filhotes!' : bossShort(e.type) + ' chama reforços!', def.ember ? '#ff9a3c' : '#93d349');
  if (!e.sum1 && e.hp < e.maxHp * 0.7) { e.sum1 = true; call(); }
  if (!e.sum2 && e.hp < e.maxHp * 0.35) { e.sum2 = true; call(); }
  if (e.state !== 'leap') touchHit(e, 0.7);
  switch (e.state) {
    case 'leapWind': e.t -= dt; if (e.t <= 0) { e.state = 'leap'; e.t = LEAP.air; e.jx0 = e.x; e.jy0 = e.y; } break;
    case 'leap': {
      e.t -= dt;
      const k = clamp(1 - e.t / LEAP.air, 0, 1);
      e.x = lerp(e.jx0, e.jx, k); e.y = lerp(e.jy0, e.jy, k);
      if (e.t <= 0) {
        strike(e, 0.25); burst(e.x, e.y, 16, def.ember ? '#ff9a3c' : '#93d349', 260, 14);
        if (p2) { e.ang = rand(0, 6.28); globFan(e, 8, Math.PI / 4, 230); }
        e.state = 'recover'; e.t = p2 ? 0.75 : 1.05;
      }
      break;
    }
    case 'spitWind':
      e.t -= dt; if (e.t > 0.2) e.ang = Math.atan2(uy, ux);
      if (e.t <= 0) { globFan(e, p2 ? 7 : 5, 0.26, 300); strike(e, 0.2); e.state = 'recover'; e.t = 0.75; }
      break;
    case 'recover': e.t -= dt; if (e.t <= 0) { e.state = 'chase'; e.cd = p2 ? rand(0.4, 0.8) : rand(0.8, 1.3); } break;
    default:
      if (e.cd <= 0) {
        const c = e.last === 'leap' && d > 90 ? 'spit' : 'leap';
        e.last = c; e.ang = Math.atan2(uy, ux);
        if (c === 'spit') { e.state = 'spitWind'; e.t = 0.55; }
        else {   // cai onde o herói está agora; se ele estiver longe, até onde o salto alcança
          const l = Math.min(d, LEAP.max), s = freeSpotNear(e.x + ux * l, e.y + uy * l, 70, e.cr) || { x: e.x, y: e.y };
          e.jx = s.x; e.jy = s.y; e.state = 'leapWind'; e.t = LEAP.wind;
          addHazard({ x: s.x, y: s.y, r: 104, dur: LEAP.wind + LEAP.air, dmg: e.dmg * 1.1, lvl: e.lvl, owner: e, kb: 460, tox: !def.ember, ash: !!def.ember });
        }
      } else if (d > e.r + T.r + 6) stepE(e, chaseDir(e, ux, uy), def.spd, dt);
  }
};
// Hrimgar: luta como um troll (machado em área e investida), espalha lascas de gelo e chama os lobos quando sangra
AI.king = function (e, dt, d, ux, uy) {
  const p2 = e.hp < e.maxHp * 0.5;
  e.phase = p2 ? 2 : 1;
  const def = e.def, call = n => summon(e, n, def.brood, Math.max(1, e.lvl - 2), def.unique === 'rei' ? 'Hrimgar chama a matilha!' : bossShort(e.type) + ' chama reforços!', def.ember ? '#ff9a3c' : '#bfe9f5');
  if (!e.sum1 && e.hp < e.maxHp * 0.65) { e.sum1 = true; call(2); }
  if (!e.sum2 && e.hp < e.maxHp * 0.3) { e.sum2 = true; call(3); }
  if (e.cd3 == null) e.cd3 = 3;
  if (e.cd3 > 0) e.cd3 -= dt;
  if (e.pending > 0) { e.pending -= dt; if (e.pending <= 0) shardRing(e, 14, e.shOff + 0.22); }
  if (e.state === 'shardWind') {
    e.t -= dt;
    if (e.t <= 0) { e.shOff = rand(0, 1); shardRing(e, p2 ? 14 : 10, e.shOff); if (p2) e.pending = 0.45; strike(e, 0.2); e.state = 'recover'; e.t = 0.7; e.again = false; e.cd3 = p2 ? rand(3.5, 5) : rand(5, 7); }
    return;
  }
  if (e.state === 'chase' && e.cd3 <= 0 && d < 400 && e.los) { e.state = 'shardWind'; e.t = 0.6; return; }   // também contra quem luta colado nele
  const was = e.state;
  AI.ogre(e, dt, d, ux, uy);
  if (def.erupt && was === 'slamWind' && e.state === 'recover') {   // Vorgrath: depois da machadada o chão cospe lava em volta do herói
    for (let i = 0; i < (p2 ? 4 : 3); i++) {
      const a = rand(0, Math.PI * 2), r = i === 0 ? 0 : rand(70, 170);
      addHazard({ x: T.x + Math.cos(a) * r, y: T.y + Math.sin(a) * r, r: 58, dur: 0.85 + i * 0.14, dmg: e.dmg * 0.75, lvl: e.lvl, kb: 300, ash: true });
    }
  }
};
// fagulhas em volta de Morvath (também no aparelho do convidado, que só o desenha)
function bossSparks(e, dt) {
  if (Math.random() < dt * 8) part({ k: 'spark', x: e.x + rand(-18, 18), y: e.y + rand(-18, 18), z: rand(10, 60), vx: rand(-10, 10), vy: rand(-10, 10), vz: rand(30, 80), g: 0, life: 0.7, max: 0.7, size: rand(3, 4.5), color: e.phase === 2 ? '#ff7a3c' : PAL.gold });
}

function wander(e, dt) {
  if (e.home) {   // voltando para casa depois de perder o herói de vista
    const dx = e.sx - e.x, dy = e.sy - e.y, l = Math.hypot(dx, dy);
    e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.25 * dt);
    if (l < 14 || heroDist(e.x, e.y) > 620) { e.x = e.sx; e.y = e.sy; e.home = false; e.hp = e.maxHp; e.dmgBy = null; e.fury = false; }
    else stepE(e, { x: dx / l, y: dy / l }, e.def.spd, dt);
    return;
  }
  if (e.def.boss) return;
  e.t -= dt;
  if (e.t <= 0) { e.t = rand(1.5, 4); const a = rand(0, Math.PI * 2), r = rand(0, 55); e.wx = e.sx + Math.cos(a) * r; e.wy = e.sy + Math.sin(a) * r; }
  const dx = e.wx - e.x, dy = e.wy - e.y, l = Math.hypot(dx, dy);
  if (l > 6) { if (moveBody(e, dx / l * e.def.spd * 0.3 * dt, dy / l * e.def.spd * 0.3 * dt)) { e.wx = e.x; e.wy = e.y; } e.walk += dt * 5; }
}
function updateEnemy(e, dt) {
  const def = e.def;
  e.anim += dt;
  if (e.flash > 0) e.flash -= dt; if (e.cd > 0) e.cd -= dt; if (e.cd2 > 0) e.cd2 -= dt;
  if (e.touchCd > 0) e.touchCd -= dt; if (e.strikeT > 0) e.strikeT -= dt;
  if (e.rootT > 0) e.kbx = e.kby = 0;   // preso pelas raízes não é arremessado
  if (Math.abs(e.kbx) + Math.abs(e.kby) > 1) { moveBody(e, e.kbx * dt, e.kby * dt); const k = Math.exp(-9 * dt); e.kbx *= k; e.kby *= k; }
  if (e.curseT > 0) e.curseT -= dt;
  statusFx(e, dt);
  if (e.rootT > 0) { e.rootT -= dt; return; }   // preso pelas raízes: não anda nem ataca
  T = pickTarget(e);
  if (!T) {   // ninguém de pé por perto para perseguir: em dupla o inimigo desiste e volta para o seu canto
    if (e.aggro) { e.aggro = false; e.state = 'idle'; e.alpha = 1; e.home = M.on; if (G.bossRef === e) G.bossRef = null; }
    if (M.on) wander(e, dt);
    return;
  }
  e.tgt = T;
  const dx = T.x - e.x, dy = T.y - e.y, d = Math.hypot(dx, dy) || 1;
  e.losT -= dt;
  if (e.losT <= 0) { e.losT = 0.15 + Math.random() * 0.1; e.los = d < 540 && hasLOS(e.x, e.y, T.x, T.y); }
  if (!e.aggro) {
    if (d < def.aggro && (e.los || d < 110)) {
      wakeEnemy(e);
      for (const o of G.enemies) if (!o.dead && !o.aggro && !o.def.boss && dist(e.x, e.y, o.x, o.y) < 190) wakeEnemy(o);
    } else { wander(e, dt); return; }
  }
  if (!def.boss && !e.summoned && dist(e.x, e.y, e.sx, e.sy) > 760) { e.aggro = false; e.state = 'idle'; e.home = true; e.alpha = 1; return; }
  if (def.boss && d > 900) { e.aggro = false; e.state = 'idle'; e.home = true; e.alpha = 1; if (G.bossRef === e) G.bossRef = null; return; }
  if (def.boss) bossFury(e, dt);
  AI[def.ai](e, dt, d, dx / d, dy / d);
}
// Fúria final: com pouca vida o chefe ataca com menos intervalo e anda mais depressa
function bossFury(e, dt) {
  if (!e.fury && e.hp < e.maxHp * BOSS_FURY.at) {
    e.fury = true;
    sayAll(bossShort(e.type) + ' entra em fúria!', 'warn');
    sfxAt(e.x, e.y, 'roar'); shakeAt(e.x, e.y, 10); ringFx(e.x, e.y, 130, '#ff5c5c');
  }
  if (!e.fury) return;
  const k = (BOSS_FURY.haste - 1) * dt;
  if (e.cd > 0) e.cd -= k; if (e.cd2 > 0) e.cd2 -= k; if (e.cd3 > 0) e.cd3 -= k;
  if (e.state === 'recover') e.t -= k;
}

/* ---------- projéteis, perigos no chão e itens caídos ---------- */
const SHOT_COLOR = { glob: '#93d349', fire: '#ff9a3c', bolt: '#b48cff', arrow: '#f6ead0', pierce: PAL.mint, shard: '#b8c6f0', holy: '#ffe08a', thorn: '#93d349', shade: '#c47bff', dagger: '#bbdeef' };
const SHOT_MAGIC = { fire: 1, bolt: 1, holy: 1, thorn: 1, shade: 1 };
function updateShots(dt) {
  for (let i = G.shots.length - 1; i >= 0; i--) {
    const s = G.shots[i];
    s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
    let dead = s.life <= 0;
    const col = SHOT_COLOR[s.kind];
    if (!dead && shotBlocked(s.x, s.y)) { dead = true; burst(s.x, s.y, 4, col, 90, 16); }
    if (!dead && s.enemy) {   // projétil inimigo: cada aparelho confere só o seu herói e avisa o outro quando acerta
      if (dist(s.x, s.y, P.x, P.y) < s.r + P.r - 1 && hurtPlayer(gapDmg(s.dmg, s.lvl), s.x - s.vx * 0.02, s.y - s.vy * 0.02, 170)) { dead = true; Net.ev('sx', s.id); }
    } else if (!dead) {
      if (s.kind !== 'arrow' && s.kind !== 'dagger' && Math.random() < 0.8) part({ k: 'spark', x: s.x, y: s.y, z: 16, vx: rand(-20, 20), vy: rand(-20, 20), vz: rand(-10, 30), g: 0, life: 0.3, max: 0.3, size: rand(3, 5), color: col });
      if (s.ghost) {   // projétil do parceiro: aqui é só o desenho; o dano é contado no aparelho dele
        for (const e of G.enemies) {
          if (e.dead || dist(s.x, s.y, e.x, e.y) > s.r + e.r) continue;
          if (s.aoe) { ringFx(s.x, s.y, s.aoe, col); burst(s.x, s.y, 10, col, 200, 16); sfxAt(s.x, s.y, 'boom'); }
          if (!s.pierce) { dead = true; break; }
        }
        if (dead) { G.shots.splice(i, 1); } 
        continue;
      }
      for (const b of G.barrels) if (!b.broken && dist(s.x, s.y, b.x, b.y) < s.r + 15) { breakBarrel(b); if (!s.pierce) dead = true; }
      for (const e of G.enemies) {
        if (dead) break;
        if (e.dead || dist(s.x, s.y, e.x, e.y) > s.r + e.r) continue;
        if (s.pierce) { if (s.hit.has(e.id)) continue; s.hit.add(e.id); }
        const dealt = damageEnemy(e, s.dmg, s.x - s.vx * 0.02, s.y - s.vy * 0.02, { spell: !!SHOT_MAGIC[s.kind], color: col, kb: s.pierce ? 300 : s.heavy ? 280 : 200 });
        if (s.drain && dealt) healSelf(Math.max(1, Math.round(dealt * s.drain)));   // Toque Sombrio
        if (s.aoe) {
          for (const o of G.enemies) if (o !== e && !o.dead && dist(s.x, s.y, o.x, o.y) < s.aoe + o.r) damageEnemy(o, s.dmg * 0.6, s.x, s.y, { spell: true, color: col, kb: 200 });
          hitBarrels(s.x, s.y, s.aoe);
          ringFx(s.x, s.y, s.aoe, col); burst(s.x, s.y, 10, col, 200, 16);
          Sfx.play('boom');
        }
        if (!s.pierce) dead = true;
      }
    }
    if (dead) G.shots.splice(i, 1);
  }
}
function updateHazards(dt) {
  for (let i = G.hazards.length - 1; i >= 0; i--) {
    const h = G.hazards[i];
    if (h.owner && h.owner.dead) { G.hazards.splice(i, 1); continue; }
    h.t += dt;
    if (h.t >= h.dur) {
      ringFx(h.x, h.y, h.r, h.ash ? '#ff7a3c' : h.tox ? '#93d349' : PAL.potion);
      burst(h.x, h.y, 10, h.ash ? '#ff9a3c' : h.tox ? '#93d349' : '#8f9bb3', 230, 8);
      shakeAt(h.x, h.y, 7); sfxAt(h.x, h.y, 'slam');
      if (dist(P.x, P.y, h.x, h.y) < h.r + 4) hurtPlayer(gapDmg(h.dmg, h.lvl), h.x, h.y, h.kb || 300);
      G.hazards.splice(i, 1);
    }
  }
}
// O herói deste aparelho apanha um item caído. Devolve false quando não cabe.
function takePickup(p) {
  if (p.kind === 'gold') { P.gold += p.amount; floatText(P.x, P.y, '+' + p.amount, 'gold', 40); Sfx.play('coin'); return true; }
  if (p.kind === 'potion') {
    if (P.potions >= POTION_MAX) return false;
    P.potions++; UI.toast('Poção de vida.'); Sfx.play('pick'); return true;
  }
  if (P.bag.length >= BAG_SIZE) { if (G.bagWarn <= 0) { UI.toast('Bolsa cheia. Venda algo a Bento.'); G.bagWarn = 3; } return false; }
  P.bag.push(p.item); UI.toast(p.item.name + ' (' + RARITY[p.item.rar].name + ')', 'rar' + p.item.rar); Sfx.play('pick');
  sparkle(P.x, P.y, 6, RARITY[p.item.rar].color);
  return true;
}
// Itens caídos vão para o herói mais próximo. Em dupla o ouro apanhado vale para os dois; item e poção ficam com quem pegou.
function updatePickups(dt) {
  if (G.bagWarn > 0) G.bagWarn -= dt;
  for (let i = G.pickups.length - 1; i >= 0; i--) {
    const p = G.pickups[i];
    p.t += dt;
    if (Net.guest && !p.local) continue;   // quem move e entrega os itens caídos é o anfitrião
    const k = Math.exp(-5 * dt); p.vx *= k; p.vy *= k;
    let H = P, d = P.dead ? 1e9 : dist(p.x, p.y, P.x, P.y);
    if (M.on && !M.dead && !M.away && !p.local) { const dm = dist(p.x, p.y, M.x, M.y); if (dm < d) { H = M; d = dm; } }
    const full = H === P ? (p.kind === 'item' && P.bag.length >= BAG_SIZE) || (p.kind === 'potion' && P.potions >= POTION_MAX)
      : (p.kind === 'item' && M.bagFull) || (p.kind === 'potion' && M.potFull);
    if (p.t > 0.35 && d < 90 && !full) { const a = Math.atan2(H.y - p.y, H.x - p.x), f = 900 * dt; p.vx += Math.cos(a) * f; p.vy += Math.sin(a) * f; }
    const o = { x: p.x, y: p.y, cr: 5 };
    moveBody(o, p.vx * dt, p.vy * dt); p.x = o.x; p.y = o.y;
    if (p.t > 0.3 && d < 22) {
      if (H === M) { if (full) continue; Net.give(p); if (p.kind === 'gold') { P.gold += p.amount; floatText(P.x, P.y, '+' + p.amount, 'gold', 40); } }
      else { if (!takePickup(p)) continue; if (p.kind === 'gold') Net.ev('go', p.amount); }
      G.pickups.splice(i, 1);
    }
  }
}
function updateFx(dt) {
  for (let i = G.parts.length - 1; i >= 0; i--) {
    const p = G.parts[i];
    p.life -= dt; if (p.life <= 0) { G.parts.splice(i, 1); continue; }
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vz -= p.g * dt;
    if (p.z < 0) { p.z = 0; p.vz *= -0.35; p.vx *= 0.6; p.vy *= 0.6; }
  }
  for (let i = G.texts.length - 1; i >= 0; i--) {
    const t = G.texts[i];
    t.life -= dt; if (t.life <= 0) { G.texts.splice(i, 1); continue; }
    t.z += t.vz * dt; t.vz *= 0.93;
  }
}

/* ---------- interação: NPCs, baús, marcos, porta ---------- */
function findNear() {
  let best = null, bd = 68;
  if (!P.dead) for (const it of G.inter) {
    if ((it.kind === 'chest' || it.kind === 'door') && it.open) continue;
    let d;
    if (it.kind === 'door') d = Math.hypot(P.x - clamp(P.x, 72 * TILE, 75 * TILE), P.y - it.y) - 8;
    else d = dist(P.x, P.y, it.x, it.y);
    if (d < bd) { bd = d; best = it; }
  }
  G.near = best;
}
function promptLabel(it) {
  if (it.kind === 'npc') return 'Falar com ' + it.name;
  if (it.kind === 'chest') return 'Abrir o baú';
  if (it.kind === 'way') return it.lit ? 'Descansar no marco de pedra' : 'Despertar o marco de pedra';
  if (it.kind === 'rift') return 'Entrar na ' + riftName(it.rift, true) + ' (nível ' + riftRank(it.rift).lvl + ')';
  if (it.kind === 'riftout') return 'Sair da fenda';
  if (it.kind === 'qobj') return QOBJ[it.obj].verb;
  return 'Abrir a porta da cripta';
}
function interact() {
  const it = G.near; if (!it) return;
  if (it.kind === 'npc') talkTo(it.id);
  else if (it.kind === 'chest') openChest(it);
  else if (it.kind === 'way') useWaystone(it);
  else if (it.kind === 'rift') enterRift(it.rift);
  else if (it.kind === 'riftout') leaveRift();
  else if (it.kind === 'qobj') collectObj(it);
  else tryDoor(it);
}
/* ---------- trilha de missões ---------- */
const curStep = () => QUESTS[G.quest.step] || QUESTS[QUESTS.length - 1];
const stepIndex = id => QUESTS.findIndex(q => q.id === id);
function questText() { const q = curStep(); return q.text.replace('{n}', Math.min(q.n || 0, G.quest.n)); }
// Nome e nível recomendado da missão em curso, para o painel
function questHead() { const q = curStep(); return { name: q.name || 'Missão', lvl: q.lvl || 0 }; }
// Ladrilho para onde o ponto do mapa aponta
function questTarget() {
  const q = curStep();
  if (q.t === 'talk') { const n = NPCS.find(n => n.id === q.npc); return [n.tx, n.ty]; }
  if (q.t === 'rift') {   // aponta para a fenda aberta mais próxima que serve à missão
    let best = null, bd = 1e9;
    for (const r of G.rifts) { if (r.sealed || r.rank < (q.rank || 0)) continue; const s = RIFT_SPOTS[r.spot], d = r.q ? -1 : Math.hypot(s[0] - P.x / TILE, s[1] - P.y / TILE); if (d < bd) { bd = d; best = s; } }
    return best || q.at || null;
  }
  return q.at || null;
}
// Passos que o jogador já resolveu por conta própria (chefe morto, porta aberta) são pulados
const stepDone = q => (q.t === 'boss' && G.flags[q.unique]) || (q.t === 'door' && G.flags.door);
function setStep(i, quiet) {
  i = clamp(i, 0, QUESTS.length - 1);
  while (i < QUESTS.length - 1 && stepDone(QUESTS[i])) i++;
  G.quest.step = i; G.quest.n = 0; G.qk = [0, 0];
  questSetup();
  placeNpcs(!quiet);
  if (quiet) return;
  stepNotice();
  saveGame();
}
// Aviso do passo novo da trilha. No aparelho do convidado ele é mostrado quando o passo do anfitrião muda.
function stepNotice() {
  const q = curStep();
  UI.toast('Missão: ' + questText(), 'gold');
  if (q.lvl && P.lvl < q.lvl) UI.toast('Nível recomendado: ' + q.lvl + '. Você está no ' + P.lvl + '.', 'warn');
  Sfx.play('quest');
}
// Personagens que mudam de lugar ao longo da trilha (o espectro)
function placeNpcs(fx) {
  for (const n of NPCS) {
    if (!n.spots) continue;
    let s = n.spots[0];
    for (const sp of n.spots) if (G.quest.step >= sp[0]) s = sp;
    if (n.tx === s[1] && n.ty === s[2]) continue;
    if (fx) puff((n.tx + 0.5) * TILE, (n.ty + 0.5) * TILE, 10, '#9fd8f0', 18);
    n.tx = s[1]; n.ty = s[2];
    const x = (n.tx + 0.5) * TILE, y = (n.ty + 0.5) * TILE, it = G.inter.find(o => o.kind === 'npc' && o.id === n.id);
    if (it) { it.x = x; it.y = y; }
    if (fx) { puff(x, y, 10, '#9fd8f0', 18); sparkle(x, y, 10, '#bfe9f5', 24); }
  }
}
function giveReward(r) {
  if (!r) return;
  const got = [];
  if (r.xp) got.push('+' + r.xp + ' XP');
  if (r.gold) { P.gold += r.gold; got.push(r.gold + ' de ouro'); }
  if (r.potions) {
    const n = Math.min(r.potions, POTION_MAX - P.potions), extra = (r.potions - n) * 10;
    P.potions += n; P.gold += extra;   // poção que não cabe vira ouro
    if (n > 0) got.push(n + (n > 1 ? ' poções' : ' poção'));
    if (extra > 0) got.push(extra + ' de ouro pelas poções que não couberam');
  }
  if (r.item) {
    const it = makeItem(r.item[1], r.item[2], r.item[0], r.item[3]);
    if (P.bag.length < BAG_SIZE) P.bag.push(it); else spawnPickup('item', P.x, P.y, { item: it });
    got.push(it.name + ' (' + RARITY[it.rar].name + ')');
  }
  if (got.length) { UI.toast('Recompensa: ' + got.join(' · '), 'gold'); Sfx.play('coin'); }
  if (r.xp) gainXp(r.xp);
}
// Fala de quem não é o alvo do passo atual: cobrança da missão em curso, aviso de "ainda não" ou uma dica com o próximo passo
function npcIdle(id) {
  const q = curStep(), L = NPC_LINES[id] || {}, step = G.quest.step;
  if (q.giver === id && q.wait) return [q.wait];
  if (q.t === 'end') return L.end || L.after;
  const first = QUESTS.findIndex(s => s.npc === id || s.giver === id);
  if (step < first && L.early) return L.early;
  const lines = L.after || ['…'];
  return [lines.length > 1 ? lines[G.tomeIdx++ % lines.length] : lines[0], 'Seu próximo passo: ' + questText()];
}
function talkTo(id) {
  if (id === 'bento') { UI.openShop(); return; }
  const n = NPCS.find(n => n.id === id), q = curStep();
  if (q.t === 'talk' && q.npc === id) {
    const step = G.quest.step;   // em dupla quem conversa é qualquer um dos dois; quem avança a trilha é o anfitrião
    UI.dialog(n.name, q.say, () => { if (Net.guest) Net.ev('adv', step); else advanceTalk(step); });
  } else UI.dialog(n.name, npcIdle(id));
}
// Conclui um passo de conversa. O número do passo vem junto para a trilha não andar duas vezes se os dois falarem ao mesmo tempo.
function advanceTalk(step) {
  if (step !== G.quest.step || curStep().t !== 'talk') return;
  questReward(); setStep(G.quest.step + 1);
}
// Recompensa do passo atual: em dupla cada jogador recebe a sua
function questReward() { const i = G.quest.step; giveReward(QUESTS[i].reward); Net.ev('rw', i); }
function openChest(it, remote) {
  if (it.open) return;
  it.open = true; it.openT = G.time; G.chests[it.id] = 1;
  sparkle(it.x, it.y, 14, PAL.gold, 20);
  sfxAt(it.x, it.y, 'chest');
  if (!remote) Net.ev('ch', it.id);
  if (Net.guest) return;   // o conteúdo do baú é sorteado no aparelho do anfitrião
  const gold = randi(18, 30) * it.tier;
  for (let i = 0; i < 4; i++) spawnPickup('gold', it.x, it.y + 16, { amount: Math.round(gold / 4) });
  spawnPickup('item', it.x, it.y + 16, { item: makeItem(it.tier, it.minRar) });
  if (Math.random() < 0.6) spawnPickup('potion', it.x, it.y + 16);
  saveGame();
}
function waystoneSpot(it) {
  for (const [ox, oy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) if (!solidTile(it.tx + ox, it.ty + oy)) return { x: (it.tx + ox + 0.5) * TILE, y: (it.ty + oy + 0.5) * TILE };
  return { x: it.x, y: it.y + TILE };
}
function useWaystone(it) {
  const first = !it.lit;
  it.lit = true; G.ways[it.id] = 1;
  if (first) Net.ev('wy', it.id);
  G.respawn = waystoneSpot(it);
  G.ps = pStats(); P.hp = G.ps.maxHp; P.mp = G.ps.maxMp;
  ringFx(it.x, it.y, 80, PAL.mint); sparkle(it.x, it.y, 18, PAL.mint, 20);
  UI.toast(first ? 'Marco desperto: ' + it.name + '. Progresso salvo.' : 'Você descansa. Progresso salvo.', 'gold');
  Sfx.play('way');
  saveGame();
}
function tryDoor(it) {
  if (!G.flags.key) { UI.toast('Trancada. A chave pende do cinto de Grumak, nas ruínas.'); Sfx.play('deny'); return; }
  if (Net.guest) Net.ev('dr'); else openDoor();
}
function openDoor() {
  const it = G.inter.find(o => o.kind === 'door');
  if (G.flags.door || !it) return;
  G.flags.door = true; it.open = true; openDoorTiles();
  UI.toast('A Chave do Carcereiro gira na fechadura.', 'gold');
  puff(it.x, it.y, 12, '#8a6a52'); shakeAt(it.x, it.y, 6); sfxAt(it.x, it.y, 'chest');
  if (Net.guest) return;
  Net.ev('dr');
  if (curStep().t === 'door') setStep(G.quest.step + 1); else saveGame();
}

/* ---------- loja, equipamento e atributos ---------- */
const forgeCost = n => 40 + 35 * n;
const FORGE_MAX = 6;
function buyPotion() {
  if (P.potions >= POTION_MAX) return 'Você já carrega ' + POTION_MAX + ' poções.';
  if (P.gold < POTION_PRICE) return 'Ouro insuficiente.';
  P.gold -= POTION_PRICE; P.potions++; Sfx.play('coin'); saveGame(); return '';
}
function buyForge(kind) {
  const key = kind === 'dmg' ? 'forgeDmg' : 'forgeDef';
  if (P[key] >= FORGE_MAX) return 'Bento não consegue melhorar mais.';
  const c = forgeCost(P[key]);
  if (P.gold < c) return 'Ouro insuficiente.';
  P.gold -= c; P[key]++; Sfx.play('forge'); saveGame(); return '';
}
function sellItem(id) {
  const i = P.bag.findIndex(it => it.id === id); if (i < 0) return;
  P.gold += P.bag[i].value; P.bag.splice(i, 1); Sfx.play('coin'); saveGame();
}
function equipItem(id) {
  const i = P.bag.findIndex(it => it.id === id); if (i < 0) return;
  const it = P.bag[i], old = P.equip[it.slot];
  P.equip[it.slot] = it;
  if (old) P.bag[i] = old; else P.bag.splice(i, 1);
  G.ps = pStats(); P.hp = Math.min(P.hp, G.ps.maxHp); P.mp = Math.min(P.mp, G.ps.maxMp);
  Sfx.play('pick'); saveGame();
}
function spendPoint(id) {
  if (P.pts <= 0) return;
  P.attr[id]++; P.pts--;
  const before = G.ps; G.ps = pStats();
  P.hp += G.ps.maxHp - before.maxHp; P.mp += G.ps.maxMp - before.maxMp;
  Sfx.play('pick'); saveGame();
}

/* ---------- salvar e carregar ---------- */
function serialize() {
  return {
    v: 2,
    p: { cls: P.cls, x: P.x, y: P.y, lvl: P.lvl, xp: P.xp, pts: P.pts, attr: P.attr, hp: P.hp, mp: P.mp, gold: P.gold, potions: P.potions, equip: P.equip, bag: P.bag, forgeDmg: P.forgeDmg, forgeDef: P.forgeDef, sov: P.sov, seal: P.seal },
    flags: G.flags, quest: G.quest, chests: G.chests, ways: G.ways, respawn: G.respawn, stats: G.stats, tomeIdx: G.tomeIdx
  };
}
// Mundo de uma jornada que ainda não começou (para quem entra na sala de outro jogador sem ter jornada própria)
const freshWorld = () => ({ v: 2, flags: { key: false, door: false, ogro: false, boss: false, lodo: false, rei: false, corv: false, vorg: false }, quest: { step: 0, n: 0 }, chests: {}, ways: {}, respawn: { x: 14.5 * TILE, y: 33.5 * TILE }, stats: { kills: 0, deaths: 0, time: 0 }, tomeIdx: 0 });
function saveGame() {
  try {
    let s = serialize();
    if (Net.guest) {   // na sala de outro jogador só o herói é seu: a sua jornada salva fica como estava
      const own = loadSave() || freshWorld();
      own.p = Object.assign(s.p, { x: own.respawn.x, y: own.respawn.y });
      s = own;
    }
    localStorage.setItem(SAVE_KEY, JSON.stringify(s));
  } catch (e) { /* sem armazenamento: o jogo segue sem salvar */ }
}
function loadSave() { try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s && s.v === 2 && s.p) return s; } catch (e) { } return null; }
function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) { } }
function resetState() {
  G.flags = { key: false, door: false, ogro: false, boss: false, lodo: false, rei: false, corv: false, vorg: false };
  resetRifts();
  G.finale = 0;
  G.quest = { step: 0, n: 0, got: 0 }; G.wave = null; G.chests = {}; G.ways = {};
  G.respawn = { x: 14.5 * TILE, y: 33.5 * TILE };
  G.stats = { kills: 0, deaths: 0, time: 0 };
  G.tomeIdx = 0; G.hitstop = 0; G.shake = 0; G.slow = 0; G.deathT = 0; G.victoryT = 0; G.near = null;
  G.riseT = 0; G.qk = [0, 0]; G.allies = [];
}
// Jogo salvo na versão de 6 etapas entra na trilha nova pelo trecho equivalente
function migrateQuest(s) {
  const q = s.quest || {}, f = s.flags || {};
  if (q.step != null) return { step: clamp(q.step | 0, 0, QUESTS.length - 1), n: q.n | 0, got: q.got | 0 };
  const id = f.boss ? 'volta' : f.door ? 'aldric' : (f.key || f.ogro) ? 'porta' : q.stage >= 3 ? 'celia' : q.stage >= 1 ? 'tome' : 'inicio';
  return { step: stepIndex(id), n: 0, got: 0 };
}
// exact = true mantém a posição salva (recarga da página); senão o herói acorda no último marco
function applySave(s, exact) {
  resetState();
  Object.assign(G.flags, s.flags);
  const q0 = migrateQuest(s);
  setStep(q0.step, true); if (G.quest.step === q0.step) { G.quest.n = q0.n; G.quest.got = q0.got; }
  G.chests = s.chests || {}; G.ways = s.ways || {}; G.respawn = s.respawn || G.respawn;
  Object.assign(G.stats, s.stats); G.tomeIdx = s.tomeIdx || 0;
  buildWorld();
  const p = s.p;
  applyHero(p);
  // quem salvou dentro de uma fenda acorda no marco
  if (exact && !circleSolid(p.x, p.y, P.cr) && p.x < OLD_W * TILE) { P.x = p.x; P.y = p.y; P.hp = clamp(p.hp, 1, G.ps.maxHp); P.mp = clamp(p.mp, 0, G.ps.maxMp); }
  else { P.x = G.respawn.x; P.y = G.respawn.y; P.hp = G.ps.maxHp; P.mp = G.ps.maxMp; }
  G.zone = zoneAt(P.x, P.y); G.dark = ZONES[G.zone].dark;
}
// Herói salvo: nível, atributos, ouro e equipamento (sem posição)
function applyHero(p) {
  newPlayer(p.cls);
  Object.assign(P, { lvl: p.lvl, xp: p.xp, pts: p.pts, attr: Object.assign({ forca: 0, vigor: 0, arcano: 0, agil: 0 }, p.attr), gold: p.gold, potions: p.potions, equip: p.equip, bag: p.bag || [], forgeDmg: p.forgeDmg || 0, forgeDef: p.forgeDef || 0,
    sov: p.sov && ENEMIES[p.sov.type] && ENEMIES[p.sov.type].boss ? { type: p.sov.type, lvl: clamp(p.sov.lvl | 0, 1, 99) } : null,
    seal: { n: p.seal ? clamp(p.seal.n | 0, 0, 99999) : 0, best: p.seal && p.seal.best != null ? clamp(p.seal.best | 0, -1, RIFT.ranks.length - 1) : -1 } });
  for (const k in P.equip) setItemStats(P.equip[k]);   // itens de versões antigas entram nas faixas atuais de raridade
  P.bag.forEach(setItemStats);
  G.ps = pStats(); P.hp = G.ps.maxHp; P.mp = G.ps.maxMp;
}
function startNew(cls) { clearSave(); resetState(); buildWorld(); newPlayer(cls); G.zone = 'vila'; G.dark = 0; }

/* ---------- laço de atualização ---------- */
function update(dt) {
  G.time += dt;
  if (G.state === 'title') { updateFx(dt); return; }
  // painel e diálogo pausam o jogo solo; com o parceiro na sala o mundo segue e o herói só fica parado (e fora do alcance dos inimigos)
  const overlay = G.state === 'dialog' || G.state === 'panel';
  if (G.state !== 'play' && !(overlay && M.on)) return;
  G.stats.time += dt;
  if (G.shake > 0) G.shake = Math.max(0, G.shake - 40 * dt);
  if (G.hitstop > 0) { G.hitstop -= dt; return; }
  if (G.slow > 0) { G.slow -= dt; dt *= 0.3; }
  G.ps = pStats();
  updatePlayer(dt);
  if (P.dead && G.riseT > 0) G.riseT -= dt;
  if (Net.guest) Net.guestWorld(dt); else { updateWorld(dt); updateRifts(dt); updateDefend(dt); }   // no aparelho do convidado os inimigos vêm prontos do anfitrião
  updateAllies(dt);
  updateShots(dt); updateHazards(dt);
  updatePickups(dt);
  updateFx(dt);
  findNear();
  const z = zoneAt(P.x, P.y);
  if (z !== G.zone) { G.zone = z; UI.zoneBanner(z === 'fenda' ? riftTitle() : ZONES[z].name); }
  G.dark = lerp(G.dark, ZONES[G.zone].dark, 1 - Math.exp(-2.5 * dt));
  if (P.dead && G.deathT > 0) { G.deathT -= dt; if (G.deathT <= 0) UI.showDeath(G.deathLost); }
  if (G.victoryT > 0) { G.victoryT -= dt; if (G.victoryT <= 0 && !P.dead) { saveGame(); UI.showVictory(); } }
}
// Inimigos: quem pensa por eles é o jogo solo ou, em dupla, o aparelho do anfitrião
const nearHero = (e, H) => Math.abs(e.x - H.x) < 1000 && Math.abs(e.y - H.y) < 760;
function updateWorld(dt) {
  G.flowT -= dt;
  if (G.flowT <= 0) {   // caminho até o herói mais próximo que esteja de pé e jogando
    G.flowT = 0.2;
    const pUp = !M.on || (!P.dead && G.state === 'play'), mUp = mateUp();
    if (pUp && mUp) computeFlow(P.x, P.y, M.x, M.y); else if (mUp) computeFlow(M.x, M.y); else computeFlow(P.x, P.y);
  }
  const act = [];
  for (const e of G.enemies) {
    if (e.dead) {
      if (e.summoned || e.temp) e.gone = (e.gone || 0) + dt;   // invocados e monstros de fenda não voltam
      else if (!e.def.unique) { e.respawnT -= dt; if (e.respawnT <= 0 && heroDist(e.sx, e.sy) > 680) { e.dead = false; e.x = e.sx; e.y = e.sy; e.hp = e.maxHp; e.state = 'idle'; e.aggro = false; e.alpha = 1; } }
      continue;
    }
    if (nearHero(e, P) || (M.on && nearHero(e, M))) { updateEnemy(e, dt); act.push(e); }
  }
  G.act = act;
  for (let i = 0; i < act.length; i++) for (let j = i + 1; j < act.length; j++) {   // inimigos não se empilham
    const a = act[i], b = act[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, min = a.cr + b.cr + 4;
    if (d < min) { const p = (min - d) / 2, ux = dx / d, uy = dy / d; moveBody(a, -ux * p, -uy * p); moveBody(b, ux * p, uy * p); }
  }
  const br = G.bossRef;   // chefe deixado para trás desiste e volta para o seu canto
  if (br && (br.dead || heroDist(br.x, br.y) > 900)) {
    if (!br.dead) { br.aggro = false; br.state = 'idle'; br.home = true; br.alpha = 1; }
    G.bossRef = null;
  }
  G.enemies = G.enemies.filter(e => !(e.gone > 1.2));
}
