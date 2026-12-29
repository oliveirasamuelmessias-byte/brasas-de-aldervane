'use strict';
/* ============================================================
   Mundo: geração do mapa, colisão e busca de caminho.
   (Sem nada de desenho aqui: quem desenha é o render3d.js.)
   O mapa é gerado por código (determinístico): vila a oeste,
   bosque cortado por um rio, ruínas a leste e a cripta ao sul.
   ============================================================ */

const World = {
  ground: null, block: null,
  props: [],      // casas, bigorna
  torches: [],    // {x,y} em px de mundo
  doorTiles: [],  // ladrilhos da porta da cripta
  barrels: [],    // ladrilhos com barril quebrável
  start: { x: 12.5 * TILE, y: 33.5 * TILE }
};

const tIdx = (x, y) => y * MAP_W + x;
const inMap = (x, y) => x >= 0 && y >= 0 && x < MAP_W && y < MAP_H;
const groundAt = (x, y) => inMap(x, y) ? World.ground[tIdx(x, y)] : G_FOREST;
const blockAt = (x, y) => inMap(x, y) ? World.block[tIdx(x, y)] : B_TREE;
function solidTile(x, y) {
  if (!inMap(x, y)) return true;
  const i = tIdx(x, y);
  return World.block[i] !== B_NONE || World.ground[i] === G_WATER;
}
// Projéteis passam sobre água e objetos baixos, mas não por árvore ou parede
function shotBlocked(px, py) {
  const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
  if (!inMap(tx, ty)) return true;
  const b = World.block[tIdx(tx, ty)];
  return b !== B_NONE && b !== B_OBJ;
}

function genWorld() {
  const g = new Uint8Array(MAP_W * MAP_H).fill(G_FOREST);
  const b = new Uint8Array(MAP_W * MAP_H).fill(B_TREE);
  World.ground = g; World.block = b;
  World.props = []; World.torches = []; World.doorTiles = []; World.barrels = [];
  const inb = (x, y) => x >= 1 && y >= 1 && x < MAP_W - 1 && y < MAP_H - 1;
  const open = (x, y, ground) => { if (inb(x, y)) { b[tIdx(x, y)] = B_NONE; g[tIdx(x, y)] = ground; } };
  const put = (x, y, block) => { if (inb(x, y)) b[tIdx(x, y)] = block; };

  // Mancha orgânica (clareira)
  function blob(cx, cy, rx, ry, ground, rough) {
    rough = rough == null ? 0.22 : rough;
    for (let y = Math.floor(cy - ry - 1); y <= cy + ry + 1; y++)
      for (let x = Math.floor(cx - rx - 1); x <= cx + rx + 1; x++) {
        const dx = (x - cx) / rx, dy = (y - cy) / ry;
        const n = (hash2(x * 3 + 7, y * 5 + 11) - 0.5) * rough * 2;
        if (dx * dx + dy * dy < 1 + n) open(x, y, ground);
      }
  }
  // Estrada de terra com margem de grama
  function road(pts) {
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
      const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2);
      for (let s = 0; s <= n; s++) {
        const x = lerp(x0, x1, s / n), y = lerp(y0, y1, s / n);
        for (let oy = -4; oy <= 4; oy++) for (let ox = -4; ox <= 4; ox++) {
          const tx = Math.round(x + ox), ty = Math.round(y + oy);
          if (!inb(tx, ty)) continue;
          const d = Math.hypot(tx - x, ty - y);
          if (d <= 2.9 + (hash2(tx, ty) - 0.5) && b[tIdx(tx, ty)] === B_TREE) open(tx, ty, G_GRASS);
          if (d <= 1.15) { b[tIdx(tx, ty)] = B_NONE; g[tIdx(tx, ty)] = G_DIRT; }
        }
      }
    }
  }
  const rect = (x0, y0, x1, y1, fn) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) fn(x, y); };

  /* ----- Vila ----- */
  blob(14, 32, 11, 9, G_GRASS, 0.12);
  blob(14, 32, 4, 3, G_DIRT, 0.1);

  /* ----- Bosque: clareiras e estradas ----- */
  blob(30, 24, 5, 4, G_GRASS);    // C1 gosmas
  blob(32, 37, 5, 4, G_GRASS);    // C2 lagoa
  blob(49, 24, 6, 4, G_GRASS);    // C3 lobos
  blob(51, 40, 6, 4, G_GRASS);    // C4 acampamento goblin
  blob(48, 14, 5, 4, G_GRASS);    // C5 clareira escondida
  road([[14, 32], [24, 32], [31, 30], [40, 30], [47, 31], [54, 33], [61, 30]]);
  road([[31, 30], [30, 26]]);
  road([[32, 31], [32, 35]]);
  road([[48, 31], [49, 26]]);
  road([[52, 33], [51, 38]]);
  road([[49, 22], [48, 16]]);
  blob(34, 36, 2.2, 1.5, G_WATER, 0.1);   // lagoa

  /* ----- Rio (norte-sul) com ponte onde cruza a estrada ----- */
  for (let y = 1; y < MAP_H - 1; y++) {
    if (y >= 40) break;   // o rio some sob a rocha da cripta ao sul
    const cx = 40 + Math.round(Math.sin(y * 0.23) * 2.2 + Math.sin(y * 0.071 + 1) * 1.5);
    for (let x = cx; x <= cx + 1; x++) {
      const i = tIdx(x, y);
      if (g[i] === G_DIRT) { g[i] = G_BRIDGE; b[i] = B_NONE; }
      else { g[i] = G_WATER; b[i] = B_NONE; }
    }
    for (const x of [cx - 1, cx + 2]) {
      const i = tIdx(x, y);
      if (b[i] === B_TREE && hash2(x, y + 99) < 0.55) open(x, y, G_GRASS);
    }
  }
  // o rio termina numa lagoa
  blob(41, 41, 2.6, 2, G_WATER, 0.1);

  /* ----- Ruínas ----- */
  rect(62, 11, 89, 39, (x, y) => open(x, y, G_STONE));
  rect(62, 11, 89, 39, (x, y) => {   // muralha externa, quebrada
    if (x === 62 || x === 89 || y === 11 || y === 39) put(x, y, hash2(x * 7, y * 3) < 0.22 ? B_ROCK : B_WALL);
  });
  for (let y = 29; y <= 31; y++) open(62, y, G_STONE);            // entrada oeste
  for (let x = 63; x <= 88; x++) if (![66, 67, 75, 76, 77, 84, 85].includes(x)) put(x, 24, B_WALL);
  for (let y = 25; y <= 38; y++) { if (![30, 31, 36].includes(y)) put(70, y, B_WALL); if (![28, 29, 35].includes(y)) put(80, y, B_WALL); }
  for (const [x, y] of [[66, 15], [66, 20], [85, 15], [85, 20], [72, 13], [79, 13], [72, 22], [79, 22]]) put(x, y, B_PILLAR);

  /* ----- Cripta: rocha maciça com salas escavadas ----- */
  rect(60, 40, MAP_W - 1, MAP_H - 1, (x, y) => { g[tIdx(x, y)] = G_CRYPT; b[tIdx(x, y)] = B_WALL; });
  const room = (x0, y0, x1, y1) => rect(x0, y0, x1, y1, (x, y) => open(x, y, G_CRYPT));
  room(72, 39, 74, 46);     // escada
  room(65, 47, 81, 54);     // salão 1
  room(82, 50, 85, 51);
  room(86, 45, 96, 56);     // salão 2
  room(90, 57, 92, 58);
  room(82, 59, 100, 66);    // câmara do barão
  for (const [x, y] of [[68, 49], [68, 52], [78, 49], [78, 52], [89, 48], [93, 48], [89, 53], [93, 53], [85, 61], [97, 61], [85, 65], [97, 65]]) put(x, y, B_PILLAR);
  for (let x = 72; x <= 74; x++) { put(x, 41, B_DOOR); World.doorTiles.push([x, 41]); }

  /* ----- Casas e objetos da vila ----- */
  const houses = [[7, 27, 4, 2, 0], [17, 26, 4, 2, 1], [6, 36, 4, 2, 2], [18, 37, 4, 2, 0]];
  for (const [hx, hy, w, h, v] of houses) {
    rect(hx - 1, hy - 1, hx + w, hy + h + 1, (x, y) => { if (b[tIdx(x, y)] === B_TREE) open(x, y, G_GRASS); });
    rect(hx, hy, hx + w - 1, hy + h - 1, (x, y) => put(x, y, B_HOUSE));
    World.props.push({ kind: 'house', tx: hx, ty: hy, w, h, v });
  }
  put(20, 29, B_OBJ); World.props.push({ kind: 'anvil', tx: 20, ty: 29 });

  /* ----- Reservas: nada de pedra ou árvore solta em cima de coisa importante ----- */
  const reserved = new Set();
  const reserve = (x, y, r) => { for (let oy = -r; oy <= r; oy++) for (let ox = -r; ox <= r; ox++) reserved.add(tIdx(x + ox, y + oy)); };
  reserve(12, 33, 1);
  for (const s of SPAWNS) reserve(s[1], s[2], 1);
  for (const o of [...CHESTS, ...WAYSTONES, ...NPCS]) reserve(o.tx, o.ty, 1);
  for (const n of NPCS) for (const s of n.spots || []) reserve(s[1], s[2], 1);
  for (const [x, y] of BARRELS) reserve(x, y, 0);

  /* ----- Árvores e pedras soltas nas clareiras, entulho nas ruínas ----- */
  const openNeighbors = (x, y) => { let n = 0; for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) if ((ox || oy) && !solidTile(x + ox, y + oy)) n++; return n; };
  const scatter = [];
  for (let y = 2; y < MAP_H - 2; y++) for (let x = 26; x < MAP_W - 2; x++) {
    const i = tIdx(x, y);
    if (b[i] !== B_NONE || reserved.has(i)) continue;
    const h = hash2(x * 13 + 5, y * 17 + 3);
    if (g[i] === G_GRASS && x < 61 && openNeighbors(x, y) === 8) { if (h < 0.035) scatter.push([i, B_TREE]); else if (h < 0.06) scatter.push([i, B_ROCK]); }
    if (g[i] === G_STONE && openNeighbors(x, y) === 8 && h < 0.035) scatter.push([i, B_ROCK]);
  }
  for (const [i, t] of scatter) b[i] = t;

  /* ----- Objetos interativos ocupam o ladrilho ----- */
  for (const o of [...CHESTS, ...WAYSTONES, ...NPCS.filter(n => !n.ghost)]) {   // fantasmas não bloqueiam o caminho
    for (const [ox, oy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const i = tIdx(o.tx + ox, o.ty + oy);
      if (b[i] === B_TREE || b[i] === B_ROCK) { b[i] = B_NONE; if (g[i] === G_FOREST) g[i] = G_GRASS; }
    }
    b[tIdx(o.tx, o.ty)] = B_OBJ;
  }
  for (const s of SPAWNS) { const i = tIdx(s[1], s[2]); if (b[i] === B_TREE || b[i] === B_ROCK) { b[i] = B_NONE; if (g[i] === G_FOREST) g[i] = G_GRASS; } }

  /* ----- Barris: só em chão livre, e nunca fechando uma passagem ----- */
  for (const [x, y] of BARRELS) {
    const i = tIdx(x, y);
    if (!inb(x, y) || b[i] !== B_NONE || g[i] === G_WATER || g[i] === G_BRIDGE) continue;
    b[i] = B_OBJ; World.barrels.push({ tx: x, ty: y });
  }

  /* ----- Tochas nas paredes viradas para o sul ----- */
  for (let y = 1; y < MAP_H - 2; y++) for (let x = 1; x < MAP_W - 1; x++) {
    const i = tIdx(x, y);
    if ((b[i] !== B_WALL && b[i] !== B_PILLAR) || solidTile(x, y + 1)) continue;
    const crypt = g[i] === G_CRYPT;
    const h = hash2(x * 31 + 1, y * 29 + 7);
    if (b[i] === B_PILLAR ? crypt : (h < (crypt ? 0.26 : 0.1) && b[tIdx(x - 1, y)] !== B_PILLAR))
      World.torches.push({ x: (x + 0.5) * TILE, y: (y + 1) * TILE - 12 });
  }
}

/* ---------- colisão ---------- */
function circleSolid(x, y, r) {
  const x0 = Math.floor((x - r) / TILE), x1 = Math.floor((x + r) / TILE);
  const y0 = Math.floor((y - r) / TILE), y1 = Math.floor((y + r) / TILE);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    if (!solidTile(tx, ty)) continue;
    const cx = clamp(x, tx * TILE, (tx + 1) * TILE), cy = clamp(y, ty * TILE, (ty + 1) * TILE);
    const dx = x - cx, dy = y - cy;
    if (dx * dx + dy * dy < r * r) return true;
  }
  return false;
}
// Move um corpo eixo por eixo; devolve true se bateu em algo
function moveBody(e, dx, dy) {
  const r = e.cr || e.r;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 6));
  const sx = dx / steps, sy = dy / steps;
  let hit = false;
  for (let i = 0; i < steps; i++) {
    if (sx) { e.x += sx; if (circleSolid(e.x, e.y, r)) { e.x -= sx; hit = true; } }
    if (sy) { e.y += sy; if (circleSolid(e.x, e.y, r)) { e.y -= sy; hit = true; } }
  }
  return hit;
}
function hasLOS(ax, ay, bx, by, shots) {
  const d = Math.hypot(bx - ax, by - ay), n = Math.ceil(d / 14);
  for (let i = 1; i < n; i++) {
    const x = ax + (bx - ax) * i / n, y = ay + (by - ay) * i / n;
    if (shots ? shotBlocked(x, y) : solidTile(Math.floor(x / TILE), Math.floor(y / TILE))) return false;
  }
  return true;
}
// Ponto livre mais próximo de (x,y) num anel de raio dado; usado em teleportes e invocações
function freeSpotNear(x, y, radius, r) {
  for (let k = 0; k < 14; k++) {
    const a = Math.random() * Math.PI * 2, px = x + Math.cos(a) * radius, py = y + Math.sin(a) * radius;
    if (!circleSolid(px, py, r + 2) && hasLOS(x, y, px, py)) return { x: px, y: py };
  }
  return null;
}

/* ---------- campo de fluxo: distância em ladrilhos até o herói ---------- */
const Flow = { d: new Int16Array(MAP_W * MAP_H), q: new Int32Array(MAP_W * MAP_H) };
// Parte de um herói ou de dois (jogo em dupla): cada ladrilho guarda a distância até o herói mais próximo
function computeFlow(px, py, qx, qy) {
  const d = Flow.d, q = Flow.q;
  d.fill(-1);
  let h = 0, t = 0;
  const seed = (x, y) => {
    const sx = Math.floor(x / TILE), sy = Math.floor(y / TILE);
    if (!inMap(sx, sy) || d[tIdx(sx, sy)] === 0) return;
    q[t++] = tIdx(sx, sy); d[tIdx(sx, sy)] = 0;
  };
  seed(px, py);
  if (qx != null) seed(qx, qy);
  while (h < t) {
    const i = q[h++], dd = d[i];
    if (dd >= 30) continue;
    const x = i % MAP_W, y = (i / MAP_W) | 0;
    if (x > 0 && d[i - 1] < 0 && !solidTile(x - 1, y)) { d[i - 1] = dd + 1; q[t++] = i - 1; }
    if (x < MAP_W - 1 && d[i + 1] < 0 && !solidTile(x + 1, y)) { d[i + 1] = dd + 1; q[t++] = i + 1; }
    if (y > 0 && d[i - MAP_W] < 0 && !solidTile(x, y - 1)) { d[i - MAP_W] = dd + 1; q[t++] = i - MAP_W; }
    if (y < MAP_H - 1 && d[i + MAP_W] < 0 && !solidTile(x, y + 1)) { d[i + MAP_W] = dd + 1; q[t++] = i + MAP_W; }
  }
}
const DIRS8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
function flowDir(e) {
  const tx = Math.floor(e.x / TILE), ty = Math.floor(e.y / TILE);
  if (!inMap(tx, ty)) return null;
  const d = Flow.d;
  let best = d[tIdx(tx, ty)];
  if (best < 0) return null;
  let bx = tx, by = ty;
  for (const [ox, oy] of DIRS8) {
    const nx = tx + ox, ny = ty + oy;
    if (!inMap(nx, ny)) continue;
    const v = d[tIdx(nx, ny)];
    if (v < 0 || v >= best) continue;
    if (ox && oy && (solidTile(tx + ox, ty) || solidTile(tx, ty + oy))) continue;
    best = v; bx = nx; by = ny;
  }
  if (bx === tx && by === ty) return null;
  const gx = (bx + 0.5) * TILE - e.x, gy = (by + 0.5) * TILE - e.y, l = Math.hypot(gx, gy) || 1;
  return { x: gx / l, y: gy / l };
}

/* ---------- zonas ---------- */
const ZONES = {
  vila: { name: 'Vila de Aldervane', dark: 0, tier: 1 },
  bosque: { name: 'Bosque Sussurrante', dark: 0.1, tier: 1 },
  ruinas: { name: 'Ruínas da Fortaleza', dark: 0.24, tier: 2 },
  cripta: { name: 'Cripta de Aldervane', dark: 0.8, tier: 3 }
};
function zoneAt(px, py) {
  const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
  const g = groundAt(tx, ty);
  if (g === G_CRYPT) return 'cripta';
  if (g === G_STONE) return 'ruinas';
  if (tx < 26) return 'vila';
  return 'bosque';
}
