'use strict';
/* ============================================================
   Fendas: portais que se abrem pelo mundo e levam a masmorras.
   Cada fenda tem um grau de perigo, de E a S (RIFT.ranks em data.js).
   Quem entra atravessa as salas e derruba o guardião para selar a
   fenda. Fenda que ninguém sela a tempo rompe, e os monstros dela
   ficam soltos perto do portal. Fenda instável é um grau acima do
   que o herói costuma ver e só deixa sair com o guardião morto.
   Em dupla quem decide tudo é o aparelho do anfitrião; o convidado
   recebe as fendas abertas no retrato do mundo.
   G.rifts: fendas abertas { id, spot, rank, red, t, sealed }
   G.run:   masmorra montada { id, rank, theme, red, cleared, boss }
   ============================================================ */

G.rifts = []; G.run = null; G.riftT = RIFT.first; G.rid = 0; G.myRift = null;

const inRift = o => o.x >= OLD_W * TILE;
const riftRank = r => RIFT.ranks[r.rank];
const riftName = (r, low) => (low ? 'fenda ' : 'Fenda ') + (r.red ? 'instável ' : '') + 'de grau ' + riftRank(r).id;
const dunPt = (D, p) => ({ x: (D.ox + p[0] + 0.5) * TILE, y: (D.oy + p[1] + 0.5) * TILE });
const riftSpot = r => { const [tx, ty] = RIFT_SPOTS[r.spot]; return { x: (tx + 0.5) * TILE, y: (ty + 0.5) * TILE }; };
const riftZone = r => { const s = riftSpot(r); return ZONES[zoneAt(s.x, s.y)].name; };
const riftClock = t => { t = Math.max(0, Math.ceil(t)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
// Título do lugar quando o herói está dentro de uma fenda
function riftTitle() {
  const r = G.run || G.myRift;
  return r ? 'Fenda de grau ' + RIFT.ranks[r.rank].id + ' · ' + RIFT.themes[RIFT.ranks[r.rank].theme] : ZONES.fenda.name;
}
function resetRifts() { G.rifts = []; G.run = null; G.riftT = RIFT.first; G.myRift = null; }

// Maior grau que o herói mais forte da sala já enfrenta (-1: ainda nenhum)
function riftTopRank() {
  const lvl = M.on ? Math.max(P.lvl, M.lvl) : P.lvl;
  let top = -1;
  RIFT.ranks.forEach((r, i) => { if (lvl >= r.need) top = i; });
  return top;
}

/* ---------- portais no mundo ---------- */
// Refaz os pontos de interação das fendas: os portais no mundo e, com a masmorra montada, as saídas lá dentro
function syncRiftInter() {
  G.inter = G.inter.filter(it => it.kind !== 'rift' && it.kind !== 'riftout');
  for (const r of G.rifts) if (!r.sealed) G.inter.push(Object.assign({ kind: 'rift', id: 'r' + r.id, rift: r, color: r.red ? '#ff4a5e' : riftRank(r).color }, riftSpot(r)));
  const run = G.run;
  if (!run) return;
  const D = DUNGEONS[run.theme];
  // a passagem de volta fica onde o herói chegou (na fenda instável ela só abre com o guardião morto); outra se abre no salão dele
  if (!run.red || run.cleared) G.inter.push(Object.assign({ kind: 'riftout', id: 'ro1', color: '#bfe9f5' }, dunPt(D, D.back)));
  if (run.cleared) G.inter.push(Object.assign({ kind: 'riftout', id: 'ro2', color: '#ffe08a' }, dunPt(D, D.out)));
}
// Abre uma fenda. Sem opções, o grau e o lugar saem no sorteio; a missão de fenda pede grau e vizinhança.
function openRift(opt) {
  opt = opt || {};
  const top = riftTopRank();
  if (top < 0 && opt.rank == null) return null;
  const used = new Set(G.rifts.map(r => r.spot)), ref = opt.near || [P.x / TILE, P.y / TILE];
  const cand = RIFT_SPOTS.map((p, i) => ({ i, d: Math.hypot(p[0] - ref[0], p[1] - ref[1]) }))
    .filter(c => !used.has(c.i) && (opt.near || c.d > 6)).sort((a, b) => a.d - b.d).slice(0, opt.near ? 1 : 4);
  if (!cand.length) return null;
  let rank = opt.rank, red = false;
  if (rank == null) {
    const roll = Math.random();
    red = top < RIFT.ranks.length - 1 && Math.random() < RIFT.unstable;
    rank = red ? top + 1 : roll < 0.55 ? top : roll < 0.85 ? Math.max(0, top - 1) : Math.max(0, top - 2);
  }
  const r = { id: ++G.rid, spot: pick(cand).i, rank, red, t: RIFT.life, sealed: false };
  G.rifts.push(r); syncRiftInter();
  const s = riftSpot(r);
  sayAll(riftName(r) + ' se abriu: ' + riftZone(r) + '.' + (red ? ' Quem entra só sai com o guardião morto.' : ''), 'warn');
  if (!G.riftTip) { G.riftTip = true; sayAll('Entre na fenda, derrube o guardião e sele-a. Fenda que fica aberta acaba rompendo.'); }
  sfxAt(s.x, s.y, 'quest');
  return r;
}
// A fenda ficou aberta tempo demais: os monstros dela saem para o mundo
function ruptureRift(r) {
  const rk = riftRank(r), s = riftSpot(r), n = 3 + Math.floor(r.rank / 2);
  for (let i = 0; i < n; i++) {
    const p = freeSpotNear(s.x, s.y, 50 + i * 14, 14) || s;
    const e = spawnEnemy(pick(rk.pool), p.x, p.y, { lvl: rk.lvl });
    e.temp = true; e.spill = RIFT.spill;
    puff(p.x, p.y, 10, '#c47bff');
  }
  sayAll('A ' + riftName(r, true) + ' rompeu! Monstros à solta: ' + riftZone(r) + '.', 'warn');
  shakeAt(s.x, s.y, 9); sfxAt(s.x, s.y, 'roar'); ringFx(s.x, s.y, 120, '#c47bff');
}

/* ---------- a masmorra ---------- */
// Monta a masmorra da fenda (anfitrião ou jogo solo). Devolve false se outra fenda está em curso com alguém lá dentro.
function startRun(r) {
  if (G.run && G.run.id === r.id) return true;
  if (G.run && (inRift(P) || (M.on && inRift(M)))) return false;
  endRun();
  const rk = riftRank(r), D = DUNGEONS[rk.theme], n = r.rank >= 2 ? 3 : 2;
  G.run = { id: r.id, rank: r.rank, theme: rk.theme, red: r.red, cleared: false, emptyT: 0, boss: null };
  for (const p of D.packs) {
    let heavy = false;
    for (let k = 0; k < n; k++) {
      let type = pick(rk.pool);
      if (ENEMIES[type].ai === 'ogre') { if (heavy) type = rk.pool[0]; heavy = true; }   // um grandalhão por grupo, no máximo
      const c = dunPt(D, p), a = k * 2.1 + p[0], x = c.x + Math.cos(a) * 34, y = c.y + Math.sin(a) * 34, bad = circleSolid(x, y, 15);
      const e = spawnEnemy(type, bad ? c.x : x, bad ? c.y : y, { lvl: rk.lvl });
      e.temp = true; e.rift = r.id;
    }
  }
  const b = dunPt(D, D.boss), g = spawnEnemy(rk.guard, b.x, b.y, { lvl: rk.lvl + 1 });
  g.temp = true; g.rift = r.id; G.run.boss = g;
  syncRiftInter();
  return true;
}
function endRun() {
  if (!G.run) return;
  if (G.bossRef && G.bossRef.rift) G.bossRef = null;
  G.enemies = G.enemies.filter(e => !e.rift);
  G.hazards = G.hazards.filter(h => !inRift(h)); G.shots = G.shots.filter(s => !inRift(s)); G.pickups = G.pickups.filter(p => !inRift(p));
  G.run = null;
  syncRiftInter();
}
function riftJump(x, y) {
  P.x = x; P.y = y; P.kbx = P.kby = 0; P.inv = Math.max(P.inv, 1); P.dashT = 0; P.swing = null;
  for (const a of G.allies) { a.x = x; a.y = y; }
  snapCam(); sparkle(x, y, 22, '#c47bff'); ringFx(x, y, 70, '#c47bff'); Sfx.play('quest');
}
// O herói deste aparelho entra na fenda
function enterRift(r) {
  if (r.sealed) return;
  const rk = riftRank(r), D = DUNGEONS[rk.theme];
  if (Net.guest) {
    if (G.run && G.run.id !== r.id && inRift(M)) { UI.toast('Seu parceiro está dentro de outra fenda. Selem aquela primeiro.', 'warn'); return; }
    Net.ev('rin', r.id);
  } else if (!startRun(r)) { UI.toast('Seu parceiro está dentro de outra fenda. Selem aquela primeiro.', 'warn'); return; }
  G.myRift = r;
  const p = dunPt(D, D.entry);
  riftJump(p.x, p.y);
  if (P.lvl < rk.lvl) UI.toast('Esta fenda é de nível ' + rk.lvl + ' e você está no ' + P.lvl + '. Dá para voltar pela passagem' + (r.red ? ' só depois do guardião.' : ' atrás de você.'), 'warn');
  else if (r.red) UI.toast('A passagem se fechou atrás de você. Só o guardião abre a saída.', 'warn');
}
// O herói deste aparelho volta para onde a fenda se abriu
function leaveRift() {
  const r = G.myRift || (G.run && G.rifts.find(f => f.id === G.run.id));
  const p = r ? riftSpot(r) : G.respawn;
  G.myRift = null;
  riftJump(p.x, p.y + (r ? 34 : 0));
}
// Prêmio de quem selou: cada jogador recebe o seu. O primeiro selo de cada grau vale um ponto de atributo.
function riftPrize(rank, red) {
  const rk = RIFT.ranks[rank], k = red ? 1.5 : 1, gold = Math.round((30 + 25 * rank) * k), xp = Math.round((40 + 35 * rank) * k);
  P.gold += gold; P.seal.n++;
  if (rank > P.seal.best) { P.seal.best = rank; P.pts++; UI.toast('Novo grau de selador: ' + rk.id + '. Você ganhou 1 ponto de atributo.', 'gold'); }
  UI.toast('Fenda selada: +' + xp + ' XP · ' + gold + ' de ouro', 'gold'); Sfx.play('coin');
  gainXp(xp);
}
// O que o guardião larga: quanto maior o grau, melhor (a fenda instável puxa um pouco mais)
function riftLoot(run) {
  const k = run.rank, luck = Math.random() - (run.red ? 0.2 : 0);
  const rar = k >= 5 ? (luck < 0.5 ? 3 : 2) : k === 4 ? (luck < 0.25 ? 3 : 2) : k === 3 ? 2 : k === 2 ? (luck < 0.35 ? 2 : 1) : 1;
  return makeItem(clamp(1 + Math.floor(k / 2), 1, 3), rar, null, rar);
}
// O guardião caiu: a fenda está selada (chamado no aparelho do anfitrião, ou no jogo solo)
function sealRift() {
  const run = G.run;
  if (!run || run.cleared) return;
  run.cleared = true; G.bossRef = null;
  const r = G.rifts.find(f => f.id === run.id);
  if (r) r.sealed = true;
  for (const s of G.enemies) if (s.rift && !s.dead) { s.dead = true; puff(s.x, s.y, 8, '#c47bff'); }   // o que restava lá dentro some com a fenda
  G.hazards = G.hazards.filter(h => !inRift(h)); G.shots = G.shots.filter(s => !s.enemy);
  G.slow = 1.4; G.shake = 12;
  sayAll('Fenda ' + (run.red ? 'instável ' : '') + 'de grau ' + RIFT.ranks[run.rank].id + ' selada! A saída se abriu no salão do guardião.', 'gold');
  if (inRift(P)) riftPrize(run.rank, run.red);   // o prêmio é de quem estava lá dentro
  Net.ev('rs', run.rank, run.red ? 1 : 0);
  const q = curStep();
  if (q.t === 'rift' && run.rank >= (q.rank || 0)) { questReward(); setStep(G.quest.step + 1); }
  syncRiftInter();
  saveGame();
}

/* ---------- a cada quadro (anfitrião ou jogo solo) ---------- */
function updateRifts(dt) {
  const run = G.run, inside = inRift(P) || (M.on && inRift(M));
  let changed = false;
  for (let i = G.rifts.length - 1; i >= 0; i--) {
    const r = G.rifts[i], active = !!run && run.id === r.id;
    if (r.sealed) { if (!(active && inside)) { G.rifts.splice(i, 1); if (active) endRun(); changed = true; } continue; }   // selada: some quando o último herói sai
    if (active && inside) continue;                                                                                    // com alguém lá dentro o tempo não corre
    r.t -= dt;
    if (r.t <= 0) { ruptureRift(r); G.rifts.splice(i, 1); if (active) endRun(); changed = true; }
  }
  if (G.run && !G.run.cleared) {   // masmorra abandonada se desfaz: quem voltar encontra tudo de pé outra vez
    if (inside) G.run.emptyT = 0;
    else if ((G.run.emptyT += dt) > 2) { endRun(); changed = true; }
  }
  if (G.rifts.filter(r => !r.sealed).length < RIFT.max && riftTopRank() >= 0) {
    G.riftT -= dt;
    if (G.riftT <= 0) { G.riftT = rand(RIFT.gap[0], RIFT.gap[1]); openRift(); }
  }
  const q = curStep();   // missão de selar fenda: sempre há uma à altura por perto
  if (q.t === 'rift' && !G.rifts.some(r => r.q && !r.sealed)) { const r = openRift({ rank: q.rank || 0, near: q.at }); if (r) r.q = true; }
  for (const e of G.enemies) {   // monstros de um rompimento não ficam soltos para sempre
    if (!(e.spill > 0) || e.dead) continue;
    e.spill -= dt;
    if (e.spill <= 0) { if (e.aggro) e.spill = 5; else { e.dead = true; puff(e.x, e.y, 8, '#c47bff'); } }
  }
  if (changed) syncRiftInter();
}

/* ---------- jogo em dupla: as fendas viajam no retrato do mundo ---------- */
function riftsPack() {
  const a = [];
  for (const r of G.rifts) a.push(r.id, r.spot, r.rank, (r.red ? 1 : 0) | (r.sealed ? 2 : 0) | (G.run && G.run.id === r.id ? 4 : 0) | (G.run && G.run.id === r.id && G.run.cleared ? 8 : 0), Math.max(0, Math.ceil(r.t)));
  return a;
}
function riftsApply(a) {
  if (!Array.isArray(a)) return;
  const list = []; let run = null, key = '';
  for (let i = 0; i + 4 < a.length && list.length < 8; i += 5) {
    const id = nint(a[i], 1, 1e9, 0), spot = nint(a[i + 1], 0, RIFT_SPOTS.length - 1, -1), rank = nint(a[i + 2], 0, RIFT.ranks.length - 1, -1), f = nint(a[i + 3], 0, 15, 0);
    if (!id || spot < 0 || rank < 0) continue;
    const r = { id, spot, rank, red: !!(f & 1), sealed: !!(f & 2), t: nint(a[i + 4], 0, 99999, 0) };
    list.push(r); key += id + ':' + f + ',';
    if (f & 4) run = { id, rank, theme: RIFT.ranks[rank].theme, red: r.red, cleared: !!(f & 8) };
  }
  G.rifts = list; G.run = run;
  if (G.myRift) G.myRift = list.find(r => r.id === G.myRift.id) || G.myRift;
  if (key !== G.riftKey) { G.riftKey = key; syncRiftInter(); }
  else for (const it of G.inter) if (it.kind === 'rift') it.rift = list.find(r => 'r' + r.id === it.id) || it.rift;   // o relógio de cada portal
}
