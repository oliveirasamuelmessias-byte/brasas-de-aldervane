'use strict';
/* ============================================================
   Brasas de Aldervane — dados e utilidades
   Tudo que é "número de design" mora aqui: classes, inimigos,
   itens, textos e constantes. Mexa à vontade para rebalancear.
   Distâncias em "px de jogo": 40 px = 1 ladrilho = 1 unidade 3D.
   ============================================================ */

const TILE = 40;
const MAP_W = 150, MAP_H = 100;
// Tamanho do mapa até a versão 0.7. Ao sul de OLD_H ficam a costa e o ermo; a leste de OLD_W, a rocha onde as fendas abrem as suas masmorras.
const OLD_W = 104, OLD_H = 68;

// Tipos de chão
const G_GRASS = 0, G_FOREST = 1, G_DIRT = 2, G_WATER = 3, G_BRIDGE = 4, G_STONE = 5, G_CRYPT = 6, G_MUD = 7, G_SNOW = 8, G_SAND = 9, G_ASH = 10, G_LAVA = 11, G_ICE = 12;
// Tipos de bloqueio (o que fica em cima do chão)
const B_NONE = 0, B_TREE = 1, B_ROCK = 2, B_WALL = 3, B_HOUSE = 4, B_OBJ = 5, B_DOOR = 6, B_PILLAR = 7;

// Paleta do kit de modelos (os nomes dos materiais nos .glb são estes códigos)
const PAL = {
  face: '#141128', navy: '#35405b', teal: '#14768f', mint: '#45ffdc', gold: '#ffb943',
  steel: '#bbdeef', maroon: '#532939', wood: '#a45030', woodLight: '#cf753b',
  red: '#bd2042', potion: '#e62e60', purple: '#773cc4', green: '#158562', cream: '#f6ead0'
};

/* ---------- utilidades ---------- */
function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function hash2(x, y) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(rand(a, b + 1));
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
function angDiff(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/* ---------- classes do herói ----------
   model: nome do .glb · attack: tipo do ataque básico
   s1/s2: técnicas liberadas nos níveis 2 e 4 (ver SKILLS) */
const CLASSES = {
  cavaleiro: {
    name: 'Cavaleiro', model: 'Cavaleiro', attack: 'melee', s1: 'spin', s2: 'charge',
    hp: 120, mp: 30, dmg: 10, def: 2, crit: 5, spd: 185, mpRegen: 2.5, meta: [5, 3, 2],
    passive: ['Couraça', 'Começa com mais defesa que as outras classes.'],
    desc: 'Espada e escudo. Aguenta pancada e resolve de perto.'
  },
  mago: {
    name: 'Mago', model: 'Mago', attack: 'bolt', s1: 'nova', s2: 'fire',
    hp: 80, mp: 70, dmg: 8.5, def: 0, crit: 5, spd: 185, mpRegen: 4.5, meta: [2, 5, 4],
    passive: ['Fonte Arcana', 'A mana volta mais depressa.'],
    desc: 'Cajado e grimório. Frágil, mas castiga de longe.'
  },
  arqueiro: {
    name: 'Arqueiro', model: 'Arqueiro', attack: 'arrow', s1: 'volley', s2: 'pierce',
    hp: 95, mp: 40, dmg: 8, def: 0, crit: 12, spd: 202, mpRegen: 3, meta: [3, 4, 5],
    passive: ['Olho Vivo', 'Mais chance de acerto crítico.'],
    desc: 'Arco longo. Ligeiro, certeiro e difícil de alcançar.'
  },
  // swing: [golpe comum, terceiro golpe] de cada medida do corte
  barbaro: {
    name: 'Bárbaro', model: 'Barbaro', attack: 'melee', s1: 'quake', s2: 'rage',
    hp: 135, mp: 30, dmg: 11, def: 1, crit: 6, spd: 180, mpRegen: 2.5, meta: [5, 4, 2],
    swing: { reach: [74, 90], arc: [2.3, 3.0], dur: [0.24, 0.3], cd: [0.42, 0.62], mult: [1.25, 2.0] },
    passive: ['Sangue Quente', 'Quanto menos vida, mais forte o golpe: até 40% a mais de dano.'],
    desc: 'Martelo e machado. Lento, brutal, e mais perigoso quando ferido.'
  },
  cleriga: {
    name: 'Clériga', model: 'Cleriga', attack: 'holy', s1: 'heal', s2: 'smite',
    hp: 100, mp: 60, dmg: 8, def: 1, crit: 5, spd: 185, mpRegen: 4, meta: [3, 3, 4],
    passive: ['Graça', 'Recupera vida aos poucos mesmo no meio da luta.'],
    desc: 'Cajado e livro sagrado. Cura a dupla e castiga com luz.'
  },
  ladino: {
    name: 'Ladino', model: 'Ladino', attack: 'melee', s1: 'vanish', s2: 'fan',
    hp: 90, mp: 40, dmg: 8.5, def: 0, crit: 18, spd: 212, mpRegen: 3, meta: [2, 5, 2],
    swing: { reach: [54, 62], arc: [1.7, 2.1], dur: [0.13, 0.17], cd: [0.2, 0.32], mult: [0.8, 1.5] },
    passive: ['Golpe Certeiro', 'Os acertos críticos do Ladino causam mais dano.'],
    desc: 'Duas adagas. Rápido, crítico, e some quando a coisa aperta.'
  },
  druida: {
    name: 'Druida', model: 'Druida', attack: 'thorn', s1: 'roots', s2: 'wolf',
    hp: 95, mp: 60, dmg: 8, def: 0, crit: 6, spd: 190, mpRegen: 4, meta: [3, 3, 5],
    passive: ['Pele de Casca', 'Recebe 12% menos dano.'],
    desc: 'Cajado vivo. Prende inimigos com raízes e chama um lobo aliado.'
  },
  necromante: {
    name: 'Necromante', model: 'Necromante', attack: 'shade', s1: 'drain', s2: 'curse',
    hp: 85, mp: 70, dmg: 8.5, def: 0, crit: 5, spd: 185, mpRegen: 4.5, meta: [2, 4, 5],
    passive: ['Pacto das Sombras', 'Ao abater um inimigo comum, ergue a sombra dele para lutar por 12 s. Uma por vez, a cada 30 s. Não ergue inimigos mais de dois níveis acima do seu. Ao abater um chefe, tem 1 chance em 10 de prender a sombra dele para sempre: ela luta ao seu lado por 20 s sempre que chamada (tecla T), a cada 75 s.'],
    desc: 'Cajado de caveira. Suga vida e ergue a sombra de quem abate.'
  }
};
const SKILLS = {
  spin: { name: 'Redemoinho', cost: 12, cd: 4, desc: 'Gira a lâmina e acerta todos em volta.' },
  charge: { name: 'Investida', cost: 14, cd: 5, desc: 'Avança com o escudo, atravessa e derruba quem estiver na frente.' },
  nova: { name: 'Nova Arcana', cost: 16, cd: 5, desc: 'Explosão em volta do mago que empurra os inimigos.' },
  fire: { name: 'Brasa', cost: 18, cd: 1.4, desc: 'Bola de fogo que explode ao acertar.' },
  volley: { name: 'Rajada', cost: 12, cd: 3.5, desc: 'Cinco flechas em leque.' },
  pierce: { name: 'Flecha Perfurante', cost: 16, cd: 4.5, desc: 'Flecha pesada que atravessa todos na linha.' },
  quake: { name: 'Terremoto', cost: 14, cd: 5, desc: 'Golpeia o chão: fere e arremessa todos em volta.' },
  rage: { name: 'Fúria', cost: 12, cd: 14, desc: 'Por 6 s bate 35% mais forte e corre mais.' },
  heal: { name: 'Luz Curativa', cost: 20, cd: 8, desc: 'Cura você e o parceiro que estiver por perto.' },
  smite: { name: 'Castigo', cost: 16, cd: 4.5, desc: 'Coluna de luz que explode onde você mira.' },
  vanish: { name: 'Sumiço', cost: 14, cd: 10, desc: 'Some por 3 s: os inimigos perdem você de vista e o próximo golpe é crítico.' },
  fan: { name: 'Leque de Adagas', cost: 14, cd: 5, desc: 'Oito adagas, uma para cada lado.' },
  roots: { name: 'Raízes', cost: 16, cd: 7, desc: 'Prende no lugar os inimigos onde você mira.' },
  wolf: { name: 'Lobo Aliado', cost: 22, cd: 22, desc: 'Chama um lobo que luta ao seu lado por 20 s.' },
  drain: { name: 'Toque Sombrio', cost: 14, cd: 4, desc: 'Projétil que devolve em vida metade do dano causado.' },
  curse: { name: 'Maldição', cost: 16, cd: 8, desc: 'Inimigos onde você mira sofrem 30% mais dano por 6 s.' }
};
// ataque básico à distância das classes novas: [golpe comum, terceiro golpe]
const SHOT_ATK = {
  holy: { spd: 520, r: [7, 9], mult: [1, 1.6], life: 0.8, aoe: [0, 40], cd: [0.42, 0.5], kb: 40 },
  thorn: { spd: 600, r: [6, 8], mult: [0.95, 1.6], life: 0.75, aoe: [0, 0], cd: [0.36, 0.46], kb: 30 },
  shade: { spd: 440, r: [7, 10], mult: [1.05, 1.8], life: 0.9, aoe: [0, 50], cd: [0.44, 0.54], kb: 40 }
};
// Pacto das Sombras (Necromante): a sombra tem parte da vida e do dano de quem caiu
const PACT = { hp: 0.4, dmg: 0.45, life: 12, cd: 30, gap: 2 };
// Sombra de chefe do Necromante: 1 chance em 10 de prender a sombra do chefe que ele abate. Fica guardada para sempre e é chamada pelo jogador.
// hp e dmg: fração da vida e do dano do chefe · life: segundos em campo · cd: recarga depois de chamada
const SOV = { chance: 0.1, hp: 0.3, dmg: 0.5, life: 20, cd: 75 };
// Fúria final dos chefes: abaixo de 'at' da vida, os ataques voltam 'haste' vezes mais rápido e o passo fica 'spd' vezes maior
const BOSS_FURY = { at: 0.25, haste: 1.5, spd: 1.15 };
const SKILL_UNLOCK = { s1: 2, s2: 4 };

/* ---------- inimigos ----------
   hp/dmg/spd: vida, dano e velocidade (px/s)
   r: raio de acerto · aggro: distância em que percebe o herói
   ai: comportamento (ver AI em game.js) · tier: região do saque
   lvl: nível em que os números da tabela valem. Cada ponto de nascimento
   (SPAWNS) diz o nível do bicho naquele lugar, e enemyStats() ajusta
   vida, dano e XP um degrau por nível de diferença. */
const ENEMIES = {
  gosma:     { name: 'Gosma do Brejo',     lvl: 1, hp: 26,  dmg: 8,  spd: 95,  r: 13, xp: 10,  gold: [1, 4],     aggro: 230, ai: 'hop',    tier: 1, light: true },
  lobo:      { name: 'Lobo Cinzento',      lvl: 2, hp: 34,  dmg: 11, spd: 150, r: 13, xp: 16,  gold: [2, 5],     aggro: 300, ai: 'lunge',  tier: 1, light: true },
  goblin:    { name: 'Goblin Saqueador',   lvl: 3, hp: 46,  dmg: 12, spd: 112, r: 12, xp: 20,  gold: [4, 9],     aggro: 270, ai: 'melee',  tier: 1, light: true, reach: 46, windup: 0.42 },
  arqueiro:  { name: 'Arqueiro Sombrio',   lvl: 4, hp: 38,  dmg: 13, spd: 92,  r: 12, xp: 24,  gold: [4, 10],    aggro: 340, ai: 'ranged', tier: 2, light: true },
  esqueleto: { name: 'Cavaleiro Caído',    lvl: 4, hp: 72,  dmg: 16, spd: 98,  r: 13, xp: 28,  gold: [5, 12],    aggro: 280, ai: 'melee',  tier: 2, reach: 52, windup: 0.5 },
  aparicao:  { name: 'Aparição',           lvl: 6, hp: 54,  dmg: 18, spd: 128, r: 13, xp: 34,  gold: [6, 14],    aggro: 320, ai: 'blink',  tier: 3, light: true, reach: 48, windup: 0.34 },
  ogro:      { name: 'Grumak, o Carcereiro', lvl: 5, hp: 560, dmg: 28, spd: 78, r: 27, xp: 160, gold: [60, 80],  aggro: 340, ai: 'ogre',   tier: 2, boss: true, unique: 'ogro' },
  morvath:   { name: 'Morvath, o Barão Sem Túmulo', lvl: 7, hp: 1250, dmg: 31, spd: 92, r: 24, xp: 400, gold: [150, 200], aggro: 400, ai: 'boss', tier: 3, boss: true, unique: 'boss', finale: 1 },
  // Segundo capítulo: Pântano das Brumas
  // burst: estoura ao morrer · shot/volley/fan/shotSpd: o que o atirador dispara (por padrão, uma flecha)
  lodo:      { name: 'Gosma do Lodo',      lvl: 6, hp: 70,  dmg: 17, spd: 100, r: 14, xp: 36,  gold: [6, 13],    aggro: 240, ai: 'hop',    tier: 3, light: true, burst: true },
  bruxa:     { name: 'Bruxa do Brejo',     lvl: 7, hp: 58,  dmg: 19, spd: 94,  r: 12, xp: 44,  gold: [8, 16],    aggro: 350, ai: 'ranged', tier: 3, light: true, shot: 'glob', volley: 3, fan: 0.3, shotSpd: 290 },
  maelodo:   { name: 'Mãe do Lodo',        lvl: 8, hp: 1450, dmg: 30, spd: 70, r: 34, xp: 480, gold: [130, 170], aggro: 380, ai: 'brood',  tier: 3, boss: true, unique: 'lodo', brood: 'lodo' },
  // Segundo capítulo: Serra do Vigia
  lobon:     { name: 'Lobo das Neves',     lvl: 8, hp: 80,  dmg: 21, spd: 165, r: 13, xp: 48,  gold: [8, 16],    aggro: 260, ai: 'lunge',  tier: 3, light: true },
  xama:      { name: 'Xamã da Serra',      lvl: 9, hp: 70,  dmg: 22, spd: 100, r: 12, xp: 54,  gold: [10, 18],   aggro: 350, ai: 'ranged', tier: 3, light: true, shot: 'shard', volley: 2, fan: 0.16, shotSpd: 400 },
  troll:     { name: 'Troll da Neve',      lvl: 9, hp: 280, dmg: 27, spd: 80,  r: 23, xp: 120, gold: [16, 28],   aggro: 320, ai: 'ogre',   tier: 3 },
  hrim:      { name: 'Hrimgar, o Rei da Serra', lvl: 10, hp: 2000, dmg: 34, spd: 86, r: 28, xp: 700, gold: [220, 280], aggro: 340, ai: 'king', tier: 3, boss: true, unique: 'rei', brood: 'lobon', finale: 2 },
  // Terceiro capítulo: Costa dos Naufrágios
  // tide: no lugar da chuva de cinzas, o chefe manda uma onda em linha · burst 'ash': estoura em brasa
  caranguejo: { name: 'Caranguejo-Ferro',  lvl: 10, hp: 150, dmg: 23, spd: 150, r: 15, xp: 66,  gold: [10, 20],   aggro: 250, ai: 'lunge',  tier: 3 },
  afogado:   { name: 'Marujo Afogado',     lvl: 11, hp: 130, dmg: 27, spd: 104, r: 13, xp: 74,  gold: [12, 22],   aggro: 290, ai: 'melee',  tier: 3, reach: 54, windup: 0.46 },
  arpoador:  { name: 'Arpoador Afogado',   lvl: 11, hp: 92,  dmg: 26, spd: 96,  r: 12, xp: 78,  gold: [12, 22],   aggro: 380, ai: 'ranged', tier: 3, light: true, shotSpd: 520 },
  corvane:   { name: 'Corvane, o Almirante Afogado', lvl: 12, hp: 2500, dmg: 37, spd: 96, r: 25, xp: 950, gold: [280, 340], aggro: 320, ai: 'boss', tier: 3, boss: true, unique: 'corv', brood: 'afogado', tide: true },
  // Terceiro capítulo: Ermo de Cinzas
  // erupt: depois de cada machadada, o chão cospe lava em volta do herói · ember: o que o chefe larga queima em vez de envenenar
  diabrete:  { name: 'Diabrete de Brasa',  lvl: 12, hp: 120, dmg: 27, spd: 112, r: 13, xp: 84,  gold: [12, 24],   aggro: 260, ai: 'hop',    tier: 3, light: true, burst: 'ash' },
  salamandra: { name: 'Salamandra',        lvl: 12, hp: 110, dmg: 28, spd: 100, r: 13, xp: 88,  gold: [14, 24],   aggro: 360, ai: 'ranged', tier: 3, light: true, shot: 'fire', volley: 3, fan: 0.22, shotSpd: 330 },
  golem:     { name: 'Golem de Escória',   lvl: 13, hp: 460, dmg: 33, spd: 76,  r: 23, xp: 190, gold: [22, 36],   aggro: 320, ai: 'ogre',   tier: 3 },
  vorgrath:  { name: 'Vorgrath, a Forja Viva', lvl: 14, hp: 3300, dmg: 41, spd: 84, r: 30, xp: 1400, gold: [380, 460], aggro: 320, ai: 'king', tier: 3, boss: true, unique: 'vorg', brood: 'diabrete', erupt: true, ember: true, finale: 3 },
  // Guardiões das fendas. O nível vem do grau da fenda; curve: vida, dano e XP = a + b × nível
  g_ossos:   { name: 'Guardião dos Ossos',  lvl: 5, hp: 495, dmg: 21, spd: 92, r: 22, xp: 190, gold: [40, 60], aggro: 420, ai: 'boss',  tier: 2, boss: true, guard: true, brood: 'esqueleto', curve: { hp: [120, 75], dmg: [13, 1.6], xp: [40, 30] } },
  g_gelo:    { name: 'Guardião do Gelo',    lvl: 8, hp: 720, dmg: 26, spd: 86, r: 26, xp: 280, gold: [60, 90], aggro: 420, ai: 'king',  tier: 3, boss: true, guard: true, brood: 'lobon', curve: { hp: [120, 75], dmg: [13, 1.6], xp: [40, 30] } },
  g_forja:   { name: 'Coração da Fornalha', lvl: 13, hp: 1095, dmg: 34, spd: 74, r: 30, xp: 430, gold: [90, 130], aggro: 420, ai: 'brood', tier: 3, boss: true, guard: true, brood: 'diabrete', ember: true, curve: { hp: [120, 75], dmg: [13, 1.6], xp: [40, 30] } }
};
// Quanto cada nível acima (ou abaixo) do nível da tabela muda o bicho
const ENEMY_STEP = { hp: 0.15, dmg: 0.08, xp: 0.12 };
function enemyStats(type, lvl) {
  const d = ENEMIES[type]; lvl = lvl || d.lvl;
  if (d.curve) { const c = d.curve; return { lvl, hp: Math.round(c.hp[0] + c.hp[1] * lvl), dmg: c.dmg[0] + c.dmg[1] * lvl, xp: Math.round(c.xp[0] + c.xp[1] * lvl) }; }
  const f = s => Math.max(0.5, 1 + s * (lvl - d.lvl));
  return { lvl, hp: Math.round(d.hp * f(ENEMY_STEP.hp)), dmg: d.dmg * f(ENEMY_STEP.dmg), xp: Math.round(d.xp * f(ENEMY_STEP.xp)) };
}
// Diferença de nível entre o bicho e o herói. Para cada nível que o bicho tem a mais,
// o herói causa 6% menos dano nele e leva 7% mais; com nível a menos, o contrário.
const LEVEL_GAP = { deal: 0.06, take: 0.07, min: -4, max: 5 };

// Onde cada inimigo nasce: [tipo, ladrilho x, ladrilho y, nível]. O nível sobe um degrau por trecho do caminho.
const SPAWNS = [
  // Clareira das gosmas, ao norte da estrada (nível 1)
  ['gosma', 28, 24, 1], ['gosma', 31, 25, 1], ['gosma', 29, 27, 1], ['gosma', 32, 23, 1],
  // Lagoa, ao sul da bifurcação (nível 2)
  ['lobo', 30, 39, 2], ['lobo', 35, 39, 2], ['lobo', 29, 36, 2], ['gosma', 31, 36, 2],
  // Além da ponte: matilha do norte e acampamento goblin (nível 3)
  ['lobo', 47, 23, 3], ['lobo', 50, 25, 3], ['lobo', 52, 23, 3],
  ['goblin', 49, 39, 3], ['goblin', 52, 41, 3], ['goblin', 52, 39, 3], ['goblin', 47, 40, 3], ['goblin', 50, 37, 3],
  // Clareira escondida e a estrada até as ruínas (nível 4)
  ['goblin', 47, 13, 4], ['goblin', 49, 15, 4], ['lobo', 46, 15, 4],
  ['goblin', 53, 31, 4], ['goblin', 55, 33, 4], ['arqueiro', 56, 31, 4],   // longe o bastante da Irmã Célia
  // Ruínas: sala oeste e salão central (nível 4), sala leste (nível 5)
  ['esqueleto', 67, 27, 4], ['esqueleto', 67, 34, 4], ['arqueiro', 66, 37, 4],
  ['esqueleto', 74, 28, 4], ['esqueleto', 77, 33, 4], ['arqueiro', 73, 36, 4], ['arqueiro', 78, 27, 4],
  ['esqueleto', 83, 27, 5], ['esqueleto', 86, 32, 5], ['esqueleto', 84, 36, 5], ['arqueiro', 87, 37, 5],
  // Pátio do carcereiro (nível 5)
  ['ogro', 75, 17, 5], ['goblin', 70, 19, 5], ['goblin', 81, 19, 5],
  // Cripta (nível 6) e o Barão (nível 7)
  ['esqueleto', 68, 50, 6], ['esqueleto', 78, 50, 6], ['esqueleto', 73, 53, 6], ['arqueiro', 66, 53, 6],
  ['aparicao', 88, 47, 6], ['aparicao', 94, 50, 6], ['aparicao', 90, 54, 6], ['arqueiro', 95, 46, 6], ['arqueiro', 87, 51, 6],
  ['morvath', 91, 63, 7],
  // ----- Pântano das Brumas (níveis 6 e 7) e a Mãe do Lodo (nível 8) -----
  ['lodo', 24, 54, 6], ['lodo', 27, 57, 6], ['lodo', 30, 55, 6], ['lodo', 28, 52, 6], ['lodo', 23, 57, 6], ['lodo', 31, 58, 6],
  ['lodo', 8, 58, 6], ['lodo', 10, 60, 6], ['bruxa', 7, 60, 7],                                   // recanto do baú, a oeste
  ['bruxa', 46, 47, 7], ['bruxa', 49, 48, 7], ['bruxa', 51, 50, 7], ['bruxa', 49, 51, 7], ['lobo', 44, 47, 7], ['lobo', 52, 47, 7],   // longe o bastante da cabana da Dalva
  ['maelodo', 50, 61, 8], ['lodo', 45, 60, 7], ['lodo', 54, 59, 7],
  // ----- Serra do Vigia (níveis 8 e 9) e Hrimgar (nível 10) -----
  ['lobon', 21, 15, 8], ['lobon', 22, 17, 8], ['lobon', 23, 14, 8], ['lobon', 25, 16, 8], ['lobon', 27, 15, 8], ['lobon', 26, 13, 8],
  ['troll', 30, 5, 9], ['troll', 32, 8, 9], ['troll', 29, 9, 9], ['xama', 32, 3, 9], ['xama', 33, 10, 9], ['xama', 29, 4, 9],
  ['hrim', 7, 6, 10], ['xama', 4, 8, 9], ['xama', 10, 5, 9]
];
// Terceiro capítulo: a costa (níveis 10 e 11) e o ermo (12 e 13)
SPAWNS.push(
  ['caranguejo', 36, 79, 10], ['caranguejo', 38, 81, 10], ['caranguejo', 40, 78, 10], ['caranguejo', 42, 81, 10], ['caranguejo', 44, 79, 10], ['caranguejo', 41, 82, 10],
  ['afogado', 40, 87, 11], ['afogado', 44, 89, 11], ['afogado', 45, 87, 11], ['afogado', 41, 89, 11], ['arpoador', 42, 86, 11], ['arpoador', 46, 90, 11], ['arpoador', 45, 85, 11],
  ['corvane', 57, 86, 12],
  ['diabrete', 76, 75, 12], ['diabrete', 79, 77, 12], ['diabrete', 82, 74, 12], ['diabrete', 84, 77, 12], ['diabrete', 81, 79, 12], ['salamandra', 78, 73, 12], ['salamandra', 85, 75, 12], ['salamandra', 83, 79, 12],
  ['golem', 74, 90, 13], ['golem', 79, 91, 13], ['golem', 82, 89, 13], ['salamandra', 77, 88, 13], ['salamandra', 81, 92, 13],
  ['vorgrath', 96, 94, 14]
);
const SUMMON_LVL = 5;   // nível dos caídos que Morvath ergue

/* ---------- fendas ----------
   Portais que se abrem pelo mundo e levam a uma masmorra. Cada fenda tem um grau de perigo, de E a S:
   lvl: nível dos monstros (o guardião tem um a mais) · need: nível do herói para o grau começar a aparecer
   pool: quem vive lá dentro · guard: o guardião · theme: qual das masmorras (DUNGEONS) */
const RIFT = {
  ranks: [
    { id: 'E', lvl: 2,  need: 2,  pool: ['gosma', 'lobo', 'goblin'],          guard: 'g_ossos', theme: 0, color: '#8fd3ff' },
    { id: 'D', lvl: 4,  need: 3,  pool: ['goblin', 'arqueiro', 'esqueleto'],  guard: 'g_ossos', theme: 0, color: '#7fe08f' },
    { id: 'C', lvl: 6,  need: 5,  pool: ['lobon', 'xama', 'aparicao'],        guard: 'g_gelo',  theme: 1, color: '#ffe08a' },
    { id: 'B', lvl: 9,  need: 7,  pool: ['lobon', 'xama', 'troll'],           guard: 'g_gelo',  theme: 1, color: '#ffb943' },
    { id: 'A', lvl: 12, need: 10, pool: ['diabrete', 'salamandra', 'afogado'], guard: 'g_forja', theme: 2, color: '#ff8a5c' },
    { id: 'S', lvl: 15, need: 13, pool: ['diabrete', 'salamandra', 'golem'],  guard: 'g_forja', theme: 2, color: '#c47bff' }
  ],
  themes: ['Catacumba', 'Gruta de Gelo', 'Fornalha'],
  max: 2,            // fendas abertas ao mesmo tempo
  first: 25,         // segundos até a primeira fenda depois que o herói chega ao nível 2
  gap: [110, 170],   // intervalo entre uma fenda e a próxima
  life: 330,         // segundos até uma fenda aberta romper
  unstable: 0.18,    // chance de a fenda ser instável: um grau acima, passagem fechada lá dentro, prêmio maior
  spill: 120         // segundos que os monstros de um rompimento ficam soltos
};
// Onde uma fenda pode se abrir (ladrilhos)
const RIFT_SPOTS = [[26, 33], [28, 23], [30, 39], [52, 22], [47, 12], [54, 42], [77, 17], [85, 33], [22, 53], [44, 50], [27, 15], [31, 10], [30, 88], [12, 86], [77, 79], [89, 85]];
/* Masmorras das fendas, escavadas na rocha a leste do mapa: 34 × 30 ladrilhos a partir do canto (ox, oy).
   rooms: salas e corredores [x0, y0, x1, y1] · caves: grutas [cx, cy, rx, ry] · tunnels: passagens [x0, y0, x1, y1]
   lava: poças [x0, y0, x1, y1] · pillars e rocks · entry: onde o herói chega · back: a passagem de volta · packs: onde ficam os grupos
   boss: o guardião · out: a saída que se abre quando ele cai */
const DUNGEONS = [
  { ox: 114, oy: 2, ground: G_CRYPT,
    rooms: [[1, 12, 6, 17], [7, 14, 9, 15], [10, 10, 18, 19], [19, 12, 21, 13], [22, 2, 31, 13], [26, 14, 27, 17], [20, 18, 32, 28]],
    pillars: [[11, 11], [17, 11], [11, 18], [17, 18], [24, 5], [29, 5], [24, 10], [29, 10], [22, 20], [30, 20], [22, 26], [30, 26]],
    entry: [3, 14], back: [1, 14], packs: [[14, 12], [14, 17], [26, 4], [27, 8], [26, 12]], boss: [26, 23], out: [26, 27] },
  { ox: 114, oy: 35, ground: G_ICE,
    caves: [[4, 24, 3.4, 3], [12, 16, 4.6, 4.2], [24, 8, 6.2, 4.6], [26, 23, 6, 5]],
    tunnels: [[4, 24, 12, 16], [12, 16, 24, 8], [24, 8, 26, 23]],
    rocks: [[12, 13], [22, 10], [28, 6], [22, 21], [30, 25]],
    entry: [4, 24], back: [2, 24], packs: [[10, 15], [14, 18], [21, 7], [27, 9], [25, 5]], boss: [26, 23], out: [26, 26] },
  { ox: 114, oy: 68, ground: G_ASH,
    rooms: [[14, 1, 19, 5], [16, 6, 17, 8], [9, 9, 24, 16], [25, 12, 27, 13], [28, 6, 32, 22], [27, 21, 27, 22], [6, 19, 26, 28]],
    lava: [[15, 12, 18, 13], [8, 20, 9, 21], [23, 26, 24, 27], [30, 13, 30, 15]],
    pillars: [[11, 10], [22, 10], [11, 15], [22, 15], [10, 22], [22, 22], [10, 26], [20, 26]],
    entry: [16, 3], back: [16, 1], packs: [[12, 12], [21, 13], [30, 9], [30, 19], [29, 11]], boss: [16, 24], out: [16, 27] }
];

// Baús: id, ladrilho, tier do saque, raridade mínima
const CHESTS = [
  { id: 'c1', tx: 33, ty: 39, tier: 1, minRar: 0 },
  { id: 'c2', tx: 53, ty: 42, tier: 1, minRar: 1 },
  { id: 'c3', tx: 48, ty: 12, tier: 2, minRar: 1 },
  { id: 'c4', tx: 87, ty: 28, tier: 2, minRar: 1 },
  { id: 'c5', tx: 64, ty: 13, tier: 2, minRar: 1 },
  { id: 'c6', tx: 95, ty: 55, tier: 3, minRar: 2 },
  { id: 'c7', tx: 50, ty: 47, tier: 3, minRar: 1 },     // bosque das bruxas
  { id: 'c8', tx: 6, ty: 57, tier: 3, minRar: 2 },      // recanto a oeste do pântano
  { id: 'c9', tx: 33, ty: 5, tier: 3, minRar: 2 },      // passo dos trolls
  { id: 'c10', tx: 4, ty: 4, tier: 3, minRar: 3 },      // atrás do trono de Hrimgar: Lendário
  { id: 'c11', tx: 4, ty: 91, tier: 3, minRar: 2 },     // areia atrás do farol
  { id: 'c12', tx: 57, ty: 82, tier: 3, minRar: 2 },    // convés do Almirante
  { id: 'c13', tx: 100, ty: 73, tier: 3, minRar: 2 },   // recanto no nordeste do ermo
  { id: 'c14', tx: 100, ty: 94, tier: 3, minRar: 3 }    // atrás da caldeira de Vorgrath: Lendário
];

// Barris quebráveis (ladrilhos). Só entram os que caírem em chão livre.
const BARRELS = [
  [11, 28], [16, 27], [21, 27], [10, 36], [17, 38], [16, 34],
  [50, 42], [54, 41], [48, 41], [50, 13], [46, 13], [59, 29], [44, 33],
  [63, 25], [69, 25], [69, 38], [71, 25], [79, 38], [81, 38], [88, 25], [88, 38], [63, 12], [88, 12], [88, 23], [71, 37],
  [65, 47], [81, 47], [65, 54], [81, 54], [86, 45], [96, 45], [86, 56], [96, 56],
  [82, 59], [100, 59], [82, 66], [100, 66],
  [19, 51], [14, 51], [22, 56], [32, 52], [36, 49], [41, 52], [43, 48], [53, 49], [44, 62], [56, 62], [9, 56],
  [9, 17], [15, 15], [18, 16], [28, 17], [16, 5], [20, 5], [28, 10], [34, 7], [11, 8], [3, 8],
  [21, 79], [25, 76], [18, 78], [10, 86], [6, 86], [41, 79], [46, 87], [66, 81], [70, 78], [90, 85], [94, 84], [79, 74]
];

// Marcos de pedra: curam, salvam e viram ponto de retorno
const WAYSTONES = [
  { id: 'w0', tx: 14, ty: 32, name: 'Praça da Vila' },
  { id: 'w1', tx: 45, ty: 29, name: 'Ponte do Bosque' },
  { id: 'w2', tx: 64, ty: 28, name: 'Portão das Ruínas' },
  { id: 'w3', tx: 76, ty: 48, name: 'Antecâmara da Cripta' },
  { id: 'w4', tx: 88, ty: 56, name: 'Limiar do Barão' },
  { id: 'w5', tx: 19, ty: 49, name: 'Cais do Pântano' },
  { id: 'w6', tx: 40, ty: 55, name: 'Cabana da Erveira' },
  { id: 'w7', tx: 13, ty: 17, name: 'Acampamento da Serra' },
  { id: 'w8', tx: 20, ty: 7, name: 'Torre do Vigia' },
  { id: 'w9', tx: 24, ty: 78, name: 'Porto Sal' },
  { id: 'w10', tx: 11, ty: 82, name: 'Farol da Ponta' },
  { id: 'w11', tx: 70, ty: 81, name: 'Forja do Ermo' },
  { id: 'w12', tx: 90, ty: 83, name: 'Posto do Vigia' }
];

/* ---------- personagens ----------
   Um em cada trecho do caminho: quem está ali explica o perigo do lugar e dá a missão daquele degrau.
   ghost: não ocupa o ladrilho · spots: onde fica a partir de cada passo da trilha [passo, x, y] */
const NPCS = [
  { id: 'ysolde', name: 'Anciã Ysolde', tx: 9, ty: 30 },
  { id: 'bento', name: 'Bento, o Ferreiro', tx: 18, ty: 29 },
  { id: 'tome', name: 'Guarda Tomé', tx: 22, ty: 30 },
  { id: 'mira', name: 'Mira, a Lenhadora', tx: 33, ty: 28 },
  { id: 'ravi', name: 'Ravi, o Batedor', tx: 44, ty: 32 },
  { id: 'celia', name: 'Irmã Célia', tx: 60, ty: 28 },
  { id: 'aldric', name: 'Sir Aldric, o Espectro', tx: 73, ty: 44, ghost: true, spots: [[0, 73, 44], [17, 88, 54]] },
  { id: 'nilo', name: 'Nilo, o Barqueiro', tx: 15, ty: 49 },
  { id: 'dalva', name: 'Dalva, a Erveira', tx: 38, ty: 54 },
  { id: 'hilda', name: 'Capitã Hilda', tx: 11, ty: 15 },
  { id: 'orin', name: 'Orin, o Vigia', tx: 18, ty: 7 },
  { id: 'jussara', name: 'Jussara, a Mestra do Porto', tx: 20, ty: 76 },
  { id: 'tobias', name: 'Tobias, o Faroleiro', tx: 7, ty: 84 },
  { id: 'ulla', name: 'Ulla, a Forjadora', tx: 67, ty: 79 },
  { id: 'dimas', name: 'Dimas, o Último Vigia', tx: 93, ty: 83 }
];

/* ---------- itens ----------
   A força de um item vem do "grau": a raridade pesa mais que a região onde ele caiu.
   Grau = raridade × 3 + (tier − 1): de 0 (Comum da primeira região) a 8 (Épico da cripta).
   As faixas de cada grau nunca se cruzam, então qualquer Épico é melhor que qualquer Raro,
   e qualquer Raro é melhor que qualquer Comum do mesmo tipo. */
const RARITY = [
  { name: 'Comum', color: '#bbdeef' },
  { name: 'Raro', color: '#45ffdc' },
  { name: 'Épico', color: '#ff5c8a' },
  { name: 'Lendário', color: '#ffb943' }   // não sai por sorteio: só de chefes, baús e recompensas do segundo capítulo
];
// Chance de sair [Raro, Épico] conforme o tier da região: quanto mais fundo, melhor o saque
const RARITY_ODDS = [[0.22, 0.02], [0.30, 0.07], [0.38, 0.13]];
// Faixas [mínimo, máximo] por grau (0 a 8; de 9 a 11 são os Lendários)
const ITEM_BANDS = {
  arma: {
    dmg: [[5, 6], [8, 9], [10, 11], [13, 14], [15, 17], [18, 20], [22, 24], [25, 28], [29, 33], [35, 37], [38, 40], [41, 45]],
    crit: [2, 2, 2, 4, 4, 4, 6, 6, 6, 8, 8, 8]   // só espadas
  },
  armadura: {
    def: [[2, 2], [3, 3], [4, 4], [5, 6], [7, 7], [8, 9], [11, 11], [12, 13], [15, 16], [18, 18], [19, 20], [21, 23]],
    hp: [[10, 12], [14, 16], [18, 20], [24, 27], [30, 33], [36, 40], [46, 50], [54, 58], [64, 70], [76, 80], [84, 88], [92, 100]]
  },
  amuleto: {
    mp: [[10, 12], [14, 16], [18, 20], [24, 27], [30, 33], [36, 40], [46, 50], [54, 58], [64, 70], [76, 80], [84, 88], [92, 100]],
    crit: [2, 2, 3, 4, 5, 6, 8, 9, 11, 13, 14, 15],
    hp: [0, 0, 0, 8, 12, 16, 22, 28, 36, 42, 48, 54]
  }
};
const ITEM_VALUE = [12, 18, 26, 40, 55, 75, 110, 150, 200, 260, 320, 400];   // preço de venda por grau
const SLOT_LABEL = { arma: 'Arma', armadura: 'Escudo', amuleto: 'Amuleto' };
// armas: [nome, modelo do kit usado no chão e nos ícones]
const ITEM_NAMES = {
  arma: [
    [['Espada Curta', 'Espada'], ['Machadinha', 'Machado'], ['Gládio de Recruta', 'Espada']],
    [['Espada Longa', 'Espada'], ['Machado de Guerra', 'Machado'], ['Lâmina de Aço', 'Espada']],
    [['Montante Rúnico', 'Espada'], ['Machado do Carrasco', 'Machado'], ['Lâmina das Brasas', 'Espada']]
  ],
  armadura: [['Broquel de Madeira', 'Escudo de Viajante'], ['Escudo Reforçado', 'Égide de Ferro'], ['Baluarte do Vigia', 'Escudo das Cinzas']],
  amuleto: [['Amuleto de Osso', 'Fita Benta'], ['Pingente de Âmbar', 'Anel de Prata'], ['Sigilo de Jade', 'Olho de Cinza']]
};
// nomes próprios dos Lendários
const LEGEND_NAMES = {
  arma: [['Brasa Viva', 'Espada'], ['Dente de Hrimgar', 'Machado'], ['Alvorada de Aldervane', 'Espada']],
  armadura: ['Muralha do Vigia', 'Coração da Serra'],
  amuleto: ['Lágrima das Brumas', 'Última Brasa']
};
const itemGrade = it => clamp(it.rar | 0, 0, 3) * 3 + clamp((it.tier | 0) - 1, 0, 2);
const isStartGear = it => !!it && String(it.id).startsWith('s-');
// Calcula os bônus do item a partir do grau. it.q (0 a 1) é a sorte dentro da faixa.
function setItemStats(it) {
  if (!it || isStartGear(it)) return it;
  if (it.q == null) it.q = 0.5;
  const g = itemGrade(it), B = ITEM_BANDS[it.slot], q = clamp(it.q, 0, 1);
  const inBand = b => b[0] + Math.round((b[1] - b[0]) * q);
  it.dmg = it.def = it.hp = it.mp = it.crit = 0;
  if (it.slot === 'arma') {
    // machado: só dano, sempre na parte de cima da faixa · espada: um ponto a menos e chance de crítico
    const [lo, hi] = B.dmg[g], span = hi - lo - 1;
    if (it.model === 'Machado') it.dmg = lo + 1 + Math.round(span * q);
    else { it.dmg = lo + Math.round(span * q); it.crit = B.crit[g]; }
  } else if (it.slot === 'armadura') {
    it.def = inBand(B.def[g]); it.hp = inBand(B.hp[g]);
  } else {
    it.mp = inBand(B.mp[g]); it.crit = B.crit[g]; it.hp = B.hp[g];
  }
  it.value = ITEM_VALUE[g];
  return it;
}
// Um número só para comparar itens do mesmo tipo
const itemPower = it => it ? Math.round(it.dmg + it.crit * 0.6 + it.def * 1.6 + it.hp * 0.22 + it.mp * 0.2) : 0;
let _itemSeq = 0;
function makeItem(tier, minRar, slot, maxRar) {
  slot = slot || pick(['arma', 'armadura', 'amuleto']);
  tier = clamp(tier | 0, 1, 3);
  const [rare, epic] = RARITY_ODDS[tier - 1], roll = Math.random();
  const rar = Math.min(Math.max(roll < epic ? 2 : roll < epic + rare ? 1 : 0, minRar || 0), maxRar == null ? Math.max(2, minRar || 0) : maxRar);
  const it = { id: 'i' + Date.now().toString(36) + (_itemSeq++).toString(36), slot, tier, rar, q: Math.random(), name: '', model: '', dmg: 0, def: 0, hp: 0, mp: 0, crit: 0, value: 0 };
  const N = rar >= 3 ? LEGEND_NAMES : null;
  if (slot === 'arma') [it.name, it.model] = pick(N ? N.arma : ITEM_NAMES.arma[tier - 1]);
  else if (slot === 'armadura') { it.name = pick(N ? N.armadura : ITEM_NAMES.armadura[tier - 1]); it.model = 'Escudo'; }
  else { it.name = pick(N ? N.amuleto : ITEM_NAMES.amuleto[tier - 1]); it.model = 'Gema'; }
  return setItemStats(it);
}
function itemStatsText(it) {
  const p = [];
  if (it.dmg) p.push('+' + it.dmg + ' dano');
  if (it.def) p.push('+' + it.def + ' defesa');
  if (it.hp) p.push('+' + it.hp + ' vida');
  if (it.mp) p.push('+' + it.mp + ' mana');
  if (it.crit) p.push('+' + it.crit + '% crítico');
  return p.join(' · ') || 'sem bônus';
}
const START_GEAR = {
  arma: { id: 's-arma', slot: 'arma', tier: 1, rar: 0, name: 'Arma de Recruta', model: 'Espada', dmg: 3, def: 0, hp: 0, mp: 0, crit: 0, value: 4 },
  armadura: { id: 's-arm', slot: 'armadura', tier: 1, rar: 0, name: 'Proteção de Viajante', model: 'Escudo', dmg: 0, def: 1, hp: 0, mp: 0, crit: 0, value: 4 },
  amuleto: null
};

/* ---------- progressão ----------
   Todos os números do ritmo de evolução ficam aqui, para ajustar jogando.

   XP_TABLE: XP para passar de cada nível (do 1 para o 2, do 2 para o 3...). Depois do fim da tabela, +30% por nível.
   Com estes valores, quem só cumpre as missões chega um ou dois níveis abaixo delas e enfrenta o Barão
   (nível 7) no nível 5; quem limpa as regiões pelo caminho chega junto ou um nível abaixo, e no nível 6
   ao Barão. Para alcançar o nível do último chefe é preciso lutar além da trilha. */
const XP_TABLE = [90, 170, 300, 470, 680, 950, 1300, 1750, 2300, 2800, 3300, 3900, 4600, 5400, 6300];
/* XP conforme a diferença de nível entre inimigo e herói: caçar o que já ficou fraco rende pouco,
   enfrentar o que está acima rende um pouco mais.
   below: fração do XP quando o inimigo está 0, 1, 2, 3, 4 ou mais níveis abaixo do herói.
   above: bônus por nível que o inimigo tem acima do herói (até maxAbove níveis). */
const XP_GAP = { below: [1, 0.7, 0.45, 0.25, 0.1], above: 0.1, maxAbove: 3 };
function xpGain(base, enemyLvl, heroLvl) {
  const g = enemyLvl - heroLvl;
  const k = g >= 0 ? 1 + XP_GAP.above * Math.min(g, XP_GAP.maxAbove) : XP_GAP.below[Math.min(-g, XP_GAP.below.length - 1)];
  return Math.max(1, Math.round(base * k));
}
const RESPAWN_TIME = 90;

/* ---------- jogo em dupla ----------
   Com dois heróis no mundo os inimigos aguentam mais (o dano deles não muda).
   O XP de cada abate vai inteiro para os dois; o ouro apanhado também; item e poção ficam com quem pegou.
   wait: segundos que o herói caído espera para se levantar enquanto o parceiro segue de pé. */
const COOP = { hp: 1.6, bossHp: 1.9, wait: 5 };   // segundos até um inimigo comum voltar, com o herói longe
const xpForLevel = lvl => lvl <= XP_TABLE.length ? XP_TABLE[lvl - 1] : Math.round(XP_TABLE[XP_TABLE.length - 1] * Math.pow(1.3, lvl - XP_TABLE.length));
const LEVEL_GAIN = { hp: 8, dmg: 1.3, spell: 2 };   // o que o herói ganha por nível, fora os pontos de atributo
const ATTRS = [
  { id: 'forca', name: 'Poder', desc: '+2,2 de dano no ataque básico' },
  { id: 'vigor', name: 'Vigor', desc: '+14 de vida máxima' },
  { id: 'arcano', name: 'Arcano', desc: '+8 de mana, técnicas mais fortes' },
  { id: 'agil', name: 'Agilidade', desc: '+1,5% de crítico, mais fôlego e passo' }
];
const BAG_SIZE = 12;
const POTION_PRICE = 25, POTION_MAX = 9;

/* ---------- missões ----------
   A trilha é uma lista de passos, um degrau por vez:
   t: 'talk' (falar com npc) · 'kill' (derrotar n inimigos dos tipos em kinds)
      'boss' (derrotar o chefe "unique") · 'door' (abrir a cripta) · 'end'
   name/lvl: nome da missão e nível recomendado · at: ladrilho que o mapa aponta
   giver: quem deu a missão (fala "wait" enquanto ela não termina)
   say: falas do passo de conversa · reward: xp, gold, potions, item [tipo, tier, raridade mínima, raridade máxima] */
const QUESTS = [
  { id: 'inicio', t: 'talk', npc: 'ysolde', text: 'Fale com a Anciã Ysolde, na vila.',
    say: ['Então é você quem viu as brasas no céu. Aldervane já foi uma fortaleza orgulhosa; hoje o Barão Morvath recusa o próprio túmulo, e a sombra dele apodrece o bosque.',
      'Ninguém desce a uma cripta no primeiro dia. Vá por degraus: em cada trecho da estrada há alguém que conhece o perigo dali e sabe do que você precisa dar conta antes de seguir.',
      'Comece pelo Guarda Tomé, no portão leste da vila. Ele dirá por onde.'] },

  { id: 'tome', t: 'talk', npc: 'tome', text: 'Fale com o Guarda Tomé, no portão leste da vila.',
    say: ['Recruta novo? Então comece pequeno. As gosmas do brejo tomaram a clareira ao norte da estrada, logo depois da paliçada.',
      'Elimine quatro e volte aqui. Quando uma delas saltar, role para o lado: ninguém bloqueia gosma com a cara.'] },
  { t: 'kill', name: 'Gosmas na estrada', lvl: 1, kinds: ['gosma'], n: 4, at: [30, 24], giver: 'tome',
    text: 'Elimine gosmas na clareira ao norte da estrada ({n}/4).',
    wait: 'Ainda ouço as gosmas daqui. São quatro, na clareira ao norte da estrada.' },
  { t: 'talk', npc: 'tome', name: 'Gosmas na estrada', text: 'Volte ao Guarda Tomé, no portão da vila.',
    reward: { xp: 30, gold: 20, potions: 1 },
    say: ['Quatro a menos. Tome, é o soldo de um dia.',
      'Agora siga a estrada para o leste até a bifurcação. A lenhadora Mira perdeu o sossego para uma matilha, e lobo morde bem mais forte que gosma.'] },

  { id: 'mira', t: 'talk', npc: 'mira', text: 'Siga a estrada para o leste e fale com Mira, a Lenhadora.',
    say: ['Então o Tomé mandou você. Ótimo. Uma matilha tomou a lagoa ao sul desta bifurcação, bem onde eu corto lenha.',
      'Derrube três lobos. Eles armam o bote antes de saltar: quando abaixarem a cabeça, saia da linha.'] },
  { t: 'kill', name: 'Lobos da lagoa', lvl: 2, kinds: ['lobo'], n: 3, at: [32, 37], giver: 'mira',
    text: 'Elimine lobos na lagoa, ao sul da bifurcação ({n}/3).',
    wait: 'Os lobos continuam na lagoa, ao sul daqui. Três deles, e eu volto ao trabalho.' },
  { t: 'talk', npc: 'mira', name: 'Lobos da lagoa', text: 'Volte a Mira, na bifurcação.',
    reward: { xp: 45, gold: 30, item: ['arma', 2, 0, 0] },
    say: ['Três lobos! Eu já estava afiando o machado para ir eu mesma.',
      'Fique com isto, achei numa carroça tombada. E atravesse a ponte: do outro lado, o batedor Ravi vigia o marco de pedra. Ele anda contando goblins.'] },

  { id: 'ravi', t: 'talk', npc: 'ravi', text: 'Atravesse a ponte e fale com Ravi, o Batedor.',
    say: ['Se a Mira deixou você passar, então aguenta um pouco mais. Os goblins montaram acampamento ao sul desta estrada e roubam quem passa.',
      'Derrube cinco. Eles erguem o machado antes de bater: é a sua deixa para sair de perto ou acertar primeiro.'] },
  { t: 'kill', name: 'Acampamento goblin', lvl: 3, kinds: ['goblin'], n: 5, at: [51, 40], giver: 'ravi',
    text: 'Elimine goblins no acampamento, ao sul da estrada ({n}/5).',
    wait: 'O acampamento fica ao sul, saindo da estrada. Cinco goblins, e a estrada volta a ser estrada.' },
  { t: 'talk', npc: 'ravi', name: 'Acampamento goblin', text: 'Volte a Ravi, junto à ponte.',
    reward: { xp: 75, gold: 45, potions: 2 },
    say: ['Cinco goblins. Contei daqui, pela gritaria.',
      'A estrada segue para o leste até as ruínas da fortaleza. A Irmã Célia reza no portão e conhece os mortos dali pelo nome. Leve estas poções: você vai precisar.'] },

  { id: 'celia', t: 'talk', npc: 'celia', text: 'Siga a estrada até o portão das ruínas e fale com a Irmã Célia.',
    say: ['Que as brasas guardem você. Os cavaleiros desta fortaleza morreram de pé e nunca se deitaram: nós os chamamos de Caídos.',
      'Dê descanso a cinco deles. Batem devagar e forte, e os arqueiros sombrios ficam atrás: não pare no mesmo lugar.'] },
  { t: 'kill', name: 'Os Caídos', lvl: 4, kinds: ['esqueleto'], n: 5, at: [75, 31], giver: 'celia',
    text: 'Derrote Cavaleiros Caídos nos salões das ruínas ({n}/5).',
    wait: 'Os Caídos vagam pelos três salões além deste portão. Cinco deles, e as ruínas respiram.' },
  { t: 'talk', npc: 'celia', name: 'Os Caídos', text: 'Volte à Irmã Célia, no portão das ruínas.',
    reward: { xp: 90, gold: 60, item: ['armadura', 2, 1, 1] },
    say: ['Cinco almas em paz. Tome este escudo: foi de um deles, e serve melhor a quem está vivo.',
      'Agora o pior daqui: Grumak, o carcereiro. É um ogro, ronda o pátio norte e leva no cinto a chave da cripta.',
      'Quando ele erguer o machado, saia de baixo. Quando ele correr, deixe passar: ele fica tonto se bater na parede.'] },
  { t: 'boss', name: 'O Carcereiro', lvl: 5, unique: 'ogro', at: [75, 17], giver: 'celia',
    text: 'Derrote Grumak no pátio norte das ruínas e tome a chave.',
    reward: { xp: 150 },
    wait: 'Grumak ronda o pátio norte, além do muro. Se o seu nível for menor que o dele, cada golpe pesa mais: treine antes, se precisar.' },
  { id: 'porta', t: 'door', name: 'A porta da cripta', at: [73, 40], giver: 'celia',
    text: 'Abra a porta da cripta, ao sul do salão central das ruínas.',
    wait: 'Você tem a chave. A porta fica ao sul do salão central. Lá embaixo, procure o espectro de Sir Aldric: ele ainda guarda a escada.' },

  { id: 'aldric', t: 'talk', npc: 'aldric', text: 'Desça a escada da cripta e fale com o espectro de Sir Aldric.',
    say: ['Um vivo. Faz muito tempo que ninguém vivo desce esta escada. Fui capitão desta fortaleza e fiquei para trás quando o Barão recusou o túmulo.',
      'No salão leste vagam três Aparições presas a ele. Elas somem e ressurgem às suas costas: não confie no lugar onde as viu por último.',
      'Liberte as três. Eu espero você no limiar do Barão.'] },
  { t: 'kill', name: 'Almas presas', lvl: 6, kinds: ['aparicao'], n: 3, at: [91, 50], giver: 'aldric',
    text: 'Liberte as Aparições no salão leste da cripta ({n}/3).',
    wait: 'Três Aparições, no salão leste. Depois nos falamos, no limiar.' },
  { t: 'talk', npc: 'aldric', name: 'Almas presas', text: 'Fale com Sir Aldric, no limiar do Barão.',
    reward: { xp: 150, potions: 3, item: [null, 3, 1, 1] },
    say: ['Sinto o peso delas ir embora. Leve isto: é do que restou do arsenal.',
      'Além deste limiar está Morvath. Ele varre com a lâmina, ergue os caídos e, quando a raiva vier, faz chover cinzas.',
      'Não lute cansado. Descanse no marco de pedra antes de entrar.'] },
  { t: 'boss', name: 'O Barão Sem Túmulo', lvl: 7, unique: 'boss', at: [91, 63], giver: 'aldric',
    text: 'Derrote Morvath na câmara ao sul do limiar.',
    wait: 'Ele espera na câmara ao sul. Descanse no marco de pedra, depois entre.' },

  { id: 'volta', t: 'talk', npc: 'ysolde', name: 'Aldervane livre', text: 'Morvath caiu. Volte à Anciã Ysolde, na vila.',
    reward: { gold: 150, item: ['arma', 3, 2] },
    say: ['Morvath enfim descansa. As brasas se apagaram, e o céu voltou a ser só céu.',
      'Aldervane deve a você mais do que ouro. Leve isto: estava guardado para quem voltasse.',
      'Mas a sombra dele deixou filhotes. Uma névoa verde subiu do pântano, ao sul da vila, e o barqueiro Nilo jura que o lodo anda sozinho. Quando tiver fôlego, vá ouvi-lo.'] },

  /* ----- Segundo capítulo: o Pântano das Brumas ----- */
  { id: 'nilo', t: 'talk', npc: 'nilo', name: 'As Brumas', lvl: 6, text: 'Siga a trilha ao sul da vila e fale com Nilo, o Barqueiro.',
    say: ['Então você é quem deitou o Barão. Pois o que ele largou no mundo veio parar aqui: o lodo do pântano criou vontade própria.',
      'Dê fim a cinco Gosmas do Lodo, nas poças a leste do cais. E guarde isto: elas estouram depois de mortas. Bateu, matou, saia de perto.'] },
  { t: 'kill', name: 'Lodo que anda', lvl: 6, kinds: ['lodo'], n: 5, at: [27, 55], giver: 'nilo',
    text: 'Elimine Gosmas do Lodo nas poças a leste do cais ({n}/5).',
    wait: 'As poças ficam a leste daqui, seguindo a trilha de lama. Cinco gosmas. E não fique por perto quando elas caírem.' },
  { t: 'talk', npc: 'nilo', name: 'Lodo que anda', text: 'Volte a Nilo, no Cais do Pântano.',
    reward: { xp: 120, gold: 80, potions: 2 },
    say: ['Cinco a menos, e o remo voltou a entrar na água sem grudar.',
      'Quem entende destas brumas é a erveira Dalva. A cabana dela fica numa ilha de terra firme, além das poças, sempre para o leste.'] },

  { id: 'dalva', t: 'talk', npc: 'dalva', name: 'As Brumas', lvl: 7, text: 'Atravesse as poças para o leste e fale com Dalva, a Erveira.',
    say: ['Chegou inteiro, bom sinal. As bruxas do brejo fizeram ninho no bosque ao norte desta ilha e são elas que alimentam o lodo.',
      'Cale quatro delas. Atiram três bolhas de uma vez, em leque: corra de lado, nunca para trás.'] },
  { t: 'kill', name: 'O ninho das bruxas', lvl: 7, kinds: ['bruxa'], n: 4, at: [48, 49], giver: 'dalva',
    text: 'Derrote Bruxas do Brejo no bosque ao norte da cabana ({n}/4).',
    wait: 'O ninho fica no bosque ao norte e a leste daqui. Quatro bruxas. Corra de lado quando elas atirarem.' },
  { t: 'talk', npc: 'dalva', name: 'O ninho das bruxas', text: 'Volte a Dalva, na cabana da ilha.',
    reward: { xp: 160, gold: 100, item: [null, 3, 2, 2] },
    say: ['O brejo já respira melhor. Fique com isto, guardei para quem merecesse.',
      'Falta a raiz do mal: a Mãe do Lodo, no poço ao sul daqui. Ela salta e esmaga onde cai, cospe bolhas e pare filhotes quando se fere.',
      'Olhe o chão: a sombra mostra onde ela vai cair. Descanse no marco antes de ir.'] },
  { t: 'boss', name: 'A Mãe do Lodo', lvl: 8, unique: 'lodo', at: [50, 61], giver: 'dalva',
    text: 'Derrote a Mãe do Lodo no poço ao sul da cabana da Erveira.',
    reward: { xp: 200, gold: 120 },
    wait: 'O poço fica ao sul e a leste da cabana. Quando o chão avisar onde ela vai cair, não esteja lá.' },

  /* ----- Segundo capítulo: a Serra do Vigia ----- */
  { id: 'hilda', t: 'talk', npc: 'hilda', name: 'A Serra do Vigia', lvl: 8, text: 'O pântano está limpo. Suba a trilha ao norte da vila e fale com a Capitã Hilda.',
    say: ['Você é quem limpou o pântano? Então a notícia corre mais do que eu pensava. Aqui em cima o problema tem dente: os lobos das neves desceram da serra.',
      'Derrube cinco, na encosta a leste do acampamento. São mais rápidos que os do bosque, e o bote vem do mesmo jeito: cabeça baixa, depois o salto.'] },
  { t: 'kill', name: 'Dentes na neve', lvl: 8, kinds: ['lobon'], n: 5, at: [23, 15], giver: 'hilda',
    text: 'Derrube Lobos das Neves na encosta a leste do acampamento ({n}/5).',
    wait: 'A encosta fica a leste, seguindo a trilha na neve. Cinco lobos, e meus batedores voltam a subir.' },
  { t: 'talk', npc: 'hilda', name: 'Dentes na neve', text: 'Volte à Capitã Hilda, no acampamento da serra.',
    reward: { xp: 180, gold: 120, potions: 3 },
    say: ['Cinco lobos. Meus batedores levariam uma semana.',
      'O velho Orin ainda guarda a torre do vigia, ao norte da encosta. Foi ele quem viu o que desceu do gelo. Suba e ouça.'] },

  { id: 'orin', t: 'talk', npc: 'orin', name: 'A Serra do Vigia', lvl: 9, text: 'Suba ao norte da encosta e fale com Orin, o Vigia.',
    say: ['Trinta invernos nesta torre e nunca vi a serra tão cheia. Os trolls tomaram o passo a leste, e os xamãs atiram gelo de trás deles.',
      'Derrube três trolls. Lutam como o carcereiro das ruínas: quando erguerem o braço, saia de baixo; quando correrem, deixe passar.'] },
  { t: 'kill', name: 'O passo dos trolls', lvl: 9, kinds: ['troll'], n: 3, at: [30, 7], giver: 'orin',
    text: 'Derrube Trolls da Neve no passo a leste da torre ({n}/3).',
    wait: 'O passo fica a leste da torre. Três trolls. Não troque golpes parado: eles aguentam mais do que você.' },
  { t: 'talk', npc: 'orin', name: 'O passo dos trolls', text: 'Volte a Orin, na Torre do Vigia.',
    reward: { xp: 220, gold: 150, item: [null, 3, 2, 2] },
    say: ['O passo está livre. Tome, era do último capitão desta torre.',
      'Agora o que comanda tudo isso: Hrimgar, que se diz rei da serra. O trono dele fica a oeste, no alto, além do acampamento.',
      'Ele bate e corre como um troll, espalha lascas de gelo em volta e chama os lobos quando sangra. Vá descansado.'] },
  { t: 'boss', name: 'O Rei da Serra', lvl: 10, unique: 'rei', at: [7, 6], giver: 'orin',
    text: 'Derrote Hrimgar no trono de gelo, a oeste da torre, além do acampamento.',
    reward: { xp: 300 },
    wait: 'O trono fica a oeste, no alto, depois do acampamento da Hilda. Descanse no marco antes de subir.' },

  { id: 'final', t: 'talk', npc: 'ysolde', name: 'As últimas brasas', text: 'Hrimgar caiu. Leve a notícia à Anciã Ysolde, na vila.',
    reward: { gold: 300, item: ['arma', 3, 3, 3] },
    say: ['O pântano respira e a serra se calou. As brasas do Barão se apagaram, viajante.',
      'Esta lâmina dormiu sob a praça desde antes da fortaleza. Ela esperava alguém que subisse a estrada inteira, degrau por degrau. É sua.',
      'Não a guarde ainda. Desde que a serra se calou, o ar anda rachando por aí. Fale comigo de novo quando tiver respirado.'] },

  // ----- terceiro capítulo: as fendas, a Costa dos Naufrágios e o Ermo de Cinzas -----
  /* Tipos novos de passo:
     rift: selar uma fenda de grau q.rank ou maior (uma se abre perto de q.at)
     collect: recolher os objetos de q.spots (q.obj: crate ou vein); o primeiro e o terceiro disparam a emboscada q.ambush [tipo, quantos, nível]
     defend: vencer as levas de q.waves ([tipo, quantos, nível]) sem abandonar o ponto q.at */
  { id: 'fendas', t: 'talk', npc: 'ysolde', name: 'O céu rachado', lvl: 9, text: 'Fale com a Anciã Ysolde, na vila, sobre as fendas que se abrem pelo mundo.',
    say: ['Você viu? Rasgos no ar, acesos por dentro. Os antigos chamavam de fendas. Cada uma dá numa masmorra que não é deste mundo.',
      'Elas têm grau, do E ao S: quanto mais alto, mais fundo o perigo. Lá dentro há um guardião. Derrube-o e a fenda se sela.',
      'Fenda esquecida rompe, e o que mora nela sai andando pelas nossas estradas. E desconfie das vermelhas: são instáveis, fecham-se atrás de quem entra.',
      'Abriu-se uma a leste da vila, na estrada do bosque. Sele-a e volte para me contar o que viu.'] },
  { t: 'rift', rank: 2, at: [26, 33], giver: 'ysolde', name: 'A primeira fenda', lvl: 8,
    text: 'Entre numa fenda de grau C ou maior e derrube o guardião. Há uma a leste da vila.',
    reward: { xp: 320, gold: 140 },
    wait: 'A fenda está a leste da vila, na estrada do bosque. Entre, derrube o guardião e saia pela passagem que se abre no salão dele.' },
  { t: 'talk', npc: 'ysolde', name: 'A primeira fenda', text: 'Conte à Anciã Ysolde o que havia dentro da fenda.',
    reward: { gold: 100, potions: 2 },
    say: ['Um guardião de gelo, a dois passos da praça... Então é verdade: alguém anda martelando o mundo até ele trincar.',
      'As fendas ficam mais graúdas quanto mais ao sul. Desça pelo pântano, além do cais do Nilo: a estrada acaba na Costa dos Naufrágios.',
      'Procure Jussara, em Porto Sal. Ela manda no que sobrou do porto e sabe o que o mar anda devolvendo.'] },
  { id: 'jussara', t: 'talk', npc: 'jussara', name: 'Porto Sal', lvl: 10, text: 'Desça pelo sul do pântano até a costa e fale com Jussara, em Porto Sal.',
    say: ['Veio da vila? Então a velha Ysolde ainda acredita na gente. Bem-vindo a Porto Sal, ou ao que o mar deixou dele.',
      'Os caranguejos-ferro tomaram a enseada a leste. Casco grosso, investida reta: espere a corrida passar e bata de lado.',
      'Quebre seis e eu volto a pôr os barcos na água.'] },
  { t: 'kill', name: 'Cascos na enseada', lvl: 10, kinds: ['caranguejo'], n: 6, at: [39, 80], giver: 'jussara',
    text: 'Derrote Caranguejos-ferro na enseada a leste de Porto Sal ({n}/6).',
    wait: 'A enseada fica a leste, seguindo a areia. Seis caranguejos. Não fique na frente quando eles correrem.' },
  { t: 'talk', npc: 'jussara', name: 'Cascos na enseada', text: 'Volte a Jussara, em Porto Sal.',
    reward: { xp: 260, gold: 150, item: [null, 3, 1, 2] },
    say: ['Ouvi os cascos estalando daqui. Tome, saiu do porão do último navio que chegou inteiro.',
      'Agora o que importa: o farol está apagado e o Tobias não tem óleo. O Gaivota encalhou na praia dos destroços, ao sul da enseada, com a carga toda.',
      'Traga quatro caixas de óleo. E olho na areia: os afogados dormem debaixo dela.'] },
  { t: 'collect', obj: 'crate', name: 'A carga do Gaivota', lvl: 11, n: 4, at: [44, 88], giver: 'jussara',
    spots: [[38, 87], [43, 89], [47, 86], [49, 90]], ambush: ['afogado', 2, 11],
    take: 'Caixa de óleo recolhida', trap: 'Afogados saem da areia!',
    text: 'Recolha as caixas de óleo na praia dos destroços, ao sul da enseada ({n}/4).',
    wait: 'A praia dos destroços fica ao sul da enseada. Quatro caixas. Mexeu numa, olhe em volta antes de pegar a próxima.' },
  { t: 'talk', npc: 'jussara', name: 'A carga do Gaivota', text: 'Leve o óleo a Jussara, em Porto Sal.',
    reward: { xp: 280, gold: 160, potions: 2 },
    say: ['Quatro caixas, e nenhuma vazando. Você daria um bom estivador.',
      'Leve o óleo ao Tobias, no farol, na ponta oeste da costa. Sem luz, todo navio que passa vira destroço, e todo destroço vira tripulação para o Almirante.'] },
  { id: 'tobias', t: 'talk', npc: 'tobias', name: 'O farol apagado', lvl: 11, text: 'Leve o óleo a Tobias, no farol da ponta oeste da costa.',
    say: ['Óleo! Faz três luas que eu acendo isto com graxa de peixe e reza.',
      'O problema é que a luz chama os afogados. Eles odeiam o farol: foi ele que não os salvou.',
      'Fique ao pé da torre enquanto eu subo. Vêm em três levas. Segure todas e a costa volta a ter luz.'] },
  { t: 'defend', name: 'A luz do farol', lvl: 11, n: 3, at: [9, 85], giver: 'tobias',
    waves: [[['caranguejo', 4, 10]], [['afogado', 3, 11], ['arpoador', 2, 11]], [['afogado', 4, 11], ['arpoador', 2, 11], ['caranguejo', 2, 11]]],
    start: 'Tobias sobe a torre. Eles vêm do mar!',
    text: 'Segure o pé do farol enquanto Tobias acende a luz (levas vencidas: {n}/3).',
    wait: 'Fique ao pé do farol. São três levas; se você se afastar, a leva recomeça.' },
  { t: 'talk', npc: 'tobias', name: 'A luz do farol', text: 'Fale com Tobias, ao pé do farol.',
    reward: { xp: 320, gold: 180, item: [null, 3, 2, 2] },
    say: ['Acesa! Olhe só: dá para ver até os recifes.',
      'E dá para ver o resto. A leste da praia dos destroços há um convés inteiro fincado na areia. É lá que Corvane, o Almirante Afogado, junta a tripulação.',
      'Ele atira arpões em roda e manda a maré em linha reta: saia de lado, nunca para trás. Quando sangra, chama os afogados. Descanse no marco antes de ir.'] },
  { t: 'boss', name: 'O Almirante Afogado', lvl: 12, unique: 'corv', at: [57, 86], giver: 'tobias',
    text: 'Derrote Corvane no convés encalhado, a leste da praia dos destroços.',
    reward: { xp: 450 },
    wait: 'O convés do Almirante fica a leste da praia dos destroços. Da maré, saia de lado. Descanse no marco antes de ir.' },
  { id: 'ulla', t: 'talk', npc: 'ulla', name: 'O Ermo de Cinzas', lvl: 12, text: 'Siga a estrada a leste do convés do Almirante e fale com Ulla, na forja do ermo.',
    say: ['Pare aí. Quem atravessa a costa e chega aqui de pé merece ao menos um banco perto da forja.',
      'Isto é o Ermo de Cinzas. A lava corre por baixo e sobe onde quer. Ela barra o caminho como um rio: dê a volta.',
      'Os diabretes estouram quando morrem e as salamandras cospem fogo em leque. Limpe sete deles no campo de brasas, a leste, e eu mostro por que continuo aqui.'] },
  { t: 'kill', name: 'O campo de brasas', lvl: 12, kinds: ['diabrete', 'salamandra'], n: 7, at: [80, 76], giver: 'ulla',
    text: 'Derrote Diabretes e Salamandras no campo de brasas, a leste da forja ({n}/7).',
    wait: 'O campo de brasas fica a leste da forja. Sete, entre diabretes e salamandras. Diabrete morto ainda estoura: dê um passo para trás.' },
  { t: 'talk', npc: 'ulla', name: 'O campo de brasas', text: 'Volte a Ulla, na forja do ermo.',
    reward: { xp: 300, gold: 170, item: [null, 3, 2, 2] },
    say: ['Sete a menos. Tome, forjei enquanto você trabalhava.',
      'Agora escute. As fendas não nascem sozinhas. No fundo da caldeira há uma coisa que martela: Vorgrath, a Forja Viva. Cada golpe dele trinca o mundo em algum lugar.',
      'Para calar um martelo desses eu preciso de brasa-viva. Ela brota nos veios ao sul, onde os golens fazem ronda. Traga quatro pedras.'] },
  { t: 'collect', obj: 'vein', name: 'Brasa-viva', lvl: 13, n: 4, at: [78, 90], giver: 'ulla',
    spots: [[75, 88], [78, 92], [82, 91], [80, 88]], ambush: ['diabrete', 2, 12],
    take: 'Brasa-viva arrancada', trap: 'Diabretes pulam do veio!',
    text: 'Arranque brasa-viva dos veios ao sul do campo de brasas ({n}/4).',
    wait: 'Os veios ficam ao sul do campo de brasas. Quatro pedras. Os golens são lentos: dá para arrancar a brasa e sair de perto.' },
  { t: 'talk', npc: 'ulla', name: 'Brasa-viva', text: 'Leve a brasa-viva a Ulla, na forja do ermo.',
    reward: { xp: 320, gold: 180, potions: 2 },
    say: ['Quente ainda. Boa.',
      'Antes do martelo, a bigorna: Vorgrath abriu uma fenda grande aqui perto para vigiar a forja dele. Grau A. É de lá que ele puxa calor.',
      'Sele essa fenda e ele fica mais fraco e mais bravo. Leve poções: lá dentro a lava corta as salas.'] },
  { t: 'rift', rank: 4, at: [77, 79], giver: 'ulla', name: 'A fenda da forja', lvl: 12,
    text: 'Sele uma fenda de grau A ou maior. Há uma no campo de brasas, a leste da forja de Ulla.',
    reward: { xp: 420, gold: 220, item: [null, 3, 2, 3] },
    wait: 'A fenda de grau A está no campo de brasas. Os monstros lá dentro são de nível 12 e o guardião é maior ainda. Descanse no marco antes.' },
  { id: 'dimas', t: 'talk', npc: 'dimas', name: 'O posto do vigia', lvl: 13, text: 'Siga para o leste do ermo e fale com Dimas, no posto do vigia.',
    say: ['Você selou a fenda grande. Deu para ouvir daqui: o martelo errou o compasso.',
      'Sou o último vigia deste posto. A caldeira fica logo ao sul, e o que sai dela passa por aqui primeiro.',
      'Ele vai mandar tudo o que tem agora. Segure o posto comigo por três levas. Depois disso a caldeira fica sem guarda.'] },
  { t: 'defend', name: 'O último posto', lvl: 13, n: 3, at: [89, 82], giver: 'dimas',
    waves: [[['diabrete', 4, 12], ['salamandra', 1, 12]], [['salamandra', 3, 13], ['golem', 1, 13]], [['golem', 2, 13], ['diabrete', 3, 13], ['salamandra', 2, 13]]],
    start: 'O chão treme. Eles sobem da caldeira!',
    text: 'Segure o posto do vigia contra o que sobe da caldeira (levas vencidas: {n}/3).',
    wait: 'Fique no posto. São três levas; se você se afastar, a leva recomeça.' },
  { t: 'talk', npc: 'dimas', name: 'O último posto', text: 'Fale com Dimas, no posto do vigia.',
    reward: { xp: 360, gold: 200, potions: 3 },
    say: ['Três levas. Faz anos que este posto não segurava nem uma.',
      'A caldeira está aberta, ao sul. Vorgrath bate e corre como os trolls, só que o chão cospe lava em volta de você depois de cada machadada.',
      'Ele espalha brasas em roda e chama diabretes quando sangra. No fim fica furioso: guarde uma poção para essa hora. Vá.'] },
  { t: 'boss', name: 'A Forja Viva', lvl: 14, unique: 'vorg', at: [96, 94], giver: 'dimas',
    text: 'Derrote Vorgrath na caldeira, ao sul do posto do vigia.',
    reward: { xp: 600 },
    wait: 'A caldeira fica ao sul do posto. Depois de cada machadada dele, saia de onde está: a lava sobe ali.' },
  { id: 'final3', t: 'talk', npc: 'ysolde', name: 'O martelo calado', text: 'Vorgrath caiu. Leve a notícia à Anciã Ysolde, na vila.',
    reward: { gold: 500, item: ['armadura', 3, 3, 3] },
    say: ['O chão parou de tremer na praça. Foi você, não foi?',
      'Sem o martelo, as fendas grandes param de nascer. As pequenas ainda vão se abrir por um bom tempo: ferida funda demora a fechar.',
      'Esta couraça era do primeiro selador de Aldervane. Ele dizia que o ofício não acaba, só troca de mãos. Agora é seu.'] },
  { id: 'fim', t: 'end', text: 'O martelo se calou. As fendas ainda se abrem: sele as que encontrar.' }
];

// O que cada um diz fora da sua vez: antes (early) e depois (after) da parte dele na trilha
const NPC_LINES = {
  ysolde: {
    after: ['A estrada ensina um degrau por vez. Quem pula degrau, tropeça.'],
    end: ['O martelo se calou. As fendas que restam são serviço de selador, e o selador é você.']
  },
  tome: {
    after: [
      'Repare no nível sobre a cabeça das criaturas. Acima do seu, elas batem mais forte e aguentam mais; abaixo, caem depressa.',
      'Cuidado além da paliçada. Se uma fera armar o bote, role para o lado. Ninguém bloqueia um lobo com a cara.',
      'Os marcos de pedra curam suas feridas e guardam seu progresso. Toque em cada um que encontrar.',
      'Ataque três vezes seguidas: o terceiro golpe sai mais forte. E quebre os barris: sempre sobra uma moeda esquecida.',
      'Equipamento Raro vale mais que Comum, e Épico vale mais que os dois. Na dúvida, olhe o número de Poder na Ficha.',
      'Bicho fraco demais para você quase não ensina nada. Quer subir de nível? Procure os que têm o seu nível ou mais, e não deixe missão para trás.'
    ]
  },
  mira: {
    early: ['Você ainda nem acertou as coisas com a guarda da vila. Resolva o que o Tomé pediu e volte: tenho serviço para quem já sabe segurar uma arma.'],
    after: ['A lagoa está quieta de novo. Do outro lado da ponte as coisas mordem mais forte: confira o seu nível antes de ir.']
  },
  ravi: {
    early: ['Alto lá. Deste lado do rio os bichos são mais fortes do que você parece aguentar. Termine o que deve na outra margem e volte.'],
    after: ['Ao norte da bifurcação, depois da matilha, há uma clareira escondida. Dizem que tem um baú lá. Eu não fui ver.']
  },
  celia: {
    early: ['Estas ruínas não são lugar para quem ainda está aprendendo. Volte quando o batedor Ravi disser que você está pronto.'],
    after: ['Rezo por você daqui de cima. Lá embaixo, ouça Sir Aldric.']
  },
  aldric: {
    early: ['Vivo… e apressado. Ainda não é a hora de falarmos.'],
    after: ['Está feito. Posso enfim largar o posto. Obrigado, viajante.']
  },
  nilo: {
    early: ['Daqui para dentro é pântano, e o lodo anda sozinho. Volte depois de acertar as contas com o Barão: isto não é serviço para aprendiz.'],
    after: ['O remo voltou a entrar na água sem grudar. Se as brumas fecharem de novo, eu aviso.']
  },
  dalva: {
    early: ['Chá de raiz-de-bruma para quem tem pressa: nenhum. Fale antes com o Nilo, no cais.'],
    after: ['As ervas voltaram a crescer do lado certo. Leve um ramo para a subida da serra.']
  },
  hilda: {
    early: ['A serra não é passeio. Limpe primeiro o que a Anciã pediu lá embaixo e depois suba.'],
    after: ['Meus batedores voltaram a subir a encosta. A serra deve isso a você.']
  },
  orin: {
    early: ['Quem sobe sem a palavra da Capitã Hilda não passa desta torre. Desça e fale com ela.'],
    after: ['Trinta invernos de vigia, e este é o primeiro em que eu durmo a noite inteira.']
  },
  jussara: {
    early: ['Porto Sal não recebe passeio. Se a Anciã Ysolde mandar você, eu converso.'],
    after: ['Os barcos voltaram para a água. Peixe fresco amanhã, se o mar deixar.']
  },
  tobias: {
    early: ['Sem óleo não há luz, e sem luz eu não tenho assunto. Fale com a Jussara, em Porto Sal.'],
    after: ['Toda noite eu conto os navios que passam inteiros. Ontem foram três.']
  },
  ulla: {
    early: ['A forja não atende quem ainda deve serviço na costa. Resolva o mar primeiro.'],
    after: ['O ferro daqui tempera sozinho. Só tome cuidado com o lugar onde senta.']
  },
  dimas: {
    early: ['Posto fechado para quem não falou com a Ulla. Ordens minhas, que sou o único aqui.'],
    after: ['Pela primeira vez em anos, o turno da noite é só olhar as estrelas.']
  },
  bento: 'Aço bom não se faz com pressa. O que vai ser?'
};
