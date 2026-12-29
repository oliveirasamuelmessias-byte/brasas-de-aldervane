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
  flags: { key: false, door: false, ogro: false, boss: false },
  quest: { step: 0, n: 0 }, chests: {}, ways: {},   // step: passo atual da trilha (QUESTS) · n: abates contados no passo
  respawn: { x: 14.5 * TILE, y: 33.5 * TILE },
  stats: { kills: 0, deaths: 0, time: 0 },
  hitstop: 0, shake: 0, slow: 0, zone: 'vila', dark: 0, flowT: 0, eid: 0,
  near: null, bossRef: null, deathT: 0, victoryT: 0, tomeIdx: 0, ps: null, bagWarn: 0
};
const P = { cls: 'cavaleiro' };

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
    walkT: 0, moving: false, dead: false, kbx: 0, kby: 0, stDelay: 0, combatT: 0
  });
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
    spd: c.spd + a.agil * 3,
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
}
function spawnEnemy(type, x, y, opts) {
  const d = ENEMIES[type], st = enemyStats(type, opts && opts.lvl);
  const e = {
    id: ++G.eid, type, def: d, x, y, sx: x, sy: y, lvl: st.lvl, hp: st.hp, maxHp: st.hp, dmg: st.dmg, xp: st.xp, r: d.r, cr: Math.min(d.r, 15),
    state: 'idle', t: rand(0, 1.5), flash: 0, kbx: 0, kby: 0,
    aggro: false, cd: rand(0.3, 1), cd2: rand(2, 4), touchCd: 0, anim: rand(0, 6), walk: 0,
    dead: false, respawnT: 0, alpha: 1, ang: rand(0, 6.28), losT: 0, los: false, strikeT: 0,
    wx: x, wy: y, summoned: !!(opts && opts.summoned), pending: 0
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
function breakBarrel(b) {
  if (b.broken) return;
  b.broken = true;
  World.block[tIdx(b.tx, b.ty)] = B_NONE;
  burst(b.x, b.y, 12, PAL.woodLight, 210, 16); burst(b.x, b.y, 5, PAL.navy, 180, 16);
  puff(b.x, b.y, 5, '#8a6a52', 10);
  G.shake = Math.max(G.shake, 3); Sfx.play('crate');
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
  G.shots.push(Object.assign({ kind, enemy: false, x: P.x + c * 18, y: P.y + s * 18, vx: c * spd, vy: s * spd, r: 6, dmg: G.ps.dmg, life: 0.8, ang }, o));
}
// Ataque básico: três golpes em sequência, o terceiro mais forte
function tryAttack() {
  if (P.atkCd > 0 || P.dashT > 0 || P.spinT > 0) return;
  const kind = CLASSES[P.cls].attack, ps = G.ps;
  P.combo = P.comboT > 0 ? P.combo % 3 + 1 : 1;
  P.comboT = 0.8;
  const heavy = P.combo === 3, c = Math.cos(P.aim), s = Math.sin(P.aim);
  P.atkAng = P.aim; P.atkAnim = 0.26;
  if (kind === 'melee') {
    P.swing = { ang: P.aim, arc: heavy ? 2.7 : 2.0, reach: heavy ? 76 : 64, mult: heavy ? 1.6 : 1, hit: new Set(), t: 0, dur: heavy ? 0.24 : 0.19, dir: P.combo === 2 ? -1 : 1, heavy };
    P.atkCd = heavy ? 0.46 : 0.3;
    const lunge = heavy ? 150 : 90; P.kbx += c * lunge; P.kby += s * lunge;
    Sfx.play(heavy ? 'swing2' : 'swing');
  } else if (kind === 'bolt') {
    playerShot('bolt', P.aim, 470, { r: heavy ? 10 : 7, dmg: ps.dmg * (heavy ? 1.7 : 1), life: 0.85, aoe: heavy ? 46 : 0, heavy });
    P.atkCd = heavy ? 0.5 : 0.4; P.castT = 0.16; P.kbx -= c * 40; P.kby -= s * 40;
    Sfx.play(heavy ? 'bolt2' : 'bolt');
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
  Sfx.play('dash');
  return true;
}
// Técnicas de classe (slot 1 ou 2). Devolve false se ainda está em recarga.
function trySkill(slot) {
  const id = CLASSES[P.cls]['s' + slot], sk = SKILLS[id], cdKey = 'cd' + slot, ps = G.ps;
  if (P.lvl < SKILL_UNLOCK['s' + slot]) { UI.toast(sk.name + ' libera no nível ' + SKILL_UNLOCK['s' + slot] + '.'); return true; }
  if (P[cdKey] > 0 || P.dashT > 0) return false;
  if (P.mp < sk.cost) { UI.toast('Mana insuficiente.'); Sfx.play('deny'); return true; }
  P.mp -= sk.cost; P[cdKey] = sk.cd; P.atkAng = P.aim; P.atkAnim = 0.26;
  const c = Math.cos(P.aim), s = Math.sin(P.aim);
  switch (id) {
    case 'spin': P.spinT = 0.36; P.spinHit = new Set(); P.swing = null; Sfx.play('spin'); break;
    case 'charge':
      P.dashDx = c; P.dashDy = s; P.dashT = 0.26; P.dashCd = 0.3; P.chargeHit = new Set();
      P.inv = Math.max(P.inv, 0.4); P.swing = null; Sfx.play('dash'); Sfx.play('swing2'); break;
    case 'nova':
      P.novaT = 0.3;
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
function tryPotion() {
  if (P.potCd > 0) return false;
  if (P.potions <= 0) { UI.toast('Sem poções. Bento vende na vila.'); return true; }
  if (P.hp >= G.ps.maxHp) { UI.toast('Sua vida já está cheia.'); return true; }
  P.potions--; P.potCd = 1;
  const heal = Math.round(G.ps.maxHp * 0.45);
  P.hp = Math.min(G.ps.maxHp, P.hp + heal);
  floatText(P.x, P.y, '+' + heal, 'heal');
  sparkle(P.x, P.y, 10, '#7fe08f');
  Sfx.play('potion');
  return true;
}

function updatePlayer(dt) {
  const ps = G.ps;
  for (const k of ['atkCd', 'atkAnim', 'comboT', 'castT', 'dashCd', 'inv', 'hurtT', 'cd1', 'cd2', 'potCd', 'stDelay', 'combatT', 'novaT']) if (P[k] > 0) P[k] -= dt;
  if (P.dead) return;
  const mx = Input.mx, my = Input.my, ml = Math.hypot(mx, my);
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
  P.aim = computeAim();

  // o toque fica "na memória" por um instante: se a ação ainda está em recarga, sai assim que puder
  if (Input.buf.dash > 0 && tryDash()) Input.buf.dash = 0;
  if (Input.buf.s1 > 0 && trySkill(1)) Input.buf.s1 = 0;
  if (Input.buf.s2 > 0 && trySkill(2)) Input.buf.s2 = 0;
  if (Input.take('potion')) tryPotion();
  if (Input.take('interact')) interact();
  if (Input.attack) tryAttack();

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
  if (P.hp > ps.maxHp) P.hp = ps.maxHp;
}

function hurtPlayer(dmg, sx, sy, kb) {
  if (P.dead || P.inv > 0 || G.state !== 'play' || G.god) return false;
  const final = Math.max(1, Math.round(dmg * 100 / (100 + G.ps.def * 6) * rand(0.92, 1.08)));
  P.hp -= final; P.inv = 0.5; P.hurtT = 0.3; P.combatT = 6;
  const a = Math.atan2(P.y - sy, P.x - sx), f = kb || 260;
  P.kbx += Math.cos(a) * f; P.kby += Math.sin(a) * f;
  G.shake = Math.max(G.shake, 8); G.hitstop = Math.max(G.hitstop, 0.05);
  floatText(P.x, P.y, '-' + final, 'hurt');
  burst(P.x, P.y, 8, PAL.potion, 170, 22);
  Sfx.play('hurt'); UI.hurtFlash();
  if (P.hp <= 0) { P.hp = 0; playerDie(); }
  return true;
}
function playerDie() {
  P.dead = true; P.swing = null; P.spinT = 0; P.dashT = 0; P.chargeHit = null;
  G.stats.deaths++;
  G.deathLost = Math.floor(P.gold * 0.15); P.gold -= G.deathLost;
  G.deathT = 1.3;
  puff(P.x, P.y, 14, '#5b4a58');
  Sfx.play('death');
}
function respawnPlayer() {
  P.dead = false; P.x = G.respawn.x; P.y = G.respawn.y;
  G.ps = pStats(); P.hp = G.ps.maxHp; P.mp = G.ps.maxMp; P.st = 100;
  P.inv = 1.2; P.kbx = P.kby = 0; P.combatT = 0;
  resetEnemies();
  G.shots = []; G.hazards = [];
  G.state = 'play';
  snapCam();
  sparkle(P.x, P.y, 16, PAL.gold);
  saveGame();
}
function resetEnemies() {
  G.enemies = G.enemies.filter(e => !e.summoned);
  for (const e of G.enemies) {
    if (e.dead && e.def.unique) continue;
    e.dead = false; e.x = e.sx; e.y = e.sy; e.hp = e.maxHp; e.aggro = false; e.state = 'idle';
    e.alpha = 1; e.kbx = e.kby = 0; e.sum1 = e.sum2 = false; e.pending = 0; e.home = false;
  }
  G.bossRef = null;
}

/* ---------- dano em inimigos, morte e saque ---------- */
// Diferença de nível: bicho acima do herói apanha menos e bate mais forte; abaixo, o contrário
const lvlGap = e => clamp(e.lvl - P.lvl, LEVEL_GAP.min, LEVEL_GAP.max);
const eDmg = e => e.dmg * (1 + LEVEL_GAP.take * lvlGap(e));
function wakeEnemy(e) {
  if (e.aggro) return;
  e.aggro = true; e.state = 'chase'; e.home = false;
  if (e.def.boss) {
    G.bossRef = e; Sfx.play('roar');
    if (e.lvl > P.lvl && G.time - (e.warnT || -99) > 20) { e.warnT = G.time; UI.toast(e.def.name.split(',')[0] + ' é nível ' + e.lvl + ' e você está no ' + P.lvl + '. Os golpes dele vão pesar mais.', 'warn'); }
  }
}
function damageEnemy(e, amt, sx, sy, o) {
  if (e.dead) return;
  o = o || {};
  const crit = Math.random() * 100 < G.ps.crit;
  amt *= 1 - LEVEL_GAP.deal * lvlGap(e);
  if (crit) amt *= 1.8;
  amt = Math.max(1, Math.round(amt * rand(0.92, 1.08)));
  e.hp -= amt; e.flash = 0.12;
  wakeEnemy(e);
  P.combatT = 6;
  const a = Math.atan2(e.y - sy, e.x - sx), kb = (o.kb || 190) * (e.def.boss ? 0.12 : 1);
  e.kbx += Math.cos(a) * kb; e.kby += Math.sin(a) * kb;
  if (e.def.light && (e.state === 'windup' || e.state === 'circle')) { e.state = 'recover'; e.t = 0.32; }
  const top = e.def.boss ? 96 : 56;
  floatText(e.x, e.y, String(amt), crit ? 'crit' : 'dmg', top);
  burst(e.x, e.y, crit ? 10 : 6, o.color || (o.spell ? '#ff9a3c' : e.type === 'gosma' ? '#b48cff' : '#f6ead0'), 170, 20);
  G.hitstop = Math.max(G.hitstop, crit ? 0.07 : 0.04);
  G.shake = Math.max(G.shake, crit ? 7 : 3.5);
  Sfx.play(crit ? 'crit' : 'hit');
  if (e.hp <= 0) killEnemy(e);
}
function killEnemy(e) {
  e.dead = true; e.respawnT = RESPAWN_TIME; e.aggro = false;
  const d = e.def;
  puff(e.x, e.y, d.boss ? 30 : 10, e.type === 'gosma' ? '#8a4fe0' : '#6b6480', d.boss ? 30 : 16);
  ringFx(e.x, e.y, e.r * 2.2, PAL.cream);
  Sfx.play('kill');
  G.stats.kills++;
  const xp = xpGain(e.summoned ? e.xp / 3 : e.xp, e.lvl, P.lvl);   // rende conforme a diferença de nível
  floatText(e.x, e.y, '+' + xp + ' XP', 'xp', 74);
  gainXp(xp);
  if (!e.summoned) dropLoot(e);
  const q = curStep();
  if (q.t === 'kill' && !e.summoned && q.kinds.includes(e.type)) {
    G.quest.n++;
    if (G.quest.n >= q.n) { UI.toast('Missão cumprida: ' + q.name + '.', 'gold'); setStep(G.quest.step + 1); }
  }
  if (d.unique === 'ogro') {
    G.flags.ogro = true; G.flags.key = true; G.bossRef = null;
    UI.toast('Você tomou a Chave do Carcereiro.', 'gold');
    if (q.t === 'boss' && q.unique === 'ogro') { giveReward(q.reward); setStep(G.quest.step + 1); }
    saveGame();
  }
  if (d.unique === 'boss') {
    G.flags.boss = true; G.bossRef = null;
    for (const s of G.enemies) if (s.summoned && !s.dead) { s.dead = true; puff(s.x, s.y, 8, '#6b6480'); }
    G.hazards = []; G.shots = G.shots.filter(s => !s.enemy);
    G.slow = 1.8; G.victoryT = 3; G.shake = 16;
    setStep(stepIndex('volta'));
  }
}
function spawnPickup(kind, x, y, o) {
  const a = Math.random() * Math.PI * 2, s = rand(60, 150);
  G.pickups.push(Object.assign({ kind, x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0 }, o));
}
function dropLoot(e) {
  const d = e.def, gold = randi(d.gold[0], d.gold[1]);
  const n = d.boss ? 8 : clamp(Math.round(gold / 4), 1, 3);
  for (let i = 0; i < n; i++) spawnPickup('gold', e.x, e.y, { amount: Math.max(1, Math.round(gold / n)) });
  if (d.boss) {
    spawnPickup('item', e.x, e.y, { item: makeItem(d.tier, d.unique === 'boss' ? 2 : 1) });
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
    Sfx.play('level'); UI.levelUp(P.lvl);
    saveGame();
  }
}

/* ---------- IA dos inimigos ---------- */
function chaseDir(e, ux, uy) { return e.los ? { x: ux, y: uy } : (flowDir(e) || { x: 0, y: 0 }); }
function stepE(e, dir, spd, dt) {
  moveBody(e, dir.x * spd * dt, dir.y * spd * dt);
  e.walk += dt * spd * 0.085;
}
function touchHit(e, d, mult) {
  if (d < e.r + P.r - 3 && e.touchCd <= 0) e.touchCd = hurtPlayer(eDmg(e) * (mult || 1), e.x, e.y) ? 0.8 : 0.12;
}
function fireShot(x, y, ang, spd, dmg, kind) {
  G.shots.push({ kind, enemy: true, x, y, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, r: kind === 'shard' ? 7 : 5, dmg, life: 2.4, ang });
}
function addHazard(h) { h.t = 0; G.hazards.push(h); return h; }
function startSlam(e, ux, uy, dur) {
  e.state = 'slamWind'; e.t = dur; e.again = false; e.ang = Math.atan2(uy, ux);
  addHazard({ x: e.x + ux * 48, y: e.y + uy * 48, r: 96, dur, dmg: eDmg(e), owner: e, kb: 420 });
}
function shardRing(e, n, off) {
  for (let i = 0; i < n; i++) fireShot(e.x, e.y, off + i * Math.PI * 2 / n, 250, eDmg(e) * 0.57, 'shard');
  Sfx.play('shard');
}
function summon(e, n) {
  for (let i = 0; i < n; i++) {
    const s = freeSpotNear(e.x, e.y, 95, 13) || { x: e.x, y: e.y };
    const m = spawnEnemy('esqueleto', s.x, s.y, { summoned: true, lvl: SUMMON_LVL });
    m.aggro = true; m.state = 'chase';
    puff(s.x, s.y, 10, '#7b5cc4');
  }
  UI.toast('Morvath ergue os caídos!');
  Sfx.play('roar');
}

const AI = {
  // Gosma: pula em direção ao herói e machuca no contato
  hop(e, dt, d, ux, uy) {
    e.t -= dt; touchHit(e, d);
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
      case 'windup': e.t -= dt; if (e.t <= 0) { e.state = 'lunge'; e.t = 0.3; e.hitDone = false; Sfx.play('growl'); } break;
      case 'lunge':
        e.t -= dt; e.walk += dt * 22;
        if (moveBody(e, Math.cos(e.ang) * 520 * dt, Math.sin(e.ang) * 520 * dt)) e.t = Math.min(e.t, 0.04);
        if (!e.hitDone && d < e.r + P.r + 2 && hurtPlayer(eDmg(e), e.x, e.y)) e.hitDone = true;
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
        if (e.t <= 0) {
          e.strikeT = 0.18; Sfx.play('enemySwing');
          if (d < def.reach + P.r && Math.abs(angDiff(e.ang, Math.atan2(uy, ux))) < 1.05) hurtPlayer(eDmg(e), e.x, e.y);
          e.state = 'recover'; e.t = 0.55;
        }
        break;
      case 'recover': e.t -= dt; if (e.t <= 0) { e.state = 'chase'; e.cd = rand(0.25, 0.7); } break;
      default:
        if (d < def.reach * 0.82 + P.r && e.cd <= 0 && e.los) { e.state = 'windup'; e.t = def.windup; e.ang = Math.atan2(uy, ux); }
        else if (d > e.r + P.r + 4) stepE(e, chaseDir(e, ux, uy), def.spd, dt);
    }
  },
  // Arqueiro: mantém distância, mira (linha de aviso) e dispara
  ranged(e, dt, d, ux, uy) {
    switch (e.state) {
      case 'windup':
        e.t -= dt;
        if (e.t > 0.18) e.ang = Math.atan2(uy, ux);
        if (e.t <= 0) {
          fireShot(e.x + Math.cos(e.ang) * 14, e.y + Math.sin(e.ang) * 14, e.ang, 400, eDmg(e), 'arrow');
          Sfx.play('arrow'); e.strikeT = 0.15; e.state = 'recover'; e.t = 0.45; e.cd = rand(1.5, 2.3);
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
        const s = freeSpotNear(P.x, P.y, 70, e.cr); if (s) { e.x = s.x; e.y = s.y; }
        e.state = 'appear'; e.t = 0.6;
        addHazard({ x: e.x, y: e.y, r: 58, dur: 0.6, dmg: eDmg(e), owner: e });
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
          e.strikeT = 0.22; e.state = 'recover';
          if (rage && !e.combo) { e.combo = true; e.again = true; e.t = 0.3; } else { e.combo = false; e.again = false; e.t = 0.85; }
        }
        break;
      case 'chargeWind': e.t -= dt; if (e.t <= 0) { e.state = 'charge'; e.t = 0.8; e.hitDone = false; Sfx.play('roar'); } break;
      case 'charge':
        e.t -= dt; e.walk += dt * 20;
        if (moveBody(e, Math.cos(e.ang) * 450 * dt, Math.sin(e.ang) * 450 * dt)) {
          e.state = 'recover'; e.t = 1.3; e.cd2 = rand(4, 6.5); e.dizzy = 1.3;
          G.shake = Math.max(G.shake, 10); Sfx.play('slam'); burst(e.x, e.y, 12, '#8f9bb3', 220, 30);
        } else {
          if (!e.hitDone && d < e.r + P.r && hurtPlayer(eDmg(e) * 1.15, e.x, e.y, 480)) e.hitDone = true;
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
    if (!e.sum1 && e.hp < e.maxHp * 0.66) { e.sum1 = true; summon(e, 2); }
    if (!e.sum2 && e.hp < e.maxHp * 0.33) { e.sum2 = true; summon(e, 2); }
    if (Math.random() < dt * 8) part({ k: 'spark', x: e.x + rand(-18, 18), y: e.y + rand(-18, 18), z: rand(10, 60), vx: rand(-10, 10), vy: rand(-10, 10), vz: rand(30, 80), g: 0, life: 0.7, max: 0.7, size: rand(3, 4.5), color: p2 ? '#ff7a3c' : PAL.gold });
    switch (e.state) {
      case 'sweepWind':
        e.t -= dt;
        if (e.t <= 0) {
          e.strikeT = 0.22; Sfx.play('enemySwing');
          if (d < 118 + P.r && Math.abs(angDiff(e.ang, Math.atan2(uy, ux))) < 1.9) hurtPlayer(eDmg(e), e.x, e.y, 400);
          e.state = 'recover'; e.t = 0.6;
        }
        break;
      case 'shardWind':
        e.t -= dt;
        if (e.t <= 0) { e.shOff = rand(0, 1); shardRing(e, p2 ? 12 : 10, e.shOff); if (p2) e.pending = 0.4; e.state = 'recover'; e.t = p2 ? 0.9 : 0.6; }
        break;
      case 'blinkOut':
        e.t -= dt; e.alpha = clamp(e.t / 0.35, 0.05, 1);
        if (e.t <= 0) {
          const s = freeSpotNear(P.x, P.y, 92, e.cr); if (s) { e.x = s.x; e.y = s.y; }
          e.state = 'blinkIn'; e.t = 0.62;
          addHazard({ x: e.x, y: e.y, r: 92, dur: 0.62, dmg: eDmg(e) * 0.9, owner: e, kb: 380 });
        }
        break;
      case 'blinkIn': e.t -= dt; e.alpha = clamp(1 - e.t / 0.62, 0.2, 1); if (e.t <= 0) { e.alpha = 1; e.strikeT = 0.2; e.state = 'recover'; e.t = 0.55; } break;
      case 'ashWind':
        e.t -= dt;
        if (e.t <= 0) {
          for (let i = 0; i < 5; i++) {
            const a = rand(0, Math.PI * 2), r = i === 0 ? 0 : rand(60, 170);
            addHazard({ x: P.x + Math.cos(a) * r, y: P.y + Math.sin(a) * r, r: 60, dur: 0.9 + i * 0.13, dmg: eDmg(e) * 0.79, kb: 300, ash: true });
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
            const opts = ['shard']; if (d > 150) opts.push('blink'); if (p2) opts.push('ash', 'ash');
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

function wander(e, dt) {
  if (e.home) {   // voltando para casa depois de perder o herói de vista
    const dx = e.sx - e.x, dy = e.sy - e.y, l = Math.hypot(dx, dy);
    e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.25 * dt);
    if (l < 14 || dist(P.x, P.y, e.x, e.y) > 620) { e.x = e.sx; e.y = e.sy; e.home = false; e.hp = e.maxHp; }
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
  if (Math.abs(e.kbx) + Math.abs(e.kby) > 1) { moveBody(e, e.kbx * dt, e.kby * dt); const k = Math.exp(-9 * dt); e.kbx *= k; e.kby *= k; }
  const dx = P.x - e.x, dy = P.y - e.y, d = Math.hypot(dx, dy) || 1;
  e.losT -= dt;
  if (e.losT <= 0) { e.losT = 0.15 + Math.random() * 0.1; e.los = d < 540 && hasLOS(e.x, e.y, P.x, P.y); }
  if (P.dead) { if (e.aggro) { e.aggro = false; e.state = 'idle'; e.alpha = 1; } return; }
  if (!e.aggro) {
    if (d < def.aggro && (e.los || d < 110)) {
      wakeEnemy(e);
      for (const o of G.enemies) if (!o.dead && !o.aggro && !o.def.boss && dist(e.x, e.y, o.x, o.y) < 190) wakeEnemy(o);
    } else { wander(e, dt); return; }
  }
  if (!def.boss && !e.summoned && dist(e.x, e.y, e.sx, e.sy) > 760) { e.aggro = false; e.state = 'idle'; e.home = true; e.alpha = 1; return; }
  if (def.boss && d > 900) { e.aggro = false; e.state = 'idle'; e.home = true; e.alpha = 1; if (G.bossRef === e) G.bossRef = null; return; }
  AI[def.ai](e, dt, d, dx / d, dy / d);
}

/* ---------- projéteis, perigos no chão e itens caídos ---------- */
const SHOT_COLOR = { fire: '#ff9a3c', bolt: '#b48cff', arrow: '#f6ead0', pierce: PAL.mint, shard: '#b8c6f0' };
function updateShots(dt) {
  for (let i = G.shots.length - 1; i >= 0; i--) {
    const s = G.shots[i];
    s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
    let dead = s.life <= 0;
    const col = SHOT_COLOR[s.kind];
    if (!dead && shotBlocked(s.x, s.y)) { dead = true; burst(s.x, s.y, 4, col, 90, 16); }
    if (!dead && s.enemy) {
      if (dist(s.x, s.y, P.x, P.y) < s.r + P.r - 1 && hurtPlayer(s.dmg, s.x - s.vx * 0.02, s.y - s.vy * 0.02, 170)) dead = true;
    } else if (!dead) {
      if (s.kind !== 'arrow' && Math.random() < 0.8) part({ k: 'spark', x: s.x, y: s.y, z: 16, vx: rand(-20, 20), vy: rand(-20, 20), vz: rand(-10, 30), g: 0, life: 0.3, max: 0.3, size: rand(3, 5), color: col });
      for (const b of G.barrels) if (!b.broken && dist(s.x, s.y, b.x, b.y) < s.r + 15) { breakBarrel(b); if (!s.pierce) dead = true; }
      for (const e of G.enemies) {
        if (dead) break;
        if (e.dead || dist(s.x, s.y, e.x, e.y) > s.r + e.r) continue;
        if (s.pierce) { if (s.hit.has(e.id)) continue; s.hit.add(e.id); }
        const magic = s.kind === 'fire' || s.kind === 'bolt';
        damageEnemy(e, s.dmg, s.x - s.vx * 0.02, s.y - s.vy * 0.02, { spell: magic, color: col, kb: s.pierce ? 300 : s.heavy ? 280 : 200 });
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
      ringFx(h.x, h.y, h.r, h.ash ? '#ff7a3c' : PAL.potion);
      burst(h.x, h.y, 10, h.ash ? '#ff9a3c' : '#8f9bb3', 230, 8);
      G.shake = Math.max(G.shake, 7); Sfx.play('slam');
      if (dist(P.x, P.y, h.x, h.y) < h.r + 4) hurtPlayer(h.dmg, h.x, h.y, h.kb || 300);
      G.hazards.splice(i, 1);
    }
  }
}
function updatePickups(dt) {
  if (G.bagWarn > 0) G.bagWarn -= dt;
  for (let i = G.pickups.length - 1; i >= 0; i--) {
    const p = G.pickups[i];
    p.t += dt;
    const k = Math.exp(-5 * dt); p.vx *= k; p.vy *= k;
    const d = dist(p.x, p.y, P.x, P.y);
    const full = (p.kind === 'item' && P.bag.length >= BAG_SIZE) || (p.kind === 'potion' && P.potions >= POTION_MAX);
    if (p.t > 0.35 && d < 90 && !P.dead && !full) { const a = Math.atan2(P.y - p.y, P.x - p.x), f = 900 * dt; p.vx += Math.cos(a) * f; p.vy += Math.sin(a) * f; }
    const o = { x: p.x, y: p.y, cr: 5 };
    moveBody(o, p.vx * dt, p.vy * dt); p.x = o.x; p.y = o.y;
    if (p.t > 0.3 && d < 22 && !P.dead) {
      if (p.kind === 'gold') { P.gold += p.amount; floatText(P.x, P.y, '+' + p.amount, 'gold', 40); Sfx.play('coin'); }
      else if (p.kind === 'potion') {
        if (full) continue;
        P.potions++; UI.toast('Poção de vida.'); Sfx.play('pick');
      } else {
        if (full) { if (G.bagWarn <= 0) { UI.toast('Bolsa cheia. Venda algo a Bento.'); G.bagWarn = 3; } continue; }
        P.bag.push(p.item); UI.toast(p.item.name + ' (' + RARITY[p.item.rar].name + ')', 'rar' + p.item.rar); Sfx.play('pick');
        sparkle(P.x, P.y, 6, RARITY[p.item.rar].color);
      }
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
  return 'Abrir a porta da cripta';
}
function interact() {
  const it = G.near; if (!it) return;
  if (it.kind === 'npc') talkTo(it.id);
  else if (it.kind === 'chest') openChest(it);
  else if (it.kind === 'way') useWaystone(it);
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
  return q.at || null;
}
// Passos que o jogador já resolveu por conta própria (chefe morto, porta aberta) são pulados
const stepDone = q => (q.t === 'boss' && G.flags[q.unique]) || (q.t === 'door' && G.flags.door);
function setStep(i, quiet) {
  i = clamp(i, 0, QUESTS.length - 1);
  while (i < QUESTS.length - 1 && stepDone(QUESTS[i])) i++;
  G.quest.step = i; G.quest.n = 0;
  placeNpcs(!quiet);
  if (quiet) return;
  const q = QUESTS[i];
  UI.toast('Missão: ' + questText(), 'gold');
  if (q.lvl && P.lvl < q.lvl) UI.toast('Nível recomendado: ' + q.lvl + '. Você está no ' + P.lvl + '.', 'warn');
  Sfx.play('quest');
  saveGame();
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
  if (q.t === 'talk' && q.npc === id) UI.dialog(n.name, q.say, () => { giveReward(q.reward); setStep(G.quest.step + 1); });
  else UI.dialog(n.name, npcIdle(id));
}
function openChest(it) {
  it.open = true; it.openT = G.time; G.chests[it.id] = 1;
  const gold = randi(18, 30) * it.tier;
  for (let i = 0; i < 4; i++) spawnPickup('gold', it.x, it.y + 16, { amount: Math.round(gold / 4) });
  spawnPickup('item', it.x, it.y + 16, { item: makeItem(it.tier, it.minRar) });
  if (Math.random() < 0.6) spawnPickup('potion', it.x, it.y + 16);
  sparkle(it.x, it.y, 14, PAL.gold, 20);
  Sfx.play('chest');
  saveGame();
}
function waystoneSpot(it) {
  for (const [ox, oy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) if (!solidTile(it.tx + ox, it.ty + oy)) return { x: (it.tx + ox + 0.5) * TILE, y: (it.ty + oy + 0.5) * TILE };
  return { x: it.x, y: it.y + TILE };
}
function useWaystone(it) {
  const first = !it.lit;
  it.lit = true; G.ways[it.id] = 1;
  G.respawn = waystoneSpot(it);
  G.ps = pStats(); P.hp = G.ps.maxHp; P.mp = G.ps.maxMp;
  ringFx(it.x, it.y, 80, PAL.mint); sparkle(it.x, it.y, 18, PAL.mint, 20);
  UI.toast(first ? 'Marco desperto: ' + it.name + '. Progresso salvo.' : 'Você descansa. Progresso salvo.', 'gold');
  Sfx.play('way');
  saveGame();
}
function tryDoor(it) {
  if (!G.flags.key) { UI.toast('Trancada. A chave pende do cinto de Grumak, nas ruínas.'); Sfx.play('deny'); return; }
  G.flags.door = true; it.open = true; openDoorTiles();
  UI.toast('A Chave do Carcereiro gira na fechadura.', 'gold');
  puff(it.x, it.y, 12, '#8a6a52'); G.shake = 6; Sfx.play('chest');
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
    p: { cls: P.cls, x: P.x, y: P.y, lvl: P.lvl, xp: P.xp, pts: P.pts, attr: P.attr, hp: P.hp, mp: P.mp, gold: P.gold, potions: P.potions, equip: P.equip, bag: P.bag, forgeDmg: P.forgeDmg, forgeDef: P.forgeDef },
    flags: G.flags, quest: G.quest, chests: G.chests, ways: G.ways, respawn: G.respawn, stats: G.stats, tomeIdx: G.tomeIdx
  };
}
function saveGame() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(serialize())); } catch (e) { /* sem armazenamento: o jogo segue sem salvar */ } }
function loadSave() { try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s && s.v === 2 && s.p) return s; } catch (e) { } return null; }
function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch (e) { } }
function resetState() {
  G.flags = { key: false, door: false, ogro: false, boss: false };
  G.quest = { step: 0, n: 0 }; G.chests = {}; G.ways = {};
  G.respawn = { x: 14.5 * TILE, y: 33.5 * TILE };
  G.stats = { kills: 0, deaths: 0, time: 0 };
  G.tomeIdx = 0; G.hitstop = 0; G.shake = 0; G.slow = 0; G.deathT = 0; G.victoryT = 0; G.near = null;
}
// Jogo salvo na versão de 6 etapas entra na trilha nova pelo trecho equivalente
function migrateQuest(s) {
  const q = s.quest || {}, f = s.flags || {};
  if (q.step != null) return { step: clamp(q.step | 0, 0, QUESTS.length - 1), n: q.n | 0 };
  const id = f.boss ? 'volta' : f.door ? 'aldric' : (f.key || f.ogro) ? 'porta' : q.stage >= 3 ? 'celia' : q.stage >= 1 ? 'tome' : 'inicio';
  return { step: stepIndex(id), n: 0 };
}
// exact = true mantém a posição salva (recarga da página); senão o herói acorda no último marco
function applySave(s, exact) {
  resetState();
  Object.assign(G.flags, s.flags);
  const q0 = migrateQuest(s);
  setStep(q0.step, true); if (G.quest.step === q0.step) G.quest.n = q0.n;
  G.chests = s.chests || {}; G.ways = s.ways || {}; G.respawn = s.respawn || G.respawn;
  Object.assign(G.stats, s.stats); G.tomeIdx = s.tomeIdx || 0;
  buildWorld();
  const p = s.p;
  newPlayer(p.cls);
  Object.assign(P, { lvl: p.lvl, xp: p.xp, pts: p.pts, attr: Object.assign({ forca: 0, vigor: 0, arcano: 0, agil: 0 }, p.attr), gold: p.gold, potions: p.potions, equip: p.equip, bag: p.bag || [], forgeDmg: p.forgeDmg || 0, forgeDef: p.forgeDef || 0 });
  for (const k in P.equip) setItemStats(P.equip[k]);   // itens de versões antigas entram nas faixas atuais de raridade
  P.bag.forEach(setItemStats);
  G.ps = pStats();
  if (exact && !circleSolid(p.x, p.y, P.cr)) { P.x = p.x; P.y = p.y; P.hp = clamp(p.hp, 1, G.ps.maxHp); P.mp = clamp(p.mp, 0, G.ps.maxMp); }
  else { P.x = G.respawn.x; P.y = G.respawn.y; P.hp = G.ps.maxHp; P.mp = G.ps.maxMp; }
  G.zone = zoneAt(P.x, P.y); G.dark = ZONES[G.zone].dark;
}
function startNew(cls) { clearSave(); resetState(); buildWorld(); newPlayer(cls); G.zone = 'vila'; G.dark = 0; }

/* ---------- laço de atualização ---------- */
function update(dt) {
  G.time += dt;
  if (G.state === 'title') { updateFx(dt); return; }
  if (G.state !== 'play') return;
  G.stats.time += dt;
  if (G.shake > 0) G.shake = Math.max(0, G.shake - 40 * dt);
  if (G.hitstop > 0) { G.hitstop -= dt; return; }
  if (G.slow > 0) { G.slow -= dt; dt *= 0.3; }
  G.ps = pStats();
  updatePlayer(dt);
  G.flowT -= dt;
  if (G.flowT <= 0) { G.flowT = 0.2; computeFlow(P.x, P.y); }
  const act = [];
  for (const e of G.enemies) {
    if (e.dead) {
      if (!e.def.unique && !e.summoned) { e.respawnT -= dt; if (e.respawnT <= 0 && dist(P.x, P.y, e.sx, e.sy) > 680) { e.dead = false; e.x = e.sx; e.y = e.sy; e.hp = e.maxHp; e.state = 'idle'; e.aggro = false; e.alpha = 1; } }
      continue;
    }
    if (Math.abs(e.x - P.x) < 1000 && Math.abs(e.y - P.y) < 760) { updateEnemy(e, dt); act.push(e); }
  }
  for (let i = 0; i < act.length; i++) for (let j = i + 1; j < act.length; j++) {   // inimigos não se empilham
    const a = act[i], b = act[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, min = a.cr + b.cr + 4;
    if (d < min) { const p = (min - d) / 2, ux = dx / d, uy = dy / d; moveBody(a, -ux * p, -uy * p); moveBody(b, ux * p, uy * p); }
  }
  const br = G.bossRef;   // chefe deixado para trás desiste e volta para o seu canto
  if (br && (br.dead || dist(P.x, P.y, br.x, br.y) > 900)) {
    if (!br.dead) { br.aggro = false; br.state = 'idle'; br.home = true; br.alpha = 1; }
    G.bossRef = null;
  }
  if (G.enemies.length > 60) G.enemies = G.enemies.filter(e => !(e.summoned && e.dead));
  updateShots(dt); updateHazards(dt); updatePickups(dt); updateFx(dt);
  findNear();
  const z = zoneAt(P.x, P.y);
  if (z !== G.zone) { G.zone = z; UI.zoneBanner(ZONES[z].name); }
  G.dark = lerp(G.dark, ZONES[G.zone].dark, 1 - Math.exp(-2.5 * dt));
  if (P.dead && G.deathT > 0) { G.deathT -= dt; if (G.deathT <= 0) UI.showDeath(G.deathLost); }
  if (G.victoryT > 0) { G.victoryT -= dt; if (G.victoryT <= 0 && !P.dead) { saveGame(); UI.showVictory(); } }
}
