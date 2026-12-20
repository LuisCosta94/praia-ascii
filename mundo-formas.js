'use strict';
// O mundo em dados e malhas: relevo, rochas, árvores, penhasco, templo, barco, navio, bichinho e personagem.
// Unidades: metros. x para a direita, y para cima, z para frente (rumo ao penhasco).

// ---------- matemática ----------
const GRAUS = Math.PI / 180;

function limitar(x, minimo, maximo) {
  return Math.min(maximo, Math.max(minimo, x));
}

function misturar(a, b, t) {
  return a + (b - a) * t;
}

function suave(de, ate, x) {
  const t = limitar((x - de) / (ate - de), 0, 1);
  return t * t * (3 - 2 * t);
}

function acaso2(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function acaso3(x, y, z) {
  return acaso2(x + y * 17.3, z + y * 5.1);
}

function ruido2(x, z) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  let fx = x - ix;
  let fz = z - iz;
  fx = fx * fx * (3 - 2 * fx);
  fz = fz * fz * (3 - 2 * fz);
  const cima = misturar(acaso2(ix, iz), acaso2(ix + 1, iz), fx);
  const baixo = misturar(acaso2(ix, iz + 1), acaso2(ix + 1, iz + 1), fx);
  return misturar(cima, baixo, fz);
}

// Gerador com semente fixa, para o mundo ser o mesmo em toda abertura.
function sorteador(semente) {
  let estado = semente >>> 0;
  return () => {
    estado = (estado * 1664525 + 1013904223) >>> 0;
    return estado / 4294967296;
  };
}

// Matrizes 4 x 4 em coluna.
function identidade() {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

function multiplicar(a, b) {
  const saida = new Array(16);
  for (let coluna = 0; coluna < 4; coluna++) {
    for (let linha = 0; linha < 4; linha++) {
      let soma = 0;
      for (let k = 0; k < 4; k++) {
        soma += a[k * 4 + linha] * b[coluna * 4 + k];
      }
      saida[coluna * 4 + linha] = soma;
    }
  }
  return saida;
}

function transladar(x, y, z) {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
}

function girarX(angulo) {
  const c = Math.cos(angulo);
  const s = Math.sin(angulo);
  return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
}

function girarY(angulo) {
  const c = Math.cos(angulo);
  const s = Math.sin(angulo);
  return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1];
}

function girarZ(angulo) {
  const c = Math.cos(angulo);
  const s = Math.sin(angulo);
  return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

function escalar(x, y, z) {
  return [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
}

function perspectiva(campo, aspecto, perto, longe) {
  const t = 1 / Math.tan(campo / 2);
  const faixa = perto - longe;
  return [t / aspecto, 0, 0, 0, 0, t, 0, 0, 0, 0, (longe + perto) / faixa, -1, 0, 0, 2 * longe * perto / faixa, 0];
}

function subtrair(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function produtoEscalar(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function produtoVetorial(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function normalizar(a) {
  const comprimento = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / comprimento, a[1] / comprimento, a[2] / comprimento];
}

// Mundo canhoto: x à direita, z à frente. `frente`, `lado` e `cima` servem também ao céu.
function olhar(olho, alvo) {
  const frente = normalizar(subtrair(alvo, olho));
  const lado = normalizar(produtoVetorial([0, 1, 0], frente));
  const cima = produtoVetorial(frente, lado);
  const matriz = [
    lado[0], cima[0], -frente[0], 0,
    lado[1], cima[1], -frente[1], 0,
    lado[2], cima[2], -frente[2], 0,
    -produtoEscalar(lado, olho), -produtoEscalar(cima, olho), produtoEscalar(frente, olho), 1,
  ];
  return { matriz, frente, lado, cima };
}

// ---------- o mundo: dados ----------
const MAPA = { x0: -130, z0: -70, tamanho: 300, texels: 600 };      // 0,5 m por texel
const COSTA = { z0: 10.5, inclinacao: 0.585, norma: 1.1593 };       // linha média da praia: z = z0 + inclinacao * x
const TORNOZELO = -0.12;                                            // profundidade máxima onde o personagem anda
const SOL = normalizar([0.62, 0.55, 0.18]);                         // à direita e um pouco atrás: lado claro à direita
const PENHASCO = { x: 26, z: 114, rx: 14, rz: 11, altura: 14.5 };
const LIMITE = { x0: -44, x1: 57, z0: -19, z1: 111 };
const BANCOS = [
  { x: -12, z: 68, a: 26, b: 6.5, h: 0.22, angulo: 0.12 },
  { x: -58, z: 46, a: 14, b: 4.5, h: 0.16, angulo: 0.2 },
  { x: 46, z: 64, a: 18, b: 5, h: 0.18, angulo: 0.5 },
  { x: -30, z: 30, a: 8, b: 3, h: 0.12, angulo: 0.3 },
];
// Rochas: a mesma lista desenha, projeta sombra e bloqueia. cor: 0 cinza, 1 marrom. Bloqueia se r >= 0.8.
const PEDRAS = [
  { x: 3.9, z: -5.8, r: 2.3, h: 2.9, s: 1, cor: 0 },
  { x: 6.9, z: -4.2, r: 1.7, h: 1.8, s: 2, cor: 1 },
  { x: 1.7, z: -7.3, r: 1.1, h: 1.1, s: 3, cor: 0 },
  { x: -5.6, z: -4.8, r: 1.5, h: 1.3, s: 4, cor: 0 },
  { x: -7.9, z: -6.2, r: 0.8, h: 0.7, s: 5, cor: 1 },
  { x: 8.3, z: 6.4, r: 1.0, h: 0.85, s: 6, cor: 0 },
  { x: 10.1, z: 7.4, r: 0.8, h: 0.6, s: 7, cor: 1 },
  { x: -9, z: 3.2, r: 0.5, h: 0.4, s: 8, cor: 0 },
  { x: 5.1, z: 22.6, r: 0.8, h: 0.75, s: 9, cor: 1 },
  { x: 10.8, z: 24.2, r: 0.6, h: 0.5, s: 10, cor: 0 },
  { x: 17.8, z: 21.8, r: 1.1, h: 1.0, s: 11, cor: 0 },
  { x: 18, z: 27, r: 0.5, h: 0.45, s: 12, cor: 1 },
  { x: -3, z: 29, r: 0.7, h: 0.6, s: 13, cor: 0 },
  { x: 22, z: 32, r: 0.9, h: 0.8, s: 14, cor: 1 },
  { x: 33, z: 25, r: 0.9, h: 0.8, s: 15, cor: 0 },
  { x: 40, z: 33, r: 0.6, h: 0.5, s: 16, cor: 1 },
  { x: -42, z: -15, r: 2.2, h: 2.6, s: 17, cor: 1 },
  { x: -37.5, z: -17.5, r: 1.8, h: 2.0, s: 18, cor: 0 },
  { x: -46, z: -11, r: 1.6, h: 1.8, s: 19, cor: 0 },
  { x: 55, z: 47, r: 2.0, h: 2.2, s: 20, cor: 1 },
  { x: 58.5, z: 52, r: 1.5, h: 1.5, s: 21, cor: 0 },
  { x: 52, z: 53, r: 1.0, h: 0.9, s: 22, cor: 0 },
  { x: 8, z: 96, r: 1.4, h: 1.2, s: 23, cor: 0 },
  { x: 14, z: 99, r: 1.0, h: 0.9, s: 24, cor: 1 },
  { x: 42, z: 100, r: 1.3, h: 1.1, s: 25, cor: 0 },
  { x: 47, z: 97, r: 0.9, h: 0.8, s: 26, cor: 1 },
  { x: 21, z: 100.5, r: 0.8, h: 0.7, s: 27, cor: 0 },
  { x: -20, z: 8, r: 1.0, h: 1.3, s: 28, cor: 1 },
  { x: -3.2, z: 4, r: 0.35, h: 0.3, s: 29, cor: 0 },
  { x: 1.5, z: 12, r: 0.3, h: 0.25, s: 30, cor: 1 },
  { x: 14, z: 14, r: 0.35, h: 0.3, s: 31, cor: 0 },
];
const BARCO = { x: 14.2, z: 50, rumo: 0.5 };
const BICHO = { x: 4.4, z: 5.2, rumo: -0.6 };
const NAVIO = { x: -372, z: 880, rumo: 1.4 };

// ---------- relevo: uma função gera o mapa de altura; desenho, água, passos e câmera leem o mesmo mapa ----------
// Curvas suaves da costa, para a beira não ser uma reta.
function ondulacaoDaCosta(x, z) {
  return 2.6 * Math.sin(x / 19 + 0.7) + 1.2 * Math.sin(x / 8.3 + 2) + 1.8 * (ruido2(x / 9, z / 9) - 0.5);
}

function relevo(x, z) {
  const distancia = (z - (COSTA.z0 + COSTA.inclinacao * x)) / COSTA.norma + ondulacaoDaCosta(x, z);   // positiva para o mar
  let h = distancia < 0 ? 0.55 * (1 - Math.exp(distancia / 7)) : -(0.06 * distancia + 0.0007 * distancia * distancia);
  h = Math.max(h, -6);
  const terra = suave(0.5, -1.5, distancia);
  const ondulado = 0.7 + 0.6 * ruido2(x / 22, z / 22);
  const dunas = 7 * suave(-12, -38, z) * suave(-75, -52, x) + 6.5 * suave(96, 122, x) + 6 * suave(-46, -70, x);
  h += terra * (dunas * ondulado + 0.05 * (ruido2(x / 5, z / 5) - 0.5));
  for (const banco of BANCOS) {
    const c = Math.cos(banco.angulo);
    const s = Math.sin(banco.angulo);
    const dx = x - banco.x;
    const dz = z - banco.z;
    const q = ((dx * c + dz * s) / banco.a) ** 2 + ((-dx * s + dz * c) / banco.b) ** 2;
    h = Math.max(h, banco.h - 0.5 * q);
  }
  // Língua de areia: o afundamento nas pontas dá contorno arredondado, sem corte.
  const eixo = 6 + 0.24 * (z - 14) + 3.2 * Math.sin((z - 14) / 11);
  const largura = 0.85 + 0.3 * Math.sin(z / 7);
  const t = Math.abs(x - eixo) / largura;
  const entrada = suave(8, 17, z) * suave(122, 110, z);
  h = Math.max(h, 0.3 - 0.5 * (t / 5) ** 2 - 3.5 * (1 - entrada));
  const q = ((x - 26) / 40) ** 2 + ((z - 118) / 30) ** 2;
  h = Math.max(h, 0.45 - 0.9 * q);
  // A borda do mapa afunda no mar: não há corte de terra, e a linha do mar segue reta até o horizonte.
  const bordaDoMapa = Math.min(x - MAPA.x0, MAPA.x0 + MAPA.tamanho - x, z - MAPA.z0, MAPA.z0 + MAPA.tamanho - z);
  return misturar(h, -3, 1 - suave(0, 45, bordaDoMapa));
}

const MAPA_DADOS = (() => {
  const { x0, z0, texels, tamanho } = MAPA;
  const passo = tamanho / texels;
  const dados = new Float32Array(texels * texels);
  for (let j = 0; j < texels; j++) {
    for (let i = 0; i < texels; i++) {
      dados[j * texels + i] = relevo(x0 + i * passo, z0 + j * passo);
    }
  }
  return dados;
})();

function altura(x, z) {
  const { x0, z0, texels, tamanho } = MAPA;
  const passo = tamanho / texels;
  const fi = limitar((x - x0) / passo, 0, texels - 1.001);
  const fj = limitar((z - z0) / passo, 0, texels - 1.001);
  const i = Math.floor(fi);
  const j = Math.floor(fj);
  const u = fi - i;
  const v = fj - j;
  const d = MAPA_DADOS;
  const cima = misturar(d[j * texels + i], d[j * texels + i + 1], u);
  const baixo = misturar(d[(j + 1) * texels + i], d[(j + 1) * texels + i + 1], u);
  return misturar(cima, baixo, v);
}

// Vegetação: gerada uma vez com semente fixa, e então é dado como o resto.
const ARVORES = (() => {
  const sorteio = sorteador(7);
  const lista = [];
  function sortear(quantidade, caixa, tipo, escala) {
    let colocadas = 0;
    for (let tentativa = 0; colocadas < quantidade && tentativa < 4000; tentativa++) {
      const x = misturar(caixa[0], caixa[1], sorteio());
      const z = misturar(caixa[2], caixa[3], sorteio());
      if (relevo(x, z) < 0.3) {
        continue;
      }
      const noPenhasco = Math.hypot((x - PENHASCO.x) / (PENHASCO.rx + 1.5), (z - PENHASCO.z) / (PENHASCO.rz + 1.5)) < 1.05;
      if (noPenhasco || PEDRAS.some(p => Math.hypot(p.x - x, p.z - z) < p.r + 1.2)) {
        continue;
      }
      if (Math.hypot(x, z) < 6 && z > -3) {
        continue;
      }
      lista.push({ tipo, x, z, escala: misturar(escala[0], escala[1], sorteio()), semente: Math.floor(sorteio() * 1000) });
      colocadas++;
    }
  }
  sortear(9, [-6, 56, 92, 112], 'arvore', [0.9, 1.5]);
  sortear(10, [-6, 56, 94, 112], 'moita', [0.7, 1.2]);
  sortear(16, [-44, 56, -17, -11], 'moita', [0.8, 1.4]);
  sortear(8, [-44, 56, -26, -16], 'arvore', [1.1, 1.8]);
  sortear(12, [60, 100, -10, 50], 'arvore', [1.0, 1.7]);
  sortear(10, [58, 100, -10, 45], 'moita', [0.8, 1.3]);
  sortear(6, [-44, -20, -26, -8], 'arvore', [1.0, 1.6]);
  sortear(10, [12, 90, 4, 30], 'moita', [0.6, 0.9]);
  return lista;
})();

// ---------- malhas ----------
const MATERIAL = { agua: 0, espuma: 1, ceu: 2, nuvem: 3, areiaMolhada: 4, areia: 5, sombra: 6, rocha: 7, planta: 8, objeto: 9, personagem: 10 };

// Lista de vértices: posição, cor e material. A cor pode vir de uma função da posição.
class Malha {
  constructor() {
    this.dados = [];
  }

  triangulo(a, b, c, cor, material) {
    for (const ponto of [a, b, c]) {
      const rgb = typeof cor === 'function' ? cor(ponto) : cor;
      this.dados.push(ponto[0], ponto[1], ponto[2], rgb[0], rgb[1], rgb[2], material);
    }
  }

  quadrilatero(a, b, c, d, cor, material) {
    this.triangulo(a, b, c, cor, material);
    this.triangulo(a, c, d, cor, material);
  }

  caixa(cx, cy, cz, largura, altura, profundidade, cor, material) {
    const [x0, x1] = [cx - largura / 2, cx + largura / 2];
    const [y0, y1] = [cy - altura / 2, cy + altura / 2];
    const [z0, z1] = [cz - profundidade / 2, cz + profundidade / 2];
    const P = (x, y, z) => [x, y, z];
    this.quadrilatero(P(x0, y0, z0), P(x1, y0, z0), P(x1, y1, z0), P(x0, y1, z0), cor, material);
    this.quadrilatero(P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1), cor, material);
    this.quadrilatero(P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1), P(x0, y1, z0), cor, material);
    this.quadrilatero(P(x1, y0, z0), P(x1, y0, z1), P(x1, y1, z1), P(x1, y1, z0), cor, material);
    this.quadrilatero(P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1), cor, material);
    this.quadrilatero(P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1), cor, material);
  }

  // Tronco de pirâmide de base retangular: topo em y = yTopo (larguraTopo x profTopo), base em y = yBase.
  tronco(cx, cz, yTopo, yBase, larguraTopo, profTopo, larguraBase, profBase, cor, material) {
    const cantos = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const topo = cantos.map(([a, b]) => [cx + a * larguraTopo / 2, yTopo, cz + b * profTopo / 2]);
    const base = cantos.map(([a, b]) => [cx + a * larguraBase / 2, yBase, cz + b * profBase / 2]);
    for (let i = 0; i < 4; i++) {
      this.quadrilatero(topo[i], topo[(i + 1) % 4], base[(i + 1) % 4], base[i], cor, material);
    }
    this.quadrilatero(...topo, cor, material);
    this.quadrilatero(...base, cor, material);
  }

  // Cilindro ou cone de `lados` lados, com tampa em cima. `achatado` multiplica o raio em z (peito, quadril).
  cilindro(cx, cy, cz, raioBase, raioTopo, altura, lados, cor, material, giro = 0, achatado = 1) {
    for (let i = 0; i < lados; i++) {
      const a0 = giro + i / lados * 2 * Math.PI;
      const a1 = giro + (i + 1) / lados * 2 * Math.PI;
      const A = [cx + Math.cos(a0) * raioBase, cy, cz + Math.sin(a0) * raioBase * achatado];
      const B = [cx + Math.cos(a1) * raioBase, cy, cz + Math.sin(a1) * raioBase * achatado];
      const C = [cx + Math.cos(a1) * raioTopo, cy + altura, cz + Math.sin(a1) * raioTopo * achatado];
      const D = [cx + Math.cos(a0) * raioTopo, cy + altura, cz + Math.sin(a0) * raioTopo * achatado];
      this.quadrilatero(A, B, C, D, cor, material);
      this.triangulo([cx, cy + altura, cz], D, C, cor, material);
    }
  }

  enviar(gl) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.dados), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 28, 24);
    return { vao, quantidade: this.dados.length / 7 };
  }
}

// Esferas facetadas: icosaedro subdividido; o nível 3 tem 1.280 faces.
const ICOSAEDRO = (() => {
  const ouro = (1 + Math.sqrt(5)) / 2;
  let vertices = [
    [-1, ouro, 0], [1, ouro, 0], [-1, -ouro, 0], [1, -ouro, 0], [0, -1, ouro], [0, 1, ouro],
    [0, -1, -ouro], [0, 1, -ouro], [ouro, 0, -1], [ouro, 0, 1], [-ouro, 0, -1], [-ouro, 0, 1],
  ].map(normalizar);
  let faces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  const niveis = [{ vertices, faces }];
  for (let nivel = 0; nivel < 3; nivel++) {
    const cache = new Map();
    const novosVertices = vertices.slice();
    const novasFaces = [];
    const meio = (a, b) => {
      const chave = a < b ? `${a}_${b}` : `${b}_${a}`;
      if (!cache.has(chave)) {
        const media = [0, 1, 2].map(k => (vertices[a][k] + vertices[b][k]) / 2);
        novosVertices.push(normalizar(media));
        cache.set(chave, novosVertices.length - 1);
      }
      return cache.get(chave);
    };
    for (const [a, b, c] of faces) {
      const ab = meio(a, b);
      const bc = meio(b, c);
      const ca = meio(c, a);
      novasFaces.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    vertices = novosVertices;
    faces = novasFaces;
    niveis.push({ vertices, faces });
  }
  return niveis;
})();

// Cada vértice é deslocado por um sorteio da própria direção. `achatar` e `cortarTopo` fatiam embaixo e em cima.
function esferoide(malha, cx, cy, cz, rx, ry, rz, semente, rugosidade, nivel, cor, material, giro = 0, achatar = 0, cortarTopo = 0) {
  const { vertices, faces } = ICOSAEDRO[nivel];
  const c = Math.cos(giro);
  const s = Math.sin(giro);
  const pontos = vertices.map(v => {
    const grao = acaso3(v[0] * 9.1 + semente, v[1] * 9.1, v[2] * 9.1);
    // Relevo em duas escalas: grão fino por vértice e ondulação larga, para a rocha não virar poucos planos grandes.
    const largo = ruido2(v[0] * 2.2 + v[1] * 1.3 + semente, v[2] * 2.2 - v[1] * 1.7);
    const k = 1 + rugosidade * (grao - 0.5) * 2 + 0.6 * rugosidade * (largo - 0.5);
    let y = v[1] * ry * k;
    if (achatar && y < -ry * achatar) {
      y = -ry * achatar;
    }
    if (cortarTopo && y > ry * cortarTopo) {
      y = ry * cortarTopo;
    }
    const x = v[0] * rx * k;
    const z = v[2] * rz * k;
    return [cx + x * c + z * s, cy + y, cz - x * s + z * c];
  });
  for (const [a, b, d] of faces) {
    malha.triangulo(pontos[a], pontos[b], pontos[d], cor, material);
  }
}

// ---------- o que há parado no mundo ----------
function construirEstatico() {
  const malha = new Malha();
  for (const pedra of PEDRAS) {
    construirPedra(malha, pedra);
  }
  construirPenhasco(malha);
  construirBarco(malha);
  construirNavio(malha);
  construirBicho(malha);
  // Colinas atrás do penhasco e ao longe, mais frias e azuladas com a distância.
  construirColina(malha, { x: 54, z: 140, rx: 46, ry: 17, rz: 30, copa: 4.5, tom: [1, 1, 1] });
  construirColina(malha, { x: 95, z: 220, rx: 90, ry: 32, rz: 60, copa: 8, tom: [0.92, 1, 1.06] });
  construirColina(malha, { x: 180, z: 300, rx: 130, ry: 45, rz: 80, copa: 12, tom: [0.86, 1, 1.12] });
  // Árvores e moitas por último: daqui em diante a malha é vegetação, que a câmera atravessa e o shader recorta.
  malha.vegetacao = malha.dados.length / 7;
  for (const arvore of ARVORES) {
    construirArvore(malha, arvore);
  }
  return malha;
}

// Poucos planos grandes e irregulares: lados claros e escuros bem marcados, como nas rochas da referência.
// As grandes têm um plano de topo, mas inclinado; as pequenas não são cortadas, para não virarem discos achatados.
function construirPedra(malha, pedra) {
  const base = pedra.cor ? [0.62, 0.45, 0.39] : [0.58, 0.56, 0.57];
  const chao = altura(pedra.x, pedra.z);
  const cor = ponto => {
    const k = 0.80 + 0.30 * limitar((ponto[1] - chao) / pedra.h, 0, 1);
    return [base[0] * k, base[1] * k, base[2] * k];
  };
  const profundidade = pedra.r * (0.75 + 0.35 * acaso2(pedra.s, 1));
  const grande = pedra.r > 1.4;
  const nivel = 1;
  const forma = (dx, dz, escala, semente) => esferoide(malha, pedra.x + dx, chao + pedra.h * 0.30 * escala, pedra.z + dz, pedra.r * escala, pedra.h * 0.80 * escala, profundidade * escala, semente, grande ? 0.20 : 0.24, nivel, cor, MATERIAL.rocha, semente * 1.7, 0.45, grande ? 0.75 : 0);
  forma(0, 0, 1, pedra.s);
  if (grande) {
    forma(pedra.r * 0.5, -pedra.r * 0.35, 0.6, pedra.s + 3);
  }
  if (pedra.r > 1.9) {
    forma(-pedra.r * 0.55, -pedra.r * 0.2, 0.5, pedra.s + 7);
  }
}

// Verde da copa: mais escuro embaixo, mais claro em cima, sempre natural.
function corDaCopa(base, topo, y0, extensao, sorteio) {
  return ponto => {
    const k = limitar((ponto[1] - y0) / extensao, 0, 1);
    return [misturar(base[0], topo[0], k) * sorteio, misturar(base[1], topo[1], k), misturar(base[2], topo[2], k)];
  };
}

function construirArvore(malha, arvore) {
  const chao = altura(arvore.x, arvore.z);
  const e = arvore.escala;
  const sorteio = 0.92 + 0.16 * acaso2(arvore.semente, 2);
  if (arvore.tipo === 'arvore') {
    malha.cilindro(arvore.x, chao - 0.1, arvore.z, 0.30 * e, 0.17 * e, 2.4 * e, 6, [0.40, 0.28, 0.20], MATERIAL.objeto);
    const cor = corDaCopa([0.14, 0.36, 0.14], [0.34, 0.56, 0.20], chao + 1.4 * e, 2.2 * e, sorteio);
    for (let i = 0; i < 4; i++) {
      const angulo = i * 1.9 + arvore.semente;
      const desvio = i ? 1.0 * e : 0;
      const y = chao + (2.9 + (i === 0 ? 0.6 : 0.1 * i)) * e;
      esferoide(malha, arvore.x + Math.cos(angulo) * desvio, y, arvore.z + Math.sin(angulo) * desvio, 1.5 * e, 1.15 * e, 1.5 * e, arvore.semente + i, 0.14, 2, cor, MATERIAL.planta);
    }
    return;
  }
  const cor = corDaCopa([0.14, 0.36, 0.14], [0.32, 0.54, 0.19], chao - 0.2 * e, 1.4 * e, sorteio);
  for (let i = 0; i < 3; i++) {
    const angulo = i * 2.3 + arvore.semente;
    const desvio = i ? 0.7 * e : 0;
    esferoide(malha, arvore.x + Math.cos(angulo) * desvio, chao + 0.5 * e, arvore.z + Math.sin(angulo) * desvio, 0.95 * e, 0.7 * e, 0.95 * e, arvore.semente + i, 0.16, 2, cor, MATERIAL.planta, 0, 0.3);
  }
}

// Copas de árvores vistas de longe: malha de altura com domos de sorteio celular (cada domo é uma copa).
function construirColina(malha, { x, z, rx, ry, rz, copa, tom }) {
  const passo = copa / 2.5;
  const colunas = Math.ceil(2 * rx / passo);
  const linhas = Math.ceil(2 * rz / passo);
  const dome = (px, pz) => {
    const gx = px / copa;
    const gz = pz / copa;
    const ix = Math.floor(gx);
    const iz = Math.floor(gz);
    let menor = 9;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const cx = ix + dx + acaso2(ix + dx, iz + dz);
        const cz = iz + dz + acaso2(ix + dx + 7.7, iz + dz + 3.1);
        menor = Math.min(menor, Math.hypot(gx - cx, gz - cz));
      }
    }
    return Math.sqrt(Math.max(0, 1 - (menor / 0.85) ** 2));
  };
  const forma = (px, pz) => {
    const rho = Math.hypot((px - x) / rx, (pz - z) / rz);
    if (rho >= 1) {
      return { rho, y: -2, copa: 0 };
    }
    const grao = dome(px, pz);
    const corpo = ry * Math.sqrt(1 - rho * rho);
    return { rho, y: -2 + corpo + copa * 0.5 * (grao - 0.5) * suave(0, 0.25 * ry, corpo), copa: grao };
  };
  const ponto = (i, j) => {
    const px = x - rx + i * passo;
    const pz = z - rz + j * passo;
    const f = forma(px, pz);
    return [px, f.y, pz];
  };
  const cor = ponto => {
    const f = forma(ponto[0], ponto[2]);
    const altitude = limitar((ponto[1] + 2) / ry, 0, 1);
    const luz = 0.55 + 0.45 * f.copa;
    const verde = [misturar(0.25, 0.42, altitude), misturar(0.40, 0.56, altitude), misturar(0.11, 0.15, altitude)];
    return [verde[0] * luz * tom[0], verde[1] * (0.7 + 0.3 * luz) * tom[1], verde[2] * luz * tom[2]];
  };
  for (let j = 0; j < linhas; j++) {
    for (let i = 0; i < colunas; i++) {
      const a = ponto(i, j);
      const b = ponto(i + 1, j);
      const c = ponto(i + 1, j + 1);
      const d = ponto(i, j + 1);
      if (a[1] <= -2 && b[1] <= -2 && c[1] <= -2 && d[1] <= -2) {
        continue;
      }
      malha.quadrilatero(a, d, c, b, cor, MATERIAL.planta);
    }
  }
}

// Massa de rocha em anéis. Cada bloco de faces e cada estrato tem o próprio recuo e inclinação, então a parede vira planos
// de claro e escuro com saliências irregulares; fendas verticais fundas, borda do topo quebrada e mato pendurado nela.
// Devolve o centro do topo.
function massaDeRocha(malha, { cx, cz, rx, rz, alto, aneis, lados, semente, verde, inclinacao = 2.2 }) {
  const chao = 0.3;
  const estratos = Math.max(3, Math.round(alto / 1.6));
  const pontos = [];
  const tons = new Map();
  for (let k = 0; k <= aneis; k++) {
    const f = k / aneis;
    const raioBase = 1 - 0.26 * Math.pow(f, 1.7);
    const fileira = [];
    for (let i = 0; i < lados; i++) {
      const angulo = i / lados * 2 * Math.PI;
      const bloco = Math.floor(i / 3);
      // Cada bloco tem os estratos numa altura própria: a parede não vira tijolos alinhados.
      const subida = f * estratos + acaso3(bloco, 17, semente) * 1.2;
      const estrato = Math.floor(subida);
      const noEstrato = subida - estrato;
      const recuo = acaso3(bloco, estrato, semente) - 0.5;
      const inclina = (acaso3(bloco, estrato + 40, semente) - 0.5) * 0.5;
      const desvio = 2.4 * ruido2(angulo * 1.7 + semente, f * 3);
      const rachadura = Math.abs(Math.sin(angulo * 9 + desvio));
      const fina = Math.abs(Math.sin(angulo * 23 + 3 * desvio + 1.3));
      const sulco = Math.min(1, 1 - suave(0, 0.16, rachadura) + 0.5 * (1 - suave(0, 0.1, fina)));
      const miudo = ruido2(Math.cos(angulo) * 5 + semente, Math.sin(angulo) * 5 + f * 12) - 0.5;
      const raio = raioBase * (1 + 0.10 * recuo + 0.05 * inclina * noEstrato - 0.13 * sulco + 0.04 * miudo);
      // O topo é quebrado: a borda sobe e desce até 1,2 m, com cada bloco numa altura.
      const quebra = ((ruido2(angulo * 2.2 + semente, 5) - 0.5) * 2 + (acaso3(bloco, 99, semente) - 0.5)) * 0.8 * suave(0.78, 1, f);
      const y = chao + alto * Math.pow(f, 0.92) + 0.15 * (acaso3(i, k, semente) - 0.5) + quebra;
      const ponto = [cx + inclinacao * f + Math.cos(angulo) * rx * raio, y, cz + Math.sin(angulo) * rz * raio];
      fileira.push(ponto);
      // Cor: do vermelho-terra embaixo ao salmão em cima, estratos alternados, alguns ocres, fendas avermelhadas e escuras.
      const t = 0.1 + 0.9 * f;
      const ocre = acaso3(estrato, 7, semente) > 0.72 ? 1 : 0;
      const estratoTom = 0.94 + 0.10 * acaso3(estrato, 3, semente) + 0.03 * (estrato % 2);
      const escuro = (1 - 0.40 * sulco) * estratoTom * (0.95 + 0.1 * acaso3(i, k, semente));
      const cor = [misturar(0.70, 0.97, t) + 0.05 * ocre, misturar(0.40, 0.70, t) + 0.03 * ocre, misturar(0.38, 0.62, t) - 0.06 * ocre];
      tons.set(ponto, cor.map(c => c * escuro));
    }
    pontos.push(fileira);
  }
  const corDoPonto = ponto => tons.get(ponto);
  for (let k = 0; k < aneis; k++) {
    for (let i = 0; i < lados; i++) {
      const j = (i + 1) % lados;
      malha.quadrilatero(pontos[k][i], pontos[k][j], pontos[k + 1][j], pontos[k + 1][i], corDoPonto, MATERIAL.rocha);
    }
  }
  if (!verde) {
    return null;
  }
  const topo = pontos[aneis];
  const topoY = Math.max(...topo.map(p => p[1]));
  const cy = topoY + 0.6;
  const centro = topo.reduce((soma, p) => [soma[0] + p[0] / lados, soma[1], soma[2] + p[2] / lados], [0, 0, 0]);
  for (let i = 0; i < lados; i++) {
    const cor = [0.28 + 0.1 * acaso2(i, 4), 0.50 + 0.08 * acaso2(i, 5), 0.18];
    malha.triangulo([centro[0], cy, centro[2]], topo[i], topo[(i + 1) % lados], cor, MATERIAL.planta);
  }
  for (let i = 0; i < lados; i++) {
    const j = (i + 1) % lados;
    const p = pontos[aneis - 1][i];
    const q = pontos[aneis - 1][j];
    malha.quadrilatero([p[0], p[1] + 0.9, p[2]], [q[0], q[1] + 0.9, q[2]], topo[j], topo[i], [0.24, 0.45, 0.16], MATERIAL.planta);
  }
  // Mato caindo pela borda: tiras que descem de 1,4 a 5 m, mais escuras e fechadas na ponta.
  for (let i = 0; i < lados; i++) {
    const sorteio = acaso3(i, 5, semente);
    if (sorteio > 0.5) {
      continue;
    }
    const descida = Math.min(aneis - 1, 4 + Math.floor(sorteio * 22));
    const j = (i + 1) % lados;
    const pe = pontos[aneis - descida][i];
    const sai = normalizar([pe[0] - (cx + inclinacao), 0, pe[2] - cz]);
    const ponta = [pe[0] + sai[0] * 0.22, pe[1], pe[2] + sai[2] * 0.22];
    const cor = ponto => {
      const k = limitar((ponto[1] - ponta[1]) / (topo[i][1] - ponta[1]), 0, 1);
      return [misturar(0.14, 0.30, k), misturar(0.34, 0.54, k), misturar(0.11, 0.17, k)];
    };
    malha.triangulo([topo[i][0] + sai[0] * 0.2, topo[i][1] + 0.3, topo[i][2] + sai[2] * 0.2], [topo[j][0] + sai[0] * 0.2, topo[j][1] + 0.3, topo[j][2] + sai[2] * 0.2], ponta, cor, MATERIAL.planta);
  }
  return [centro[0], cy, centro[2]];
}

function construirPenhasco(malha) {
  const P = PENHASCO;
  const topo = massaDeRocha(malha, { cx: P.x, cz: P.z, rx: P.rx, rz: P.rz, alto: P.altura, aneis: 40, lados: 84, semente: 1, verde: true });
  massaDeRocha(malha, { cx: P.x - 10.5, cz: P.z - 4.5, rx: 7.5, rz: 6, alto: 7.5, aneis: 22, lados: 56, semente: 2, verde: true });
  massaDeRocha(malha, { cx: P.x + 11.5, cz: P.z - 3, rx: 6.5, rz: 5.5, alto: 5.2, aneis: 16, lados: 48, semente: 3, verde: true });
  massaDeRocha(malha, { cx: P.x + 3, cz: P.z - 10, rx: 4.5, rz: 3.2, alto: 3.2, aneis: 10, lados: 36, semente: 4, verde: false });
  const arbustos = [[-6, -1, 1.0], [-3.5, 3, 1.1], [5.5, 2, 1.0], [6.5, -2, 0.9], [-7, 2.5, 0.8], [0, 5, 0.9]];
  for (const [dx, dz, e] of arbustos) {
    const x = topo[0] + dx;
    const z = topo[2] + dz;
    const y = topo[1] - 0.3;
    malha.cilindro(x, y, z, 0.25 * e, 0.15 * e, 1.8 * e, 6, [0.4, 0.28, 0.2], MATERIAL.objeto);
    esferoide(malha, x, y + 2.4 * e, z, 1.6 * e, 1.2 * e, 1.6 * e, dx * 3, 0.14, 2, corDaCopa([0.14, 0.36, 0.14], [0.34, 0.56, 0.20], y + 1.2 * e, 2.4 * e, 1), MATERIAL.planta);
  }
  construirTemplo(malha, topo[0] - 1.5, topo[1] + 0.1, topo[2] - 1.5);
}

function construirTemplo(malha, x, y, z) {
  const O = MATERIAL.objeto;
  const pedra = [0.90, 0.88, 0.84];
  const laje = [0.96, 0.95, 0.9];
  const coluna = [0.72, 0.18, 0.14];
  const telha = [0.20, 0.30, 0.36];
  const beiral = [0.93, 0.92, 0.88];
  malha.caixa(x, y + 0.45, z, 9.2, 0.9, 9.2, pedra, O);
  malha.caixa(x, y + 1.0, z, 8.0, 0.25, 8.0, laje, O);
  malha.caixa(x, y + 3.0, z, 5.4, 3.6, 5.4, [0.22, 0.12, 0.1], O);                    // interior escuro: vão entre as colunas
  const colunas = [[-3.3, -3.3], [3.3, -3.3], [3.3, 3.3], [-3.3, 3.3], [0, -3.3], [0, 3.3], [-3.3, 0], [3.3, 0]];
  for (const [a, b] of colunas) {
    malha.caixa(x + a, y + 3.0, z + b, 0.55, 3.8, 0.55, coluna, O);
  }
  malha.caixa(x, y + 5.0, z, 8.2, 0.45, 8.2, beiral, O);                              // viga
  // Telhado: anéis quadrados com a ponta do beiral levantada.
  const perfil = [[6.6, 5.0], [6.0, 4.75], [4.4, 5.6], [2.8, 6.7], [1.2, 7.6], [0.25, 8.2]];
  const anel = (raio, h) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + a * raio, y + h, z + b * raio]);
  for (let k = 0; k < perfil.length - 1; k++) {
    const A = anel(...perfil[k]);
    const B = anel(...perfil[k + 1]);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      malha.quadrilatero(A[i], A[j], B[j], B[i], k === 0 ? beiral : telha, O);
    }
  }
  malha.cilindro(x, y + 8.1, z, 0.28, 0.02, 1.6, 6, [0.95, 0.75, 0.25], O);
  malha.caixa(x, y + 0.25, z - 5.3, 3.2, 0.5, 1.4, pedra, O);                         // degraus
}

function construirBarco(malha) {
  const { x, z, rumo } = BARCO;
  const chao = altura(x, z);
  const comprimento = 6.2;
  const largura = 2.2;
  const secoes = 12;
  const fatias = 8;
  const c = Math.cos(rumo);
  const s = Math.sin(rumo);
  const noMundo = (lx, ly, lz) => [x + lx * c + lz * s, chao + 0.25 + ly, z - lx * s + lz * c];
  const casca = (escala, dy, cor) => {
    const secao = i => {
      const u = i / secoes;
      const e = 1 - (2 * u - 1) ** 2;
      const meia = largura / 2 * escala * Math.pow(Math.max(e, 0.02), 0.45);
      const bordo = 0.75 + 0.6 * (2 * u - 1) ** 2;
      return Array.from({ length: fatias + 1 }, (_, k) => {
        const f = (k / fatias - 0.5) * Math.PI;
        const sf = Math.sin(f);
        return noMundo(meia * sf, misturar(0.05, bordo, sf * sf) + dy, (u - 0.5) * comprimento);
      });
    };
    for (let i = 0; i < secoes; i++) {
      const A = secao(i);
      const B = secao(i + 1);
      for (let k = 0; k < fatias; k++) {
        malha.quadrilatero(A[k], A[k + 1], B[k + 1], B[k], cor, MATERIAL.objeto);
      }
    }
  };
  casca(1, 0, [0.38, 0.42, 0.80]);
  casca(0.88, 0.1, [0.95, 0.86, 0.66]);
  malha.caixa(...noMundo(0, 0.45, 0.2), 0.1, 0.1, 0.1, [0.5, 0.3, 0.2], MATERIAL.objeto);
}

function construirNavio(malha) {
  const { x, z, rumo } = NAVIO;
  const c = Math.cos(rumo);
  const s = Math.sin(rumo);
  const parte = (lx, ly, lz, largura, altura, comprimento, cor) => {
    const caixa = new Malha();
    caixa.caixa(0, 0, 0, largura, altura, comprimento, cor, MATERIAL.objeto);
    for (let i = 0; i < caixa.dados.length; i += 7) {
      const px = caixa.dados[i] + lx;
      const pz = caixa.dados[i + 2] + lz;
      malha.dados.push(x + px * c + pz * s, caixa.dados[i + 1] + ly, z - px * s + pz * c, ...caixa.dados.slice(i + 3, i + 7));
    }
  };
  parte(0, 2, 0, 18, 7, 70, [0.22, 0.26, 0.32]);
  parte(0, 7, -2, 17, 5, 56, [0.92, 0.93, 0.95]);
  parte(0, 12, -8, 12, 6, 26, [0.9, 0.9, 0.92]);
  parte(0, 17, -8, 5, 6, 5, [0.8, 0.22, 0.2]);
}

// Um sapinho de 25 cm de largura: corpo achatado, dois olhos saltados e quatro patas.
function construirBicho(malha) {
  const { x, z, rumo } = BICHO;
  const chao = altura(x, z);
  const O = MATERIAL.objeto;
  const verde = [0.30, 0.66, 0.24];
  const claro = [0.52, 0.80, 0.34];
  const c = Math.cos(rumo);
  const s = Math.sin(rumo);
  const E = 1.6;
  const noMundo = (lx, ly, lz) => [x + E * (lx * c + lz * s), chao + E * ly, z + E * (-lx * s + lz * c)];
  const bolinha = (lx, ly, lz, rx, ry, rz, cor, semente) => {
    const [cx, cy, cz] = noMundo(lx, ly, lz);
    esferoide(malha, cx, cy, cz, rx * E, ry * E, rz * E, semente, 0.04, 1, cor, O, rumo);
  };
  bolinha(0, 0.07, 0, 0.12, 0.07, 0.15, verde, 3);
  bolinha(0, 0.05, 0.08, 0.09, 0.04, 0.09, claro, 4);
  for (const lado of [-1, 1]) {
    bolinha(lado * 0.06, 0.15, 0.09, 0.035, 0.035, 0.035, claro, 5);
    bolinha(lado * 0.06, 0.16, 0.115, 0.014, 0.014, 0.014, [0.05, 0.08, 0.08], 6);
    bolinha(lado * 0.12, 0.025, -0.07, 0.045, 0.025, 0.07, verde, 7);
    bolinha(lado * 0.11, 0.025, 0.1, 0.04, 0.022, 0.06, verde, 8);
  }
}

// ---------- personagem: partes articuladas, origem de cada uma na junta ----------
const COR_PERSONAGEM = {
  blusa: [0.93, 0.18, 0.46],
  calca: [0.14, 0.17, 0.44],
  pele: [0.96, 0.70, 0.55],
  chapeu: [0.98, 0.97, 0.93],
  faixa: [0.93, 0.18, 0.46],
  sapato: [0.97, 0.97, 0.97],
};

// Membros e tronco são cilindros de 8 a 10 lados e a cabeça uma esfera: cada face pega um tom, e o volume aparece.
function construirPersonagem() {
  const C = COR_PERSONAGEM;
  const O = MATERIAL.personagem;
  const feita = desenho => {
    const malha = new Malha();
    desenho(malha);
    return malha;
  };
  return {
    // Origem na cintura: cintura estreita, peito largo, ombros em bola e pescoço à mostra.
    torso: feita(m => {
      m.cilindro(0, 0, 0, 0.155, 0.21, 0.36, 10, C.blusa, O, 0, 0.62);
      m.cilindro(0, 0.36, 0, 0.21, 0.27, 0.20, 10, C.blusa, O, 0, 0.52);
      m.cilindro(0, 0.56, 0, 0.27, 0.12, 0.06, 10, C.blusa, O, 0, 0.52);                 // ombros caídos
      esferoide(m, -0.27, 0.53, 0, 0.09, 0.09, 0.09, 1, 0, 2, C.blusa, O);
      esferoide(m, 0.27, 0.53, 0, 0.09, 0.09, 0.09, 2, 0, 2, C.blusa, O);
      m.cilindro(0, 0.60, 0, 0.055, 0.05, 0.09, 8, C.pele, O);
    }),
    quadril: feita(m => {
      m.cilindro(0, -0.04, 0, 0.215, 0.158, 0.14, 10, C.calca, O, 0, 0.66);
      m.cilindro(0, -0.15, 0, 0.19, 0.215, 0.11, 10, C.calca, O, 0, 0.66);
    }),
    cabeca: feita(m => {
      esferoide(m, 0, 0.18, 0, 0.165, 0.19, 0.165, 5, 0, 2, C.pele, O);
      m.cilindro(0, 0.29, 0, 0.27, 0.25, 0.035, 14, C.chapeu, O);                       // aba
      esferoide(m, 0, 0.32, 0, 0.175, 0.15, 0.175, 6, 0, 2, C.chapeu, O, 0, 0.05);      // copa redonda
      m.cilindro(0, 0.32, 0, 0.18, 0.172, 0.045, 14, C.faixa, O);
    }),
    braco: feita(m => m.cilindro(0, -0.34, 0, 0.05, 0.062, 0.34, 8, C.blusa, O)),
    antebraco: feita(m => {
      m.cilindro(0, -0.28, 0, 0.042, 0.05, 0.28, 8, C.pele, O);
      esferoide(m, 0, -0.31, 0, 0.06, 0.065, 0.06, 3, 0, 1, C.pele, O);
    }),
    coxa: feita(m => m.cilindro(0, -0.44, 0, 0.072, 0.092, 0.44, 8, C.calca, O)),
    canela: feita(m => {
      m.cilindro(0, -0.40, 0, 0.055, 0.072, 0.40, 8, C.calca, O);
      esferoide(m, 0, -0.43, 0.05, 0.068, 0.05, 0.13, 4, 0, 1, C.sapato, O);
    }),
  };
}

// ---------- sólidos: a colisão do personagem e da câmera sai das mesmas malhas que são desenhadas ----------
const ESTATICO = construirEstatico();
// raio: 40 cm de corpo mais a folga da grade de 25 cm (um sólido pode estar até 18 cm além do centro da célula marcada).
const CORPO = { altura: 1.95, raio: 0.5 };
const GRADE_DE_SOLIDOS = { x0: -62, z0: -36, passo: 0.25, nx: 560, nz: 668 };
const SOLIDOS = construirSolidos(ESTATICO.dados, ESTATICO.vegetacao);

// Distância de um ponto a um triângulo, no plano xz (zero se estiver dentro).
function distanciaAoTriangulo(px, pz, ax, az, bx, bz, cx, cz) {
  const lado = (x0, z0, x1, z1) => (x1 - x0) * (pz - z0) - (z1 - z0) * (px - x0);
  const s1 = lado(ax, az, bx, bz);
  const s2 = lado(bx, bz, cx, cz);
  const s3 = lado(cx, cz, ax, az);
  if ((s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0)) {
    return 0;
  }
  const segmento = (x0, z0, x1, z1) => {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const t = limitar(((px - x0) * dx + (pz - z0) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    return Math.hypot(px - x0 - t * dx, pz - z0 - t * dz);
  };
  return Math.min(segmento(ax, az, bx, bz), segmento(bx, bz, cx, cz), segmento(cx, cz, ax, az));
}

// Distância euclidiana exata (Felzenszwalb) de cada célula à mais próxima marcada em `ocupado`, em metros.
function distanciaAoOcupado(ocupado, nx, nz, passo) {
  const infinito = 1e12;
  const f = new Float64Array(Math.max(nx, nz));
  const v = new Int32Array(f.length);
  const z = new Float64Array(f.length + 1);
  const d = new Float64Array(f.length);
  const quadrados = new Float32Array(nx * nz);
  const unidimensional = (n) => {
    let k = 0;
    v[0] = 0;
    z[0] = -infinito;
    z[1] = infinito;
    for (let q = 1; q < n; q++) {
      let s;
      while ((s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])) <= z[k]) {
        k--;
      }
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = infinito;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) {
        k++;
      }
      d[q] = (q - v[k]) ** 2 + f[v[k]];
    }
  };
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      f[j] = ocupado[j * nx + i] ? 0 : infinito;
    }
    unidimensional(nz);
    for (let j = 0; j < nz; j++) {
      quadrados[j * nx + i] = d[j];
    }
  }
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      f[i] = quadrados[j * nx + i];
    }
    unidimensional(nx);
    for (let i = 0; i < nx; i++) {
      quadrados[j * nx + i] = Math.min(99, Math.sqrt(d[i]) * passo);
    }
  }
  return quadrados;
}

// Grade de 25 cm. `corpo`: células que a malha ocupa à altura do corpo (árvores incluídas). `alto`: maior altura em cada
// célula do que a câmera não atravessa, sem a vegetação (`altoLargo`: alargada em 50 cm). Abaixo dela é maciço.
function construirSolidos(dados, vegetacao) {
  const { x0, z0, passo, nx, nz } = GRADE_DE_SOLIDOS;
  const corpo = new Uint8Array(nx * nz);
  const alto = new Float32Array(nx * nz).fill(-Infinity);
  const meiaDiagonal = passo * 0.72;
  for (let i = 0; i < dados.length; i += 21) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = [dados[i], dados[i + 1], dados[i + 2], dados[i + 7], dados[i + 8], dados[i + 9], dados[i + 14], dados[i + 15], dados[i + 16]];
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / passo));
    const i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - x0) / passo));
    const j0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - z0) / passo));
    const j1 = Math.min(nz - 1, Math.floor((Math.max(az, bz, cz) - z0) / passo));
    if (i0 > i1 || j0 > j1) {
      continue;
    }
    const menor = Math.min(ay, by, cy);
    const maior = Math.max(ay, by, cy);
    const chao = altura((ax + bx + cx) / 3, (az + bz + cz) / 3);
    const noCorpo = menor < chao + CORPO.altura && maior > chao + 0.1;
    for (let j = j0; j <= j1; j++) {
      for (let k = i0; k <= i1; k++) {
        if (distanciaAoTriangulo(x0 + (k + 0.5) * passo, z0 + (j + 0.5) * passo, ax, az, bx, bz, cx, cz) > meiaDiagonal) {
          continue;
        }
        if (i < vegetacao * 7) {
          alto[j * nx + k] = Math.max(alto[j * nx + k], maior);
        }
        corpo[j * nx + k] |= noCorpo;
      }
    }
  }
  const alargar = (grade, escolher, vazio) => {
    const saida = new Float32Array(grade);
    for (const [passoI, passoJ] of [[1, 0], [0, 1]]) {
      const entrada = Float32Array.from(saida);
      for (let j = 0; j < nz; j++) {
        for (let k = 0; k < nx; k++) {
          let valor = vazio;
          for (let d = -2; d <= 2; d++) {
            const ii = k + d * passoI;
            const jj = j + d * passoJ;
            if (ii >= 0 && ii < nx && jj >= 0 && jj < nz) {
              valor = escolher(valor, entrada[jj * nx + ii]);
            }
          }
          saida[j * nx + k] = valor;
        }
      }
    }
    return saida;
  };
  return {
    distancia: distanciaAoOcupado(corpo, nx, nz, passo),
    alto,
    altoLargo: alargar(alto, Math.max, -Infinity),
  };
}

// Distância do ponto ao sólido que o corpo atravessaria, em metros (99 fora da grade).
function distanciaAoSolido(x, z) {
  const { x0, z0, passo, nx, nz } = GRADE_DE_SOLIDOS;
  const fi = (x - x0) / passo - 0.5;
  const fj = (z - z0) / passo - 0.5;
  if (fi < 0 || fj < 0 || fi >= nx - 1 || fj >= nz - 1) {
    return 99;
  }
  const i = Math.floor(fi);
  const j = Math.floor(fj);
  const u = fi - i;
  const v = fj - j;
  const d = SOLIDOS.distancia;
  return misturar(misturar(d[j * nx + i], d[j * nx + i + 1], u), misturar(d[(j + 1) * nx + i], d[(j + 1) * nx + i + 1], u), v);
}

// O ponto está dentro de rocha, penhasco, barco ou colina (largo: ou a 50 cm deles em planta e 30 cm em altura).
function solidoNaCamera(x, y, z, largo) {
  const { x0, z0, passo, nx, nz } = GRADE_DE_SOLIDOS;
  const i = Math.floor((x - x0) / passo);
  const j = Math.floor((z - z0) / passo);
  if (i < 0 || j < 0 || i >= nx || j >= nz) {
    return false;
  }
  const folga = largo ? 0.3 : 0.1;
  return y < (largo ? SOLIDOS.altoLargo : SOLIDOS.alto)[j * nx + i] + folga;
}
