'use strict';
/* ============================================================
   Mundo: geração do mapa, colisão e busca de caminho.
   (Sem nada de desenho aqui: quem desenha é o render3d.js.)
   O mapa é gerado por código (determinístico): vila a oeste,
   bosque cortado por um rio, ruínas a leste e a cripta ao sul.
   Segundo capítulo: pântano a sudoeste e serra nevada a noroeste.
   Terceiro capítulo: a costa ao sul do pântano e o ermo de cinzas ao sul da cripta.
   A leste de tudo, rocha maciça: é nela que ficam as masmorras das fendas.
   ============================================================ */

const World = {
  ground: null, block: null,
  props: [],      // casas, bigorna
  torches: [],    // {x,y} em px de mundo
  doorTiles: [],  // ladrilhos da porta da cripta
  barrels: [],    // ladrilhos com barril quebrável
  start: { x: 12.5 * TILE, y: 33.5 * TILE }
};

// Biomas do segundo e do terceiro capítulos. Vale também para a mata em volta das clareiras (cor do chão e tipo de árvore).
function biomeAt(tx, ty) {
  if (tx >= OLD_W) return null;
  if (ty >= OLD_H) return tx <= 60 ? 'costa' : 'ermo';
  if (ty >= 44 && tx <= 58) return 'pantano';
  if (ty <= 19 && tx <= 35) return 'serra';
  return null;
}
const tIdx = (x, y) => y * MAP_W + x;
const inMap = (x, y) => x >= 0 && y >= 0 && x < MAP_W && y < MAP_H;
const groundAt = (x, y) => inMap(x, y) ? World.ground[tIdx(x, y)] : G_FOREST;
const blockAt = (x, y) => inMap(x, y) ? World.block[tIdx(x, y)] : B_TREE;
function solidTile(x, y) {
  if (!inMap(x, y)) return true;
  const i = tIdx(x, y);
  return World.block[i] !== B_NONE || World.ground[i] === G_WATER || World.ground[i] === G_LAVA;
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
  // Estrada de terra com margem de grama. Nas trilhas do pântano e da serra o chão é o do lugar,
  // e onde a trilha cruza uma poça ela vira passarela de tábuas.
  function road(pts, ground, margin) {
    ground = ground == null ? G_DIRT : ground; margin = margin == null ? G_GRASS : margin;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
      const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2);
      for (let s = 0; s <= n; s++) {
        const x = lerp(x0, x1, s / n), y = lerp(y0, y1, s / n);
        for (let oy = -4; oy <= 4; oy++) for (let ox = -4; ox <= 4; ox++) {
          const tx = Math.round(x + ox), ty = Math.round(y + oy);
          if (!inb(tx, ty)) continue;
          const d = Math.hypot(tx - x, ty - y);
          if (d <= 2.9 + (hash2(tx, ty) - 0.5) && b[tIdx(tx, ty)] === B_TREE) open(tx, ty, margin);
          if (d <= 1.15) { const i = tIdx(tx, ty); b[i] = B_NONE; g[i] = ground !== G_DIRT && (g[i] === G_WATER || g[i] === G_BRIDGE) ? G_BRIDGE : ground; }
        }
      }
    }
  }
  const rect = (x0, y0, x1, y1, fn) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) fn(x, y); };
  const biomeGround = (x, y) => { const bi = biomeAt(x, y); return bi === 'pantano' ? G_MUD : bi === 'serra' ? G_SNOW : bi === 'costa' ? G_SAND : bi === 'ermo' ? G_ASH : G_GRASS; };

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
  rect(60, 40, OLD_W - 1, OLD_H - 1, (x, y) => { g[tIdx(x, y)] = G_CRYPT; b[tIdx(x, y)] = B_WALL; });
  const room = (x0, y0, x1, y1) => rect(x0, y0, x1, y1, (x, y) => open(x, y, G_CRYPT));
  room(72, 39, 74, 46);     // escada
  room(65, 47, 81, 54);     // salão 1
  room(82, 50, 85, 51);
  room(86, 45, 96, 56);     // salão 2
  room(90, 57, 92, 58);
  room(82, 59, 100, 66);    // câmara do barão
  for (const [x, y] of [[68, 49], [68, 52], [78, 49], [78, 52], [89, 48], [93, 48], [89, 53], [93, 53], [85, 61], [97, 61], [85, 65], [97, 65]]) put(x, y, B_PILLAR);
  for (let x = 72; x <= 74; x++) { put(x, 41, B_DOOR); World.doorTiles.push([x, 41]); }

  /* ----- Pântano das Brumas (sudoeste): clareiras de lama, poças e passarelas ----- */
  road([[14, 38], [14, 44]]);                      // sai pelo sul da vila
  road([[32, 39], [31, 44]]);                      // e pela lagoa
  blob(17, 50, 5.5, 3.5, G_MUD);                   // cais do Nilo
  blob(27, 55, 7.5, 5, G_MUD);                     // poças do lodo
  blob(39, 53, 5.2, 3.8, G_MUD, 0.12);             // ilha da erveira
  blob(46, 49, 6.5, 3.6, G_MUD);                   // ninho das bruxas
  blob(50, 61, 7.5, 4.3, G_MUD, 0.14);             // poço da Mãe do Lodo
  blob(8, 58, 4.5, 3.4, G_MUD);                    // recanto do baú
  for (const [x, y, rx, ry] of [[25, 58, 1.9, 1.2], [31, 52, 1.5, 1.1], [22, 46, 2.4, 1.2], [34, 59, 2.2, 1.4], [44, 55, 1.5, 1.1],
    [53, 53, 2.6, 1.3], [41, 63, 1.5, 1.3], [57, 58, 1.2, 1.8], [13, 62, 2, 1.3], [3, 55, 1.5, 2], [33, 47, 2, 1.2], [20, 60, 2.6, 1.5],
    [34.5, 54.5, 1.1, 3], [43, 57.5, 1.2, 2.2]]) blob(x, y, rx, ry, G_WATER, 0.1);
  for (const pts of [[[14, 44], [16, 48]], [[31, 44], [29, 51]], [[21, 51], [25, 53]], [[33, 55], [36, 54]], [[42, 52], [44, 50]], [[41, 56], [45, 59]], [[13, 52], [10, 56]]]) road(pts, G_MUD, G_MUD);

  /* ----- Serra do Vigia (noroeste): neve, a torre e o trono de gelo ----- */
  road([[14, 26], [14, 20]]);                      // sai pelo norte da vila
  blob(12, 16, 5, 2.8, G_SNOW);                    // acampamento da Hilda
  blob(23, 15, 6, 3, G_SNOW);                      // encosta dos lobos
  blob(18, 6, 3.6, 2.6, G_SNOW, 0.12);             // torre do vigia
  blob(30, 7, 4.5, 4.5, G_SNOW);                   // passo dos trolls
  blob(7, 6, 5.5, 3.8, G_SNOW, 0.14);              // trono de Hrimgar
  for (const pts of [[[14, 20], [13, 18]], [[16, 16], [18, 15]], [[21, 12], [19, 9]], [[21, 6], [26, 7]], [[10, 14], [8, 10]]]) road(pts, G_SNOW, G_SNOW);
  for (const [x, y] of [[16, 3], [17, 3], [19, 3], [20, 3], [15, 4], [21, 4]]) put(x, y, B_WALL);   // o que restou da torre
  for (const [x, y] of [[15, 5], [21, 5], [5, 4], [9, 4], [5, 8], [9, 8]]) put(x, y, B_PILLAR);      // pilares da torre e do trono

  /* ----- Costa dos Naufrágios (sul do pântano): areia, mar e destroços ----- */
  road([[27, 60], [26, 67]], G_MUD, G_MUD);        // desce das poças do lodo
  road([[26, 68], [24, 73]], G_SAND, G_SAND);
  blob(22, 77, 6.5, 4, G_SAND);                    // Porto Sal
  blob(40, 80, 6.5, 4, G_SAND);                    // enseada dos caranguejos
  blob(44, 88, 8, 3.5, G_SAND);                    // praia dos destroços
  blob(8, 84, 5, 4.5, G_SAND, 0.14);               // farol
  blob(54, 84, 5.5, 4.5, G_SAND, 0.14);            // convés do Almirante
  for (const pts of [[[24, 80], [24, 87]], [[28, 78], [34, 79]], [[42, 83], [44, 87]], [[16, 79], [11, 83]], [[51, 87], [54, 85]]]) road(pts, G_SAND, G_SAND);
  const seaY = x => 93 + Math.round(Math.sin(x * 0.21) * 1.3 + Math.sin(x * 0.07 + 2));   // linha da água
  for (let x = 0; x <= 59; x++) for (let y = seaY(x) - 5; y < MAP_H; y++) {
    const i = tIdx(x, y);
    if (y >= seaY(x)) { g[i] = G_WATER; b[i] = B_NONE; } else if (x >= 3 && x <= 58 && b[i] === B_TREE) open(x, y, G_SAND);   // faixa de praia
  }

  /* ----- Ermo de Cinzas (sul da cripta): basalto, brasas e poças de lava ----- */
  road([[59, 84], [64, 82]], G_ASH, G_ASH);        // sai do convés do Almirante
  blob(68, 80, 5, 4, G_ASH);                       // acampamento da forja
  blob(80, 76, 7, 4.5, G_ASH);                     // campo de brasas
  blob(78, 90, 7, 4, G_ASH);                       // veios de brasa
  blob(92, 84, 4.5, 3.5, G_ASH, 0.12);             // posto do último vigia
  blob(95, 92, 6, 4.5, G_ASH, 0.14);               // caldeira de Vorgrath
  blob(100, 73, 2.6, 2.2, G_ASH);                  // recanto do baú
  for (const [x, y, rx, ry] of [[74, 85, 2.2, 1.3], [87, 79, 1.5, 2], [85, 93, 2.2, 1.2], [70, 93, 2.6, 1.5], [90, 73, 2.4, 1.2], [102, 84, 1, 2.6], [64, 76, 1.6, 1.2],
    [89, 96, 1.4, 0.9], [101, 96, 1.2, 0.9]]) blob(x, y, rx, ry, G_LAVA, 0.1);
  for (const pts of [[[72, 79], [77, 77]], [[86, 77], [90, 82]], [[70, 84], [74, 89]], [[84, 89], [89, 86]], [[93, 87], [94, 89]], [[86, 75], [98, 73]]]) road(pts, G_ASH, G_ASH);

  /* ----- Rocha a leste: as masmorras das fendas ----- */
  rect(OLD_W, 0, MAP_W - 1, MAP_H - 1, (x, y) => { g[tIdx(x, y)] = G_CRYPT; b[tIdx(x, y)] = B_WALL; });
  for (const D of DUNGEONS) {
    const X = D.ox, Y = D.oy, gr = D.ground;
    rect(X - 1, Y - 1, X + 34, Y + 30, (x, y) => { if (inb(x, y)) g[tIdx(x, y)] = gr; });
    for (const [x0, y0, x1, y1] of D.rooms || []) rect(X + x0, Y + y0, X + x1, Y + y1, (x, y) => open(x, y, gr));
    for (const [cx, cy, rx, ry] of D.caves || []) blob(X + cx, Y + cy, rx, ry, gr, 0.16);
    for (const [x0, y0, x1, y1] of D.tunnels || []) {
      const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2);
      for (let s = 0; s <= n; s++) {
        const x = X + lerp(x0, x1, s / n), y = Y + lerp(y0, y1, s / n);
        for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) if (Math.hypot(Math.round(x + ox) - x, Math.round(y + oy) - y) <= 1.1) open(Math.round(x + ox), Math.round(y + oy), gr);
      }
    }
    for (const [x0, y0, x1, y1] of D.lava || []) rect(X + x0, Y + y0, X + x1, Y + y1, (x, y) => open(x, y, G_LAVA));
    for (const [x, y] of D.pillars || []) put(X + x, Y + y, B_PILLAR);
    for (const [x, y] of D.rocks || []) put(X + x, Y + y, B_ROCK);
  }

  /* ----- Casas e objetos da vila (e a cabana da erveira, a casa do porto e a forja do ermo) ----- */
  const houses = [[7, 27, 4, 2, 0], [17, 26, 4, 2, 1], [6, 36, 4, 2, 2], [18, 37, 4, 2, 0], [38, 50, 4, 2, 2], [17, 73, 4, 2, 1], [65, 76, 4, 2, 0]];
  for (const [hx, hy, w, h, v] of houses) {
    rect(hx - 1, hy - 1, hx + w, hy + h + 1, (x, y) => { if (b[tIdx(x, y)] === B_TREE) open(x, y, biomeGround(x, y)); });
    rect(hx, hy, hx + w - 1, hy + h - 1, (x, y) => put(x, y, B_HOUSE));
    World.props.push({ kind: 'house', tx: hx, ty: hy, w, h, v });
  }
  put(20, 29, B_OBJ); World.props.push({ kind: 'anvil', tx: 20, ty: 29 });
  // farol e cascos de navio da costa: ocupam o chão como as casas
  for (const [kind, hx, hy, w, h] of [['farol', 4, 80, 2, 2], ['wreck', 35, 89, 5, 2], ['wreck', 50, 80, 5, 2]]) {
    rect(hx - 1, hy - 1, hx + w, hy + h, (x, y) => { if (b[tIdx(x, y)] === B_TREE) open(x, y, G_SAND); });
    rect(hx, hy, hx + w - 1, hy + h - 1, (x, y) => put(x, y, B_HOUSE));
    World.props.push({ kind, tx: hx, ty: hy, w, h });
  }

  /* ----- Reservas: nada de pedra ou árvore solta em cima de coisa importante ----- */
  const reserved = new Set();
  const reserve = (x, y, r) => { for (let oy = -r; oy <= r; oy++) for (let ox = -r; ox <= r; ox++) reserved.add(tIdx(x + ox, y + oy)); };
  reserve(12, 33, 1);
  for (const s of SPAWNS) reserve(s[1], s[2], 1);
  for (const o of [...CHESTS, ...WAYSTONES, ...NPCS]) reserve(o.tx, o.ty, 1);
  for (const n of NPCS) for (const s of n.spots || []) reserve(s[1], s[2], 1);
  for (const [x, y] of BARRELS) reserve(x, y, 0);
  for (const [x, y] of RIFT_SPOTS) reserve(x, y, 1);
  for (const q of QUESTS) for (const [x, y] of q.spots || []) reserve(x, y, 1);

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
  for (let y = 2; y < MAP_H - 2; y++) for (let x = 2; x < OLD_W; x++) {   // troncos mortos no pântano, pinheiros e pedras na serra, coqueiros na costa, árvores queimadas no ermo
    const i = tIdx(x, y);
    if (b[i] !== B_NONE || reserved.has(i) || openNeighbors(x, y) !== 8) continue;
    const h = hash2(x * 13 + 5, y * 17 + 3);
    if (g[i] === G_MUD || g[i] === G_SNOW) { if (h < 0.045) scatter.push([i, B_TREE]); else if (h < 0.075) scatter.push([i, B_ROCK]); }
    else if (g[i] === G_SAND) { if (h < 0.02) scatter.push([i, B_TREE]); else if (h < 0.04) scatter.push([i, B_ROCK]); }
    else if (g[i] === G_ASH) { if (h < 0.03) scatter.push([i, B_TREE]); else if (h < 0.075) scatter.push([i, B_ROCK]); }
  }
  for (const [i, t] of scatter) b[i] = t;

  /* ----- Objetos interativos ocupam o ladrilho ----- */
  for (const o of [...CHESTS, ...WAYSTONES, ...NPCS.filter(n => !n.ghost)]) {   // fantasmas não bloqueiam o caminho
    for (const [ox, oy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const i = tIdx(o.tx + ox, o.ty + oy);
      if (b[i] === B_TREE || b[i] === B_ROCK) { b[i] = B_NONE; if (g[i] === G_FOREST) g[i] = biomeGround(o.tx + ox, o.ty + oy); }
    }
    b[tIdx(o.tx, o.ty)] = B_OBJ;
  }
  for (const s of [...SPAWNS, ...RIFT_SPOTS.map(p => [0, p[0], p[1]])]) { const i = tIdx(s[1], s[2]); if (b[i] === B_TREE || b[i] === B_ROCK) { b[i] = B_NONE; if (g[i] === G_FOREST) g[i] = biomeGround(s[1], s[2]); } }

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
    const crypt = g[i] === G_CRYPT || g[i] === G_ICE || g[i] === G_ASH;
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
  cripta: { name: 'Cripta de Aldervane', dark: 0.8, tier: 3 },
  pantano: { name: 'Pântano das Brumas', dark: 0.34, tier: 3 },
  serra: { name: 'Serra do Vigia', dark: 0.04, tier: 3 },
  costa: { name: 'Costa dos Naufrágios', dark: 0.05, tier: 3 },
  ermo: { name: 'Ermo de Cinzas', dark: 0.4, tier: 3 },
  fenda: { name: 'Fenda', dark: 0.7, tier: 3 }
};
function zoneAt(px, py) {
  const tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
  if (tx >= OLD_W) return 'fenda';
  const g = groundAt(tx, ty);
  if (g === G_CRYPT) return 'cripta';
  if (g === G_STONE) return 'ruinas';
  if (g === G_MUD || g === G_SNOW || g === G_BRIDGE || g === G_SAND || g === G_ASH || ty >= OLD_H) { const bi = biomeAt(tx, ty); if (bi) return bi; }   // ao sul tudo é costa ou ermo
  if (tx < 26) return 'vila';
  return 'bosque';
}
