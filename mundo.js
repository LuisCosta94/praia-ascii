'use strict';
// Protótipo do mundo 3D. Cena por malhas + z-buffer, entregue ao passo ASCII de ascii.js.
// Unidades: metros. x para a direita, y para cima, z para frente (rumo ao penhasco).

// ---------- matemática ----------
const RAD = Math.PI / 180;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const suave = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const h2 = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
const h3 = (x, y, z) => h2(x + y * 17.3, z + y * 5.1);
function ruido2(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  let fx = x - ix, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
  return mix(mix(h2(ix, iz), h2(ix + 1, iz), fx), mix(h2(ix, iz + 1), h2(ix + 1, iz + 1), fx), fz);
}
function rng(semente) { let s = semente >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const I4 = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function mul(a, b) { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; }
const trans = (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const rotX = a => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; };
const rotY = a => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; };
const escala = (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
function perspectiva(fov, asp, n, f) { const t = 1 / Math.tan(fov / 2); return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]; }
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cruz3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm3 = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
function olhar(e, c) {
  const f = norm3(sub3(c, e)), s = norm3(cruz3([0, 1, 0], f)), u = cruz3(f, s);   // mundo canhoto: x à direita, z à frente
  return { m: [s[0], u[0], -f[0], 0, s[1], u[1], -f[1], 0, s[2], u[2], -f[2], 0, -dot3(s, e), -dot3(u, e), dot3(f, e), 1], f, s, u };
}

// ---------- o mundo: dados ----------
const MAPA = { x0: -130, z0: -70, tam: 300, n: 600 };           // 0,5 m por texel
const COSTA = { z0: 10.5, incl: 0.585, norma: 1.1593 };         // linha da praia: z = z0 + incl * x
const TORNOZELO = -0.12;                                        // profundidade máxima onde o personagem anda
const SOL = norm3([0.62, 0.55, 0.18]);   // sol à direita e um pouco atrás: lado claro à direita, sombras para a esquerda
const PENHASCO = { x: 26, z: 114, rx: 14, rz: 11, h: 14.5 };
const LIMITE = { x0: -44, x1: 57, z0: -19, z1: 111 };
const BANCOS = [
  { x: -12, z: 68, a: 26, b: 6.5, h: 0.22, ang: 0.12 }, { x: -58, z: 46, a: 14, b: 4.5, h: 0.16, ang: 0.2 },
  { x: 46, z: 64, a: 18, b: 5, h: 0.18, ang: 0.5 }, { x: -30, z: 30, a: 8, b: 3, h: 0.12, ang: 0.3 },
];
// Rochas: a mesma lista desenha, projeta sombra e bloqueia. c: 0 cinza, 1 marrom. bloqueia se r >= 0.8.
const PEDRAS = [
  { x: 3.9, z: -5.8, r: 2.3, h: 2.9, s: 1, c: 0 }, { x: 6.9, z: -4.2, r: 1.7, h: 1.8, s: 2, c: 1 }, { x: 1.7, z: -7.3, r: 1.1, h: 1.1, s: 3, c: 0 },
  { x: -5.6, z: -4.8, r: 1.5, h: 1.3, s: 4, c: 0 }, { x: -7.9, z: -6.2, r: 0.8, h: 0.7, s: 5, c: 1 },
  { x: 8.3, z: 6.4, r: 1.0, h: 0.85, s: 6, c: 0 }, { x: 10.1, z: 7.4, r: 0.8, h: 0.6, s: 7, c: 1 }, { x: -9, z: 3.2, r: 0.5, h: 0.4, s: 8, c: 0 },
  { x: 5.1, z: 22.6, r: 0.8, h: 0.75, s: 9, c: 1 }, { x: 10.8, z: 24.2, r: 0.6, h: 0.5, s: 10, c: 0 }, { x: 14.6, z: 22.4, r: 1.1, h: 1.0, s: 11, c: 0 },
  { x: 18, z: 27, r: 0.5, h: 0.45, s: 12, c: 1 }, { x: -3, z: 29, r: 0.7, h: 0.6, s: 13, c: 0 }, { x: 22, z: 32, r: 0.9, h: 0.8, s: 14, c: 1 },
  { x: 33, z: 25, r: 0.9, h: 0.8, s: 15, c: 0 }, { x: 40, z: 33, r: 0.6, h: 0.5, s: 16, c: 1 },
  { x: -42, z: -15, r: 2.2, h: 2.6, s: 17, c: 1 }, { x: -37.5, z: -17.5, r: 1.8, h: 2.0, s: 18, c: 0 }, { x: -46, z: -11, r: 1.6, h: 1.8, s: 19, c: 0 },
  { x: 55, z: 47, r: 2.0, h: 2.2, s: 20, c: 1 }, { x: 58.5, z: 52, r: 1.5, h: 1.5, s: 21, c: 0 }, { x: 52, z: 53, r: 1.0, h: 0.9, s: 22, c: 0 },
  { x: 8, z: 96, r: 1.4, h: 1.2, s: 23, c: 0 }, { x: 14, z: 99, r: 1.0, h: 0.9, s: 24, c: 1 }, { x: 42, z: 100, r: 1.3, h: 1.1, s: 25, c: 0 }, { x: 47, z: 97, r: 0.9, h: 0.8, s: 26, c: 1 },
  { x: 21, z: 100.5, r: 0.8, h: 0.7, s: 27, c: 0 }, { x: -20, z: 8, r: 0.9, h: 0.7, s: 28, c: 1 },
  { x: -3.2, z: 4, r: 0.35, h: 0.3, s: 29, c: 0 }, { x: 1.5, z: 12, r: 0.3, h: 0.25, s: 30, c: 1 }, { x: 14, z: 14, r: 0.35, h: 0.3, s: 31, c: 0 },
];
// Vegetação: gerada uma vez com semente fixa, e então é dado como o resto.
const ARVORES = (() => {
  const r = rng(7), lista = [];
  const tenta = (n, caixa, tipo, esc) => {
    for (let i = 0, k = 0; i < n && k < 4000; k++) {
      const x = mix(caixa[0], caixa[1], r()), z = mix(caixa[2], caixa[3], r());
      const h = relevo(x, z), q = ((x - 26) / 40) ** 2 + ((z - 118) / 30) ** 2;
      if (h < 0.3 || (tipo === 'arvore' && h < 0.3)) continue;
      if (Math.hypot((x - PENHASCO.x) / (PENHASCO.rx + 1.5), (z - PENHASCO.z) / (PENHASCO.rz + 1.5)) < 1.05) continue;
      if (PEDRAS.some(p => Math.hypot(p.x - x, p.z - z) < p.r + 1.2)) continue;
      if (Math.hypot(x, z) < 6 && z > -3) continue;
      lista.push({ tipo, x, z, esc: mix(esc[0], esc[1], r()), s: Math.floor(r() * 1000) }); i++;
    }
  };
  tenta(9, [-6, 56, 92, 112], 'arvore', [0.9, 1.5]);
  tenta(10, [-6, 56, 94, 112], 'moita', [0.7, 1.2]);
  tenta(16, [-44, 56, -17, -11], 'moita', [0.8, 1.4]);
  tenta(8, [-44, 56, -26, -16], 'arvore', [1.1, 1.8]);
  tenta(12, [60, 100, -10, 50], 'arvore', [1.0, 1.7]);
  tenta(10, [58, 100, -10, 45], 'moita', [0.8, 1.3]);
  tenta(6, [-44, -20, -26, -8], 'arvore', [1.0, 1.6]);
  tenta(10, [12, 90, 4, 30], 'moita', [0.6, 0.9]);
  return lista;
})();
const BARCO = { x: 14.2, z: 50, rumo: 0.5 };
const BICHO = { x: 5.5, z: 7.5 };
const NAVIO = { x: -372, z: 880, rumo: 1.4 };

// Obstáculos: um só cálculo para a colisão do personagem (círculos) e para as sombras.
const OBST = [
  ...PEDRAS.filter(p => p.r >= 0.8).map(p => ({ x: p.x, z: p.z, rc: p.r * 0.82 + 0.3 })),
  ...ARVORES.filter(a => a.tipo === 'arvore').map(a => ({ x: a.x, z: a.z, rc: 0.35 * a.esc + 0.3 })),
  ...ARVORES.filter(a => a.tipo === 'moita').map(a => ({ x: a.x, z: a.z, rc: 0.55 * a.esc + 0.3 })),
];

// ---------- relevo: uma função gera o mapa de altura; desenho, água, passos e câmera leem o mesmo mapa ----------
function relevo(x, z) {
  const d = (z - (COSTA.z0 + COSTA.incl * x)) / COSTA.norma;       // + para o mar
  let h = d < 0 ? 0.55 * (1 - Math.exp(d / 7)) : -(0.06 * d + 0.0007 * d * d);
  h = Math.max(h, -6);
  const terra = suave(0.5, -1.5, d);
  const ond = 0.7 + 0.6 * ruido2(x / 22, z / 22);
  const duna = (7 * suave(-12, -38, z) * suave(-75, -52, x) + 6.5 * suave(96, 122, x) + 6 * suave(-46, -70, x)) * ond;
  h += terra * (duna + 0.05 * (ruido2(x / 5, z / 5) - 0.5));
  for (const b of BANCOS) {
    const c = Math.cos(b.ang), s = Math.sin(b.ang), dx = x - b.x, dz = z - b.z;
    const q = ((dx * c + dz * s) / b.a) ** 2 + ((-dx * s + dz * c) / b.b) ** 2;
    h = Math.max(h, b.h - 0.5 * q);
  }
  const xc = 6 + 0.24 * (z - 14) + 3.2 * Math.sin((z - 14) / 11), t = Math.abs(x - xc) / (0.85 + 0.3 * Math.sin(z / 7));
  const f = suave(8, 16, z) * suave(106, 96, z);
  h = Math.max(h, -9 + (0.28 - 0.5 * (t / 5) ** 2 + 9) * f);
  const q = ((x - 26) / 40) ** 2 + ((z - 118) / 30) ** 2;
  return Math.max(h, 0.45 - 0.9 * q);
}
const MAPA_DADOS = (() => {
  const { x0, z0, n, tam } = MAPA, passo = tam / n, a = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) a[j * n + i] = relevo(x0 + i * passo, z0 + j * passo);
  return a;
})();
function altura(x, z) {
  const { x0, z0, n, tam } = MAPA, passo = tam / n;
  const fi = clamp((x - x0) / passo, 0, n - 1.001), fj = clamp((z - z0) / passo, 0, n - 1.001);
  const i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j, a = MAPA_DADOS;
  return mix(mix(a[j * n + i], a[j * n + i + 1], u), mix(a[(j + 1) * n + i], a[(j + 1) * n + i + 1], u), v);
}

// ---------- malhas ----------
class Malha {
  constructor() { this.d = []; }
  tri(a, b, c, cor, mat) {
    for (const p of [a, b, c]) { const k = typeof cor === 'function' ? cor(p) : cor; this.d.push(p[0], p[1], p[2], k[0], k[1], k[2], mat); }
  }
  quad(a, b, c, d, cor, mat) { this.tri(a, b, c, cor, mat); this.tri(a, c, d, cor, mat); }
  caixa(cx, cy, cz, sx, sy, sz, cor, mat) {
    const [x0, x1, y0, y1, z0, z1] = [cx - sx / 2, cx + sx / 2, cy - sy / 2, cy + sy / 2, cz - sz / 2, cz + sz / 2];
    const P = (x, y, z) => [x, y, z];
    this.quad(P(x0, y0, z0), P(x1, y0, z0), P(x1, y1, z0), P(x0, y1, z0), cor, mat);
    this.quad(P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1), cor, mat);
    this.quad(P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1), P(x0, y1, z0), cor, mat);
    this.quad(P(x1, y0, z0), P(x1, y0, z1), P(x1, y1, z1), P(x1, y1, z0), cor, mat);
    this.quad(P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1), cor, mat);
    this.quad(P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1), cor, mat);
  }
  // Tronco de pirâmide de base retangular: topo em y = ya (w1 x d1), base em y = yb (w2 x d2).
  tronco(cx, cz, ya, yb, w1, d1, w2, d2, cor, mat) {
    const T = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [cx + a * w1 / 2, ya, cz + b * d1 / 2]);
    const B = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [cx + a * w2 / 2, yb, cz + b * d2 / 2]);
    for (let i = 0; i < 4; i++) this.quad(T[i], T[(i + 1) % 4], B[(i + 1) % 4], B[i], cor, mat);
    this.quad(...T, cor, mat); this.quad(...B, cor, mat);
  }
  // Cilindro ou cone de n lados.
  cilindro(cx, cy, cz, r0, r1, h, n, cor, mat, rot = 0) {
    for (let i = 0; i < n; i++) {
      const a0 = rot + i / n * 2 * Math.PI, a1 = rot + (i + 1) / n * 2 * Math.PI;
      const A = [cx + Math.cos(a0) * r0, cy, cz + Math.sin(a0) * r0], B = [cx + Math.cos(a1) * r0, cy, cz + Math.sin(a1) * r0];
      const C = [cx + Math.cos(a1) * r1, cy + h, cz + Math.sin(a1) * r1], D = [cx + Math.cos(a0) * r1, cy + h, cz + Math.sin(a0) * r1];
      this.quad(A, B, C, D, cor, mat);
      this.tri([cx, cy + h, cz], D, C, cor, mat);
    }
  }
  enviar(gl) {
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.d), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 24);
    return { vao, n: this.d.length / 7 };
  }
}
// Esferas facetadas: icosaedro subdividido, cada vértice deslocado por um sorteio da própria direção.
const ICO = (() => {
  const t = (1 + Math.sqrt(5)) / 2;
  let v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(norm3);
  let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const niveis = [{ v, f }];
  for (let k = 0; k < 2; k++) {
    const cache = new Map(), nv = v.slice(), nf = [];
    const meio = (a, b) => { const key = a < b ? a + '_' + b : b + '_' + a; if (!cache.has(key)) { nv.push(norm3([(v[a][0] + v[b][0]) / 2, (v[a][1] + v[b][1]) / 2, (v[a][2] + v[b][2]) / 2])); cache.set(key, nv.length - 1); } return cache.get(key); };
    for (const [a, b, c] of f) { const ab = meio(a, b), bc = meio(b, c), ca = meio(c, a); nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); }
    v = nv; f = nf; niveis.push({ v, f });
  }
  return niveis;
})();
function esferoide(m, cx, cy, cz, rx, ry, rz, sem, rug, nivel, cor, mat, rot = 0, chato = 0, cima = 0) {
  const { v, f } = ICO[nivel], c = Math.cos(rot), s = Math.sin(rot);
  const P = v.map(q => {
    const k = 1 + rug * (h3(q[0] * 9.1 + sem, q[1] * 9.1, q[2] * 9.1) - 0.5) * 2;
    let y = q[1] * ry * k; if (chato && y < -ry * chato) y = -ry * chato;
    if (cima && y > ry * cima) y = ry * cima;
    const x = q[0] * rx * k, z = q[2] * rz * k;
    return [cx + x * c + z * s, cy + y, cz - x * s + z * c];
  });
  for (const [a, b, d] of f) m.tri(P[a], P[b], P[d], cor, mat);
}
const MAT = { agua: 0, espuma: 1, ceu: 2, nuvem: 3, areiaMolhada: 4, areia: 5, sombra: 6, rocha: 7, planta: 8, objeto: 9, gente: 10 };

function construirEstatico() {
  const m = new Malha();
  // rochas
  for (const p of PEDRAS) {
    const base = p.c ? [0.50, 0.36, 0.30] : [0.43, 0.42, 0.44], g = altura(p.x, p.z);
    const cor = q => { const k = 0.78 + 0.34 * clamp((q[1] - g) / p.h, 0, 1); return [base[0] * k, base[1] * k, base[2] * k]; };
    esferoide(m, p.x, g + p.h * 0.30, p.z, p.r, p.h * 0.72, p.r * (0.75 + 0.35 * h2(p.s, 1)), p.s, 0.30, 1, cor, MAT.rocha, p.s * 1.7, 0.5, 0.62);
    if (p.r > 1.4) esferoide(m, p.x + p.r * 0.5, g + p.h * 0.15, p.z - p.r * 0.35, p.r * 0.6, p.h * 0.4, p.r * 0.55, p.s + 3, 0.3, 1, cor, MAT.rocha, p.s, 0.5, 0.62);
    if (p.r > 1.9) esferoide(m, p.x - p.r * 0.55, g + p.h * 0.12, p.z - p.r * 0.2, p.r * 0.5, p.h * 0.34, p.r * 0.5, p.s + 7, 0.3, 1, cor, MAT.rocha, p.s * 2, 0.5, 0.62);
  }
  // árvores e moitas
  for (const a of ARVORES) {
    const g = altura(a.x, a.z), e = a.esc;
    const folha = y0 => q => { const k = clamp((q[1] - y0) / (2.2 * e), 0, 1); return [mix(0.16, 0.44, k) * (0.9 + 0.2 * h2(a.s, 2)), mix(0.44, 0.73, k), mix(0.14, 0.20, k)]; };
    if (a.tipo === 'arvore') {
      m.cilindro(a.x, g - 0.1, a.z, 0.30 * e, 0.17 * e, 2.4 * e, 6, [0.40, 0.27, 0.18], MAT.objeto);
      for (let i = 0; i < 4; i++) {
        const an = i * 1.9 + a.s, rr = i ? 1.0 * e : 0;
        esferoide(m, a.x + Math.cos(an) * rr, g + (2.9 + (i === 0 ? 0.6 : 0.1 * i)) * e, a.z + Math.sin(an) * rr, 1.5 * e, 1.15 * e, 1.5 * e, a.s + i, 0.18, 1, folha(g + 1.4 * e), MAT.planta);
      }
    } else {
      for (let i = 0; i < 3; i++) {
        const an = i * 2.3 + a.s, rr = i ? 0.7 * e : 0;
        esferoide(m, a.x + Math.cos(an) * rr, g + 0.5 * e, a.z + Math.sin(an) * rr, 0.95 * e, 0.7 * e, 0.95 * e, a.s + i, 0.2, 1, folha(g - 0.2 * e), MAT.planta, 0, 0.3);
      }
    }
  }
  construirPenhasco(m);
  construirBarco(m);
  construirNavio(m);
  construirBicho(m);
  // colinas verdes atrás do penhasco e ao longe, mais frias e azuladas com a distância
  const colina = (x, z, rx, ry, rz, s, tom) => esferoide(m, x, -2, z, rx, ry, rz, s, 0.1, 2, q => { const k = clamp(q[1] / ry, 0, 1), v = 0.82 + 0.36 * ruido2(q[0] / 7 + z, q[2] / 7); return [mix(0.26, 0.46, k) * tom[0] * v, mix(0.52, 0.66, k) * tom[1] * v, mix(0.14, 0.18, k) * tom[2]]; }, MAT.planta);
  colina(54, 140, 46, 17, 30, 1, [1, 1, 1]);
  colina(95, 220, 90, 32, 60, 3, [0.9, 1.0, 1.05]); colina(180, 300, 130, 45, 80, 4, [0.85, 1.0, 1.1]);
  return m;
}

function torre(m, cx, cz, rx, rz, alt, K, sem, verde) {
  const N = 20, g = 0.3;
  const aneis = Array.from({ length: K + 1 }, (_, k) => {
    const f = k / K, raio = 1 - 0.26 * Math.pow(f, 1.7), lean = 2.2 * f;
    return Array.from({ length: N }, (_, i) => {
      const a = i / N * 2 * Math.PI + 0.25 * (h2(i, k + sem) - 0.5), r = raio * (1 + 0.22 * (h3(i, k, sem) - 0.5) * 2);
      return [cx + lean + Math.cos(a) * rx * r, g + alt * Math.pow(f, 0.92) + 0.7 * (h3(i, k, sem + 9) - 0.5), cz + Math.sin(a) * rz * r];
    });
  });
  const rocha = (k, i) => {
    const t = 0.25 + 0.75 * (k + 0.5) / K, v = 0.88 + 0.24 * h2(i * 3 + sem, k * 7), faixa = k % 2 ? 1.0 : 0.93;
    return [mix(0.46, 0.90, t) * v * faixa, mix(0.27, 0.56, t) * v * faixa, mix(0.25, 0.44, t) * v * faixa];
  };
  for (let k = 0; k < K; k++) for (let i = 0; i < N; i++) { const j = (i + 1) % N; m.quad(aneis[k][i], aneis[k][j], aneis[k + 1][j], aneis[k + 1][i], rocha(k, i), MAT.rocha); }
  if (verde) {
    const topo = aneis[K], cy = g + alt + 1.1, c = topo.reduce((t, p) => [t[0] + p[0] / N, t[1], t[2] + p[2] / N], [0, 0, 0]);
    for (let i = 0; i < N; i++) m.tri([c[0], cy, c[2]], topo[i], topo[(i + 1) % N], [0.30 + 0.12 * h2(i, 4), 0.58 + 0.1 * h2(i, 5), 0.2], MAT.planta);
    for (let i = 0; i < N; i++) { const j = (i + 1) % N, p = aneis[K - 1][i], q = aneis[K - 1][j]; m.quad([p[0], p[1] + 0.9, p[2]], [q[0], q[1] + 0.9, q[2]], topo[j], topo[i], [0.25, 0.50, 0.17], MAT.planta); }
    return [c[0], cy, c[2]];
  }
}
function construirPenhasco(m) {
  const P = PENHASCO;
  const topo = torre(m, P.x, P.z, P.rx, P.rz, P.h, 7, 1, true);
  torre(m, P.x - 10.5, P.z - 4.5, 7.5, 6, 7.5, 4, 2, true);
  torre(m, P.x + 11.5, P.z - 3, 6.5, 5.5, 5.2, 3, 3, true);
  torre(m, P.x + 3, P.z - 10, 4.5, 3.2, 3.2, 2, 4, false);
  for (const [dx, dz, e] of [[-6, -1, 1.0], [-3.5, 3, 1.1], [5.5, 2, 1.0], [6.5, -2, 0.9], [-7, 2.5, 0.8], [0, 5, 0.9]]) {
    const x = topo[0] + dx, z = topo[2] + dz, y = topo[1] - 0.3;
    m.cilindro(x, y, z, 0.25 * e, 0.15 * e, 1.8 * e, 6, [0.4, 0.27, 0.18], MAT.objeto);
    esferoide(m, x, y + 2.4 * e, z, 1.6 * e, 1.2 * e, 1.6 * e, dx * 3, 0.18, 1, q => { const k = clamp((q[1] - y - 1.2 * e) / (2.4 * e), 0, 1); return [mix(0.16, 0.44, k), mix(0.46, 0.74, k), mix(0.14, 0.2, k)]; }, MAT.planta);
  }
  construirTemplo(m, topo[0] - 1.5, topo[1] + 0.1, topo[2] - 1.5);
}

function construirTemplo(m, x, y, z) {
  const O = MAT.objeto, pedra = [0.90, 0.88, 0.84], laje = [0.96, 0.95, 0.9], coluna = [0.72, 0.18, 0.14], telha = [0.20, 0.30, 0.36], beiral = [0.93, 0.92, 0.88];
  m.caixa(x, y + 0.45, z, 9.2, 0.9, 9.2, pedra, O);
  m.caixa(x, y + 1.0, z, 8.0, 0.25, 8.0, laje, O);
  m.caixa(x, y + 3.0, z, 5.4, 3.6, 5.4, [0.22, 0.12, 0.1], O);                    // interior escuro: vão entre as colunas
  for (const [a, b] of [[-3.3, -3.3], [3.3, -3.3], [3.3, 3.3], [-3.3, 3.3], [0, -3.3], [0, 3.3], [-3.3, 0], [3.3, 0]]) m.caixa(x + a, y + 3.0, z + b, 0.55, 3.8, 0.55, coluna, O);
  m.caixa(x, y + 5.0, z, 8.2, 0.45, 8.2, beiral, O);                              // viga
  // telhado: anéis quadrados com a ponta do beiral levantada
  const perfil = [[6.6, 5.0], [6.0, 4.75], [4.4, 5.6], [2.8, 6.7], [1.2, 7.6], [0.25, 8.2]];
  const q = (r, h) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + a * r, y + h, z + b * r]);
  for (let k = 0; k < perfil.length - 1; k++) {
    const A = q(...perfil[k]), B = q(...perfil[k + 1]);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; m.quad(A[i], A[j], B[j], B[i], k === 0 ? beiral : telha, O); }
  }
  m.cilindro(x, y + 8.1, z, 0.28, 0.02, 1.6, 6, [0.95, 0.75, 0.25], O);
  m.caixa(x, y + 0.25, z - 5.3, 3.2, 0.5, 1.4, pedra, O);                         // degraus
}

function construirBarco(m) {
  const { x, z, rumo } = BARCO, g = altura(x, z), L = 6.2, W = 2.2, D = 0.5, N = 12, K = 8;
  const c = Math.cos(rumo), s = Math.sin(rumo);
  const W3 = (lx, ly, lz) => [x + lx * c + lz * s, g + 0.25 + ly, z - lx * s + lz * c];
  const casca = (esc, dy, cor) => {
    const secao = i => {
      const u = i / N, e = 1 - (2 * u - 1) ** 2, w = W / 2 * esc * Math.pow(Math.max(e, 0.02), 0.45), sheer = 0.75 + 0.6 * (2 * u - 1) ** 2, keel = 0.05 + 0.0 * u;
      return Array.from({ length: K + 1 }, (_, k) => { const f = (k / K - 0.5) * Math.PI, sf = Math.sin(f); return W3(w * sf, mix(keel, sheer, sf * sf) + dy, (u - 0.5) * L); });
    };
    for (let i = 0; i < N; i++) { const A = secao(i), B = secao(i + 1); for (let k = 0; k < K; k++) m.quad(A[k], A[k + 1], B[k + 1], B[k], cor, MAT.objeto); }
  };
  casca(1, 0, [0.38, 0.42, 0.80]);
  casca(0.88, 0.1, [0.95, 0.86, 0.66]);
  m.caixa(...W3(0, 0.45, 0.2), 0.1, 0.1, 0.1, [0.5, 0.3, 0.2], MAT.objeto);
}

function construirNavio(m) {
  const { x, z, rumo } = NAVIO, c = Math.cos(rumo), s = Math.sin(rumo);
  const parte = (lx, ly, lz, sx, sy, sz, cor) => { const t = new Malha(); t.caixa(0, 0, 0, sx, sy, sz, cor, MAT.objeto); for (let i = 0; i < t.d.length; i += 7) { const px = t.d[i] + lx, pz = t.d[i + 2] + lz; m.d.push(x + px * c + pz * s, t.d[i + 1] + ly, z - px * s + pz * c, t.d[i + 3], t.d[i + 4], t.d[i + 5], t.d[i + 6]); } };
  parte(0, 2, 0, 18, 7, 70, [0.22, 0.26, 0.32]); parte(0, 7, -2, 17, 5, 56, [0.92, 0.93, 0.95]);
  parte(0, 12, -8, 12, 6, 26, [0.9, 0.9, 0.92]); parte(0, 17, -8, 5, 6, 5, [0.8, 0.22, 0.2]);
  const bico = new Malha(); bico.tronco(0, 0, 5.5, -0.5, 1, 4, 18, 8, [0.22, 0.26, 0.32], MAT.objeto);
}

function construirBicho(m) {
  const g = altura(BICHO.x, BICHO.z), verde = q => [0.34, 0.82, 0.22], x = BICHO.x, z = BICHO.z;
  esferoide(m, x, g + 0.24, z, 0.34, 0.26, 0.3, 3, 0.05, 1, verde, MAT.objeto);
  esferoide(m, x, g + 0.52, z + 0.08, 0.2, 0.19, 0.2, 4, 0.04, 1, [0.42, 0.9, 0.28], MAT.objeto);
  m.cilindro(x - 0.13, g + 0.62, z + 0.08, 0.06, 0.01, 0.26, 4, [0.3, 0.75, 0.2], MAT.objeto);
  m.cilindro(x + 0.13, g + 0.62, z + 0.08, 0.06, 0.01, 0.26, 4, [0.3, 0.75, 0.2], MAT.objeto);
  m.caixa(x - 0.08, g + 0.54, z + 0.27, 0.06, 0.06, 0.04, [0.05, 0.1, 0.1], MAT.objeto);
  m.caixa(x + 0.08, g + 0.54, z + 0.27, 0.06, 0.06, 0.04, [0.05, 0.1, 0.1], MAT.objeto);
}

// ---------- personagem: partes articuladas, origem de cada uma na junta ----------
const COR_PERSONAGEM = {
  blusa: [0.95, 0.10, 0.55], calca: [0.16, 0.16, 0.50], pele: [0.96, 0.70, 0.55], chapeu: [0.98, 0.98, 0.96], faixa: [0.95, 0.10, 0.55], sapato: [0.97, 0.97, 0.97],
};
function construirPersonagem() {
  const C = COR_PERSONAGEM, O = MAT.gente, p = {};
  const feita = (fn) => { const m = new Malha(); fn(m); return m; };
  p.torso = feita(m => { m.tronco(0, 0, 0.64, 0, 0.52, 0.27, 0.46, 0.25, C.blusa, O); });                  // origem na cintura, sobe até o ombro
  p.quadril = feita(m => m.tronco(0, 0, 0.12, -0.12, 0.44, 0.26, 0.42, 0.25, C.calca, O));
  p.cabeca = feita(m => {
    esferoide(m, 0, 0.17, 0, 0.17, 0.19, 0.17, 5, 0.02, 1, C.pele, O);
    m.cilindro(0, 0.28, 0, 0.33, 0.30, 0.04, 10, C.chapeu, O);                                               // aba
    m.cilindro(0, 0.30, 0, 0.19, 0.16, 0.16, 8, C.chapeu, O);
    m.cilindro(0, 0.30, 0, 0.195, 0.19, 0.045, 8, C.faixa, O);
  });
  p.braco = feita(m => m.tronco(0, 0, 0, -0.34, 0.12, 0.12, 0.1, 0.1, C.blusa, O));
  p.antebraco = feita(m => { m.tronco(0, 0, 0, -0.28, 0.1, 0.1, 0.085, 0.085, C.pele, O); esferoide(m, 0, -0.31, 0, 0.065, 0.065, 0.065, 3, 0, 0, C.pele, O); });
  p.coxa = feita(m => m.tronco(0, 0, 0, -0.44, 0.17, 0.17, 0.14, 0.14, C.calca, O));
  p.canela = feita(m => { m.tronco(0, 0, 0, -0.40, 0.14, 0.14, 0.11, 0.11, C.calca, O); m.caixa(0, -0.44, 0.05, 0.14, 0.09, 0.28, C.sapato, O); });
  return Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v]));
}

// ---------- shaders ----------
const GLSL_COMUM = `#version 300 es
precision highp float;
precision highp int;
uniform vec3 olho;
uniform vec3 sol;
uniform float tempo;
uniform float mpc;
layout(location = 0) out vec4 oCena;
layout(location = 1) out vec4 oForma;

float h21(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
float h31(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float ruido(vec2 p) {
  vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 5; i++) { s += a * ruido(p); p = p * 2.03 + vec2(17.1, 9.2); a *= .5; } return s; }
float luma(vec3 c) { return dot(c, vec3(.299, .587, .114)); }
vec3 nevoa(vec3 c, float d) { return mix(c, vec3(.72, .88, .97), 1. - exp(-d * .0011)); }
// Pintura em três tons: sombra azulada, meio-tom e luz quente, com transição estreita.
vec3 bandas(vec3 alb, float ndl, vec3 cs) {
  float b = smoothstep(-.10, .02, ndl) * .5 + smoothstep(.30, .42, ndl) * .5;
  vec3 s = alb * cs, m = alb * vec3(.80, .81, .92), l = alb * vec3(1.07, 1.02, .93);
  return b < .5 ? mix(s, m, b * 2.) : mix(m, l, b * 2. - 1.);
}
// Sorteio por pedaço da superfície, em blocos de ~2,6 células na tela: a letra anda junto com a superfície.
float blocoHash(vec3 p, float dist) {
  float tam = max(.12, exp2(floor(log2(1.5 * mpc * dist) + .5)));
  return h31(floor(p / tam) + vec3(.5));
}
void emitir(vec3 cor, vec3 corForma, float material, float hash) {
  oCena = vec4(cor, hash);
  oForma = vec4(vec3(luma(corForma)), material / 15.);
}
`;

const VS_SOLIDO = `#version 300 es
precision highp float;
layout(location = 0) in vec3 pos;
layout(location = 1) in vec3 cor;
layout(location = 2) in float mat;
uniform mat4 vp;
uniform mat4 modelo;
out vec3 vMundo;
out vec3 vLocal;
out vec3 vCor;
flat out float vMat;
void main() {
  vec4 w = modelo * vec4(pos, 1);
  vMundo = w.xyz; vLocal = pos; vCor = cor; vMat = mat;
  gl_Position = vp * w;
}`;

const FS_SOLIDO = GLSL_COMUM + `
in vec3 vMundo;
in vec3 vLocal;
in vec3 vCor;
flat in float vMat;
uniform float envolver;
void main() {
  vec3 v = olho - vMundo;
  float d = length(v);
  vec3 n = normalize(cross(dFdx(vMundo), dFdy(vMundo)));
  if (dot(n, v) < 0.) n = -n;
  vec3 alb = vCor * (1. + (vMat == 7. ? .34 : .16) * (h31(n * 17.3) - .5));
  float ndl = dot(n, sol) + envolver;
  vec3 cs = vMat == 7. ? vec3(.60,.54,.58) : vMat == 8. ? vec3(.52,.62,.62) : vec3(.52,.56,.80);
  vec3 cor = bandas(alb, ndl, cs);
  cor = nevoa(cor, d);
  emitir(cor, cor, vMat, blocoHash(vLocal, d));
}`;

const VS_CHAO = `#version 300 es
precision highp float;
layout(location = 0) in vec3 pos;
uniform mat4 vp;
out vec3 vMundo;
void main() { vMundo = pos; gl_Position = vp * vec4(pos, 1); }`;

const GLSL_MAPA = `
uniform highp sampler2D mapa;
uniform vec4 mapaInfo;
uniform vec4 sombras[32];
uniform int nSombras;
float altura(vec2 p) { return texture(mapa, (p - mapaInfo.xy) / mapaInfo.z + .5 / mapaInfo.w).r; }
float nivel(vec2 p, float t) {
  float f = fract(t / 6.5 + .16 + .10 * sin(p.x / 9.) + .04 * sin(p.x / 3.));
  float av = f < .35 ? smoothstep(0., .35, f) : 1. - smoothstep(.45, 1., f);
  return .035 * (av * 1.5 - .5);
}
`;

const FS_CHAO = GLSL_COMUM + GLSL_MAPA + `
in vec3 vMundo;
uniform vec3 pen;
float umidade(vec2 p, float h, float t) {
  float u = 1. - smoothstep(.02, .14, h);
  u *= .5;
  for (int i = 0; i < 8; i++) {
    float atraso = float(i) * .4;
    if (h < nivel(p, t - atraso) + .004) u = max(u, 1. - atraso / 3.);
  }
  return u;
}
void main() {
  vec2 p = vMundo.xz;
  float h = altura(p);
  float e = 1.2;
  vec3 n = normalize(vec3(altura(p - vec2(e, 0)) - altura(p + vec2(e, 0)), 2. * e, altura(p - vec2(0, e)) - altura(p + vec2(0, e))));
  float d = length(olho - vMundo);
  float perto = exp(-d * .02);
  // areia: duas cores grandes, ondas finas e a ruga do vento
  float vari = fbm(p * .06);
  vec3 areia = mix(vec3(.88, .73, .50), vec3(.95, .80, .57), smoothstep(.35, .65, vari));
  float rug = sin(dot(p, vec2(.86, .51)) * 3.1 + 5. * fbm(p * .35));
  areia *= 1. + .045 * smoothstep(.55, .9, rug) * perto;
  areia *= 1. + .06 * (ruido(p * 1.7) - .5) * perto;
  areia *= 1. + .14 * (fbm(p * .045 + 4.) - .5);
  areia = mix(areia, vec3(.99, .87, .64), smoothstep(40., 200., d) * .55);
  // grama nas dunas e ao pé do penhasco
  float q = pow((p.x - 26.) / 40., 2.) + pow((p.y - 118.) / 30., 2.);
  float verde = max(smoothstep(.9, 2.2, h), smoothstep(.40, .16, q)) * smoothstep(.2, .5, h);
  verde *= .55 + .45 * smoothstep(.3, .7, fbm(p * .15));
  vec3 grama = mix(vec3(.30, .56, .20), vec3(.45, .66, .22), fbm(p * .3));
  vec3 alb = mix(areia, grama, verde);
  float um = umidade(p, h, tempo);
  float hc = h21(floor(gl_FragCoord.xy / vec2(4., 6.)));
  float tq = (floor(tempo / .5 + hc) - hc) * .5;
  float umq = umidade(p, h, tq);
  vec3 molhada = vec3(.66, .60, .62);
  vec3 albF = alb;
  alb *= mix(vec3(1), molhada, um * (1. - verde));
  albF *= mix(vec3(1), molhada, umq * (1. - verde));
  // sombras projetadas: cápsula do pé até a ponta da sombra
  vec2 sd = -normalize(sol.xz);
  float k = length(sol.xz) / sol.y;
  float sb = 0.;
  for (int i = 0; i < 32; i++) {
    if (i >= nSombras) break;
    vec4 c = sombras[i];
    vec2 ba = sd * c.w * k, pa = p - c.xy;
    float t = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0., 1.);
    float dist = length(pa - ba * t);
    float rad = c.z * (1. - .35 * t);
    sb = max(sb, 1. - smoothstep(rad - .12, rad + .12, dist));
  }
  float ndl = dot(n, sol);
  vec3 cs = vec3(.50, .60, .86);
  vec3 cor = bandas(alb, ndl, cs);
  vec3 corF = bandas(albF, ndl, cs);
  vec3 azul = vec3(.21, .44, .60);
  cor = mix(cor, azul * (.75 + .5 * luma(cor)), sb * .88);
  corF = mix(corF, azul * (.75 + .5 * luma(corF)), sb * .88);
  cor = nevoa(cor, d);
  corF = nevoa(corF, d);
  float mat = sb > .5 ? 6. : verde > .5 ? 8. : (umq > .35 ? 4. : 5.);
  emitir(cor, corF, mat, blocoHash(vec3(p.x, 0., p.y), d));
}`;

const VS_AGUA = VS_CHAO;
const FS_AGUA = GLSL_COMUM + GLSL_MAPA + `
in vec3 vMundo;
const vec3 ESPUMA = vec3(.96, .995, .99);
vec3 corAgua(vec2 p, float t, float h, float lvl, float dist, out float esp) {
  float prof = lvl - h;
  float u = max(-h, 0.);
  vec3 fundo = vec3(.92, .82, .55);
  vec3 ac = mix(vec3(.50, .93, .78), vec3(.10, .82, .80), smoothstep(.12, 1.3, u));
  ac = mix(ac, vec3(.08, .70, .82), smoothstep(1.3, 5., u));
  float op = 1. - exp(-prof * 3.4);
  vec3 cor = mix(fundo, ac, op);
  float fade = exp(-dist * .0035);
  // faixas de brilho que andam para a areia (a fase segue a profundidade, então contornam bancos e pedras)
  float w = u * 14. + t * .70 + 1.6 * ruido(p * .12);
  float faixa = smoothstep(.15, .85, .5 + .5 * sin(w));
  cor *= 1. + .11 * (faixa - .5) * smoothstep(.1, .8, u) * fade;
  // cristas brancas
  float crista = smoothstep(.70, .92, .5 + .5 * sin(w + 1.2 * ruido(p * .4)));
  float massa = smoothstep(.06, .30, u) * (1. - smoothstep(1.2, 2.6, u)) * (.45 + .55 * smoothstep(.25, .65, ruido(p * .55 + vec2(0., t * .05))));
  float cr = crista * massa * fade * 1.25;
  // fio e renda de espuma na beira
  float borda = 1. - smoothstep(0., .07, prof);
  float renda = (1. - smoothstep(.04, .34, prof)) * smoothstep(.30, .52, ruido(p * 1.8 + vec2(0., t * .3)));
  float pedras = 0.;
  for (int i = 0; i < 32; i++) {
    if (i >= nSombras) break;
    vec4 c = sombras[i];
    float dd = length(p - c.xy) - c.z;
    pedras = max(pedras, (1. - smoothstep(.0, .55, dd)) * smoothstep(.25, .55, ruido(p * 3. + vec2(t * .25, 0.) + c.xy)) * step(h, -.02));
  }
  esp = clamp(max(max(borda, renda), max(cr, pedras)), 0., 1.);
  cor = mix(cor, ESPUMA, esp);
  vec3 longe = vec3(.16, .82, .86);
  return mix(cor, longe, 1. - exp(-dist * .0028));
}
void main() {
  vec2 p = vMundo.xz;
  float h = altura(p);
  float lvl = nivel(p, tempo);
  if (lvl - h <= 0.) discard;
  float d = length(olho - vMundo);
  float e, eq;
  vec3 cor = corAgua(p, tempo, h, lvl, d, e);
  float hc = h21(floor(gl_FragCoord.xy / vec2(4., 6.)));
  float tq = (floor(tempo / .5 + hc) - hc) * .5;
  vec3 corq = corAgua(p, tq, h, nivel(p, tq), d, eq);
  oCena = vec4(cor, blocoHash(vec3(p.x, 0., p.y), d));
  oForma = vec4(vec3(luma(corq)), eq / 15.);
}`;

const FS_CEU = GLSL_COMUM + `
uniform vec3 camD;
uniform vec3 camR;
uniform vec3 camU;
uniform vec2 camTam;
uniform float vento;
uniform vec2 ndcCena;
in vec2 vUV;
float campo(vec2 u, float bias) {
  float n = fbm(u * .36 + vec2(3., 7.));
  float m = fbm(u * 1.15 + vec2(11., 2.));
  return n * .74 + m * .34 + bias;
}
void main() {
  vec3 dir = normalize(camD + vUV.x * camTam.x * camR + vUV.y * camTam.y * camU);
  float a = vento * tempo;
  dir.xz = mat2(cos(a), sin(a), -sin(a), cos(a)) * dir.xz;
  float el = dir.y;
  vec3 zen = vec3(.14, .62, .99), hor = vec3(.50, .82, .99);
  vec3 ceu = mix(hor, zen, smoothstep(.0, .42, el));
  vec2 u = dir.xz / (max(el, 0.) + .10);
  float az = atan(dir.x, dir.z);
  float baixo = 1. - smoothstep(.0, .38, el);
  float bias = -.08 + .11 * baixo + .22 * exp(-pow((az - .25) / .5, 2.)) * (1. - smoothstep(.2, .7, el))
             + .15 * exp(-pow((az + .85) / .5, 2.)) * smoothstep(.1, .3, el) * (1. - smoothstep(.4, .8, el)) + .06 * exp(-pow((az - 1.4) / .5, 2.)) * smoothstep(.1, .3, el);
  float F = campo(u, bias);
  float dens = smoothstep(.60, .655, F) * smoothstep(.0, .035, el - .045 * ruido(u * .25 + 5.));
  float Fs = campo(u + normalize(sol.xz) * .12 - normalize(u + 1e-4) * .16, bias);
  float luz = clamp(.50 + (F - Fs) * 6. + .35 * (ruido(u * 3.) - .5), 0., 1.);
  luz *= mix(.72, 1., smoothstep(.0, .30, el + .25 * (F - .6)));
  vec3 sombra = vec3(.58, .70, .90), meio = vec3(.90, .95, 1.), brilho = vec3(1.03, 1.0, .97);
  vec3 nuvem = luz < .5 ? mix(sombra, meio, smoothstep(.10, .40, luz)) : mix(meio, brilho, smoothstep(.55, .85, luz));
  vec3 cor = mix(ceu, nuvem, smoothstep(.0, .35, dens));
  float material = dens > .38 ? 3. : 2.;
  float cel = 2.6 * mpc;
  float hash = h21(floor(vec2(atan(dir.x, dir.z), dir.y) / cel) + .5);
  emitir(cor, cor, material, hash);
}`;
const VS_CEU = `#version 300 es
precision highp float;
out vec2 vUV;
void main() {
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vUV = c * 4. - 1.;
  gl_Position = vec4(vUV, 1, 1);
  vUV.y = -vUV.y;
}`;

function programa(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + '\n' + src.split('\n').map((l, i) => (i + 1) + ' ' + l).join('\n'));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const locais = {};
  return { p, usar() { gl.useProgram(p); }, l(n) { return (locais[n] ??= gl.getUniformLocation(p, n)); } };
}

// ---------- estado: personagem, câmera, entrada ----------
const J = { x: 0, z: 0, vx: 0, vz: 0, rumo: 0, fase: 0, anda: 0, corre: 0, tempo: 0 };
const CAM = { yaw: 0, el: 15 * RAD, dist: 1, zoom: 1, alvoYaw: 0, alvoEl: 15 * RAD, alvoZoom: 1, distEf: 1 };
const ENTRADA = { teclas: new Set(), joy: { x: 0, y: 0 }, correr: false };
const VEL = { anda: 1.9, corre: 3.4 };
const CICLO = { anda: 0.75, corre: 0.52 };

function sdfLivre(x, z) {
  let d = Math.min(x - LIMITE.x0, LIMITE.x1 - x, z - LIMITE.z0, LIMITE.z1 - z);
  d = Math.min(d, (altura(x, z) - TORNOZELO) / 0.07);
  for (const o of OBST) { const dx = x - o.x; if (dx > 4 || dx < -4) continue; d = Math.min(d, Math.hypot(dx, z - o.z) - o.rc); }
  d = Math.min(d, (Math.hypot((x - PENHASCO.x) / (PENHASCO.rx + 1.4), (z - PENHASCO.z) / (PENHASCO.rz + 1.4)) - 1) * 9);
  return d;
}
function gradSdf(x, z) { const e = 0.08, gx = sdfLivre(x + e, z) - sdfLivre(x - e, z), gz = sdfLivre(x, z + e) - sdfLivre(x, z - e), l = Math.hypot(gx, gz) || 1; return [gx / l, gz / l]; }

function passo(dt) {
  const T = ENTRADA.teclas, k = c => T.has(c) ? 1 : 0;
  let ix = k('d') + k('arrowright') - k('a') - k('arrowleft') + ENTRADA.joy.x;
  let iz = k('w') + k('arrowup') - k('s') - k('arrowdown') - ENTRADA.joy.y;
  const mag = Math.hypot(ix, iz);
  if (mag > 1) { ix /= mag; iz /= mag; }
  const corre = (T.has('shift') || ENTRADA.correr) && mag > 0.1;
  const forte = Math.min(1, mag) * (corre ? VEL.corre : VEL.anda);
  const cy = Math.cos(CAM.yaw), sy = Math.sin(CAM.yaw);
  const alvoX = (ix * cy + iz * sy) * (mag ? forte / Math.max(mag, 1) : 0) * (mag > 1 ? 1 : 1);
  const alvoZ = (-ix * sy + iz * cy) * (mag ? forte / Math.max(mag, 1) : 0);
  const agua = altura(J.x, J.z) < -0.03 ? 0.8 : 1;
  const k8 = 1 - Math.exp(-dt * 9);
  J.vx += (alvoX * agua - J.vx) * k8; J.vz += (alvoZ * agua - J.vz) * k8;
  let nx = J.x + J.vx * dt, nz = J.z + J.vz * dt;
  if (sdfLivre(nx, nz) < 0) {
    const g = gradSdf(nx, nz), vn = J.vx * g[0] + J.vz * g[1];
    if (vn < 0) { J.vx -= vn * g[0]; J.vz -= vn * g[1]; }
    nx = J.x + J.vx * dt; nz = J.z + J.vz * dt;
    for (let i = 0; i < 4; i++) { const s = sdfLivre(nx, nz); if (s >= 0) break; const g2 = gradSdf(nx, nz); nx += g2[0] * (-s + 0.01); nz += g2[1] * (-s + 0.01); }
  }
  J.x = nx; J.z = nz;
  const v = Math.hypot(J.vx, J.vz);
  if (v > 0.15) {
    let d = Math.atan2(J.vx, J.vz) - J.rumo; d = Math.atan2(Math.sin(d), Math.cos(d));
    J.rumo += d * (1 - Math.exp(-dt * 9));
  }
  const alvoAnda = clamp(v / VEL.anda, 0, 1.8);
  J.anda += (alvoAnda - J.anda) * (1 - Math.exp(-dt * 10));
  J.corre += ((v > VEL.anda * 1.25 ? 1 : 0) - J.corre) * (1 - Math.exp(-dt * 8));
  J.fase += dt / mix(CICLO.anda, CICLO.corre, J.corre) * (J.anda > 0.05 ? 1 : 0);
  J.tempo += dt;
  // câmera: suaviza os alvos (soltar não deixa deriva: os alvos só mudam enquanto há entrada)
  const kc = 1 - Math.exp(-dt * 12);
  CAM.yaw += (CAM.alvoYaw - CAM.yaw) * kc; CAM.el += (CAM.alvoEl - CAM.el) * kc; CAM.zoom += (CAM.alvoZoom - CAM.zoom) * kc;
}

function poseDoPersonagem(partes) {
  const a = Math.min(J.anda, 1.2), corre = J.corre, fase = J.fase * 2 * Math.PI;
  const amp = a * mix(0.50, 0.86, corre), amB = a * mix(0.40, 0.96, corre), joelho = a * mix(0.8, 1.3, corre), cot = a * mix(0.35, 1.0, corre);
  const resp = Math.sin(J.tempo * 2 * Math.PI / 3.6), bob = a * mix(0.035, 0.07, corre) * (1 - Math.cos(2 * fase)) / 2;
  const inclina = corre * 0.2 * a;
  const g = altura(J.x, J.z), y = Math.max(g, TORNOZELO) + bob;
  const raiz = mul(mul(trans(J.x, y, J.z), rotY(J.rumo)), rotX(inclina));
  const parte = (nome, M) => ({ malha: partes[nome], m: M });
  const bal = (ang) => rotX(-ang);
  const sL = Math.sin(fase), sR = -sL;
  const cintura = mul(raiz, trans(0, 0.90, 0));
  const torso = mul(mul(cintura, rotY(sL * 0.10 * a)), escala(1, 1 + 0.008 * resp * (1 - a * 0.5), 1 + 0.004 * resp));
  const ombro = x => mul(mul(torso, trans(x, 0.60, 0)), escala(1, 1, 1));
  const quadril = cintura;
  const perna = (x, s) => {
    const q = mul(cintura, mul(trans(x, 0, 0), bal(s * amp)));
    const flex = joelho * Math.max(0, Math.cos(fase + (s === sL ? 0 : Math.PI)));
    const c = mul(mul(q, trans(0, -0.44, 0)), bal(-flex));
    return [parte('coxa', q), parte('canela', c)];
  };
  const braco = (x, s) => {
    const q = mul(ombro(x), bal(-s * amB + (x > 0 ? -0.05 : 0.05) * (1 - a)));
    const c = mul(mul(q, trans(0, -0.34, 0)), bal(cot * (0.6 + 0.4 * Math.max(0, -s)) + 0.12));
    return [parte('braco', q), parte('antebraco', c)];
  };
  const cabeca = mul(mul(torso, trans(0, 0.62 + 0.002 * resp, 0)), rotX(-inclina * 0.8));
  return [parte('quadril', quadril), parte('torso', torso), parte('cabeca', cabeca), ...perna(-0.11, sL), ...perna(0.11, sR), ...braco(-0.30, sL), ...braco(0.30, sR)];
}

// ---------- câmera ----------
function camera(aspecto, fov) {
  const dist = 6.3 / Math.tan(fov / 2) * CAM.zoom;       // personagem com ~15% da altura da tela
  const alvo = [J.x, Math.max(altura(J.x, J.z), TORNOZELO) + 1.3, J.z];
  const sy = Math.sin(CAM.yaw), cy = Math.cos(CAM.yaw), se = Math.sin(CAM.el), ce = Math.cos(CAM.el);
  const dir = [-sy * ce, se, -cy * ce];
  // colisão: anda do personagem até a câmera e para antes do primeiro obstáculo
  let ate = dist;
  for (let t = 0.6; t <= dist; t += 0.25) {
    const p = [alvo[0] + dir[0] * t, alvo[1] + dir[1] * t, alvo[2] + dir[2] * t], gh = altura(p[0], p[2]);
    let bate = p[1] < Math.max(gh, 0.05) + 0.5 || p[1] < 0.6;
    if (!bate) for (const r of PEDRAS) { if (Math.abs(r.x - p[0]) > r.r + 1 || Math.abs(r.z - p[2]) > r.r + 1) continue; if (Math.hypot(r.x - p[0], r.z - p[2]) < r.r * 0.95 + 0.3 && p[1] < altura(r.x, r.z) + r.h + 0.4) { bate = true; break; } }
    if (!bate && Math.hypot((p[0] - PENHASCO.x) / (PENHASCO.rx + 0.8), (p[2] - PENHASCO.z) / (PENHASCO.rz + 0.8)) < 1 && p[1] < PENHASCO.h + 3) bate = true;
    if (bate) { ate = Math.max(1.8, t - 0.4); break; }
  }
  const k = ate < CAM.distEf ? 1 : 1 - Math.exp(-0.016 * 2.5);
  CAM.distEf = ate < CAM.distEf ? Math.max(ate, CAM.distEf + (ate - CAM.distEf) * 0.5) : CAM.distEf + (Math.min(ate, dist) - CAM.distEf) * k;
  CAM.distEf = Math.min(CAM.distEf, dist);
  const e = [alvo[0] + dir[0] * CAM.distEf, alvo[1] + dir[1] * CAM.distEf, alvo[2] + dir[2] * CAM.distEf];
  e[1] = Math.max(e[1], altura(e[0], e[2]) + 0.6, 0.65);
  const pitch = CAM.el - 10 * RAD, fw = [sy * Math.cos(pitch), -Math.sin(pitch), cy * Math.cos(pitch)];
  const V = olhar(e, [e[0] + fw[0], e[1] + fw[1], e[2] + fw[2]]);
  const P = perspectiva(fov, aspecto, 0.3, 6000); P[5] = -P[5]; // linha 0 da textura é o topo
  return { eye: e, V, P };
}

// ---------- programa principal ----------
async function iniciar() {
  const tela = document.getElementById('tela');
  const gl = tela.getContext('webgl2', { antialias: false, alpha: false, preserveDrawingBuffer: true });
  if (!gl) throw new Error('este navegador não tem WebGL2.');
  const q = new URLSearchParams(location.search);
  const num = (n, d) => (q.has(n) ? Number(q.get(n)) : d);

  const progs = {
    solido: programa(gl, VS_SOLIDO, FS_SOLIDO), chao: programa(gl, VS_CHAO, FS_CHAO), agua: programa(gl, VS_AGUA, FS_AGUA), ceu: programa(gl, VS_CEU, FS_CEU),
  };
  const estatico = construirEstatico().enviar(gl);
  const partes = Object.fromEntries(Object.entries(construirPersonagem()).map(([k, m]) => [k, m.enviar(gl)]));

  // mapa de altura em R16F: a mesma tabela que `altura()` lê em JS
  const texMapa = criarTextura(gl, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, MAPA.n, MAPA.n, 0, gl.RED, gl.FLOAT, MAPA_DADOS);
  // chão e água
  const nG = 300, vertsChao = new Float32Array((nG + 1) * (nG + 1) * 3), passoG = MAPA.tam / nG;
  for (let j = 0; j <= nG; j++) for (let i = 0; i <= nG; i++) { const x = MAPA.x0 + i * passoG, z = MAPA.z0 + j * passoG, k = (j * (nG + 1) + i) * 3; vertsChao[k] = x; vertsChao[k + 1] = altura(x, z); vertsChao[k + 2] = z; }
  const idx = new Uint32Array(nG * nG * 6);
  for (let j = 0, k = 0; j < nG; j++) for (let i = 0; i < nG; i++) { const a = j * (nG + 1) + i, b = a + 1, c = a + nG + 1, d = c + 1; idx.set([a, c, b, b, c, d], k); k += 6; }
  const vaoChao = gl.createVertexArray(); gl.bindVertexArray(vaoChao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, vertsChao, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  const GR = 9000, vaoAgua = gl.createVertexArray(); gl.bindVertexArray(vaoAgua);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-GR, .05, -GR + 400, GR, .05, -GR + 400, -GR, .05, GR + 400, GR, .05, GR + 400]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  const vaoVazio = gl.createVertexArray();

  const ascii = new Ascii(gl, 1);
  ascii.cobrirTela = true;
  const celulaH = num('celula', 6);
  let cena, forma, fbo, depth, W = 0, H = 0, fov = 48 * RAD, dpr = 1;
  function ajustar() {
    dpr = Math.min(num('dpr', devicePixelRatio), 3);
    tela.width = Math.round(innerWidth * dpr); tela.height = Math.round(innerHeight * dpr);
    tela.style.width = innerWidth + 'px'; tela.style.height = innerHeight + 'px';
    ascii.alturaCelulaFixa = Math.round(celulaH * dpr);
    ascii.ajustar(tela.width, tela.height, dpr);
    if (fbo) { gl.deleteTexture(cena.textura); gl.deleteTexture(forma.textura); gl.deleteFramebuffer(fbo); gl.deleteRenderbuffer(depth); }
    W = ascii.colunas * 4; H = ascii.linhas * 6;
    cena = { textura: criarTextura(gl, gl.NEAREST), largura: W, altura: H }; forma = { textura: criarTextura(gl, gl.NEAREST), largura: W, altura: H };
    for (const t of [cena, forma]) { gl.bindTexture(gl.TEXTURE_2D, t.textura); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); }
    depth = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, W, H);
    fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cena.textura, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, forma.textura, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    // retrato: abre o campo vertical para manter a largura útil
    const asp = tela.width / tela.height;
    fov = clamp(2 * Math.atan(Math.tan(24 * RAD) * 1.287 / asp), 48 * RAD, 80 * RAD);
    if (q.has('z') && q.has('zx')) ascii.ampliar(num('z', 1), num('zx', 0) * dpr, num('zy', 0) * dpr);
  }
  ajustar();
  addEventListener('resize', ajustar);

  // estado inicial
  J.x = num('x', 0); J.z = num('z0', 0); J.rumo = num('rumo', 0) * RAD;
  CAM.yaw = CAM.alvoYaw = num('yaw', 0) * RAD; CAM.el = CAM.alvoEl = num('el', 15) * RAD; CAM.zoom = CAM.alvoZoom = num('dist', 1);
  CAM.distEf = 99;
  const fixo = q.has('t');
  let relogio = fixo ? num('t', 0) : 0;
  if (q.has('seg')) {
    ENTRADA.teclas.add(q.get('tecla') ?? 'w'); if (q.has('corre')) ENTRADA.teclas.add('shift');
    for (let s = 0; s < num('seg', 0) * 60; s++) passo(1 / 60);
    ENTRADA.teclas.clear();
    if (q.has('parar')) for (let s = 0; s < q.get('parar') * 60; s++) passo(1 / 60);
  } else if (q.has('fase')) { J.anda = num('anda', 1); J.fase = num('fase', 0); J.corre = num('corre', 0); }

  const casters = new Float32Array(32 * 4);
  function atualizarSombras() {
    const lista = [{ x: J.x, z: J.z, r: 0.34, h: 1.8 }];
    for (const p of PEDRAS) lista.push({ x: p.x, z: p.z, r: p.r * 0.85, h: p.h * 0.95 });
    for (const a of ARVORES) lista.push({ x: a.x, z: a.z, r: (a.tipo === 'arvore' ? 0.8 : 0.7) * a.esc, h: (a.tipo === 'arvore' ? 3.2 : 0.9) * a.esc });
    lista.sort((a, b) => Math.hypot(a.x - J.x, a.z - J.z) - Math.hypot(b.x - J.x, b.z - J.z));
    const n = Math.min(32, lista.length);
    for (let i = 0; i < n; i++) casters.set([lista[i].x, lista[i].z, lista[i].r, lista[i].h], i * 4);
    return n;
  }

  function quadro(agora) {
    const aspecto = W / H, C = camera(aspecto, fov), vp = mul(C.P, C.V.m);
    const nSomb = atualizarSombras();
    const mpcv = 6 / (H / 2 / Math.tan(fov / 2));
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const comuns = pr => {
      gl.uniform3fv(pr.l('olho'), C.eye); gl.uniform3fv(pr.l('sol'), SOL); gl.uniform1f(pr.l('tempo'), agora); gl.uniform1f(pr.l('mpc'), mpcv);
    };
    const mapaUnif = pr => {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texMapa); gl.uniform1i(pr.l('mapa'), 0);
      gl.uniform4f(pr.l('mapaInfo'), MAPA.x0, MAPA.z0, MAPA.tam, MAPA.n);
      gl.uniform4fv(pr.l('sombras'), casters); gl.uniform1i(pr.l('nSombras'), nSomb);
    };
    // céu
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    let pr = progs.ceu; pr.usar(); comuns(pr);
    gl.uniform3fv(pr.l('camD'), C.V.f); gl.uniform3fv(pr.l('camR'), C.V.s); gl.uniform3fv(pr.l('camU'), C.V.u);
    gl.uniform2f(pr.l('camTam'), Math.tan(fov / 2) * aspecto, Math.tan(fov / 2)); gl.uniform1f(pr.l('vento'), 0.0011);
    gl.bindVertexArray(vaoVazio); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS);
    // chão
    pr = progs.chao; pr.usar(); comuns(pr); mapaUnif(pr); gl.uniformMatrix4fv(pr.l('vp'), false, vp);
    gl.bindVertexArray(vaoChao); gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_INT, 0);
    // sólidos
    pr = progs.solido; pr.usar(); comuns(pr); gl.uniformMatrix4fv(pr.l('vp'), false, vp);
    gl.uniformMatrix4fv(pr.l('modelo'), false, I4()); gl.uniform1f(pr.l('envolver'), 0.10);
    gl.bindVertexArray(estatico.vao); gl.drawArrays(gl.TRIANGLES, 0, estatico.n);
    gl.uniform1f(pr.l('envolver'), 0.55);
    for (const p of poseDoPersonagem(partes)) { gl.uniformMatrix4fv(pr.l('modelo'), false, p.m); gl.bindVertexArray(p.malha.vao); gl.drawArrays(gl.TRIANGLES, 0, p.malha.n); }
    // água
    pr = progs.agua; pr.usar(); comuns(pr); mapaUnif(pr); gl.uniformMatrix4fv(pr.l('vp'), false, vp);
    gl.bindVertexArray(vaoAgua); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
    gl.disable(gl.DEPTH_TEST);
    ascii.desenhar(cena, forma);
  }

  // entrada
  addEventListener('keydown', e => { const k = e.key.toLowerCase(); if (['w', 'a', 's', 'd', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) { ENTRADA.teclas.add(k); e.preventDefault(); } });
  addEventListener('keyup', e => ENTRADA.teclas.delete(e.key.toLowerCase()));
  addEventListener('blur', () => ENTRADA.teclas.clear());
  tela.addEventListener('wheel', e => { e.preventDefault(); CAM.alvoZoom = clamp(CAM.alvoZoom * Math.exp(e.deltaY * 0.0008), 0.55, 1.5); }, { passive: false });
  const girar = (dx, dy) => { CAM.alvoYaw -= dx * 0.005; CAM.alvoEl = clamp(CAM.alvoEl + dy * 0.004, 2 * RAD, 50 * RAD); };
  let arrasto = null, dedoJoy = null, joyOrigem = null;
  const pino = document.getElementById('pino'), botao = document.getElementById('correr');
  const toque = matchMedia('(pointer: coarse)').matches || q.has('toque');
  if (toque) botao.style.display = 'flex';
  tela.addEventListener('pointerdown', e => {
    tela.setPointerCapture(e.pointerId);
    if (e.pointerType === 'touch' && e.clientX < innerWidth / 2) { dedoJoy = e.pointerId; joyOrigem = [e.clientX, e.clientY]; pino.style.display = 'block'; pino.style.left = e.clientX + 'px'; pino.style.top = e.clientY + 'px'; }
    else arrasto = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  tela.addEventListener('pointermove', e => {
    if (e.pointerId === dedoJoy) {
      const R = 54, dz = 0.14; let dx = (e.clientX - joyOrigem[0]) / R, dy = (e.clientY - joyOrigem[1]) / R; const m = Math.hypot(dx, dy);
      if (m > 1) { dx /= m; dy /= m; }
      const f = m < dz ? 0 : (Math.min(m, 1) - dz) / (1 - dz), n = m || 1;
      ENTRADA.joy.x = dx / Math.min(m, 1 || 1) * 0 + (m > 1 ? dx : dx) / (m > 1 ? 1 : (m || 1)) * f; ENTRADA.joy.y = dy / (m > 1 ? 1 : (m || 1)) * f;
      pino.firstElementChild.style.transform = `translate(${dx * 40}px, ${dy * 40}px)`;
    } else if (arrasto && e.pointerId === arrasto.id) { girar(e.clientX - arrasto.x, e.clientY - arrasto.y); arrasto.x = e.clientX; arrasto.y = e.clientY; }
  });
  const soltar = e => { if (e.pointerId === dedoJoy) { dedoJoy = null; ENTRADA.joy.x = ENTRADA.joy.y = 0; pino.style.display = 'none'; } if (arrasto && e.pointerId === arrasto.id) arrasto = null; };
  tela.addEventListener('pointerup', soltar); tela.addEventListener('pointercancel', soltar);
  botao.addEventListener('pointerdown', e => { e.preventDefault(); botao.setPointerCapture(e.pointerId); ENTRADA.correr = true; botao.classList.add('ativo'); });
  const largarBotao = () => { ENTRADA.correr = false; botao.classList.remove('ativo'); };
  botao.addEventListener('pointerup', largarBotao); botao.addEventListener('pointercancel', largarBotao);
  for (const ev of ['gesturestart', 'touchmove']) document.addEventListener(ev, e => e.preventDefault(), { passive: false });

  // ---- ferramentas de conferência (não fazem parte do jogo) ----
  function lerGrade() { gl.bindFramebuffer(gl.FRAMEBUFFER, ascii.grade.framebuffer); const b = new Uint8Array(ascii.colunas * ascii.linhas * 4); gl.readPixels(0, 0, ascii.colunas, ascii.linhas, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; }
  function lerMaterial() {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.readBuffer(gl.COLOR_ATTACHMENT1);
    const b = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, b); gl.readBuffer(gl.COLOR_ATTACHMENT0);
    const c = ascii.colunas, l = ascii.linhas, m = new Uint8Array(c * l);
    for (let y = 0; y < l; y++) for (let x = 0; x < c; x++) m[y * c + x] = Math.round(b[((y * 6 + 3) * W + x * 4 + 2) * 4 + 3] * 15 / 255);
    return m;
  }
  const CLASSES = { areia: [4, 5], rocha: [7], agua: [0, 1], planta: [8], sombra: [6] };
  function comparar(A, B, mA, mB, deslocar) {
    const c = ascii.colunas, l = ascii.linhas, out = {};
    for (const [nome, ms] of Object.entries(CLASSES)) {
      let n = 0, mudou = 0, carregou = 0, nc = 0;
      for (let y = 0; y < l; y++) for (let x = Math.floor(c * 0.25); x < Math.floor(c * 0.75); x++) {
        const i = y * c + x;
        if (!ms.includes(mA[i]) || !ms.includes(mB[i])) continue;
        n++; if (A[i * 4 + 3] !== B[i * 4 + 3]) mudou++;
        if (deslocar) { const j = i + deslocar; if (ms.includes(mA[j])) { nc++; if (B[i * 4 + 3] === A[j * 4 + 3]) carregou++; } }
      }
      out[nome] = { n, mudou: +(mudou / Math.max(n, 1) * 100).toFixed(1), ...(deslocar ? { carregou: +(carregou / Math.max(nc, 1) * 100).toFixed(1) } : {}) };
    }
    return out;
  }
  function medirGiro(celulas, modoMundo) {
    ascii.modoMundo = modoMundo;
    const f = (H / 2) / Math.tan(fov / 2), dy = celulas * 4 / f, y0 = CAM.alvoYaw;
    CAM.yaw = CAM.alvoYaw = y0; quadro(relogio); const A = lerGrade(), mA = lerMaterial();
    CAM.yaw = CAM.alvoYaw = y0 + dy; quadro(relogio); const B = lerGrade(), mB = lerMaterial();
    CAM.yaw = CAM.alvoYaw = y0; ascii.modoMundo = true;
    return { A, B, mA, mB, r: comparar(A, B, mA, mB, 0) };
  }
  function medirGiroCompleto(celulas, modoMundo) {
    const g = medirGiro(celulas, modoMundo), s = Math.round(celulas);
    return s ? { sinal1: comparar(g.A, g.B, g.mA, g.mB, s), sinal2: comparar(g.A, g.B, g.mA, g.mB, -s) } : { fixa: g.r };
  }
  function medirAndar(fps, corre, modoMundo, n = 6) {
    ascii.modoMundo = modoMundo; ENTRADA.teclas.add('w'); if (corre) ENTRADA.teclas.add('shift');
    for (let i = 0; i < 90; i++) passo(1 / 60);
    let soma = {}, k = 0;
    for (let i = 0; i < n; i++) {
      quadro(relogio); const A = lerGrade(), mA = lerMaterial();
      for (let s = 0; s < 60 / fps; s++) passo(1 / 60);
      quadro(relogio); const B = lerGrade(), mB = lerMaterial(); const r = comparar(A, B, mA, mB, 0);
      for (const [nome, v] of Object.entries(r)) { soma[nome] ??= { n: 0, mudou: 0 }; soma[nome].n += v.n; soma[nome].mudou += v.mudou * v.n; }
      k++;
    }
    ENTRADA.teclas.clear(); ascii.modoMundo = true;
    return Object.fromEntries(Object.entries(soma).map(([nome, v]) => [nome, { n: v.n, mudou: +(v.mudou / Math.max(v.n, 1)).toFixed(1) }]));
  }
  // Média de cor e brilho de um retângulo da tela (pixels CSS) lido do canvas.
  function corMedia(x1, y1, x2, y2) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const w = Math.round((x2 - x1) * dpr), h = Math.round((y2 - y1) * dpr), b = new Uint8Array(w * h * 4);
    gl.readPixels(Math.round(x1 * dpr), tela.height - Math.round(y2 * dpr), w, h, gl.RGBA, gl.UNSIGNED_BYTE, b);
    let r = 0, g = 0, bl = 0; for (let i = 0; i < b.length; i += 4) { r += b[i]; g += b[i + 1]; bl += b[i + 2]; } const n = b.length / 4;
    r /= n * 255; g /= n * 255; bl /= n * 255;
    const mx = Math.max(r, g, bl), mn = Math.min(r, g, bl), d = mx - mn;
    let hue = d === 0 ? 0 : mx === r ? ((g - bl) / d + 6) % 6 : mx === g ? (bl - r) / d + 2 : (r - g) / d + 4;
    return { matiz: Math.round(hue * 60), sat: Math.round(mx ? d / mx * 100 : 0), v: Math.round(mx * 100) };
  }

  // laço: passo fixo de 1/60 s, desenho a cada quadro
  const mundo = { gl, ascii, J, CAM, ENTRADA, quadro, passo, medirGiroCompleto, medirAndar, corMedia, lerGrade, lerMaterial, get cena() { return cena; }, get forma() { return forma; }, get W() { return W; }, get H() { return H; }, quadros: 0, tempos: [] };
  let ultimo = performance.now(), acumulado = 0;
  function laco(agora) {
    const dt = Math.min(0.1, (agora - ultimo) / 1000); ultimo = agora;
    if (!q.has('parar') && !q.has('seg')) { acumulado += dt; while (acumulado >= 1 / 60) { passo(1 / 60); acumulado -= 1 / 60; } }
    relogio = fixo ? num('t', 0) : relogio + (q.has('parar') || q.has('seg') ? 0 : dt);
    quadro(relogio); mundo.relogio = relogio; mundo.quadros++; mundo.tempos.push(dt); if (mundo.tempos.length > 240) mundo.tempos.shift();
    if (!q.has('estatico')) requestAnimationFrame(laco);
  }
  requestAnimationFrame(laco);
  return mundo;
}

const mundoPronto = iniciar();
mundoPronto.then(m => { window.mundo = m; }).catch(e => {
  const aviso = document.getElementById('erro'); aviso.textContent = 'Não foi possível abrir o mundo: ' + e.message; aviso.hidden = false; console.error(e);
});
