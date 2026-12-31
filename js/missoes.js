'use strict';
/* ============================================================
   Missões de coleta e de defesa (terceiro capítulo).
   collect: objetos espalhados (q.spots) que o herói recolhe com F;
            o primeiro e o terceiro disparam uma emboscada (q.ambush).
   defend:  levas de inimigos (q.waves) contra quem segura um ponto (q.at).
            Se todos se afastam ou caem, a leva em curso se desfaz e
            recomeça quando alguém volta; as levas vencidas ficam contadas.
   Em dupla quem decide é o aparelho do anfitrião: o convidado pede a
   coleta e recebe, no retrato do mundo, o que já foi recolhido.
   G.quest.got: máscara dos objetos recolhidos · G.wave: leva em curso { i, t, mobs }
   ============================================================ */

G.wave = null;

const QOBJ = {
  crate: { name: 'Caixa de óleo', verb: 'Recolher a caixa de óleo', color: '#ffb943' },
  vein: { name: 'Brasa-viva', verb: 'Arrancar a brasa-viva', color: '#ff9a3c' }
};

// Refaz os pontos de interação dos objetos de missão que ainda estão no chão
function syncQuestInter() {
  G.inter = G.inter.filter(it => it.kind !== 'qobj');
  const q = curStep();
  if (q.t !== 'collect') return;
  q.spots.forEach((s, i) => { if (!(G.quest.got >> i & 1)) G.inter.push({ kind: 'qobj', id: 'q' + i, i, obj: q.obj, x: (s[0] + 0.5) * TILE, y: (s[1] + 0.5) * TILE }); });
}
// Chamado sempre que a trilha muda de passo
function questSetup() {
  G.quest.got = 0;
  endWave();
  syncQuestInter();
}

/* ---------- coleta ---------- */
function collectObj(it) {
  if (Net.guest) { Net.ev('col', G.quest.step, it.i); return; }
  takeObj(G.quest.step, it.i, true);
}
// mine: quem recolheu foi o herói deste aparelho (o anfitrião); senão, o parceiro
function takeObj(step, i, mine) {
  const q = curStep();
  if (step !== G.quest.step || q.t !== 'collect' || !q.spots[i] || (G.quest.got >> i & 1)) return;
  const x = (q.spots[i][0] + 0.5) * TILE, y = (q.spots[i][1] + 0.5) * TILE;
  G.quest.got |= 1 << i; G.quest.n++; G.qk[mine ? 0 : 1]++;
  sparkle(x, y, 14, QOBJ[q.obj].color, 20); sfxAt(x, y, 'chest');
  if (G.quest.n >= q.n) { sayAll('Missão cumprida: ' + q.name + '.', 'gold'); Net.tally(q.name, G.qk, q.lvl); setStep(G.quest.step + 1); return; }
  sayAll(q.take + ' (' + G.quest.n + '/' + q.n + ').');
  if (q.ambush && G.quest.n % 2 === 1) ambush(x, y, q.ambush[0], q.ambush[1], q.ambush[2], q.trap);
  syncQuestInter();
  saveGame();
}
// Inimigos que saltam em volta de um ponto, já de olho no herói
function ambush(x, y, type, n, lvl, msg) {
  for (let k = 0; k < n; k++) {
    const p = freeSpotNear(x, y, 74 + k * 18, 15) || { x, y };
    const e = spawnEnemy(type, p.x, p.y, { lvl });
    e.temp = true; e.spill = 90;
    wakeEnemy(e);
    puff(p.x, p.y, 12, '#e6d49a', 20);
  }
  sayAll(msg, 'warn'); shakeAt(x, y, 7); sfxAt(x, y, 'roar');
}

/* ---------- defesa ---------- */
function endWave() {
  const w = G.wave;
  if (!w) return;
  if (w.mobs) for (const e of w.mobs) if (!e.dead) { e.dead = true; e.gone = 9; puff(e.x, e.y, 8, '#8f9bb7'); }
  G.wave = null;
}
// Onde nasce cada inimigo da leva: em volta do ponto, com caminho livre até ele
function waveSpot(cx, cy, a) {
  for (const r of [300, 250, 200, 340, 150]) for (const da of [0, 0.5, -0.5, 1, -1]) {
    const x = cx + Math.cos(a + da) * r, y = cy + Math.sin(a + da) * r;
    if (!circleSolid(x, y, 18) && hasLOS(cx, cy, x, y)) return { x, y };
  }
  return freeSpotNear(cx, cy, 160, 16) || { x: cx, y: cy };
}
function updateDefend(dt) {
  const q = curStep();
  if (q.t !== 'defend') { if (G.wave) endWave(); return; }
  const cx = (q.at[0] + 0.5) * TILE, cy = (q.at[1] + 0.5) * TILE;
  const near = r => (!P.dead && dist(P.x, P.y, cx, cy) < r) || (M.on && !M.dead && dist(M.x, M.y, cx, cy) < r);
  let w = G.wave;
  if (!w) {   // a defesa começa quando alguém chega ao ponto
    if (!near(280)) return;
    G.wave = { i: G.quest.n, t: 3.5, mobs: null };
    sayAll(q.start, 'warn');
    return;
  }
  if (!near(680)) {   // todos longe ou caídos: a leva se desfaz
    const had = !!w.mobs;
    endWave();
    if (had) sayAll('A defesa caiu. A leva recomeça quando alguém voltar ao posto.', 'warn');
    return;
  }
  if (!w.mobs) {
    w.t -= dt;
    if (w.t > 0) return;
    w.mobs = [];
    const base = rand(0, Math.PI * 2);
    let k = 0;
    for (const [type, n, lvl] of q.waves[w.i]) for (let j = 0; j < n; j++, k++) {
      const p = waveSpot(cx, cy, base + k * 2.4), e = spawnEnemy(type, p.x, p.y, { lvl });
      e.temp = true; e.sx = cx; e.sy = cy;
      wakeEnemy(e);
      puff(p.x, p.y, 12, '#8f9bb7', 20);
      w.mobs.push(e);
    }
    sayAll('Leva ' + (w.i + 1) + ' de ' + q.waves.length + '!', 'warn');
    sfxAt(cx, cy, 'roar');
    return;
  }
  if (!w.mobs.every(e => e.dead)) return;
  G.quest.n = w.i + 1;
  if (G.quest.n >= q.waves.length) {
    G.wave = null;
    sayAll('Missão cumprida: ' + q.name + '.', 'gold');
    if (q.reward) questReward();
    setStep(G.quest.step + 1);
  } else {
    G.wave = { i: G.quest.n, t: 6, mobs: null };
    sayAll('Leva vencida. A próxima vem em instantes.', 'gold');
    saveGame();
  }
}
