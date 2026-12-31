/* ============================================================
   Renderizador 3D (three.js).
   Desenha o estado do jogo (game.js) usando os modelos do kit:
   heróis, baú, barril, poção, espada, machado e escudo.
   Convenções: 1 ladrilho = 1 unidade 3D · x do jogo -> +X ·
   y do jogo (sul) -> +Z · a câmera olha do sul para o norte.
   ============================================================ */
import * as THREE from '../vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';

const U = 1 / TILE;
const HS = 0.6;                       // escala dos heróis do kit
const FIG_S = 1.2;                    // os bonecos aparecem um pouco maiores que a área de colisão
const colCache = new Map();
const col = h => { let c = colCache.get(h); if (!c) { c = new THREE.Color(h); colCache.set(h, c); } return c; };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _c = new THREE.Color();

let renderer, scene, camera, sun, hemi, heroLight, bossLight, floatersEl;
const cam = { x: 14.5, z: 32.5, D: 15, tilt: 58 * Math.PI / 180 };
let frameN = 0, quality = 2, perfT = 0, perfN = 0;

/* ---------- modelos do kit ---------- */
const MODEL = {};
async function loadModels() {
  const loader = new GLTFLoader();
  for (const name of Object.keys(window.MODELS_B64 || {})) {
    const bin = atob(MODELS_B64[name]), buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    const gltf = await new Promise((res, rej) => loader.parse(buf.buffer, '', res, rej));
    gltf.scene.updateMatrixWorld(true);
    const parts = [];
    gltf.scene.traverse(o => {
      if (!o.isMesh) return;
      const g = o.geometry.clone().applyMatrix4(o.matrixWorld);
      const ng = g.index ? g.toNonIndexed() : g;
      parts.push({ mat: o.material.name, color: o.material.color.clone(), pos: ng.attributes.position.array, nor: ng.attributes.normal.array });
    });
    MODEL[name] = parts;
  }
}

// Junta peças (modelos do kit e formas simples) numa geometria só, pintada por vértice.
// "body" recebe luz; "glow" brilha sozinho (olhos, gemas, chamas).
class Builder {
  constructor() { this.body = []; this.glow = []; }
  static mat(o) {
    const s = o.s == null ? 1 : o.s;
    _e.set(...(o.r || [0, 0, 0])); _q.setFromEuler(_e);
    _p.set(...(o.p || [0, 0, 0])); Array.isArray(s) ? _s.set(...s) : _s.set(s, s, s);
    return new THREE.Matrix4().compose(_p, _q, _s);
  }
  add(geo, color, o = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.deleteAttribute('uv');
    g.applyMatrix4(Builder.mat(o));
    g.computeVertexNormals();
    const n = g.attributes.position.count, c = col(color), arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    (o.glow ? this.glow : this.body).push(g);
    return this;
  }
  // o.recolor: {materialOriginal: novaCor} · o.glow(mat,cx,cy,cz): o que brilha · o.keep(mat,cx,cy,cz,minY): filtro
  model(name, o = {}) {
    const m4 = Builder.mat(o);
    for (const part of MODEL[name]) {
      const src = part.pos, sn = part.nor, c = o.recolor && o.recolor[part.mat] ? col(o.recolor[part.mat]) : part.color;
      const bp = [], bn = [], gp = [], gn = [];
      for (let k = 0; k < src.length; k += 9) {
        const cx = (src[k] + src[k + 3] + src[k + 6]) / 3, cy = (src[k + 1] + src[k + 4] + src[k + 7]) / 3, cz = (src[k + 2] + src[k + 5] + src[k + 8]) / 3;
        if (o.keep && !o.keep(part.mat, cx, cy, cz, Math.min(src[k + 1], src[k + 4], src[k + 7]))) continue;
        const glow = o.glow ? o.glow(part.mat, cx, cy, cz) : part.mat === '45ffdc';
        const tp = glow ? gp : bp, tn = glow ? gn : bn;
        for (let v = 0; v < 9; v++) { tp.push(src[k + v]); tn.push(sn[k + v]); }
      }
      for (const [p, nrm, list] of [[bp, bn, this.body], [gp, gn, this.glow]]) {
        if (!p.length) continue;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
        const arr = new Float32Array(p.length);
        for (let i = 0; i < p.length; i += 3) { arr[i] = c.r; arr[i + 1] = c.g; arr[i + 2] = c.b; }
        g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
        g.applyMatrix4(m4);
        list.push(g);
      }
    }
    return this;
  }
  build() {
    const mk = l => l.length ? mergeGeometries(l, false) : null;
    return { body: mk(this.body), glow: mk(this.glow) };
  }
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const ico = (r, det) => new THREE.IcosahedronGeometry(r, det || 0);
const cone = (r, h, seg) => new THREE.ConeGeometry(r, h, seg || 6);
const cyl = (r0, r1, h, seg, open) => new THREE.CylinderGeometry(r0, r1, h, seg || 8, 1, !!open);
function prismG(w, h, d) {   // telhado de duas águas
  const x = w / 2, z = d / 2, A1 = [-x, 0, z], B1 = [-x, 0, -z], C1 = [-x, h, 0], A2 = [x, 0, z], B2 = [x, 0, -z], C2 = [x, h, 0];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([A1, A2, C2, A1, C2, C1, B2, B1, C1, B2, C1, C2, B1, A1, C1, A2, B2, C2].flat(), 3));
  return g;
}

/* ---------- materiais compartilhados ---------- */
const matBody = new THREE.MeshLambertMaterial({ vertexColors: true });
const matGlow = new THREE.MeshBasicMaterial({ vertexColors: true });
const matBody2 = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });   // peças vistas por dentro (tampa do baú)
const matBlob = new THREE.MeshBasicMaterial({ color: 0x0a0a18, transparent: true, opacity: 0.26, depthWrite: false });
const matSil = new THREE.MeshBasicMaterial({
  color: '#45ffdc', transparent: true, opacity: 0.38, depthFunc: THREE.GreaterDepth, depthWrite: false, fog: false,
  stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp
});
const decalMat = (color, opacity, extra) => new THREE.MeshBasicMaterial(Object.assign({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }, extra));
const blobGeo = new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2);

/* ---------- figuras: heróis, NPCs e inimigos ---------- */
const glowArq = (m, cx, cy, cz) => m === '45ffdc' || (m === 'ffb943' && cz > 0.385 && cy > 1);
const AXE_R = [0.45, Math.PI / 2, 0];
function chibi(b, o) {   // boneco simples no estilo do kit: rosto escuro, olhos acesos
  const leg = o.leg || '#532939';
  b.add(box(0.15, 0.22, 0.16), leg, { p: [-0.11, 0.11, 0] }).add(box(0.15, 0.22, 0.16), leg, { p: [0.11, 0.11, 0] });
  b.add(box(0.44, 0.36, 0.3), o.torso, { p: [0, 0.39, 0] });
  b.add(box(0.46, 0.07, 0.32), o.belt || '#35405b', { p: [0, 0.27, 0] });
  b.add(box(0.13, 0.28, 0.14), o.arm || o.torso, { p: [-0.3, 0.42, 0.03] }).add(box(0.13, 0.28, 0.14), o.arm || o.torso, { p: [0.3, 0.42, 0.03] });
  b.add(box(0.56, 0.46, 0.48), o.head, { p: [0, 0.82, 0] });
  b.add(box(0.42, 0.26, 0.05), '#141128', { p: [0, 0.8, 0.225] });
  b.add(box(0.09, 0.11, 0.04), o.eye, { p: [-0.1, 0.81, 0.25], glow: true }).add(box(0.09, 0.11, 0.04), o.eye, { p: [0.1, 0.81, 0.25], glow: true });
  return b;
}
function slimeFig(b, body, shine, eye) {
  b.add(ico(0.38, 1), body, { s: [1, 0.8, 1], p: [0, 0.29, 0] });
  b.add(ico(0.1, 0), shine, { p: [-0.12, 0.5, 0.08] });
  b.add(box(0.26, 0.2, 0.05), '#141128', { p: [0, 0.32, 0.335] });
  b.add(box(0.07, 0.1, 0.04), eye, { p: [-0.07, 0.33, 0.36], glow: true }).add(box(0.07, 0.1, 0.04), eye, { p: [0.07, 0.33, 0.36], glow: true });
}
function wolfFig(b, fur, back, dark, snout, eye) {
  b.add(box(0.36, 0.32, 0.74), fur, { p: [0, 0.42, -0.04] });
  b.add(box(0.38, 0.14, 0.4), back, { p: [0, 0.55, 0.14] });
  b.add(box(0.32, 0.3, 0.3), fur, { p: [0, 0.6, 0.44] });
  b.add(box(0.17, 0.14, 0.22), snout, { p: [0, 0.53, 0.66] });
  b.add(box(0.08, 0.06, 0.05), '#141128', { p: [0, 0.57, 0.78] });
  for (const sx of [-1, 1]) {
    b.add(cone(0.07, 0.18, 4), dark, { p: [sx * 0.1, 0.83, 0.4] });
    b.add(box(0.07, 0.06, 0.04), eye, { p: [sx * 0.09, 0.64, 0.6], glow: true });
    for (const sz of [-0.3, 0.24]) b.add(box(0.1, 0.28, 0.1), dark, { p: [sx * 0.13, 0.14, sz] });
  }
  b.add(box(0.1, 0.1, 0.34), back, { p: [0, 0.56, -0.52], r: [0.5, 0, 0] });
}
function ogreFig(b, o) {
  const skin = o.skin;
  for (const sx of [-1, 1]) {
    b.add(box(0.32, 0.42, 0.34), o.cloth, { p: [sx * 0.28, 0.21, 0] });
    b.add(box(0.3, 0.72, 0.32), skin, { p: [sx * 0.8, 1, 0.06] });
    b.add(box(0.36, 0.2, 0.38), o.cloth, { p: [sx * 0.8, 1.42, 0.04] });
    b.add(cone(0.08, 0.22, 4), '#ffb943', { p: [sx * 0.8, 1.62, 0.04] });
    b.add(box(0.1, 0.09, 0.05), o.eye, { p: [sx * 0.12, 1.76, 0.42], glow: true });
    b.add(cone(0.05, 0.16, 4), '#f6ead0', { p: [sx * 0.15, 1.58, 0.41] });
  }
  b.add(ico(0.72, 1), skin, { s: [1, 0.95, 0.85], p: [0, 0.98, 0] });
  b.add(box(1.02, 0.3, 0.9), o.belt, { p: [0, 0.6, 0] });
  b.add(box(0.2, 0.2, 0.06), '#ffb943', { p: [0, 0.62, 0.47] });
  if (o.key) b.add(box(0.07, 0.24, 0.05), '#ffb943', { p: [0.34, 0.5, 0.48], glow: true });      // a chave no cinto
  b.add(box(0.58, 0.48, 0.52), skin, { p: [0, 1.74, 0.12] });
  b.add(box(0.46, 0.24, 0.05), '#141128', { p: [0, 1.76, 0.39] });
  b.model('Machado', { s: 2.1, p: [-0.84, 0.35, 0.32], r: AXE_R });
}
const FIGS = {
  Cavaleiro: { h: 1.33, c: 0.6, blob: 0.42, make: b => b.model('Cavaleiro', { s: HS }) },
  Mago: { h: 1.47, c: 0.6, blob: 0.42, make: b => b.model('Mago', { s: HS }) },
  Arqueiro: { h: 1.2, c: 0.6, blob: 0.4, make: b => b.model('Arqueiro', { s: HS, glow: glowArq }) },
  Barbaro: { h: 1.28, c: 0.6, blob: 0.44, make: b => b.model('Barbaro', { s: HS }) },
  Cleriga: { h: 1.34, c: 0.6, blob: 0.42, make: b => b.model('Cleriga', { s: HS }) },
  Ladino: { h: 1.2, c: 0.6, blob: 0.4, make: b => b.model('Ladino', { s: HS }) },
  Druida: { h: 1.39, c: 0.6, blob: 0.42, make: b => b.model('Druida', { s: HS }) },
  Necromante: { h: 1.26, c: 0.6, blob: 0.42, make: b => b.model('Necromante', { s: HS, glow: m => m === 'c47bff' }) },
  ysolde: { h: 1.47, c: 0.6, blob: 0.42, make: b => b.model('Mago', { s: HS, recolor: { '773cc4': '#eadfc6', 'ffb943': '#14768f', 'bd2042': '#158562' } }) },
  tome: { h: 1.33, c: 0.6, blob: 0.42, make: b => b.model('Cavaleiro', { s: HS, recolor: { '14768f': '#bd2042', 'bd2042': '#14768f' } }) },
  ravi: { h: 1.2, c: 0.6, blob: 0.4, make: b => b.model('Arqueiro', { s: HS, glow: glowArq, recolor: { '158562': '#14768f', 'bd2042': '#f6ead0' } }) },
  celia: { h: 1.47, c: 0.6, blob: 0.42, make: b => b.model('Mago', { s: HS, recolor: { '773cc4': '#158562', 'bd2042': '#f6ead0' } }) },
  aldric: { h: 1.33, c: 0.6, blob: 0.3, alpha: 0.62, hover: 0.14, make: b => b.model('Cavaleiro', { s: HS, recolor: { '14768f': '#6fb6d8', 'bbdeef': '#e6f6ff', 'ffb943': '#bfe9f5', 'bd2042': '#8fd0e6', 'a45030': '#7d9fc0', '532939': '#5a7fa8', '45ffdc': '#ffffff' } }) },
  mira: {
    h: 1.2, c: 0.5, blob: 0.4, make: b => {
      chibi(b, { torso: '#bd2042', arm: '#bd2042', head: '#cf753b', eye: '#45ffdc', leg: '#35405b', belt: '#532939' });
      b.add(box(0.6, 0.1, 0.52), '#158562', { p: [0, 1.09, 0] });                        // gorro
      b.add(box(0.4, 0.12, 0.36), '#158562', { p: [0, 1.19, 0] });
      b.add(cyl(0.1, 0.1, 0.62, 7), '#a45030', { p: [0, 0.5, -0.24], r: [0, 0, Math.PI / 2] });   // feixe de lenha nas costas
      b.add(cyl(0.09, 0.09, 0.56, 7), '#cf753b', { p: [0, 0.66, -0.26], r: [0, 0, Math.PI / 2] });
      b.model('Machado', { s: 0.8, p: [-0.4, 0.2, 0.12], r: AXE_R });
    }
  },
  bento: {
    h: 1.15, c: 0.5, blob: 0.4, make: b => {
      chibi(b, { torso: '#f6ead0', arm: '#cf753b', head: '#35405b', eye: '#ffb943', leg: '#532939' });
      b.add(box(0.36, 0.44, 0.05), '#a45030', { p: [0, 0.36, 0.165] });                 // avental
      b.add(box(0.4, 0.16, 0.12), '#cf753b', { p: [0, 0.63, 0.23] });                   // barba
      b.model('Machado', { s: 0.8, p: [-0.4, 0.2, 0.12], r: AXE_R });
    }
  },
  gosma: { h: 0.62, c: 0.28, blob: 0.4, make: b => slimeFig(b, '#8a4fe0', '#c9a8ff', '#45ffdc') },
  lodo: { h: 0.62, c: 0.28, blob: 0.44, s: 1.12, make: b => slimeFig(b, '#5f9a2e', '#c5ef8f', '#ffe08a') },
  maelodo: {
    h: 0.66, c: 0.28, blob: 0.44, s: 3.1, make: b => {
      slimeFig(b, '#4a7f2a', '#93d349', '#ffb943');
      for (const [x, y, z, r] of [[-0.2, 0.56, -0.1, 0.1], [0.14, 0.6, -0.04, 0.08], [0.02, 0.62, 0.12, 0.06], [-0.3, 0.3, 0.18, 0.07], [0.31, 0.36, 0.06, 0.08]]) b.add(ico(r, 0), '#c5ef8f', { p: [x, y, z] });   // bolhas
      b.add(box(0.05, 0.07, 0.04), '#ffb943', { p: [-0.18, 0.45, 0.33], glow: true }).add(box(0.05, 0.07, 0.04), '#ffb943', { p: [0.18, 0.45, 0.33], glow: true });   // mais um par de olhos
    }
  },
  lobo: { h: 0.85, c: 0.4, blob: 0.44, make: b => wolfFig(b, '#6f7896', '#8f9bb3', '#35405b', '#bbdeef', '#ffb943') },
  lobon: { h: 0.85, c: 0.4, blob: 0.46, s: 1.1, make: b => wolfFig(b, '#e6eef6', '#ffffff', '#9fb4cc', '#bbdeef', '#45ffdc') },
  goblin: {
    h: 1.15, c: 0.5, blob: 0.38, make: b => {
      chibi(b, { torso: '#a45030', arm: '#86c540', head: '#86c540', eye: '#ff5c8a', leg: '#532939' });
      b.add(cone(0.09, 0.32, 4), '#86c540', { p: [-0.42, 0.88, 0], r: [0, 0, Math.PI / 2] }).add(cone(0.09, 0.32, 4), '#86c540', { p: [0.42, 0.88, 0], r: [0, 0, -Math.PI / 2] });
      b.add(cone(0.34, 0.34, 4), '#532939', { p: [0, 1.21, 0], r: [0, Math.PI / 4, 0] });
      b.model('Machado', { s: 0.78, p: [-0.4, 0.2, 0.12], r: AXE_R });
    }
  },
  xama: {
    h: 1.25, c: 0.5, blob: 0.38, make: b => {
      chibi(b, { torso: '#2a3a66', arm: '#7fb0c8', head: '#7fb0c8', eye: '#45ffdc', leg: '#35405b', belt: '#bbdeef' });
      b.add(cone(0.09, 0.32, 4), '#7fb0c8', { p: [-0.42, 0.88, 0], r: [0, 0, Math.PI / 2] }).add(cone(0.09, 0.32, 4), '#7fb0c8', { p: [0.42, 0.88, 0], r: [0, 0, -Math.PI / 2] });
      for (const [x, c] of [[-0.16, '#e6f6ff'], [0, '#45ffdc'], [0.16, '#e6f6ff']]) b.add(cone(0.06, 0.34, 4), c, { p: [x, 1.2, -0.04], r: [-0.2, 0, x * 1.2] });   // cocar de penas
      b.add(cyl(0.035, 0.035, 1.05, 5), '#6b4a3a', { p: [-0.42, 0.55, 0.1] });                                   // cajado com lasca de gelo
      b.add(new THREE.OctahedronGeometry(0.12), '#e6f6ff', { p: [-0.42, 1.16, 0.1], s: [0.8, 1.5, 0.8], glow: true });
    }
  },
  bruxa: { h: 1.47, c: 0.6, blob: 0.42, make: b => b.model('Mago', { s: HS, recolor: { '773cc4': '#35502c', 'ffb943': '#93d349', 'bd2042': '#532939', '45ffdc': '#c5ef8f', 'a45030': '#2c3a26', '35405b': '#241c33' } }) },
  nilo: {
    h: 1.2, c: 0.5, blob: 0.4, make: b => {
      chibi(b, { torso: '#14768f', arm: '#cf753b', head: '#cf753b', eye: '#ffe08a', leg: '#35405b', belt: '#532939' });
      b.add(cone(0.52, 0.26, 8), '#e3c27a', { p: [0, 1.13, 0] });                                                // chapéu de palha
      b.add(cyl(0.03, 0.03, 1.5, 5), '#a45030', { p: [0.42, 0.72, 0.1] }).add(box(0.16, 0.4, 0.04), '#cf753b', { p: [0.42, 1.42, 0.1] });   // remo
    }
  },
  dalva: { h: 1.39, c: 0.6, blob: 0.42, make: b => b.model('Druida', { s: HS, recolor: { '158562': '#8a4f2a', '93d349': '#ffb943', 'cf753b': '#f6ead0', 'a45030': '#6b4a3a' } }) },
  hilda: { h: 1.28, c: 0.6, blob: 0.44, make: b => b.model('Barbaro', { s: HS, recolor: { 'bd2042': '#14768f', 'ffe7b8': '#e6eef6', 'a45030': '#35405b' } }) },
  orin: { h: 1.2, c: 0.6, blob: 0.4, make: b => b.model('Arqueiro', { s: HS, glow: glowArq, recolor: { '158562': '#9aa3bd', 'bd2042': '#e6eef6', 'a45030': '#6f7896', 'cf753b': '#8f9bb3' } }) },
  jussara: {
    h: 1.2, c: 0.5, blob: 0.4, make: b => {
      chibi(b, { torso: '#b8443c', arm: '#cf753b', head: '#cf753b', eye: '#ffe08a', leg: '#35405b', belt: '#e3c27a' });
      b.add(box(0.5, 0.12, 0.5), '#14768f', { p: [0, 1.07, 0] });                                                // lenço na cabeça
      b.add(cyl(0.025, 0.025, 1.5, 5), '#6b4a3a', { p: [0.42, 0.72, 0.1] }).add(cone(0.07, 0.26, 4), '#c2cbe0', { p: [0.42, 1.58, 0.1] });   // arpão
    }
  },
  tobias: {
    h: 1.2, c: 0.5, blob: 0.4, make: b => {
      chibi(b, { torso: '#35405b', arm: '#35405b', head: '#ffe7b8', eye: '#45ffdc', leg: '#532939', belt: '#ffb943' });
      b.add(cyl(0.27, 0.27, 0.1, 8), '#bd2042', { p: [0, 1.07, 0] });                                            // boné
      b.add(box(0.14, 0.2, 0.14), '#ffe08a', { p: [0.42, 0.5, 0.12] }).add(box(0.18, 0.04, 0.18), '#532939', { p: [0.42, 0.62, 0.12] });   // lampião
    }
  },
  ulla: {
    h: 1.2, c: 0.5, blob: 0.42, make: b => {
      chibi(b, { torso: '#6b4a3a', arm: '#cf753b', head: '#cf753b', eye: '#ffb943', leg: '#3a3437', belt: '#ffb943' });
      b.add(box(0.5, 0.1, 0.5), '#bd2042', { p: [0, 1.06, 0] });                                                 // faixa na testa
      b.add(cyl(0.03, 0.03, 0.8, 5), '#a45030', { p: [0.44, 0.6, 0.1] }).add(box(0.3, 0.18, 0.18), '#8f9bb7', { p: [0.44, 1.0, 0.1] });   // martelo
    }
  },
  dimas: { h: 1.2, c: 0.6, blob: 0.4, make: b => b.model('Arqueiro', { s: HS, glow: glowArq, recolor: { '158562': '#7a3b2e', 'bd2042': '#ffb943', 'a45030': '#3a3437', 'cf753b': '#8f6a5a' } }) },
  sombrio: { h: 1.2, c: 0.6, blob: 0.4, make: b => b.model('Arqueiro', { s: HS, glow: glowArq, recolor: { '158562': '#4a3470', 'ffb943': '#ff5c8a', 'a45030': '#35405b', 'cf753b': '#532939', 'bd2042': '#773cc4', '532939': '#241c33' } }) },
  caido: { h: 1.33, c: 0.6, blob: 0.42, make: b => b.model('Cavaleiro', { s: HS, recolor: { '14768f': '#3b2f55', 'bbdeef': '#7d86a6', 'ffb943': '#9aa3bd', 'bd2042': '#4a3470', '45ffdc': '#ff4a5e', 'a45030': '#35405b', '532939': '#241c33' } }) },
  aparicao: { h: 1.5, c: 0.6, blob: 0.36, alpha: 0.8, hover: 0.16, make: b => b.model('Mago', { s: HS, recolor: { '773cc4': '#4f9fd0', 'ffb943': '#bbdeef', '532939': '#35405b', 'a45030': '#35405b', '45ffdc': '#e8ffff', 'bd2042': '#14768f', '35405b': '#2a5d7a' } }) },
  ogro: { h: 2.15, c: 1, blob: 0.9, make: b => ogreFig(b, { skin: '#5fae6a', cloth: '#35405b', belt: '#532939', eye: '#ffb943', key: true }) },
  troll: { h: 2.15, c: 1, blob: 0.9, s: 0.86, make: b => ogreFig(b, { skin: '#dfe9f3', cloth: '#6f86a8', belt: '#4a5d7c', eye: '#45ffdc' }) },
  hrim: {
    h: 2.4, c: 1, blob: 0.9, s: 1.16, make: b => {
      ogreFig(b, { skin: '#9fc3e6', cloth: '#2a3a66', belt: '#532939', eye: '#ff5c8a' });
      b.add(cyl(0.3, 0.3, 0.12, 6), '#ffb943', { p: [0, 2.02, 0.12] });                                         // coroa
      for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; b.add(cone(0.07, 0.24, 4), '#ffb943', { p: [Math.cos(a) * 0.27, 2.16, 0.12 + Math.sin(a) * 0.27] }); }
      for (const sx of [-1, 1]) b.add(cone(0.1, 0.42, 5), '#e6f6ff', { p: [sx * 0.8, 1.72, 0.04], glow: true });   // ombreiras de gelo
    }
  },
  morvath: { h: 2.55, c: 1.1, blob: 0.75, hover: 0.1, make: b => b.model('Mago', { s: HS * 1.7, recolor: { '773cc4': '#7a1f3d', 'ffb943': '#ffb943', '532939': '#2a1626', 'a45030': '#35405b', '45ffdc': '#ff8a3c', 'bd2042': '#141128', '35405b': '#241c33' } }) },
  // terceiro capítulo: costa
  caranguejo: {
    h: 0.62, c: 0.3, blob: 0.62, make: b => {
      b.add(ico(0.42, 1), '#c9502c', { s: [1.25, 0.5, 0.95], p: [0, 0.3, 0] });                         // casco
      b.add(box(0.52, 0.1, 0.42), '#8f9bb3', { p: [0, 0.48, -0.02] });                                  // placa de ferro
      for (const sx of [-1, 1]) {
        b.add(box(0.16, 0.14, 0.3), '#e0683c', { p: [sx * 0.56, 0.3, 0.3] }).add(box(0.22, 0.22, 0.24), '#e0683c', { p: [sx * 0.56, 0.32, 0.54] });   // pinças
        for (const sz of [-0.3, -0.1, 0.1]) b.add(box(0.28, 0.06, 0.07), '#a03a20', { p: [sx * 0.6, 0.14, sz], r: [0, 0, sx * 0.5] });                  // patas
        b.add(box(0.06, 0.16, 0.06), '#141128', { p: [sx * 0.12, 0.54, 0.34] }).add(box(0.08, 0.08, 0.06), '#ffe08a', { p: [sx * 0.12, 0.64, 0.36], glow: true });
      }
    }
  },
  afogado: { h: 1.33, c: 0.6, blob: 0.42, make: b => b.model('Cavaleiro', { s: HS, recolor: { '14768f': '#1f5a5a', 'bbdeef': '#6fa8a0', 'ffb943': '#8fd0b0', 'bd2042': '#2a4a52', '45ffdc': '#b8ffe0', 'a45030': '#3a4a44', '532939': '#1f2a2c' } }) },
  arpoador: { h: 1.2, c: 0.6, blob: 0.4, make: b => b.model('Arqueiro', { s: HS, glow: glowArq, recolor: { '158562': '#1f5a5a', 'ffb943': '#b8ffe0', 'a45030': '#3a4a44', 'cf753b': '#2a4a52', 'bd2042': '#6fa8a0', '532939': '#1f2a2c' } }) },
  corvane: { h: 2.35, c: 1.05, blob: 0.75, make: b => b.model('Cavaleiro', { s: HS * 1.75, recolor: { '14768f': '#143a44', 'bbdeef': '#4f8f88', 'ffb943': '#ffcf70', 'bd2042': '#0f2a30', '45ffdc': '#7fffd8', 'a45030': '#2a3a3a', '532939': '#141f22' } }) },
  // terceiro capítulo: ermo
  diabrete: {
    h: 1.2, c: 0.5, blob: 0.36, s: 0.82, make: b => {
      chibi(b, { torso: '#8a2a1c', arm: '#d8502c', head: '#d8502c', eye: '#ffe08a', leg: '#3a1f1c', belt: '#ffb943' });
      for (const sx of [-1, 1]) b.add(cone(0.07, 0.28, 4), '#ffb943', { p: [sx * 0.2, 1.15, 0], r: [0, 0, -sx * 0.4], glow: true });   // chifres em brasa
      b.add(cone(0.05, 0.34, 4), '#d8502c', { p: [0, 0.3, -0.28], r: [-1.1, 0, 0] });                                               // rabo
    }
  },
  salamandra: { h: 0.85, c: 0.4, blob: 0.46, make: b => { wolfFig(b, '#d8502c', '#ffb943', '#5a1f18', '#ff9a3c', '#ffe08a'); for (const z of [-0.2, 0.06, 0.3]) b.add(cone(0.06, 0.2, 4), '#ffe08a', { p: [0, 0.7, z], glow: true }); } },
  golem: {
    h: 2.15, c: 1, blob: 0.9, s: 0.92, make: b => {
      ogreFig(b, { skin: '#4a4044', cloth: '#2c2628', belt: '#33262a', eye: '#ffb943' });
      for (const [x, y, z, w, hh] of [[0.2, 1.1, 0.6, 0.08, 0.4], [-0.25, 0.9, 0.58, 0.07, 0.3], [0, 1.4, 0.56, 0.3, 0.06]]) b.add(box(w, hh, 0.05), '#ff7a2c', { p: [x, y, z], glow: true });   // rachaduras acesas
    }
  },
  vorgrath: {
    h: 2.45, c: 1, blob: 0.9, s: 1.26, make: b => {
      ogreFig(b, { skin: '#3a2f33', cloth: '#1f191b', belt: '#5a3020', eye: '#ffe08a' });
      b.add(ico(0.26, 0), '#ff7a2c', { p: [0, 1.05, 0.56], glow: true });                                                          // o coração da forja
      for (const [x, y, z, w, hh] of [[0.3, 1.25, 0.56, 0.07, 0.34], [-0.32, 0.9, 0.56, 0.07, 0.3], [0, 0.72, 0.5, 0.5, 0.06]]) b.add(box(w, hh, 0.05), '#ffb943', { p: [x, y, z], glow: true });
      for (const sx of [-1, 1]) b.add(cone(0.11, 0.5, 5), '#ff9a3c', { p: [sx * 0.24, 2.14, 0.1], r: [0, 0, -sx * 0.35], glow: true }); // chifres
    }
  },
  // guardiões das fendas
  g_ossos: { h: 2.2, c: 0.95, blob: 0.7, hover: 0.1, make: b => b.model('Mago', { s: HS * 1.45, recolor: { '773cc4': '#d8d2c0', 'ffb943': '#8fd3ff', '532939': '#4a4658', 'a45030': '#6f6a80', '45ffdc': '#8fd3ff', 'bd2042': '#2a2638', '35405b': '#3a3650' } }) },
  g_gelo: {
    h: 2.3, c: 1, blob: 0.9, s: 1.06, make: b => {
      ogreFig(b, { skin: '#bfe3f5', cloth: '#4d6c8f', belt: '#2a3a66', eye: '#ffffff' });
      for (let i = 0; i < 5; i++) { const a = -0.8 + i * 0.4; b.add(cone(0.08, 0.4 + (i === 2 ? 0.16 : 0), 4), '#e6f6ff', { p: [Math.sin(a) * 0.3, 2.1, 0.12], r: [0, 0, -a * 0.5], glow: true }); }   // coroa de gelo
    }
  },
  g_forja: {
    h: 0.66, c: 0.28, blob: 0.44, s: 2.7, make: b => {
      slimeFig(b, '#4a2a22', '#ff9a3c', '#ffe08a');
      for (const [x, y, z, r] of [[-0.2, 0.56, -0.1, 0.1], [0.14, 0.6, -0.04, 0.08], [0.02, 0.62, 0.12, 0.06], [-0.3, 0.3, 0.18, 0.07], [0.31, 0.36, 0.06, 0.08]]) b.add(ico(r, 0), '#ff7a2c', { p: [x, y, z], glow: true });   // brasas
    }
  }
};
const ENEMY_FIG = { gosma: 'gosma', lobo: 'lobo', goblin: 'goblin', arqueiro: 'sombrio', esqueleto: 'caido', aparicao: 'aparicao', ogro: 'ogro', morvath: 'morvath',
  lodo: 'lodo', bruxa: 'bruxa', maelodo: 'maelodo', lobon: 'lobon', xama: 'xama', troll: 'troll', hrim: 'hrim',
  caranguejo: 'caranguejo', afogado: 'afogado', arpoador: 'arpoador', corvane: 'corvane', diabrete: 'diabrete', salamandra: 'salamandra', golem: 'golem', vorgrath: 'vorgrath',
  g_ossos: 'g_ossos', g_gelo: 'g_gelo', g_forja: 'g_forja' };
const figH = f => (f.def.h + (f.def.hover || 0)) * (f.def.s || 1);   // altura do boneco, para etiquetas e barras
const geoCache = {};
function figGeo(key) { if (!geoCache[key]) { const b = new Builder(); FIGS[key].make(b); geoCache[key] = b.build(); } return geoCache[key]; }
function propGeo(key, make) { if (!geoCache[key]) { const b = new Builder(); make(b); geoCache[key] = b.build(); } return geoCache[key]; }
function propMesh(geo, cast) {
  const g = new THREE.Group();
  if (geo.body) { const m = new THREE.Mesh(geo.body, matBody); m.castShadow = cast !== false; m.receiveShadow = true; g.add(m); }
  if (geo.glow) g.add(new THREE.Mesh(geo.glow, matGlow));
  return g;
}

const barBg = new THREE.SpriteMaterial({ color: '#141128', depthTest: false }), barFg = new THREE.SpriteMaterial({ color: '#e62e60', depthTest: false });
function makeFig(key, o = {}) {
  const def = FIGS[key], geo = figGeo(key);
  const root = new THREE.Group(), tilt = new THREE.Group(), spin = new THREE.Group(), core = new THREE.Group();
  spin.position.y = def.c; core.position.y = -def.c;
  root.add(tilt); tilt.add(spin); spin.add(core); root.scale.setScalar(FIG_S * (def.s || 1));
  const mat = matBody.clone();
  const body = new THREE.Mesh(geo.body, mat); body.castShadow = true; core.add(body);
  let glow = null; if (geo.glow) { glow = new THREE.Mesh(geo.glow, matGlow); core.add(glow); }
  const blob = new THREE.Mesh(blobGeo, matBlob); blob.scale.setScalar(def.blob); blob.position.y = 0.025; root.add(blob);
  const f = { key, def, root, tilt, spin, body, glow, mat, face: Math.PI / 2, deadK: 0, twist: 0, walkK: 0, lx: 0, ly: 0, seen: 0 };
  if (o.hero) {   // contorno do herói quando ele passa atrás de árvores e paredes
    mat.stencilWrite = true; mat.stencilRef = 1; mat.stencilFunc = THREE.AlwaysStencilFunc; mat.stencilZPass = THREE.ReplaceStencilOp;
    body.renderOrder = 5;
    f.sil = new THREE.Mesh(geo.body, matSil); f.sil.renderOrder = 6; core.add(f.sil);
  }
  if (o.bar) {
    f.bar = new THREE.Group(); f.bar.position.y = def.h + 0.3 / (def.s || 1); f.bar.scale.setScalar(1 / (def.s || 1));
    const bg = new THREE.Sprite(barBg), fg = new THREE.Sprite(barFg);
    bg.scale.set(0.9, 0.11, 1); bg.renderOrder = 20; fg.renderOrder = 21; f.bar.add(bg, fg); f.barFg = fg;
    root.add(f.bar);
  }
  return f;
}
function dropFig(f) { scene.remove(f.root); f.mat.dispose(); }
const angTo = (a, b, k) => a + angDiff(a, b) * k;

/* ---------- mundo estático ---------- */
const DUN_G = g => g === G_CRYPT || g === G_ICE || g === G_ASH;   // chão de cripta e de masmorra: a parede é rocha escavada
const WALL_C = { [G_CRYPT]: ['#5d6492', '#3a3f62'], [G_ICE]: ['#8fb4d2', '#5b7f9f'], [G_ASH]: ['#6a4a44', '#3d2c2c'] };   // parede baixa e rocha alta
function wallH(tx, ty) {
  if (!solidTile(tx, ty - 1)) return 0.6;      // parede com chão ao norte fica baixa para não esconder o herói
  return DUN_G(groundAt(tx, ty)) ? 1.5 : 1.15 + hash2(tx * 5, ty * 9) * 0.45;
}
// Rocha maciça por todos os lados: em vez de um cubo por ladrilho, só o teto (desenhado junto com o chão)
function roofed(tx, ty) {
  if (!inMap(tx, ty) || World.block[tIdx(tx, ty)] !== B_WALL || !DUN_G(World.ground[tIdx(tx, ty)])) return false;
  for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
    const x = tx + ox, y = ty + oy;
    if (inMap(x, y) ? World.block[tIdx(x, y)] !== B_WALL : x < OLD_W) return false;
  }
  return true;
}
function setInst(mesh, i, x, y, z, ry, sx, sy, sz) {
  _e.set(0, ry, 0); _q.setFromEuler(_e); _p.set(x, y, z); _s.set(sx, sy, sz);
  mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
}
const FRAME = { pantano: '#2a4f3d', serra: '#c2d2e2', costa: '#a9b06a', ermo: '#3a3437' };   // chão da mata em cada bioma
function buildGround(parent) {
  const W = MAP_W, H = MAP_H, tc = new Array(W * H), nat = new Uint8Array(W * H);
  for (let ty = 0; ty < H; ty++) for (let tx = 0; tx < W; tx++) {
    const i = tIdx(tx, ty), g = World.ground[i], v = hash2(tx * 3 + 1, ty * 7 + 2) < 0.5;
    let c;
    const bi = biomeAt(tx, ty);
    if (g === G_GRASS) { c = v ? '#5cb86a' : '#50a962'; nat[i] = 1; }
    else if (g === G_MUD) { c = v ? '#6a7350' : '#5f6a4b'; nat[i] = 1; }
    else if (g === G_SNOW) { c = v ? '#eef4fa' : '#e2ebf4'; nat[i] = 1; }
    else if (g === G_SAND) { c = v ? '#ecd9a0' : '#e3cf94'; nat[i] = 1; }
    else if (g === G_ASH) { c = v ? '#4c4549' : '#443e42'; nat[i] = 1; }
    else if (g === G_LAVA) { c = '#5a3020'; nat[i] = 1; }
    else if (g === G_ICE) c = ((tx + ty) & 1) ? '#a9c6dd' : '#9bbbd5';
    else if (g === G_FOREST) { c = bi === 'pantano' ? (v ? '#2a4f3d' : '#264838') : bi === 'serra' ? (v ? '#c2d2e2' : '#b6c8da') : bi === 'costa' ? (v ? '#a9b06a' : '#9da561') : bi === 'ermo' ? (v ? '#3a3437' : '#342f32') : (v ? '#2c7455' : '#276a4e'); nat[i] = 1; }
    else if (g === G_DIRT) { c = v ? '#d8a469' : '#cb975d'; nat[i] = 1; }
    else if (g === G_WATER) { c = '#bda06c'; nat[i] = 1; }
    else if (g === G_BRIDGE) c = (ty & 1) ? '#b3643a' : '#a45030';
    else if (g === G_STONE) c = ((tx + ty) & 1) ? '#98a5c1' : '#8b98b5';
    else c = ((tx + ty) & 1) ? '#50567c' : '#474d70';
    tc[i] = col(c);
  }
  // chão natural: a cor de cada canto é a média dos ladrilhos em volta (transição suave)
  const CW = W + 1, cc = new Float32Array(CW * (H + 1) * 3);
  for (let cy = 0; cy <= H; cy++) for (let cx = 0; cx <= W; cx++) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let oy = -1; oy <= 0; oy++) for (let ox = -1; ox <= 0; ox++) {
      const tx = cx + ox, ty = cy + oy;
      const c = inMap(tx, ty) ? (nat[tIdx(tx, ty)] ? tc[tIdx(tx, ty)] : null) : col(FRAME[biomeAt(clamp(tx, 0, W - 1), clamp(ty, 0, H - 1))] || '#2c7455');
      if (c) { r += c.r; g += c.g; b += c.b; n++; }
    }
    const k = (cy * CW + cx) * 3; if (n) { cc[k] = r / n; cc[k + 1] = g / n; cc[k + 2] = b / n; }
  }
  const pos = [], cl = [];
  const quad = (x0, z0, x1, z1, y) => pos.push(x0, y, z0, x0, y, z1, x1, y, z1, x0, y, z0, x1, y, z1, x1, y, z0);
  for (let ty = 0; ty < H; ty++) for (let tx = 0; tx < W; tx++) {
    const i = tIdx(tx, ty), g = World.ground[i];
    if (g === G_WATER || g === G_LAVA) continue;
    if (roofed(tx, ty)) {   // teto da rocha maciça, na cor do topo das paredes
      const rc = _c.set(WALL_C[g][1]).multiplyScalar(0.92 + hash2(tx * 3, ty * 5) * 0.16);
      quad(tx, ty, tx + 1, ty + 1, 1.5); for (let v = 0; v < 6; v++) cl.push(rc.r, rc.g, rc.b);
      continue;
    }
    quad(tx, ty, tx + 1, ty + 1, g === G_BRIDGE ? 0.06 : 0);
    if (nat[i]) for (const [ox, oy] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) { const k = ((ty + oy) * CW + tx + ox) * 3; cl.push(cc[k], cc[k + 1], cc[k + 2]); }
    else for (let v = 0; v < 6; v++) cl.push(tc[i].r, tc[i].g, tc[i].b);
  }
  const M = 60;   // moldura em volta do mapa, na cor do bioma vizinho: mata, neve, pântano, costa e ermo; ao sul da costa é mar e a leste é rocha
  for (const [x0, z0, x1, z1, k] of [[-M, -M, 36, 0, 'serra'], [36, -M, OLD_W, 0], [-M, 0, 0, 20, 'serra'], [-M, 20, 0, 44], [-M, 44, 0, OLD_H, 'pantano'], [-M, OLD_H, 0, 90, 'costa'], [61, H, OLD_W, H + M, 'ermo']]) {
    const fc = col(FRAME[k] || '#2c7455'); quad(x0, z0, x1, z1, 0); for (let v = 0; v < 6; v++) cl.push(fc.r, fc.g, fc.b);
  }
  for (const [x0, z0, x1, z1] of [[W, -M, W + M, H + M], [OLD_W, -M, W, 0], [OLD_W, H, W, H + M]]) {   // teto da rocha das masmorras, além do mapa
    const fc = col('#3a3f62'); quad(x0, z0, x1, z1, 1.5); for (let v = 0; v < 6; v++) cl.push(fc.r, fc.g, fc.b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3));
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  ground.receiveShadow = true; parent.add(ground);

  // água e lava, leito e barrancos
  const wp = [], lp = [], bp = [], bc = [], bed = col('#1c6480'), bank = col('#8d6c49'), crust = col('#33262a');
  const push6 = (arr, c) => { for (let v = 0; v < 6; v++) arr.push(c.r, c.g, c.b); };
  for (let ty = 0; ty < H; ty++) for (let tx = 0; tx < W; tx++) {
    const gt = World.ground[tIdx(tx, ty)];
    if (gt !== G_WATER && gt !== G_LAVA) continue;
    const lava = gt === G_LAVA, deep = lava ? -0.12 : -0.5;
    (lava ? lp : wp).push(tx, 0, ty, tx, 0, ty + 1, tx + 1, 0, ty + 1, tx, 0, ty, tx + 1, 0, ty + 1, tx + 1, 0, ty);
    if (!lava) { bp.push(tx, -0.5, ty, tx, -0.5, ty + 1, tx + 1, -0.5, ty + 1, tx, -0.5, ty, tx + 1, -0.5, ty + 1, tx + 1, -0.5, ty); push6(bc, bed); }
    for (const [ox, oy, ax, az, bx, bz] of [[0, -1, tx, ty, tx + 1, ty], [0, 1, tx, ty + 1, tx + 1, ty + 1], [-1, 0, tx, ty, tx, ty + 1], [1, 0, tx + 1, ty, tx + 1, ty + 1]]) {
      if (groundAt(tx + ox, ty + oy) === gt || !inMap(tx + ox, ty + oy)) continue;
      const y0 = groundAt(tx + ox, ty + oy) === G_BRIDGE ? 0.06 : 0;
      bp.push(ax, y0, az, ax, deep, az, bx, deep, bz, ax, y0, az, bx, deep, bz, bx, y0, bz); push6(bc, lava ? crust : bank);
    }
  }
  for (const [x0, z0, x1, z1] of [[-M, 90, 0, H + M], [0, H, 61, H + M]]) {   // o mar continua além da costa
    wp.push(x0, 0, z0, x0, 0, z1, x1, 0, z1, x0, 0, z0, x1, 0, z1, x1, 0, z0);
    bp.push(x0, -0.5, z0, x0, -0.5, z1, x1, -0.5, z1, x0, -0.5, z0, x1, -0.5, z1, x1, -0.5, z0); push6(bc, bed);
  }
  if (lp.length) {   // lava: brilha por conta própria, mesmo no escuro das masmorras
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
    const lm = new THREE.Mesh(lg, new THREE.MeshBasicMaterial({ color: '#ff7a2c' })); lm.position.y = -0.12; parent.add(lm);
  }
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3)); bg.setAttribute('color', new THREE.Float32BufferAttribute(bc, 3)); bg.computeVertexNormals();
  parent.add(new THREE.Mesh(bg, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })));
  const wg = new THREE.BufferGeometry();
  wg.setAttribute('position', new THREE.Float32BufferAttribute(wp, 3)); wg.computeVertexNormals();
  water = new THREE.Mesh(wg, new THREE.MeshLambertMaterial({ color: '#3bbbdc', transparent: true, opacity: 0.8 }));
  water.position.y = -0.16; water.receiveShadow = true; parent.add(water);
}
let water = null;

function buildScenery(parent) {
  const CH = 16, chunks = new Map();
  const chunk = (tx, ty) => {   // um grupo por pedaço do mapa e por bioma: cada bioma tem a sua árvore
    const bi = biomeAt(clamp(tx, 0, MAP_W - 1), clamp(ty, 0, MAP_H - 1)) || '';
    const k = Math.floor((tx + 32) / CH) + ':' + Math.floor((ty + 32) / CH) + bi; let c = chunks.get(k);
    if (!c) { c = { trees: [], bushes: [], bi }; chunks.set(k, c); } return c;
  };
  const walls = [], rocks = [], pillars = [], flowers = [], rails = [];
  for (let ty = -7; ty < MAP_H + 7; ty++) for (let tx = -7; tx < MAP_W + 7; tx++) {
    const h = hash2(tx * 13 + 5, ty * 17 + 3), h2 = hash2(tx * 7 + 3, ty * 11 + 9);
    if (!inMap(tx, ty)) {   // mata além do mapa; não há árvore na rocha a leste nem no mar
      if (h < 0.62 && tx < OLD_W && !(ty >= MAP_H && tx < 61) && !(tx < 0 && ty >= 90)) chunk(tx, ty).trees.push([tx, ty, 0.9 + h2 * 0.4, h, h2]);
      continue;
    }
    const i = tIdx(tx, ty), b = World.block[i], g = World.ground[i];
    if (b === B_TREE) {
      // árvore com chão logo ao norte vira moita, para não tapar quem passa atrás
      if (!solidTile(tx, ty - 1)) chunk(tx, ty).bushes.push([tx, ty, 0.85 + h2 * 0.3, h, h2]);
      else chunk(tx, ty).trees.push([tx, ty, !solidTile(tx, ty - 2) ? 0.72 : 0.9 + h2 * 0.38, h, h2]);
    } else if (b === B_ROCK) rocks.push([tx, ty, h, h2, g]);
    else if (b === B_WALL) { if (!roofed(tx, ty)) walls.push([tx, ty, wallH(tx, ty), g]); }
    else if (b === B_PILLAR) pillars.push([tx, ty, g]);
    else if (b === B_NONE && g === G_GRASS && h < 0.1) flowers.push([tx, ty, h, h2]);
    if (g === G_BRIDGE) { if (groundAt(tx, ty - 1) === G_WATER) rails.push([tx, ty]); if (groundAt(tx, ty + 1) === G_WATER) rails.push([tx, ty + 1]); }
  }
  const treeGeo = new Builder()
    .add(cyl(0.1, 0.15, 0.55, 5, true), '#6b4a3a', { p: [0, 0.27, 0] })
    .add(new THREE.ConeGeometry(0.64, 0.95, 6, 1, true), '#1f7a58', { p: [0, 0.97, 0] })
    .add(new THREE.ConeGeometry(0.48, 0.8, 6, 1, true), '#2b9468', { p: [0, 1.46, 0] })
    .add(new THREE.ConeGeometry(0.3, 0.58, 6, 1, true), '#3aa876', { p: [0, 1.94, 0] }).build().body;
  const bushGeo = new Builder().add(ico(0.5, 0), '#2b9468', { s: [1, 0.62, 1], p: [0, 0.27, 0] }).add(ico(0.28, 0), '#3aa876', { p: [0.2, 0.42, 0.12] }).build().body;
  // pântano: copa baixa e caída, cor de musgo · serra: pinheiro com neve nos galhos
  const swampTree = new Builder()
    .add(cyl(0.09, 0.17, 0.9, 5, true), '#4a3b34', { p: [0, 0.45, 0] })
    .add(new THREE.ConeGeometry(0.74, 0.7, 6, 1, true), '#3d5a34', { p: [0, 1.05, 0] })
    .add(new THREE.ConeGeometry(0.5, 0.6, 6, 1, true), '#4f6f3c', { p: [0, 1.45, 0] })
    .add(box(0.05, 0.5, 0.05), '#6f8a4a', { p: [0.42, 0.72, 0.1] }).add(box(0.05, 0.4, 0.05), '#6f8a4a', { p: [-0.36, 0.78, -0.2] }).build().body;
  const swampBush = new Builder().add(ico(0.5, 0), '#3d5a34', { s: [1, 0.5, 1], p: [0, 0.22, 0] }).add(box(0.05, 0.6, 0.05), '#6f8a4a', { p: [0.2, 0.4, 0.1] }).add(box(0.05, 0.5, 0.05), '#6f8a4a', { p: [-0.18, 0.35, -0.1] }).build().body;
  const snowTree = new Builder()
    .add(cyl(0.1, 0.15, 0.55, 5, true), '#5a4438', { p: [0, 0.27, 0] })
    .add(new THREE.ConeGeometry(0.64, 0.95, 6, 1, true), '#2c6a5e', { p: [0, 0.97, 0] })
    .add(new THREE.ConeGeometry(0.5, 0.42, 6, 1, true), '#f2f7fc', { p: [0, 1.36, 0] })
    .add(new THREE.ConeGeometry(0.46, 0.8, 6, 1, true), '#34786a', { p: [0, 1.52, 0] })
    .add(new THREE.ConeGeometry(0.3, 0.6, 6, 1, true), '#f2f7fc', { p: [0, 1.98, 0] }).build().body;
  const snowBush = new Builder().add(ico(0.5, 0), '#e6eef6', { s: [1, 0.55, 1], p: [0, 0.24, 0] }).add(ico(0.26, 0), '#34786a', { p: [0.2, 0.34, 0.12] }).build().body;
  // costa: coqueiro e moita seca · ermo: tronco queimado e toco em brasa
  const palm = new Builder().add(cyl(0.07, 0.12, 1.55, 5, true), '#8a6a48', { p: [0.04, 0.78, 0], r: [0, 0, -0.06] });
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + 0.3; palm.add(box(0.95, 0.05, 0.24), i & 1 ? '#3f9a5c' : '#58b06a', { p: [Math.cos(a) * 0.42, 1.52, -Math.sin(a) * 0.42], r: [0, a, -0.38] }); }
  palm.add(ico(0.1, 0), '#6b4a3a', { p: [0.1, 1.5, 0.06] });
  const palmGeo = palm.build().body;
  const duneBush = new Builder().add(ico(0.42, 0), '#8f9a5a', { s: [1, 0.5, 1], p: [0, 0.2, 0] }).add(box(0.05, 0.5, 0.05), '#c9c07a', { p: [0.16, 0.34, 0.08], r: [0, 0, -0.3] }).add(box(0.05, 0.42, 0.05), '#c9c07a', { p: [-0.14, 0.3, -0.1], r: [0, 0, 0.3] }).build().body;
  const burntTree = new Builder()
    .add(cyl(0.07, 0.16, 1.5, 5, true), '#241f21', { p: [0, 0.75, 0] })
    .add(box(0.06, 0.6, 0.06), '#2c2628', { p: [0.2, 1.2, 0.02], r: [0, 0, -0.75] }).add(box(0.05, 0.5, 0.05), '#2c2628', { p: [-0.18, 1.0, -0.04], r: [0, 0, 0.8] })
    .add(box(0.05, 0.36, 0.05), '#2c2628', { p: [0.04, 1.6, 0.1], r: [0.5, 0, 0.2] }).build().body;
  const burntStump = new Builder().add(cyl(0.16, 0.22, 0.34, 6), '#241f21', { p: [0, 0.17, 0] }).add(ico(0.12, 0), '#3b3538', { p: [0.24, 0.08, 0.1] }).build().body;
  const GEO = { '': [treeGeo, bushGeo], pantano: [swampTree, swampBush], serra: [snowTree, snowBush], costa: [palmGeo, duneBush], ermo: [burntTree, burntStump] };
  for (const c of chunks.values()) for (const [list, geo] of [[c.trees, GEO[c.bi][0]], [c.bushes, GEO[c.bi][1]]]) {
    if (!list.length) continue;
    const m = new THREE.InstancedMesh(geo, matBody, list.length);
    list.forEach(([tx, ty, s, h, h2], i) => {
      setInst(m, i, tx + 0.5 + (h - 0.5) * 0.3, 0, ty + 0.5 + (h2 - 0.5) * 0.3, h * 6.28, s, s * (0.9 + h * 0.25), s);
      m.setColorAt(i, _c.setRGB(0.8 + h2 * 0.35, 0.88 + h * 0.22, 0.85 + h2 * 0.3));
    });
    m.castShadow = true; m.receiveShadow = true; m.computeBoundingSphere(); parent.add(m);
  }
  // paredes: cubo com topo claro e laterais mais escuras
  const wg = box(1, 1, 1).toNonIndexed(); wg.deleteAttribute('uv'); wg.translate(0, 0.5, 0);
  { const n = wg.attributes.normal, arr = new Float32Array(n.count * 3); for (let i = 0; i < n.count; i++) { const v = n.getY(i) > 0.5 ? 1 : 0.72; arr[i * 3] = arr[i * 3 + 1] = arr[i * 3 + 2] = v; } wg.setAttribute('color', new THREE.BufferAttribute(arr, 3)); }
  const wm = new THREE.InstancedMesh(wg, matBody, walls.length);
  walls.forEach(([tx, ty, h, g], i) => {
    setInst(wm, i, tx + 0.5, 0, ty + 0.5, 0, 1, h, 1);
    const v = 0.92 + hash2(tx * 3, ty * 5) * 0.16;
    wm.setColorAt(i, _c.set(WALL_C[g] ? WALL_C[g][h < 1 ? 0 : 1] : '#a9b5cf').multiplyScalar(v));
  });
  wm.castShadow = true; wm.receiveShadow = true; wm.computeBoundingSphere(); parent.add(wm);
  const rg = new Builder().add(ico(0.5, 0), '#ffffff', { s: [0.95, 0.72, 0.95], p: [0, 0.3, 0] }).build().body;
  const rm = new THREE.InstancedMesh(rg, matBody, rocks.length);
  rocks.forEach(([tx, ty, h, h2, g], i) => {
    setInst(rm, i, tx + 0.5, 0, ty + 0.5, h * 6.28, 0.85 + h2 * 0.3, 0.8 + h * 0.5, 0.85 + h * 0.3);
    rm.setColorAt(i, _c.set(g === G_STONE ? '#8f9bb7' : g === G_SNOW ? '#c9d6e6' : g === G_MUD ? '#5d6a58' : g === G_SAND ? '#b9a878' : g === G_ASH ? '#2f2a2d' : g === G_ICE ? '#d6ecf8' : '#6f7896'));
  });
  rm.castShadow = true; rm.receiveShadow = true; rm.computeBoundingSphere(); parent.add(rm);
  const pg = new Builder().add(box(0.8, 0.2, 0.8), '#ffffff', { p: [0, 0.1, 0] }).add(cyl(0.27, 0.31, 1.3, 8), '#ffffff', { p: [0, 0.85, 0] }).add(box(0.78, 0.18, 0.78), '#ffffff', { p: [0, 1.59, 0] }).build().body;
  const pm = new THREE.InstancedMesh(pg, matBody, pillars.length);
  pillars.forEach(([tx, ty, g], i) => { setInst(pm, i, tx + 0.5, 0, ty + 0.5, 0, 1, 1, 1); pm.setColorAt(i, _c.set(g === G_CRYPT ? '#6a719c' : g === G_ICE ? '#a9cbe3' : g === G_ASH ? '#7a5a52' : '#c2cbe0')); });
  pm.castShadow = true; pm.receiveShadow = true; pm.computeBoundingSphere(); parent.add(pm);
  const fg = new Builder().add(new THREE.OctahedronGeometry(0.07), '#ffffff', { p: [0, 0.1, 0] }).build().body;
  const fm = new THREE.InstancedMesh(fg, matBody, flowers.length * 2);
  const FL = ['#ffb943', '#f6ead0', '#ff7fa6', '#45ffdc'];
  flowers.forEach(([tx, ty, h, h2], i) => {
    for (let k = 0; k < 2; k++) {
      setInst(fm, i * 2 + k, tx + 0.2 + h2 * 0.6 + k * 0.17, 0, ty + 0.2 + h * 6 % 0.6 + k * 0.11, h * 9, 1, 1, 1);
      fm.setColorAt(i * 2 + k, _c.set(FL[Math.floor(h2 * 4)]));
    }
  });
  fm.computeBoundingSphere(); parent.add(fm);
  const rb = new Builder();   // corrimão da ponte
  for (const [tx, tz] of rails) { rb.add(box(1, 0.08, 0.1), '#a45030', { p: [tx + 0.5, 0.36, tz] }); rb.add(box(0.12, 0.4, 0.12), '#532939', { p: [tx + 0.5, 0.2, tz] }); }
  if (rails.length) { const r = new THREE.Mesh(rb.build().body, matBody); r.castShadow = true; parent.add(r); }
}

const ROOF = ['#14768f', '#bd2042', '#773cc4'];
function buildProps(parent) {
  for (const p of World.props) {
    const b = new Builder();
    if (p.kind === 'house') {
      const W = p.w - 0.5, D = p.h - 0.45, wh = 1.15, y0 = 0.2, dx = p.v === 1 ? 0.7 : -0.7;
      b.add(box(W + 0.12, y0 + 0.04, D + 0.12), '#35405b', { p: [0, y0 / 2, 0] });
      b.add(box(W, wh, D), '#f6ead0', { p: [0, y0 + wh / 2, 0] });
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(box(0.15, wh + 0.04, 0.15), '#a45030', { p: [sx * W / 2, y0 + wh / 2, sz * D / 2] });
      b.add(box(W + 0.08, 0.13, D + 0.08), '#a45030', { p: [0, y0 + wh, 0] });
      b.add(prismG(W + 0.55, 0.85, D + 0.6), ROOF[p.v % 3], { p: [0, y0 + wh + 0.05, 0] });
      b.add(box(W + 0.62, 0.1, 0.18), '#35405b', { p: [0, y0 + wh + 0.88, 0] });
      b.add(box(0.34, 0.6, 0.32), '#35405b', { p: [-dx * 1.4, y0 + wh + 0.55, -D / 5] });
      b.add(box(0.56, 0.86, 0.08), '#532939', { p: [dx, y0 + 0.43, D / 2 + 0.02] });
      b.add(box(0.07, 0.07, 0.05), '#ffb943', { p: [dx + 0.17, y0 + 0.42, D / 2 + 0.08] });
      for (const wx of [-dx, -dx * 2.2]) {
        b.add(box(0.5, 0.46, 0.06), '#a45030', { p: [wx, y0 + 0.68, D / 2 + 0.01] });
        b.add(box(0.38, 0.34, 0.06), '#ffcf70', { p: [wx, y0 + 0.68, D / 2 + 0.03], glow: true });
      }
      const m = propMesh(b.build()); m.position.set(p.tx + p.w / 2, 0, p.ty + p.h / 2); parent.add(m);
    } else if (p.kind === 'anvil') {
      b.add(box(0.5, 0.3, 0.4), '#532939', { p: [0, 0.15, 0] }).add(box(0.34, 0.2, 0.26), '#35405b', { p: [0, 0.4, 0] })
        .add(box(0.7, 0.16, 0.34), '#bbdeef', { p: [0, 0.58, 0] }).add(cone(0.12, 0.3, 5), '#bbdeef', { p: [0.48, 0.58, 0], r: [0, 0, -Math.PI / 2] });
      const m = propMesh(b.build()); m.position.set(p.tx + 0.5, 0, p.ty + 0.5); parent.add(m);
    } else if (p.kind === 'farol') {
      b.add(cyl(0.8, 0.95, 0.5, 8), '#8f9bb7', { p: [0, 0.25, 0] }).add(cyl(0.5, 0.72, 3.2, 8), '#f6ead0', { p: [0, 2.1, 0] });
      for (const y of [1.2, 2.3]) b.add(cyl(0.63 - y * 0.05, 0.66 - y * 0.05, 0.42, 8), '#bd2042', { p: [0, y, 0] });
      b.add(cyl(0.72, 0.72, 0.12, 8), '#35405b', { p: [0, 3.76, 0] }).add(cyl(0.34, 0.34, 0.5, 6), '#ffe08a', { p: [0, 4.07, 0], glow: true }).add(cone(0.5, 0.5, 8), '#bd2042', { p: [0, 4.57, 0] });
      b.add(box(0.4, 0.7, 0.08), '#532939', { p: [0, 0.6, 0.72] });
      const m = propMesh(b.build()); m.position.set(p.tx + p.w / 2, 0, p.ty + p.h / 2); parent.add(m);
    } else if (p.kind === 'wreck') {   // casco de navio encalhado, adernado
      b.add(box(4.3, 0.95, 1.5), '#6b4a3a', { p: [0, 0.42, 0], r: [0.16, 0, 0.05] }).add(box(4.5, 0.14, 1.64), '#532939', { p: [0, 0.92, -0.08], r: [0.16, 0, 0.05] });
      b.add(box(1.1, 0.7, 1.3), '#7d5a44', { p: [-1.55, 1.2, -0.12], r: [0.16, 0, 0.05] }).add(cone(0.76, 1.3, 4), '#6b4a3a', { p: [2.7, 0.5, 0], r: [0.16, 0, -Math.PI / 2] });
      b.add(cyl(0.09, 0.12, 2.9, 6), '#532939', { p: [0.4, 2.1, -0.3], r: [0.3, 0, 0.22] }).add(box(1.5, 0.07, 0.07), '#532939', { p: [0.1, 2.9, -0.55], r: [0.3, 0, 0.22] });
      b.add(box(1.2, 0.9, 0.04), '#d8ccb0', { p: [0.2, 2.4, -0.42], r: [0.3, 0, 0.22] });
      for (const x of [-1, 0, 1]) b.add(box(0.09, 0.5, 1.56), '#3a2a26', { p: [x * 1.1, 0.5, 0], r: [0.16, 0, 0.05] });
      const m = propMesh(b.build()); m.position.set(p.tx + p.w / 2, 0, p.ty + p.h / 2); m.rotation.y = hash2(p.tx, p.ty) * 0.3 - 0.15; parent.add(m);
    }
  }
}

/* ---------- objetos com estado: baús, marcos, porta, barris, tochas, NPCs ---------- */
const objs = { chests: {}, ways: {}, door: null, barrels: [], npcs: {}, flames: null, torchPos: [], torchLights: [], bang: null };
function buildObjects(parent) {
  const CS = 0.62, isLid = (m, minY) => (m === 'a45030' || m === '35405b') && minY >= 0.58;
  const base = propGeo('bauBase', b => { b.model('Bau', { s: CS, keep: (m, cx, cy, cz, minY) => !isLid(m, minY) }); b.add(box(1.0 * CS, 0.04, 0.62 * CS), '#241c33', { p: [0, 0.56 * CS, 0] }); });
  const lid = propGeo('bauTampa', b => b.model('Bau', { s: CS, p: [0, -0.6 * CS, 0.37 * CS], keep: (m, cx, cy, cz, minY) => isLid(m, minY) }));
  const loot = propGeo('bauOuro', b => b.add(box(0.8 * CS, 0.1, 0.5 * CS), '#ffcf70', { p: [0, 0.57 * CS, 0], glow: true }));
  for (const o of CHESTS) {
    const g = new THREE.Group(), l = propMesh(lid), gold = new THREE.Mesh(loot.glow, matGlow);
    l.children[0].material = matBody2;
    g.add(propMesh(base)); l.position.set(0, 0.6 * CS, -0.37 * CS); g.add(l, gold);
    g.position.set(o.tx + 0.5, 0, o.ty + 0.5); parent.add(g);
    objs.chests[o.id] = { g, lid: l, gold, k: 0 };
  }
  const stone = propGeo('marco', b => b.add(box(0.8, 0.16, 0.8), '#6f7896', { p: [0, 0.08, 0] }).add(box(0.58, 0.14, 0.58), '#8f9bb7', { p: [0, 0.23, 0] }).add(cyl(0.17, 0.27, 1.3, 4), '#a9b5cf', { p: [0, 0.95, 0], r: [0, Math.PI / 4, 0] }));
  const rune = new Builder().add(cone(0.17, 0.26, 4), '#ffffff', { p: [0, 1.73, 0], r: [0, Math.PI / 4, 0] }).add(box(0.15, 0.15, 0.03), '#ffffff', { p: [0, 1.12, 0.165], r: [0, 0, Math.PI / 4] }).add(box(0.06, 0.26, 0.03), '#ffffff', { p: [0, 0.78, 0.185] }).build().body;
  const crystal = new THREE.OctahedronGeometry(0.15);
  for (const w of WAYSTONES) {
    const g = propMesh(stone), mat = new THREE.MeshBasicMaterial({ color: '#35405b' });
    const cr = new THREE.Mesh(crystal, mat); cr.position.y = 2.25; cr.scale.set(1, 1.5, 1);
    g.add(new THREE.Mesh(rune, mat), cr);
    g.position.set(w.tx + 0.5, 0, w.ty + 0.5); parent.add(g);
    objs.ways[w.id] = { mat, cr, lit: null };
  }
  const dg = propGeo('porta', b => {
    b.add(box(2.96, 0.85, 0.3), '#a45030', { p: [0, 0.43, 0] }).add(box(3.0, 0.12, 0.36), '#35405b', { p: [0, 0.9, 0] }).add(box(0.08, 0.86, 0.34), '#532939', { p: [0, 0.43, 0] });
    for (const x of [-1.1, -0.45, 0.45, 1.1]) b.add(box(0.12, 0.86, 0.34), '#ffb943', { p: [x, 0.43, 0] });
    b.add(box(0.3, 0.3, 0.1), '#35405b', { p: [0, 0.5, -0.17] }).add(new THREE.OctahedronGeometry(0.09), '#45ffdc', { p: [0, 0.5, -0.24], glow: true });
  });
  objs.door = { g: propMesh(dg), k: 0 }; objs.door.g.position.set(73.5, 0, 41.5); parent.add(objs.door.g);
  const barrel = propGeo('barril', b => b.model('Barril', { s: 0.62 }));
  for (const b of World.barrels) {
    const m = propMesh(barrel); m.position.set(b.tx + 0.5, 0, b.ty + 0.5); m.rotation.y = hash2(b.tx, b.ty) * 6.28;
    parent.add(m); objs.barrels.push(m);
  }
  // tochas
  const tb = new Builder();
  for (const t of World.torches) {
    const tx = Math.floor(t.x / TILE), ty = Math.floor(t.y / TILE), z = ty + 1;
    const y = blockAt(tx, ty) === B_PILLAR ? 1.05 : Math.min(wallH(tx, ty), 1.15) + 0.1;
    tb.add(box(0.06, 0.42, 0.06), '#532939', { p: [tx + 0.5, y - 0.2, z + 0.1], r: [0.5, 0, 0] });
    tb.add(box(0.13, 0.08, 0.13), '#35405b', { p: [tx + 0.5, y - 0.03, z + 0.2] });
    objs.torchPos.push(new THREE.Vector3(tx + 0.5, y + 0.1, z + 0.2));
  }
  if (objs.torchPos.length) {
    parent.add(new THREE.Mesh(tb.build().body, matBody));
    objs.flames = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.1), new THREE.MeshBasicMaterial({ color: '#ffa13c' }), objs.torchPos.length);
    objs.flames.frustumCulled = false; parent.add(objs.flames);
  }
  for (let i = 0; i < 4; i++) { const l = new THREE.PointLight('#ffa860', 0, 8, 1.6); objs.torchLights.push(l); scene.add(l); }
  for (const n of NPCS) {
    const f = makeFig(n.id); f.root.position.set(n.tx + 0.5, 0, n.ty + 0.5); f.npc = n; parent.add(f.root); objs.npcs[n.id] = f;
    if (n.ghost) { f.mat.transparent = true; f.mat.opacity = f.def.alpha || 0.6; f.body.castShadow = false; }
  }
  // "!" dourado sobre quem tem missão a dar
  const bang = new Builder().add(box(0.12, 0.34, 0.12), '#ffb943', { p: [0, 0.3, 0], glow: true }).add(box(0.12, 0.12, 0.12), '#ffb943', { p: [0, 0, 0], glow: true }).build();
  objs.bang = new THREE.Mesh(bang.glow, matGlow); parent.add(objs.bang);
}

/* ---------- piscinas de objetos reaproveitados a cada quadro ---------- */
class Pool {
  constructor(make) { this.make = make; this.items = []; this.n = 0; }
  begin() { this.n = 0; }
  next() { let o = this.items[this.n]; if (!o) { o = this.make(); this.items.push(o); scene.add(o); } o.visible = true; this.n++; return o; }
  end() { for (let i = this.n; i < this.items.length; i++) this.items[i].visible = false; }
}
const pools = {};
let coins, parts, marker, aimArrow, slash, spinRing, slash2, spinRing2, hero = null, heroCls = null, mate = null, mateCls = null;
const figs = new Map();
function buildDynamics() {
  const arrow = (shaft, glow) => { const b = new Builder(); b.add(box(0.5, 0.04, 0.04), shaft, { glow }).add(cone(0.06, 0.17, 4), glow ? shaft : '#bbdeef', { r: [0, 0, -Math.PI / 2], p: [0.32, 0, 0], glow }).add(box(0.13, 0.11, 0.02), glow ? shaft : '#bd2042', { p: [-0.22, 0, 0], glow }).add(box(0.13, 0.02, 0.11), glow ? shaft : '#bd2042', { p: [-0.22, 0, 0], glow }); return b.build(); };
  const shots = {
    arrow: arrow('#f6ead0', false), earrow: arrow('#ff5c8a', true),
    pierce: new Builder().add(box(0.95, 0.07, 0.07), '#45ffdc', { glow: true }).add(cone(0.12, 0.3, 4), '#e8ffff', { r: [0, 0, -Math.PI / 2], p: [0.6, 0, 0], glow: true }).build(),
    bolt: new Builder().add(new THREE.OctahedronGeometry(0.17), '#b48cff', { glow: true }).add(new THREE.OctahedronGeometry(0.09), '#f0e6ff', { glow: true, p: [0.06, 0, 0] }).build(),
    fire: new Builder().add(ico(0.22, 0), '#ff8a2c', { glow: true }).add(ico(0.12, 0), '#ffe08a', { glow: true, p: [0.08, 0, 0] }).build(),
    shard: new Builder().add(new THREE.OctahedronGeometry(0.16), '#b8c6f0', { glow: true, s: [1.9, 0.8, 0.8] }).build(),
    holy: new Builder().add(ico(0.16, 0), '#ffe08a', { glow: true }).add(box(0.5, 0.05, 0.05), '#fff9ed', { glow: true }).add(box(0.05, 0.3, 0.05), '#fff9ed', { glow: true }).build(),
    thorn: new Builder().add(cone(0.07, 0.5, 5), '#93d349', { r: [0, 0, -Math.PI / 2], glow: true }).add(box(0.16, 0.03, 0.14), '#158562', { p: [-0.2, 0, 0] }).build(),
    shade: new Builder().add(new THREE.OctahedronGeometry(0.18), '#773cc4', { glow: true }).add(new THREE.OctahedronGeometry(0.1), '#c47bff', { glow: true, p: [0.07, 0, 0] }).build(),
    dagger: new Builder().add(box(0.34, 0.03, 0.08), '#bbdeef').add(box(0.12, 0.05, 0.05), '#532939', { p: [-0.22, 0, 0] }).build(),
    glob: new Builder().add(ico(0.2, 1), '#93d349', { glow: true, s: [1.25, 0.9, 0.9] }).add(ico(0.09, 0), '#c5ef8f', { glow: true, p: [-0.2, 0.05, 0.04] }).build()
  };
  for (const k in shots) pools['shot_' + k] = new Pool(() => propMesh(shots[k], false));
  const gear = {
    Pocao: propGeo('i_pocao', b => b.model('Pocao', { s: 0.52 })),
    Espada: propGeo('i_espada', b => b.model('Espada', { s: 0.46, r: [0, 0, 0.5], p: [0.14, 0, 0] })),
    Machado: propGeo('i_machado', b => b.model('Machado', { s: 0.75, r: [0, 0, 0.35], p: [0.08, 0, 0] })),
    Escudo: propGeo('i_escudo', b => b.model('Escudo', { s: 0.46 })),
    Gema: propGeo('i_gema', b => b.add(new THREE.OctahedronGeometry(0.17), '#45ffdc', { p: [0, 0.3, 0], glow: true }).add(new THREE.TorusGeometry(0.11, 0.035, 5, 10), '#ffb943', { p: [0, 0.57, 0] }))
  };
  const ringG = new THREE.RingGeometry(0.27, 0.34, 20).rotateX(-Math.PI / 2);
  for (const k in gear) pools['item_' + k] = new Pool(() => {
    const g = new THREE.Group(), m = propMesh(gear[k], false); g.add(m); g.userData.m = m; m.rotation.order = 'YXZ';
    if (k !== 'Pocao') { const r = new THREE.Mesh(ringG, decalMat('#ffffff', 0.75)); r.position.y = 0.03; g.add(r); g.userData.ring = r; }
    return g;
  });
  const coinG = new Builder().add(cyl(0.12, 0.12, 0.04, 8), '#ffb943', { r: [Math.PI / 2, 0, 0] }).add(cyl(0.07, 0.07, 0.05, 6), '#ffe08a', { r: [Math.PI / 2, 0, 0] }).build().body;
  coins = new THREE.InstancedMesh(coinG, matBody, 96); coins.frustumCulled = false; coins.count = 0; scene.add(coins);
  parts = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.5), new THREE.MeshBasicMaterial(), 440);
  parts.frustumCulled = false; parts.count = 0; parts.setColorAt(0, _c.set('#fff')); scene.add(parts);
  pools.ring = new Pool(() => new THREE.Mesh(new THREE.RingGeometry(0.84, 1, 32).rotateX(-Math.PI / 2), decalMat('#fff', 1)));
  // avisos de ataque no chão
  const discG = new THREE.CircleGeometry(1, 32).rotateX(-Math.PI / 2), edgeG = new THREE.RingGeometry(0.94, 1, 32).rotateX(-Math.PI / 2);
  const mA = decalMat('#e62e60', 0.2), mB = decalMat('#e62e60', 0.34), mE = decalMat('#ff7fa6', 0.8), mF = decalMat('#fff0f4', 0.75);
  const aA = decalMat('#ff7a3c', 0.22), aB = decalMat('#ff7a3c', 0.36), aE = decalMat('#ffb943', 0.85);
  pools.disc = new Pool(() => { const g = new THREE.Group(), a = new THREE.Mesh(discG, mA), b = new THREE.Mesh(discG, mB), e = new THREE.Mesh(edgeG, mE); a.position.y = 0.03; b.position.y = 0.04; e.position.y = 0.05; g.add(a, b, e); g.userData = { a, b, e }; return g; });
  for (const arc of [2.1, 3.8]) {
    const sg = new THREE.CircleGeometry(1, 20, -arc / 2, arc).rotateX(-Math.PI / 2);
    pools['sector' + arc] = new Pool(() => { const g = new THREE.Group(), a = new THREE.Mesh(sg, mA), b = new THREE.Mesh(sg, mB), f = new THREE.Mesh(sg, mF); a.position.y = 0.03; b.position.y = 0.04; f.position.y = 0.05; g.add(a, b, f); g.userData = { a, b, f }; return g; });
  }
  const bandG = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0.5, 0, 0);
  pools.band = new Pool(() => { const g = new THREE.Group(), a = new THREE.Mesh(bandG, mA), b = new THREE.Mesh(bandG, mB); a.position.y = 0.03; b.position.y = 0.04; g.add(a, b); g.userData = { a, b }; return g; });
  objs.hazMats = { mA, mB, mE, aA, aB, aE, tA: decalMat('#93d349', 0.22), tB: decalMat('#93d349', 0.38), tE: decalMat('#c5ef8f', 0.85) };
  // marcador de interação, seta de mira e rastro da espada
  marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.14), new THREE.MeshBasicMaterial({ color: '#45ffdc' })); marker.scale.set(1, 1.6, 1); scene.add(marker);
  const ag = new THREE.BufferGeometry(); ag.setAttribute('position', new THREE.Float32BufferAttribute([1.02, 0, 0, 0.76, 0, -0.15, 0.76, 0, 0.15], 3));
  aimArrow = new THREE.Mesh(ag, decalMat('#45ffdc', 0.75)); aimArrow.position.y = 0.04; scene.add(aimArrow);
  slash = new THREE.Mesh(new THREE.RingGeometry(0.66, 1, 18, 1, -0.8, 1.6).rotateX(-Math.PI / 2), decalMat('#eafffa', 0.6)); scene.add(slash);
  spinRing = new THREE.Mesh(new THREE.RingGeometry(0.7, 1, 28, 1, 0, 4.6).rotateX(-Math.PI / 2), decalMat('#eafffa', 0.55)); scene.add(spinRing);
  // rastros dos golpes do parceiro (jogo em dupla)
  slash2 = new THREE.Mesh(slash.geometry, decalMat('#c8fff4', 0.6)); slash2.visible = false; scene.add(slash2);
  spinRing2 = new THREE.Mesh(spinRing.geometry, decalMat('#c8fff4', 0.55)); spinRing2.visible = false; scene.add(spinRing2);
  pools.portal = new Pool(() => {   // portal de fenda: aro em pé, miolo translúcido e um cristal no centro
    const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: '#ffffff' }), mat2 = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.08, 6, 22), mat), disc = new THREE.Mesh(new THREE.CircleGeometry(0.58, 7), mat2), core = new THREE.Mesh(new THREE.OctahedronGeometry(0.16), mat);
    const up = new THREE.Group(); up.add(ring, disc, core); up.position.y = 1.08; up.scale.set(1, 1.4, 1); g.add(up);
    const base = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.8, 20).rotateX(-Math.PI / 2), mat2); base.position.y = 0.04; g.add(base);
    g.userData = { mat, mat2, ring, core, disc };
    return g;
  });
  pools.qobj = new Pool(() => {   // objeto de missão: caixa de óleo ou veio de brasa-viva
    const g = new THREE.Group(), crate = new THREE.Group(), vein = new THREE.Group();
    const wood = new THREE.MeshLambertMaterial({ color: '#a8703a' }), band = new THREE.MeshLambertMaterial({ color: '#532939' }), glow = new THREE.MeshBasicMaterial({ color: '#ffb04a' }), rock = new THREE.MeshLambertMaterial({ color: '#3a3437' });
    const bx = new THREE.Mesh(box(0.62, 0.5, 0.62), wood); bx.position.y = 0.25; bx.castShadow = true;
    const b1 = new THREE.Mesh(box(0.66, 0.08, 0.66), band); b1.position.y = 0.42;
    const b2 = new THREE.Mesh(box(0.66, 0.08, 0.66), band); b2.position.y = 0.1;
    crate.add(bx, b1, b2);
    const base = new THREE.Mesh(new THREE.DodecahedronGeometry(0.34), rock); base.position.y = 0.12; base.scale.set(1.2, 0.6, 1.2); vein.add(base);
    for (const [x, y, z, s, r] of [[0, 0.5, 0, 0.2, 0], [0.2, 0.36, 0.1, 0.13, 0.5], [-0.18, 0.34, -0.08, 0.12, -0.4]]) {
      const c = new THREE.Mesh(new THREE.OctahedronGeometry(s), glow); c.position.set(x, y, z); c.scale.y = 1.8; c.rotation.z = r; vein.add(c);
    }
    g.add(crate, vein); g.userData = { crate, vein };
    return g;
  });
  pools.eslash = new Pool(() => new THREE.Mesh(new THREE.RingGeometry(0.62, 1, 18, 1, -1, 2).rotateX(-Math.PI / 2), decalMat('#ffc2d2', 0.6)));
}

/* ---------- herói ---------- */
function syncHero(dt, t, show) {
  if (show && heroCls !== P.cls) {
    if (hero) dropFig(hero);
    hero = makeFig(CLASSES[P.cls].model, { hero: true }); heroCls = P.cls; hero.face = P.aim; scene.add(hero.root);
  }
  if (hero) {
    hero.root.visible = show; aimArrow.visible = false; slash.visible = false; spinRing.visible = false;
    if (show) {
      poseHero(P, hero, dt, t, slash, spinRing);
      const hid = P.hideT > 0 && !P.dead;   // Sumiço do Ladino: o próprio jogador se vê desbotado
      hero.mat.transparent = hid; hero.mat.opacity = hid ? 0.4 : 1; hero.mat.depthWrite = !hid;
      if (G.state === 'play' && !P.dead) { aimArrow.visible = true; aimArrow.position.set(P.x * U, 0.04, P.y * U); aimArrow.rotation.y = -P.aim; }
    }
  }
  // o herói do parceiro (jogo em dupla): mesmo boneco, mesmos gestos, sem a seta de mira
  const showM = show && M.on;
  if (showM && mateCls !== M.cls) {
    if (mate) dropFig(mate);
    mate = makeFig(CLASSES[M.cls].model, { hero: true }); mateCls = M.cls; mate.face = M.aim; scene.add(mate.root);
  }
  if (mate) {
    mate.root.visible = showM; slash2.visible = false; spinRing2.visible = false;
    if (showM) {
      poseHero(M, mate, dt, t, slash2, spinRing2);
      const ghost = !M.dead && (M.away || M.busy || M.hide);   // fora do jogo, com um painel aberto ou no Sumiço: aparece desbotado
      mate.mat.transparent = ghost; mate.mat.opacity = ghost ? 0.45 : 1; mate.mat.depthWrite = !ghost;
    }
  }
}
// Posa o boneco de um herói: H é o herói deste aparelho (P) ou o do parceiro (M)
function poseHero(H, h, dt, t, slash, spinRing) {
  const tl = h.tilt, sp = h.spin, x = H.x * U, z = H.y * U;
  h.root.position.set(x, 0, z);
  tl.rotation.set(0, 0, 0); tl.position.set(0, 0, 0); tl.scale.set(1, 1, 1); sp.rotation.set(0, 0, 0);
  let twist = 0, face = H.aim;
  if (H.dead) {
    h.deadK = Math.min(1, h.deadK + dt * 2.4);
    tl.rotation.x = -h.deadK * 1.45; tl.position.y = h.deadK * 0.08;
  } else {
    h.deadK = 0;
    h.walkK = lerp(h.walkK, H.moving ? 1 : 0, 1 - Math.exp(-14 * dt));
    const w = Math.sin(H.walkT * 11);
    tl.position.y = Math.abs(w) * 0.09 * h.walkK;
    tl.rotation.z = w * 0.07 * h.walkK;
    tl.rotation.x = 0.1 * h.walkK;
    tl.scale.y = 1 + Math.sin(t * 2.6) * 0.015;
    if (H.dashT > 0) {
      face = Math.atan2(H.dashDy, H.dashDx);
      if (H.chargeHit) { tl.rotation.x = 0.5; tl.position.y = 0.05; }
      else { sp.rotation.x = (1 - H.dashT / 0.17) * Math.PI * 2; tl.position.y = 0.12; }
    } else if (H.spinT > 0) {
      const k = 1 - H.spinT / 0.36;
      twist = k * Math.PI * 4; h.twist = twist;
      spinRing.visible = true; spinRing.position.set(x, 0.6, z); spinRing.scale.setScalar(2.3); spinRing.rotation.y = -k * Math.PI * 4; spinRing.material.opacity = 0.55 * (1 - k * 0.6);
    } else if (H.swing) {
      const s = H.swing, k = clamp(s.t / s.dur, 0, 1), q = 1 - (1 - k) * (1 - k);
      twist = s.dir * lerp(-0.7, 1.5, q); tl.rotation.x += 0.16;
      slash.visible = true; slash.position.set(x, 0.62, z); slash.scale.setScalar(s.reach * U);
      slash.rotation.y = -(s.ang + s.dir * (0.5 - q) * s.arc * 0.8); slash.material.opacity = 0.62 * (1 - k * k);
    } else if (H.castT > 0) {
      const k = clamp(H.castT / 0.2, 0, 1);
      tl.rotation.x -= 0.28 * k; tl.scale.y *= 1 - 0.06 * k;
    }
    if (H.novaT > 0) { const k = 1 - H.novaT / 0.3; tl.position.y += Math.sin(k * Math.PI) * 0.4; tl.scale.multiplyScalar(1 + Math.sin(k * Math.PI) * 0.12); }
  }
  h.twist = H.spinT > 0 ? twist : lerp(h.twist, twist, 1 - Math.exp(-28 * dt));
  tl.rotation.y = h.twist;
  h.face = angTo(h.face, face, 1 - Math.exp(-20 * dt));
  h.root.rotation.y = Math.PI / 2 - h.face;
  const rage = H.rageT > 0 && !H.dead ? 0.22 + Math.sin(t * 14) * 0.1 : 0;   // Fúria do Bárbaro: o herói pulsa em vermelho
  h.mat.emissive.setRGB(H.hurtT > 0 ? 0.8 : rage, H.hurtT > 0 ? 0.1 : 0, H.hurtT > 0 ? 0.2 : rage * 0.15);
  const blink = !H.dead && H.inv > 0 && H.dashT <= 0 && H.hurtT <= 0 && Math.floor(t * 14) % 2 === 0;
  h.body.visible = !blink; h.sil.visible = !blink; if (h.glow) h.glow.visible = !blink;
}

/* ---------- inimigos ---------- */
const FACE_ANG = { windup: 1, lunge: 1, slamWind: 1, chargeWind: 1, charge: 1, sweepWind: 1, spitWind: 1, leapWind: 1, leap: 1 };
function animEnemy(e, f, dt, t) {
  const d = e.def, st = e.state, tl = f.tilt, sp = f.spin, hover = f.def.hover || 0;
  tl.rotation.set(0, 0, 0); tl.position.set(0, hover ? hover + Math.sin(t * 2.2 + e.id) * 0.06 : 0, 0); tl.scale.set(1, 1, 1); sp.rotation.set(0, 0, 0);
  f.root.position.set(e.x * U, 0, e.y * U);
  if (e.dead) {
    const k = f.deadK; tl.rotation.x = -Math.min(1, k * 1.6) * 1.4;
    tl.scale.setScalar(Math.max(0.01, 1 - Math.max(0, k - 0.45) * 1.8));
    if (f.bar) f.bar.visible = false;
    return;
  }
  let target = f.face; const mx = e.x - f.lx, my = e.y - f.ly;
  if (FACE_ANG[st] || e.strikeT > 0) target = e.ang;
  else if (e.aggro) { const tg = e.tgt || P; target = Math.atan2(tg.y - e.y, tg.x - e.x); }
  else if (Math.hypot(mx, my) > 0.25) target = Math.atan2(my, mx);
  f.face = angTo(f.face, target, 1 - Math.exp(-12 * dt)); f.lx = e.x; f.ly = e.y;
  f.root.rotation.y = Math.PI / 2 - f.face;
  const bob = Math.abs(Math.sin(e.walk)), sw = Math.sin(e.walk);
  let twist = 0;
  switch (d.ai) {
    case 'hop':
      if (st === 'hop') { const s = Math.sin(clamp(1 - e.t / 0.36, 0, 1) * Math.PI); tl.position.y = s * 0.45; tl.scale.set(1 - 0.12 * s, 1 + 0.25 * s, 1 - 0.12 * s); }
      else { const q = Math.sin(e.anim * 5) * 0.06; tl.scale.set(1 + q, 1 - q, 1 + q); }
      break;
    case 'lunge':
      tl.position.y = bob * 0.06;
      if (st === 'windup') { tl.scale.y = 0.78; tl.rotation.x = -0.18; }
      else if (st === 'lunge') { tl.rotation.x = 0.25; tl.position.y = 0.16; tl.scale.z = 1.18; }
      break;
    case 'melee': case 'blink':
      tl.position.y += bob * 0.07; tl.rotation.z = sw * 0.06;
      if (st === 'windup') { const k = clamp(1 - e.t / d.windup, 0, 1); tl.rotation.x = -0.3 * k; twist = -0.7 * k; tl.scale.y = 1 + 0.06 * k; }
      if (e.strikeT > 0) { const q = e.strikeT / 0.18; tl.rotation.x = 0.35 * q; twist = 1.3 * q; }
      break;
    case 'ranged':
      tl.position.y += bob * 0.06; tl.rotation.z = sw * 0.05;
      if (st === 'windup') tl.rotation.x = -0.14;
      if (e.strikeT > 0) tl.rotation.x = -0.3 * e.strikeT / 0.15;
      break;
    case 'brood':   // Mãe do Lodo: agacha antes do salto, estica no ar, incha para cuspir
      if (st === 'leapWind') { const k = clamp(1 - e.t / 0.6, 0, 1); tl.scale.set(1 + 0.24 * k, 1 - 0.34 * k, 1 + 0.24 * k); }
      else if (st === 'leap') { const s = Math.sin(clamp(1 - e.t / 0.55, 0, 1) * Math.PI); tl.position.y = s * 0.62; tl.scale.set(1 - 0.12 * s, 1 + 0.22 * s, 1 - 0.12 * s); }
      else if (st === 'spitWind') { const k = clamp(1 - e.t / 0.55, 0, 1); tl.scale.set(1 - 0.08 * k, 1 + 0.18 * k, 1 - 0.08 * k); tl.rotation.x = -0.22 * k; }
      else { const q = Math.sin(t * 4 + e.id) * 0.05; tl.scale.set(1 + q, 1 - q, 1 + q); }
      if (e.strikeT > 0) { const q = e.strikeT / 0.25; tl.scale.set(1 + 0.3 * q, 1 - 0.4 * q, 1 + 0.3 * q); }
      break;
    case 'king':
      if (st === 'shardWind') { const k = clamp(1 - e.t / 0.6, 0, 1); tl.position.y = 0.2 * k; twist = k * 6.28; }
    // falls through
    case 'ogre':
      tl.position.y += bob * 0.06; tl.rotation.z = sw * 0.04;
      if (st === 'slamWind') { const k = clamp(1 - e.t / 0.85, 0, 1); tl.rotation.x = -0.35 * k; tl.position.y = 0.18 * k; twist = -0.5 * k; }
      else if (st === 'chargeWind') { tl.rotation.z = Math.sin(t * 40) * 0.05; tl.rotation.x = 0.15; }
      else if (st === 'charge') { tl.rotation.x = 0.36; tl.position.y = bob * 0.14; }
      else if (st === 'recover' && e.dizzy > 0) tl.rotation.z = Math.sin(t * 9) * 0.18;
      if (e.strikeT > 0) { tl.rotation.x = 0.5 * e.strikeT / 0.22; twist = 1.1 * e.strikeT / 0.22; }
      break;
    case 'boss':
      if (st === 'sweepWind') twist = -0.9 * clamp(1 - e.t / 0.6, 0, 1);
      else if (st === 'shardWind') { const k = clamp(1 - e.t / 0.55, 0, 1); tl.position.y += 0.35 * k; twist = k * 6.28; }
      else if (st === 'ashWind') { const k = clamp(1 - e.t / 0.5, 0, 1); tl.position.y += 0.4 * k; tl.scale.setScalar(1 + 0.08 * k); }
      if (e.strikeT > 0) twist = 1.4 * e.strikeT / 0.22;
      break;
  }
  tl.rotation.y = twist;
  const fl = e.flash > 0 ? 0.75 : 0, fu = e.fury ? 0.3 + Math.sin(t * 9) * 0.14 : 0;   // chefe em fúria pulsa em vermelho
  f.mat.emissive.setRGB(Math.max(fl, fu), fl, fl);
  const a = e.alpha * (f.def.alpha || 1);
  f.mat.transparent = a < 0.99; f.mat.opacity = a; f.mat.depthWrite = a > 0.5;
  if (f.glow) f.glow.visible = e.alpha > 0.3;
  if (f.bar) {
    const show = e.hp < e.maxHp; f.bar.visible = show;
    if (show) { const fr = clamp(e.hp / e.maxHp, 0.03, 1); f.barFg.scale.set(0.86 * fr, 0.07, 1); f.barFg.center.x = 0.5 / fr; }
  }
}
function syncEnemies(dt, t) {
  const rx = (cam.D * 0.29 * camera.aspect + 4) * TILE, ry = (cam.D * 0.36 + 5) * TILE, cx = cam.x * TILE, cy = cam.z * TILE;
  for (const e of G.enemies) {
    let f = figs.get(e);
    const near = Math.abs(e.x - cx) < rx && Math.abs(e.y - cy) < ry;
    if (!f) {
      if (e.dead || !near) continue;
      f = makeFig(ENEMY_FIG[e.type], { bar: !e.def.boss }); f.face = Math.PI / 2; f.lx = e.x; f.ly = e.y;
      figs.set(e, f); scene.add(f.root);
    }
    f.seen = frameN;
    if (e.dead) { f.deadK += dt * 2; if (f.deadK >= 1) { dropFig(f); figs.delete(e); continue; } } else f.deadK = 0;
    f.root.visible = near; if (near) animEnemy(e, f, dt, t);
  }
  for (const [e, f] of figs) if (f.seen !== frameN) { dropFig(f); figs.delete(e); }
  const b = G.bossRef;
  if (b && !b.dead && b.type === 'morvath') { bossLight.position.set(b.x * U, 1.8, b.y * U + 0.3); bossLight.intensity = (b.phase === 2 ? 16 : 9) * b.alpha; bossLight.color.set(b.phase === 2 ? '#ff6a2c' : '#ff9a4c'); }
  else bossLight.intensity = 0;
}

/* ---------- aliados: lobo do Druida e sombra do Necromante (os deste aparelho e os do parceiro) ---------- */
const allyFigs = new Map(), barAlly = new THREE.SpriteMaterial({ color: '#7fe08f', depthTest: false });
function syncAllies(dt, t) {
  const draw = a => {
    let f = allyFigs.get(a);
    if (!f) {
      f = makeFig(ENEMY_FIG[a.type], { bar: true }); f.face = a.ang; f.barFg.material = barAlly;
      if (a.kind !== 'wolf') { f.mat.color.set('#7a5cc0'); f.mat.transparent = true; f.mat.opacity = 0.72; f.mat.emissive.set('#2a0f55'); }
      else { f.mat.color.set('#c8ffd0'); f.mat.emissive.set('#0c3a1c'); }
      allyFigs.set(a, f); scene.add(f.root);
    }
    f.seen = frameN;
    const tl = f.tilt, hover = f.def.hover || 0, bob = Math.abs(Math.sin(a.walk));
    f.root.position.set(a.x * U, 0, a.y * U);
    f.face = angTo(f.face, a.ang, 1 - Math.exp(-14 * dt)); f.root.rotation.y = Math.PI / 2 - f.face;
    tl.rotation.set(a.strikeT > 0 ? 0.32 * a.strikeT / 0.2 : 0, 0, 0);
    tl.position.set(0, hover + (a.moving ? bob * 0.08 : 0) + (a.kind !== 'wolf' ? 0.05 + Math.sin(t * 3 + a.x) * 0.04 : 0), 0);
    const k = Math.min(1, a.t * 5); tl.scale.setScalar(0.2 + 0.8 * k);   // ergue-se do chão
    const fr = clamp(a.hp / a.maxHp, 0.03, 1); f.barFg.scale.set(0.86 * fr, 0.07, 1); f.barFg.center.x = 0.5 / fr;
    if (dist(a.x, a.y, P.x, P.y) < 560) tagAt(a, a.kind === 'sov' ? 'Sombra de ' + ENEMIES[a.type].name.split(',')[0] : a.kind === 'shade' ? 'Sombra' : 'Lobo aliado', 'npc', a.x, a.y, (figH(f) + 0.52) * FIG_S);
  };
  if (G.state !== 'title') { for (const a of G.allies) draw(a); if (M.on) for (const a of M.allies) draw(a); }
  for (const [a, f] of allyFigs) if (f.seen !== frameN) { dropFig(f); allyFigs.delete(a); }
}

/* ---------- portais das fendas (no mundo e dentro das masmorras) ---------- */
function syncPortals(t) {
  const pool = pools.portal; pool.begin();
  if (G.state !== 'title') for (const it of G.inter) {
    if (it.kind !== 'rift' && it.kind !== 'riftout') continue;
    const g = pool.next(), u = g.userData, pulse = 1 + Math.sin(t * 3 + it.x) * 0.05;
    g.position.set(it.x * U, 0, it.y * U);
    u.mat.color.set(it.color); u.mat2.color.set(it.color);
    u.disc.rotation.z = t * 1.8; u.core.rotation.y = t * 3; u.core.position.y = Math.sin(t * 2.4 + it.x) * 0.12; u.ring.scale.set(pulse, pulse, 1);
    if (dist(it.x, it.y, P.x, P.y) > 620) continue;
    if (G.near !== it) tagAt(it, it.kind === 'rift' ? 'Fenda ' + riftRank(it.rift).id + (it.rift.red ? ' instável' : '') + ' · ' + riftClock(it.rift.t) : 'Saída da fenda', it.kind === 'rift' && it.rift.red ? 'danger' : 'npc', it.x, it.y, 2.45);
    if (Math.random() < 0.25) part({ k: 'spark', x: it.x + rand(-16, 16), y: it.y + rand(-6, 6), z: rand(8, 70), vx: 0, vy: 0, vz: rand(20, 50), g: 0, life: 0.8, max: 0.8, size: 3.2, color: it.color });
  }
  pool.end();
  const qp = pools.qobj; qp.begin();   // objetos de missão espalhados pelo chão
  if (G.state !== 'title') for (const it of G.inter) {
    if (it.kind !== 'qobj') continue;
    const g = qp.next(), u = g.userData;
    g.position.set(it.x * U, 0, it.y * U); g.rotation.y = it.i * 1.3;
    u.crate.visible = it.obj === 'crate'; u.vein.visible = it.obj === 'vein';
    if (dist(it.x, it.y, P.x, P.y) > 520) continue;
    if (G.near !== it) tagAt(it, QOBJ[it.obj].name, 'npc', it.x, it.y, 1.25);
    if (Math.random() < 0.1) part({ k: 'spark', x: it.x + rand(-12, 12), y: it.y + rand(-12, 12), z: rand(14, 40), vx: 0, vy: 0, vz: rand(20, 40), g: 0, life: 0.8, max: 0.8, size: 3, color: QOBJ[it.obj].color });
  }
  qp.end();
}

/* ---------- avisos de ataque ---------- */
function syncTelegraphs() {
  const s21 = pools['sector2.1'], s38 = pools['sector3.8'], band = pools.band, disc = pools.disc, es = pools.eslash, hm = objs.hazMats;
  s21.begin(); s38.begin(); band.begin(); disc.begin(); es.begin();
  const sector = (pool, e, reach, k) => { const g = pool.next(), r = reach * U; g.position.set(e.x * U, 0, e.y * U); g.rotation.y = -e.ang; g.userData.a.scale.setScalar(r); g.userData.b.scale.setScalar(r * Math.sqrt(clamp(k, 0.02, 1))); g.userData.b.visible = true; g.userData.a.visible = true; g.userData.f.visible = false; };
  const bandAt = (e, len, wid, k, thin) => { const g = band.next(); g.position.set(e.x * U, 0, e.y * U); g.rotation.y = -e.ang; g.userData.a.scale.set(len * U, 1, wid * U); g.userData.b.scale.set(len * U * clamp(k, 0.02, 1), 1, wid * U); g.userData.b.visible = !thin || k >= 1; };
  for (const [e, f] of figs) {
    if (e.dead || !f.root.visible) continue;
    const d = e.def, st = e.state;
    if ((d.ai === 'melee' || d.ai === 'blink') && st === 'windup') sector(s21, e, d.reach + P.r, 1 - e.t / d.windup);
    else if (d.ai === 'lunge' && st === 'windup') bandAt(e, 170, e.r * 2 + 4, 1 - e.t / 0.42);
    else if (d.ai === 'ranged' && st === 'windup') bandAt(e, 370, 5, e.t < 0.18 ? 1 : 0, true);
    else if ((d.ai === 'ogre' || d.ai === 'king') && st === 'chargeWind') bandAt(e, 360, e.r * 2, 1 - e.t / 0.75);
    else if (d.ai === 'brood' && st === 'spitWind') bandAt(e, 330, 5, e.t < 0.2 ? 1 : 0, true);
    else if (d.ai === 'boss' && st === 'sweepWind') sector(s38, e, 118 + P.r, 1 - e.t / 0.6);
    if (e.strikeT > 0 && d.ai !== 'ranged' && d.ai !== 'brood') {
      const m = es.next(), reach = d.ai === 'boss' ? 118 : d.ai === 'ogre' || d.ai === 'king' ? 96 : d.reach;
      m.position.set(e.x * U, 0.5, e.y * U); m.rotation.y = -e.ang; m.scale.setScalar((reach + 12) * U);
    }
  }
  for (const h of G.hazards) {
    const g = disc.next(), r = h.r * U, k = clamp(h.t / h.dur, 0, 1), u = g.userData;
    g.position.set(h.x * U, 0, h.y * U);
    u.a.scale.setScalar(r); u.e.scale.setScalar(r); u.b.scale.setScalar(r * k);
    u.a.material = h.ash ? hm.aA : h.tox ? hm.tA : hm.mA; u.b.material = h.ash ? hm.aB : h.tox ? hm.tB : hm.mB; u.e.material = h.ash ? hm.aE : h.tox ? hm.tE : hm.mE;
  }
  s21.end(); s38.end(); band.end(); disc.end(); es.end();
}

/* ---------- objetos do cenário com estado ---------- */
function syncObjects(dt, t) {
  for (const it of G.inter) {
    if (it.kind === 'chest') { const o = objs.chests[it.id]; if (!o) continue; o.k = lerp(o.k, it.open ? 1 : 0, 1 - Math.exp(-9 * dt)); o.lid.rotation.x = -o.k * 1.3; o.gold.visible = o.k > 0.05; }
    else if (it.kind === 'way') {
      const o = objs.ways[it.id]; if (!o) continue;
      if (o.lit !== it.lit) { o.lit = it.lit; o.mat.color.set(it.lit ? '#45ffdc' : '#35405b'); }
      o.cr.rotation.y = t * (it.lit ? 1.6 : 0.3); o.cr.position.y = 2.25 + Math.sin(t * 2 + it.tx) * (it.lit ? 0.08 : 0.02);
      if (it.lit && Math.random() < dt * 2.5 && Math.abs(it.x - P.x) < 520) part({ k: 'spark', x: it.x + rand(-10, 10), y: it.y + rand(-10, 10), z: rand(10, 50), vx: 0, vy: 0, vz: rand(25, 50), g: 0, life: 0.9, max: 0.9, size: 3.5, color: PAL.mint });
    } else if (it.kind === 'door') { const o = objs.door; o.k = lerp(o.k, it.open ? 1 : 0, 1 - Math.exp(-4 * dt)); o.g.position.y = -o.k * 1.1; o.g.visible = o.k < 0.97; }
  }
  for (let i = 0; i < objs.barrels.length; i++) objs.barrels[i].visible = !(G.barrels[i] && G.barrels[i].broken);
  for (const id in objs.npcs) {
    const f = objs.npcs[id], n = f.npc, x = (n.tx + 0.5) * TILE, y = (n.ty + 0.5) * TILE;
    const nearP = G.state !== 'title' && dist(x, y, P.x, P.y) < 150;
    f.face = angTo(f.face, nearP ? Math.atan2(P.y - y, P.x - x) : Math.PI / 2, 1 - Math.exp(-6 * dt));
    f.root.rotation.y = Math.PI / 2 - f.face;
    f.root.position.set(n.tx + 0.5, n.ghost ? (f.def.hover || 0.1) + Math.sin(t * 1.7) * 0.05 : 0, n.ty + 0.5);   // o espectro muda de lugar ao longo da trilha
    f.tilt.scale.y = 1 + Math.sin(t * 2.2 + n.tx) * 0.02;
  }
  // "!" dourado sobre quem o passo atual da trilha manda procurar
  const qs = QUESTS[G.quest.step], b = objs.bang, tf = G.state !== 'title' && qs && qs.t === 'talk' ? objs.npcs[qs.npc] : null;
  b.visible = !!tf;
  if (tf) { b.position.set(tf.npc.tx + 0.5, tf.def.h * FIG_S + 0.78 + Math.sin(t * 3) * 0.08, tf.npc.ty + 0.5); b.rotation.y = t * 2; }
  const n = G.near;
  marker.visible = !!n && G.state === 'play';
  if (marker.visible) { marker.position.set(n.x * U, (n.kind === 'npc' ? 1.85 : n.kind === 'way' || n.kind === 'rift' || n.kind === 'riftout' ? 2.45 : 1.15) + Math.sin(t * 5) * 0.08, n.y * U); marker.rotation.y = t * 3; }
  if (water) water.position.y = -0.16 + Math.sin(t * 1.3) * 0.015;
  if (objs.flames) {
    objs.torchPos.forEach((p, i) => { const s = 1 + Math.sin(t * 13 + i * 2.7) * 0.2; _p.copy(p); _p.y += s * 0.04; _s.set(s * 0.9, s * 1.5, s * 0.9); _q.identity(); objs.flames.setMatrixAt(i, _m.compose(_p, _q, _s)); });
    objs.flames.instanceMatrix.needsUpdate = true;
  }
}

/* ---------- projéteis, itens caídos e partículas ---------- */
function syncShots(t) {
  for (const k in pools) if (k.startsWith('shot_') || k.startsWith('item_')) pools[k].begin();
  for (const s of G.shots) {
    const key = s.enemy && s.kind === 'arrow' ? 'earrow' : s.kind, o = pools['shot_' + key].next();
    o.position.set(s.x * U, s.kind === 'shard' ? 0.6 : 0.72, s.y * U); o.rotation.set(0, -s.ang, 0);
    if (s.kind === 'bolt' || s.kind === 'fire' || s.kind === 'shard' || s.kind === 'holy' || s.kind === 'shade') o.rotation.x = t * 12;
    o.scale.setScalar(s.kind === 'bolt' || s.kind === 'holy' || s.kind === 'shade' ? s.r / 7 : 1);
  }
  let nc = 0;
  for (const p of G.pickups) {
    const hop = p.t < 0.4 ? Math.sin(p.t / 0.4 * Math.PI) * 0.5 : 0, y = 0.12 + hop + Math.sin(p.t * 3) * 0.04;
    if (p.kind === 'gold') { if (nc < 96) setInst(coins, nc++, p.x * U, y + 0.1, p.y * U, p.t * 5 + p.x, 1, 1, 1); continue; }
    const key = p.kind === 'potion' ? 'Pocao' : (p.item.model || 'Gema'), o = pools['item_' + key].next();
    o.position.set(p.x * U, 0, p.y * U);
    o.userData.m.position.y = y + 0.05; o.userData.m.rotation.set(key === 'Pocao' ? -0.35 : -0.85, Math.sin(p.t * 2.4) * 0.45, 0);
    if (o.userData.ring) o.userData.ring.material.color.set(RARITY[p.item.rar].color);
  }
  coins.count = nc; coins.instanceMatrix.needsUpdate = true;
  for (const k in pools) if (k.startsWith('shot_') || k.startsWith('item_')) pools[k].end();
}
function syncParts() {
  let n = 0; pools.ring.begin();
  for (const p of G.parts) {
    const k = p.life / p.max;
    if (p.k === 'ring') {
      const m = pools.ring.next(), s = p.size * U * (0.25 + 0.75 * (1 - k * k));
      m.position.set(p.x * U, 0.06, p.y * U); m.scale.setScalar(s); m.material.color.set(p.color); m.material.opacity = k * 0.9;
      continue;
    }
    if (n >= 440) continue;
    const s = p.size * U * (p.k === 'puff' ? 0.5 + 0.7 * k : 0.35 + 0.65 * k);
    _p.set(p.x * U, p.z * U, p.y * U); _q.identity(); _s.set(s, s, s);
    parts.setMatrixAt(n, _m.compose(_p, _q, _s)); parts.setColorAt(n, col(p.color)); n++;
  }
  pools.ring.end();
  parts.count = n; parts.instanceMatrix.needsUpdate = true; if (parts.instanceColor) parts.instanceColor.needsUpdate = true;
}
/* ---------- etiquetas: nível sobre os inimigos e nome sobre os personagens ---------- */
const tags = new Map();   // dono (inimigo ou personagem) -> elemento
function tagAt(owner, text, cls, x, y, h) {
  let el = tags.get(owner);
  if (!el) { el = document.createElement('div'); el._k = ''; floatersEl.appendChild(el); tags.set(owner, el); }
  const k = cls + '|' + text;
  if (el._k !== k) { el._k = k; el.className = 'tag ' + cls; el.textContent = text; }
  _p.set(x * U, h, y * U).project(camera);
  el.style.transform = 'translate(' + ((_p.x * 0.5 + 0.5) * window.innerWidth).toFixed(1) + 'px,' + ((-_p.y * 0.5 + 0.5) * window.innerHeight).toFixed(1) + 'px) translate(-50%,-100%)';
  el._seen = frameN;
}
function syncTags() {
  if (G.state !== 'title') {
    for (const [e, f] of figs) {   // cor pela diferença para o nível do herói
      if (e.dead || !f.root.visible || e.alpha < 0.3 || dist(e.x, e.y, P.x, P.y) > 560) continue;
      const g = e.lvl - P.lvl;
      tagAt(e, 'Nv ' + e.lvl, g >= 3 ? 'danger' : g >= 1 ? 'hi' : g <= -2 ? 'low' : '', e.x, e.y, (figH(f) + (f.bar ? 0.52 : 0.2)) * FIG_S);
    }
    for (const id in objs.npcs) {
      const f = objs.npcs[id], n = f.npc, x = (n.tx + 0.5) * TILE, y = (n.ty + 0.5) * TILE;
      if (dist(x, y, P.x, P.y) > 340 || (G.near && G.near.kind === 'npc' && G.near.id === id)) continue;
      tagAt(n, n.name, 'npc', x, y, (f.def.h + (n.ghost ? 0.3 : 0.16)) * FIG_S);
    }
    if (M.on && mate && dist(M.x, M.y, P.x, P.y) < 900)   // nome sobre o parceiro
      tagAt(M, M.dead ? 'Parceiro caído' : M.away ? 'Parceiro fora do jogo' : 'Parceiro · Nv ' + M.lvl, M.dead || M.away ? 'mate off' : 'mate', M.x, M.y, (mate.def.h + 0.2) * FIG_S);
  }
  for (const [o, el] of tags) if (el._seen !== frameN) { el.remove(); tags.delete(o); }
}
const ftMap = new Map();
function syncFloaters() {
  const w = window.innerWidth, h = window.innerHeight;
  for (const tx of G.texts) {
    let el = ftMap.get(tx);
    if (!el) { el = document.createElement('div'); el.className = 'ft ' + tx.kind; el.textContent = tx.text; floatersEl.appendChild(el); ftMap.set(tx, el); }
    _p.set(tx.x * U, tx.z * U, tx.y * U).project(camera);
    el.style.transform = 'translate(' + ((_p.x * 0.5 + 0.5) * w).toFixed(1) + 'px,' + ((-_p.y * 0.5 + 0.5) * h).toFixed(1) + 'px) translate(-50%,-50%)';
    el.style.opacity = Math.min(1, tx.life / (tx.max * 0.35)).toFixed(2);
    tx._seen = frameN;
  }
  for (const [tx, el] of ftMap) if (tx._seen !== frameN) { el.remove(); ftMap.delete(tx); }
}

/* ---------- luz, névoa e câmera ---------- */
const SKY_DAY = new THREE.Color('#a8dcea'), SKY_NIGHT = new THREE.Color('#0c0a1a');
const SUN_DAY = new THREE.Color('#fff1d8'), SUN_DUSK = new THREE.Color('#ffb070');
const HEMI_DAY = new THREE.Color('#e4f4ff'), HEMI_NIGHT = new THREE.Color('#6a78c8');
function syncLights(t, title) {
  const k = title ? 0 : clamp(G.dark / 0.8, 0, 1);
  sun.intensity = 2.5 * (1 - Math.pow(k, 0.75)); sun.color.lerpColors(SUN_DAY, SUN_DUSK, Math.min(1, k * 2.2));
  hemi.intensity = lerp(1.45, 0.34, k); hemi.color.lerpColors(HEMI_DAY, HEMI_NIGHT, k);
  scene.background.lerpColors(SKY_DAY, SKY_NIGHT, Math.pow(k, 0.7)); scene.fog.color.copy(scene.background);
  scene.fog.near = cam.D + 7; scene.fog.far = cam.D + 30;
  renderer.shadowMap.autoUpdate = quality > 0 && k < 0.97;
  sun.target.position.set(cam.x, 0, cam.z - 1); sun.position.set(cam.x - 7, 15, cam.z + 6);
  heroLight.intensity = title ? 0 : k * k * 26;
  heroLight.position.set(P.x * U, 3.2, P.y * U + 1.2);
  // as quatro tochas mais próximas ganham luz de verdade
  const tp = objs.torchPos, hx = P.x * U, hz = P.y * U, best = [];
  if (k > 0.12 && !title) for (let i = 0; i < tp.length; i++) { const d = Math.hypot(tp[i].x - hx, tp[i].z - hz); if (d < 11) best.push([d, i]); }
  best.sort((a, b) => a[0] - b[0]);
  objs.torchLights.forEach((l, i) => {
    if (i < best.length) { const [d, ti] = best[i]; l.position.copy(tp[ti]); l.position.z += 0.25; l.intensity = k * (7 + Math.sin(t * 11 + ti * 3) * 1.2) * clamp((11 - d) / 3, 0, 1); }
    else l.intensity = 0;
  });
}
function placeCamera(dt, title) {
  let tx, tz, D = cam.D;
  if (title) { const a = performance.now() / 1000 * 0.08; tx = 14.5 + Math.cos(a) * 3.2; tz = 32.6 + Math.sin(a) * 1.6; D *= 0.82; }
  else { tx = P.x * U + Math.cos(P.aim) * 0.5; tz = P.y * U + Math.sin(P.aim) * 0.5; }
  const k = 1 - Math.exp(-7 * dt);
  cam.x += (tx - cam.x) * k; cam.z += (tz - cam.z) * k;
  const sh = title ? 0 : G.shake * 0.012, sx = rand(-sh, sh), sz = rand(-sh, sh);
  camera.position.set(cam.x + sx, 0.6 + D * Math.sin(cam.tilt), cam.z + D * Math.cos(cam.tilt) + sz);
  camera.lookAt(cam.x + sx, 0.6, cam.z + sz);
}
function snapCam() { cam.x = P.x * U; cam.z = P.y * U; }
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  cam.D = Math.max(15, 10 / (0.5735 * camera.aspect));
  camera.far = cam.D + 70; camera.updateProjectionMatrix();
}
// ponto do chão (em px de jogo) sob uma posição da tela
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.45);
function screenToWorld(sx, sy) {
  if (!camera) return null;
  ndc.set(sx / window.innerWidth * 2 - 1, -(sy / window.innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.ray.intersectPlane(aimPlane, _p);
  return hit ? { x: hit.x * TILE, y: hit.z * TILE } : null;
}

/* ---------- minimapa (canvas 2D, 2 px por ladrilho) ---------- */
let mmBase = null;
function buildMinimap() {
  mmBase = document.createElement('canvas'); mmBase.width = MAP_W * 2; mmBase.height = MAP_H * 2;
  const c = mmBase.getContext('2d');
  const GC = ['#3f9a5c', '#1d5145', '#d0a068', '#2fa9cc', '#a45030', '#8f9bb7', '#5a6190', '#6f7a52', '#e6eef6', '#e6d49a', '#5a5256', '#ff7a2c', '#a9c6dd'];
  const BC = { [B_TREE]: '#1d5145', [B_ROCK]: '#5d6785', [B_WALL]: '#1c1b33', [B_HOUSE]: '#f6ead0', [B_PILLAR]: '#c2cbe0' };
  const WOOD = { pantano: '#22402f', serra: '#8fa6bd', costa: '#7f8a4e', ermo: '#2a2427' };   // mata de cada bioma
  for (let ty = 0; ty < MAP_H; ty++) for (let tx = 0; tx < MAP_W; tx++) {
    const i = tIdx(tx, ty), b = World.block[i], g = World.ground[i], bi = biomeAt(tx, ty);
    c.fillStyle = bi && (b === B_TREE || (b === B_NONE && g === G_FOREST)) ? WOOD[bi] : BC[b] || GC[g]; c.fillRect(tx * 2, ty * 2, 2, 2);
  }
}
function drawMinimap() {
  const cv = document.getElementById('minimap'); if (!cv || !mmBase) return;
  const c = cv.getContext('2d'), blink = Math.floor(G.time * 3) % 2 === 0, CW = cv.width, CH = cv.height;
  // O mapa não cabe mais inteiro: a janela acompanha o herói. Dentro de uma fenda ela mostra só a masmorra, ampliada.
  const dun = P.x >= OLD_W * TILE ? DUNGEONS.find(d => P.y * U >= d.oy - 2 && P.y * U <= d.oy + 32) || DUNGEONS[0] : null;
  const s = dun ? 4 : 2, ox = dun ? dun.ox - 9 : 0, oy = dun ? dun.oy - 2 : clamp(Math.round(P.y * U - CH / 4), 0, MAP_H - CH / 2);
  const X = tx => (tx - ox) * s, Y = ty => (ty - oy) * s;
  c.imageSmoothingEnabled = false;
  c.fillStyle = '#1c1b33'; c.fillRect(0, 0, CW, CH);
  c.drawImage(mmBase, ox * 2, oy * 2, CW / s * 2, CH / s * 2, 0, 0, CW, CH);
  const dot = (x, y, r, color) => { c.fillStyle = color; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };
  if (!G.flags.door) { c.fillStyle = '#ffb943'; c.fillRect(X(72), Y(41), 6, 2); }
  for (const it of G.inter) {
    if (it.kind === 'way') { c.fillStyle = it.lit ? '#45ffdc' : '#35405b'; c.fillRect(X(it.tx) - 1, Y(it.ty) - 1, 4, 4); }
    else if (it.kind === 'rift' || it.kind === 'riftout') {   // fenda aberta: losango na cor do grau, piscando
      const x = X(it.x * U), y = Y(it.y * U);
      c.fillStyle = blink ? it.color : '#141128'; c.beginPath(); c.moveTo(x, y - 5); c.lineTo(x + 4, y); c.lineTo(x, y + 5); c.lineTo(x - 4, y); c.fill();
    }
    else if (it.kind === 'qobj') { c.fillStyle = '#ffb943'; c.fillRect(X(it.x * U) - 1, Y(it.y * U) - 1, 3, 3); }   // objeto de missão
  }
  c.fillStyle = '#f6ead0';   // personagens do caminho
  for (const n of NPCS) c.fillRect(X(n.tx) - 1, Y(n.ty) - 1, 3, 3);
  const q = questTarget();
  if (q && blink) dot(clamp(X(q[0]) + 1, 4, CW - 4), clamp(Y(q[1]) + 1, 4, CH - 4), 4, '#ffb943');   // alvo fora da janela aparece na borda, do lado certo
  if (M.on) { dot(X(M.x * U), Y(M.y * U), 4, '#141128'); dot(X(M.x * U), Y(M.y * U), 2.6, M.dead ? '#8f9bb7' : '#45ffdc'); }   // parceiro: ponto verde-água
  dot(X(P.x * U), Y(P.y * U), 4, '#141128'); dot(X(P.x * U), Y(P.y * U), 2.6, '#ffffff');
}

/* ---------- miniaturas dos modelos para a interface ---------- */
function makeThumbs() {
  const cv = document.createElement('canvas');
  const r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: true });
  const sc = new THREE.Scene(), cm = new THREE.PerspectiveCamera(26, 1, 0.1, 60);
  sc.add(new THREE.HemisphereLight('#ffffff', '#55608a', 1.7));
  const dl = new THREE.DirectionalLight('#fff4e0', 2.2); dl.position.set(-3, 5, 6); sc.add(dl);
  const bb = new THREE.Box3(), size = new THREE.Vector3(), ctr = new THREE.Vector3();
  const shot = (geo, w, h, ry, pitch) => {
    r.setSize(w, h, false); cm.aspect = w / h; cm.updateProjectionMatrix();
    const g = propMesh(geo, false); g.rotation.y = ry; sc.add(g); g.updateMatrixWorld(true);
    bb.setFromObject(g); bb.getSize(size); bb.getCenter(ctr);
    const fit = Math.max(size.y, size.x / cm.aspect) * 0.5 / Math.tan(13 * Math.PI / 180) * 1.12 + size.z * 0.5;
    cm.position.set(ctr.x, ctr.y + fit * Math.sin(pitch), ctr.z + fit * Math.cos(pitch)); cm.lookAt(ctr);
    r.render(sc, cm);
    const url = cv.toDataURL('image/png'); sc.remove(g);
    return url;
  };
  const T = {};
  for (const id in CLASSES) { const k = CLASSES[id].model; T[k] = shot(figGeo(k), 320, 380, -0.42, 0.16); }
  T.Espada = shot(geoCache.i_espada, 112, 112, 0.35, 0.1); T.Machado = shot(geoCache.i_machado, 112, 112, 0.35, 0.1);
  T.Escudo = shot(geoCache.i_escudo, 112, 112, 0.4, 0.1); T.Gema = shot(geoCache.i_gema, 112, 112, 0.4, 0.1);
  T.Pocao = shot(geoCache.i_pocao, 112, 112, 0.3, 0.2);
  r.dispose(); r.forceContextLoss();
  window.THUMBS = T;
}

/* ---------- qualidade automática ---------- */
function lowerQuality() {
  if (quality <= 0) return;
  quality--;
  if (quality === 1) renderer.setPixelRatio(1);
  else { renderer.shadowMap.enabled = false; sun.castShadow = false; scene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); }
  resize();
}

/* ---------- quadro ---------- */
function frame(dt) {
  frameN++;
  const t = G.time, title = G.state === 'title';
  syncHero(dt, t, !title);
  syncEnemies(dt, t);
  syncAllies(dt, t);
  syncTelegraphs();
  syncObjects(dt, t);
  syncPortals(t);
  syncShots(t);
  syncParts();
  placeCamera(dt, title);
  syncLights(t, title);
  renderer.render(scene, camera);
  syncFloaters();
  syncTags();
  if (!title && frameN % 6 === 0) drawMinimap();
  if (api.auto && G.state === 'play' && quality > 0 && !document.hidden) {   // se o aparelho não dá conta, alivia sombras e resolução
    perfT += dt; perfN++;
    if (perfN >= 90) { if (perfT / perfN > 0.03) lowerQuality(); perfT = 0; perfN = 0; }
  }
}

// auto: baixa a qualidade sozinho quando o aparelho não acompanha
const api = { frame, resize, lowerQuality, auto: true, info: () => renderer.info.render };

function init() {
  const canvas = document.getElementById('game');
  floatersEl = document.getElementById('floaters');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene = new THREE.Scene(); scene.background = SKY_DAY.clone(); scene.fog = new THREE.Fog(SKY_DAY.getHex(), 26, 49);
  camera = new THREE.PerspectiveCamera(32, 1, 1, 100);
  hemi = new THREE.HemisphereLight('#e4f4ff', '#47705c', 1.45); scene.add(hemi);
  sun = new THREE.DirectionalLight('#fff1d8', 2.5); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
  const sc = sun.shadow.camera; sc.left = -20; sc.right = 20; sc.top = 20; sc.bottom = -20; sc.near = 1; sc.far = 48;
  scene.add(sun, sun.target);
  heroLight = new THREE.PointLight('#ffd9a0', 0, 13, 1.5); scene.add(heroLight);
  bossLight = new THREE.PointLight('#ff9a4c', 0, 9, 1.6); scene.add(bossLight);
  window.addEventListener('resize', resize);
  resize();
}

(async () => {
  const loading = document.getElementById('loading');
  try {
    await loadModels();
    init();
    resetState(); buildWorld();          // estado do jogo (game.js) antes de montar o cenário
    const world = new THREE.Group(); scene.add(world);
    buildGround(world); buildScenery(world); buildProps(world); buildObjects(world); buildDynamics();
    buildMinimap();
    makeThumbs();
    window.screenToWorld = screenToWorld; window.snapCam = snapCam;
    window.Render = api;
    boot();                               // ui.js
  } catch (err) {
    console.error(err);
    if (loading) loading.textContent = 'Não foi possível iniciar o 3D neste navegador (WebGL indisponível).';
  }
})();
