'use strict';
/* ============================================================
   Brasas de Aldervane — dados e utilidades
   Tudo que é "número de design" mora aqui: classes, inimigos,
   itens, textos e constantes. Mexa à vontade para rebalancear.
   Distâncias em "px de jogo": 40 px = 1 ladrilho = 1 unidade 3D.
   ============================================================ */

const TILE = 40;
const MAP_W = 104, MAP_H = 68;

// Tipos de chão
const G_GRASS = 0, G_FOREST = 1, G_DIRT = 2, G_WATER = 3, G_BRIDGE = 4, G_STONE = 5, G_CRYPT = 6;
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
    hp: 120, mp: 30, dmg: 10, def: 2, crit: 5, spd: 185, mpRegen: 2.5,
    desc: 'Espada e escudo. Aguenta pancada e resolve de perto.'
  },
  mago: {
    name: 'Mago', model: 'Mago', attack: 'bolt', s1: 'nova', s2: 'fire',
    hp: 80, mp: 70, dmg: 8.5, def: 0, crit: 5, spd: 185, mpRegen: 4.5,
    desc: 'Cajado e grimório. Frágil, mas castiga de longe.'
  },
  arqueiro: {
    name: 'Arqueiro', model: 'Arqueiro', attack: 'arrow', s1: 'volley', s2: 'pierce',
    hp: 95, mp: 40, dmg: 8, def: 0, crit: 12, spd: 202, mpRegen: 3,
    desc: 'Arco longo. Ligeiro, certeiro e difícil de alcançar.'
  }
};
const SKILLS = {
  spin: { name: 'Redemoinho', cost: 12, cd: 4, desc: 'Gira a lâmina e acerta todos em volta.' },
  charge: { name: 'Investida', cost: 14, cd: 5, desc: 'Avança com o escudo, atravessa e derruba quem estiver na frente.' },
  nova: { name: 'Nova Arcana', cost: 16, cd: 5, desc: 'Explosão em volta do mago que empurra os inimigos.' },
  fire: { name: 'Brasa', cost: 18, cd: 1.4, desc: 'Bola de fogo que explode ao acertar.' },
  volley: { name: 'Rajada', cost: 12, cd: 3.5, desc: 'Cinco flechas em leque.' },
  pierce: { name: 'Flecha Perfurante', cost: 16, cd: 4.5, desc: 'Flecha pesada que atravessa todos na linha.' }
};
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
  ogro:      { name: 'Grumak, o Carcereiro', lvl: 5, hp: 440, dmg: 26, spd: 78, r: 27, xp: 160, gold: [60, 80],  aggro: 340, ai: 'ogre',   tier: 2, boss: true, unique: 'ogro' },
  morvath:   { name: 'Morvath, o Barão Sem Túmulo', lvl: 7, hp: 950, dmg: 28, spd: 92, r: 24, xp: 400, gold: [150, 200], aggro: 400, ai: 'boss', tier: 3, boss: true, unique: 'boss' }
};
// Quanto cada nível acima (ou abaixo) do nível da tabela muda o bicho
const ENEMY_STEP = { hp: 0.15, dmg: 0.08, xp: 0.12 };
function enemyStats(type, lvl) {
  const d = ENEMIES[type]; lvl = lvl || d.lvl;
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
  ['morvath', 91, 63, 7]
];
const SUMMON_LVL = 5;   // nível dos caídos que Morvath ergue

// Baús: id, ladrilho, tier do saque, raridade mínima
const CHESTS = [
  { id: 'c1', tx: 33, ty: 39, tier: 1, minRar: 0 },
  { id: 'c2', tx: 53, ty: 42, tier: 1, minRar: 1 },
  { id: 'c3', tx: 48, ty: 12, tier: 2, minRar: 1 },
  { id: 'c4', tx: 87, ty: 28, tier: 2, minRar: 1 },
  { id: 'c5', tx: 64, ty: 13, tier: 2, minRar: 1 },
  { id: 'c6', tx: 95, ty: 55, tier: 3, minRar: 2 }
];

// Barris quebráveis (ladrilhos). Só entram os que caírem em chão livre.
const BARRELS = [
  [11, 28], [16, 27], [21, 27], [10, 36], [17, 38], [16, 34],
  [50, 42], [54, 41], [48, 41], [50, 13], [46, 13], [59, 29], [44, 33],
  [63, 25], [69, 25], [69, 38], [71, 25], [79, 38], [81, 38], [88, 25], [88, 38], [63, 12], [88, 12], [88, 23], [71, 37],
  [65, 47], [81, 47], [65, 54], [81, 54], [86, 45], [96, 45], [86, 56], [96, 56],
  [82, 59], [100, 59], [82, 66], [100, 66]
];

// Marcos de pedra: curam, salvam e viram ponto de retorno
const WAYSTONES = [
  { id: 'w0', tx: 14, ty: 32, name: 'Praça da Vila' },
  { id: 'w1', tx: 45, ty: 29, name: 'Ponte do Bosque' },
  { id: 'w2', tx: 64, ty: 28, name: 'Portão das Ruínas' },
  { id: 'w3', tx: 76, ty: 48, name: 'Antecâmara da Cripta' },
  { id: 'w4', tx: 88, ty: 56, name: 'Limiar do Barão' }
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
  { id: 'aldric', name: 'Sir Aldric, o Espectro', tx: 73, ty: 44, ghost: true, spots: [[0, 73, 44], [17, 88, 54]] }
];

/* ---------- itens ----------
   A força de um item vem do "grau": a raridade pesa mais que a região onde ele caiu.
   Grau = raridade × 3 + (tier − 1): de 0 (Comum da primeira região) a 8 (Épico da cripta).
   As faixas de cada grau nunca se cruzam, então qualquer Épico é melhor que qualquer Raro,
   e qualquer Raro é melhor que qualquer Comum do mesmo tipo. */
const RARITY = [
  { name: 'Comum', color: '#bbdeef' },
  { name: 'Raro', color: '#45ffdc' },
  { name: 'Épico', color: '#ff5c8a' }
];
// Chance de sair [Raro, Épico] conforme o tier da região: quanto mais fundo, melhor o saque
const RARITY_ODDS = [[0.22, 0.02], [0.30, 0.07], [0.38, 0.13]];
// Faixas [mínimo, máximo] por grau (0 a 8)
const ITEM_BANDS = {
  arma: {
    dmg: [[5, 6], [8, 9], [10, 11], [13, 14], [15, 17], [18, 20], [22, 24], [25, 28], [29, 33]],
    crit: [2, 2, 2, 4, 4, 4, 6, 6, 6]   // só espadas
  },
  armadura: {
    def: [[2, 2], [3, 3], [4, 4], [5, 6], [7, 7], [8, 9], [11, 11], [12, 13], [15, 16]],
    hp: [[10, 12], [14, 16], [18, 20], [24, 27], [30, 33], [36, 40], [46, 50], [54, 58], [64, 70]]
  },
  amuleto: {
    mp: [[10, 12], [14, 16], [18, 20], [24, 27], [30, 33], [36, 40], [46, 50], [54, 58], [64, 70]],
    crit: [2, 2, 3, 4, 5, 6, 8, 9, 11],
    hp: [0, 0, 0, 8, 12, 16, 22, 28, 36]
  }
};
const ITEM_VALUE = [12, 18, 26, 40, 55, 75, 110, 150, 200];   // preço de venda por grau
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
const itemGrade = it => clamp(it.rar | 0, 0, 2) * 3 + clamp((it.tier | 0) - 1, 0, 2);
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
  const rar = Math.min(Math.max(roll < epic ? 2 : roll < epic + rare ? 1 : 0, minRar || 0), maxRar == null ? 2 : maxRar);
  const it = { id: 'i' + Date.now().toString(36) + (_itemSeq++).toString(36), slot, tier, rar, q: Math.random(), name: '', model: '', dmg: 0, def: 0, hp: 0, mp: 0, crit: 0, value: 0 };
  if (slot === 'arma') [it.name, it.model] = pick(ITEM_NAMES.arma[tier - 1]);
  else if (slot === 'armadura') { it.name = pick(ITEM_NAMES.armadura[tier - 1]); it.model = 'Escudo'; }
  else { it.name = pick(ITEM_NAMES.amuleto[tier - 1]); it.model = 'Gema'; }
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
const XP_TABLE = [90, 170, 300, 470, 680, 950, 1300, 1750, 2300];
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
      'Aldervane deve a você mais do que ouro. Leve isto: estava guardado para quem voltasse.'] },
  { id: 'fim', t: 'end', text: 'Aldervane está livre. Explore à vontade.' }
];

// O que cada um diz fora da sua vez: antes (early) e depois (after) da parte dele na trilha
const NPC_LINES = {
  ysolde: {
    after: ['A estrada ensina um degrau por vez. Quem pula degrau, tropeça.'],
    end: ['O céu voltou a ser só céu. Descanse, ou caminhe: a estrada agora é sua.']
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
  bento: 'Aço bom não se faz com pressa. O que vai ser?'
};
