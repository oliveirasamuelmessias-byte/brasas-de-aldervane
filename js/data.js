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
   ai: comportamento (ver AI em game.js) · tier: nível do saque */
const ENEMIES = {
  gosma:     { name: 'Gosma do Brejo',     hp: 26,  dmg: 8,  spd: 95,  r: 13, xp: 10,  gold: [1, 4],     aggro: 230, ai: 'hop',    tier: 1, light: true },
  lobo:      { name: 'Lobo Cinzento',      hp: 34,  dmg: 11, spd: 150, r: 13, xp: 16,  gold: [2, 5],     aggro: 300, ai: 'lunge',  tier: 1, light: true },
  goblin:    { name: 'Goblin Saqueador',   hp: 46,  dmg: 12, spd: 112, r: 12, xp: 20,  gold: [4, 9],     aggro: 270, ai: 'melee',  tier: 1, light: true, reach: 46, windup: 0.42 },
  arqueiro:  { name: 'Arqueiro Sombrio',   hp: 38,  dmg: 13, spd: 92,  r: 12, xp: 24,  gold: [4, 10],    aggro: 340, ai: 'ranged', tier: 2, light: true },
  esqueleto: { name: 'Cavaleiro Caído',    hp: 72,  dmg: 16, spd: 98,  r: 13, xp: 28,  gold: [5, 12],    aggro: 280, ai: 'melee',  tier: 2, reach: 52, windup: 0.5 },
  aparicao:  { name: 'Aparição',           hp: 54,  dmg: 18, spd: 128, r: 13, xp: 34,  gold: [6, 14],    aggro: 320, ai: 'blink',  tier: 3, light: true, reach: 48, windup: 0.34 },
  ogro:      { name: 'Grumak, o Carcereiro', hp: 440, dmg: 26, spd: 78, r: 27, xp: 160, gold: [60, 80],  aggro: 340, ai: 'ogre',   tier: 2, boss: true, unique: 'ogro' },
  morvath:   { name: 'Morvath, o Barão Sem Túmulo', hp: 950, dmg: 28, spd: 92, r: 24, xp: 400, gold: [150, 200], aggro: 400, ai: 'boss', tier: 3, boss: true, unique: 'boss' }
};

// Onde cada inimigo nasce (em ladrilhos)
const SPAWNS = [
  // Bosque, margem oeste
  ['gosma', 28, 24], ['gosma', 31, 25], ['gosma', 29, 27],
  ['gosma', 31, 36], ['gosma', 34, 38], ['lobo', 30, 39],
  // Bosque, margem leste
  ['lobo', 47, 23], ['lobo', 50, 25], ['lobo', 52, 23],
  ['goblin', 49, 39], ['goblin', 52, 41], ['goblin', 53, 39],
  ['goblin', 47, 13], ['goblin', 49, 15], ['lobo', 46, 15],
  ['goblin', 56, 32], ['goblin', 57, 30], ['arqueiro', 58, 33],
  // Ruínas: sala oeste, salão central, sala leste
  ['esqueleto', 65, 27], ['esqueleto', 67, 34], ['arqueiro', 66, 37],
  ['esqueleto', 74, 28], ['esqueleto', 77, 33], ['arqueiro', 73, 36], ['arqueiro', 78, 27],
  ['esqueleto', 83, 27], ['esqueleto', 86, 32], ['esqueleto', 84, 36], ['arqueiro', 87, 37],
  // Pátio do carcereiro
  ['ogro', 75, 17], ['goblin', 70, 19], ['goblin', 81, 19],
  // Cripta
  ['esqueleto', 68, 50], ['esqueleto', 78, 50], ['esqueleto', 73, 53], ['arqueiro', 66, 53],
  ['aparicao', 88, 47], ['aparicao', 94, 50], ['aparicao', 90, 54], ['arqueiro', 95, 46], ['arqueiro', 87, 54],
  ['morvath', 91, 63]
];

// Baús: id, ladrilho, tier do saque, raridade mínima
const CHESTS = [
  { id: 'c1', tx: 33, ty: 39, tier: 1, minRar: 0 },
  { id: 'c2', tx: 53, ty: 42, tier: 1, minRar: 1 },
  { id: 'c3', tx: 48, ty: 12, tier: 2, minRar: 1 },
  { id: 'c4', tx: 87, ty: 28, tier: 2, minRar: 1 },
  { id: 'c5', tx: 64, ty: 13, tier: 2, minRar: 0 },
  { id: 'c6', tx: 95, ty: 55, tier: 3, minRar: 1 }
];

// Barris quebráveis (ladrilhos). Só entram os que caírem em chão livre.
const BARRELS = [
  [11, 28], [16, 27], [21, 27], [10, 36], [17, 38], [16, 34],
  [50, 42], [54, 41], [48, 41], [50, 13], [46, 13], [59, 29], [44, 32],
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

const NPCS = [
  { id: 'ysolde', name: 'Anciã Ysolde', tx: 9, ty: 30 },
  { id: 'bento', name: 'Bento, o Ferreiro', tx: 18, ty: 29 },
  { id: 'tome', name: 'Guarda Tomé', tx: 22, ty: 30 }
];

/* ---------- itens ---------- */
const RARITY = [
  { name: 'Comum', mult: 1, color: '#bbdeef' },
  { name: 'Raro', mult: 1.45, color: '#45ffdc' },
  { name: 'Épico', mult: 2, color: '#ff5c8a' }
];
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
let _itemSeq = 0;
function makeItem(tier, minRar, slot) {
  slot = slot || pick(['arma', 'armadura', 'amuleto']);
  const roll = Math.random();
  let rar = roll < 0.07 ? 2 : roll < 0.32 ? 1 : 0;
  rar = Math.max(rar, minRar || 0);
  const m = RARITY[rar].mult, t = tier;
  const it = { id: 'i' + Date.now().toString(36) + (_itemSeq++).toString(36), slot, tier, rar, name: '', model: '', dmg: 0, def: 0, hp: 0, mp: 0, crit: 0 };
  if (slot === 'arma') {
    const [name, model] = pick(ITEM_NAMES.arma[t - 1]);
    it.name = name; it.model = model;
    it.dmg = Math.round((3 + t * 4 + randi(0, 2)) * m * (model === 'Machado' ? 1.12 : 1));
    if (model === 'Espada') it.crit = 2 + rar * 2;
  } else if (slot === 'armadura') {
    it.name = pick(ITEM_NAMES.armadura[t - 1]); it.model = 'Escudo';
    it.def = Math.round((1 + t * 2 + randi(0, 1)) * m); it.hp = Math.round((6 + t * 8) * m);
  } else {
    it.name = pick(ITEM_NAMES.amuleto[t - 1]); it.model = 'Gema';
    it.mp = Math.round((6 + t * 8) * m); it.crit = Math.round((1 + t) * m); if (rar > 0) it.hp = Math.round(t * 6 * m);
  }
  it.value = Math.round((8 + t * 10) * m * m);
  return it;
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

/* ---------- progressão ---------- */
const xpForLevel = lvl => Math.round(40 * Math.pow(1.35, lvl - 1));
const ATTRS = [
  { id: 'forca', name: 'Poder', desc: '+2,2 de dano no ataque básico' },
  { id: 'vigor', name: 'Vigor', desc: '+14 de vida máxima' },
  { id: 'arcano', name: 'Arcano', desc: '+8 de mana, técnicas mais fortes' },
  { id: 'agil', name: 'Agilidade', desc: '+1,5% de crítico, mais fôlego e passo' }
];
const BAG_SIZE = 12;
const POTION_PRICE = 25, POTION_MAX = 9;

/* ---------- missões ---------- */
const QUEST_TEXT = [
  'Fale com a Anciã Ysolde, na vila.',
  'Elimine criaturas no Bosque Sussurrante ({n}/6).',
  'Volte à Anciã Ysolde.',
  'Derrote Grumak no pátio norte das Ruínas e tome a chave.',
  'Abra a porta da Cripta, ao sul das Ruínas, e derrote Morvath.',
  'Aldervane está livre. Explore à vontade.'
];
// Para onde o ponto do mapa aponta em cada etapa (ladrilhos)
const QUEST_TARGET = [[9, 31], [30, 26], [9, 31], [75, 17], [73, 40], [9, 31]];

const DIALOGS = {
  ysolde: [
    { lines: ['Então é você quem viu as brasas no céu. Aldervane já foi uma fortaleza orgulhosa; hoje o Barão Morvath recusa o próprio túmulo, e a sombra dele apodrece o bosque.',
        'Antes de falar em cripta, mostre do que é capaz. Limpe o Bosque Sussurrante: seis criaturas a menos, e os lenhadores voltam a dormir.'], next: 1 },
    { lines: ['O bosque ainda sussurra. Volte quando seis criaturas tiverem caído.'] },
    { lines: ['Seis a menos. Tome: é pouco, mas é honesto.',
        'A entrada da cripta fica sob as ruínas, e a chave pende do cinto de Grumak, o carcereiro. É um ogro. Aprenda o ritmo do machado antes de chegar perto.'], next: 3, reward: { gold: 60, potions: 2 } },
    { lines: ['Grumak ronda o pátio norte das ruínas. Quando ele erguer o machado, saia de baixo.'] },
    { lines: ['Você tem a chave. A porta fica ao sul do salão central das ruínas. Que as brasas guardem seus passos.'] },
    { lines: ['Morvath enfim descansa. As brasas se apagaram, e o céu voltou a ser só céu. Aldervane deve a você mais do que ouro.'] }
  ],
  tome: [
    'Cuidado além da paliçada. Se uma fera armar o bote, role para o lado. Ninguém bloqueia um lobo com a cara.',
    'Os marcos de pedra curam suas feridas e guardam seu progresso. Toque em cada um que encontrar.',
    'Ataque três vezes seguidas: o terceiro golpe sai mais forte. E quebre os barris: sempre sobra uma moeda esquecida.'
  ],
  bento: 'Aço bom não se faz com pressa. O que vai ser?'
};
