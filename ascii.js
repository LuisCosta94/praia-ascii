// Transforma qualquer textura de cena em caracteres ASCII coloridos.
// Contrato da textura: RGBA8 de qualquer tamanho, linha 0 no topo, RGB = cor, A = material / 15.
// Entre 0 (água) e 1 (espuma), a fração diz quanto da água é espuma.
// A cor vem da textura `cena`; a letra e o material vêm de `forma`, a mesma cena com o tempo em degraus por célula.
// O sorteio que dá textura às áreas lisas é por célula da tela, não por ponto da cena: as letras ficam paradas.

const PRIMEIRO_GLIFO = 32;
const TOTAL_GLIFOS = 95;
const GLIFOS_POR_LISTA = 20;
const COLUNAS_MINIMAS = 240;
const ALTURA_MAXIMA_CELULA = 8;
const ALTURA_MINIMA_CELULA = 4;
const ZOOM_MAXIMO = 8;
// Alturas de célula que a pessoa pode escolher, em pixels CSS.
const ALTURAS_DE_LETRA = [4, 5, 6, 8, 10, 12, 16, 20, 24];
const LINHAS_MINIMAS = 30;                 // ao escolher o tamanho das letras
const AVISO_MS = 1000;

// A posição na lista é o número do material. Do 5 em diante, o material é parado.
// densidade: tinta mínima e máxima, em que 1 é o glifo mais cheio.
// luz: luminosidade da cena que corresponde a cada extremo da densidade.
// forma: peso do contorno na escolha do glifo.
// sorteio: variação fixa por célula, que dá textura às áreas lisas sem criar chuvisco.
const MATERIAIS = [
  { nome: 'água', glifos: 'vzuea', densidade: [0.52, 0.62], luz: [0.57, 0.74], forma: 0.8, sorteio: 0.02 },
  { nome: 'espuma', glifos: 'mgONQB0&8%', densidade: [0.80, 0.94], luz: [0.75, 1.00], forma: 0.8, sorteio: 0.12 },
  { nome: 'céu', glifos: 'XKHEZ', densidade: [0.68, 0.74], luz: [0.45, 0.85], forma: 0.7, sorteio: 0.12 },
  { nome: 'nuvem', glifos: 'oaeun36O809&%GS', densidade: [0.58, 0.82], luz: [0.62, 0.98], forma: 1.0, sorteio: 0.12 },
  { nome: 'areia molhável', glifos: 'apqgdbhk', densidade: [0.62, 0.70], luz: [0.50, 0.92], forma: 0.9, sorteio: 0.24 },
  { nome: 'areia seca', glifos: 'apqgdbhk', densidade: [0.62, 0.70], luz: [0.50, 0.92], forma: 0.9, sorteio: 0.24 },
  { nome: 'sombra', glifos: 'sctfjyv', densidade: [0.48, 0.56], luz: [0.35, 0.60], forma: 0.9, sorteio: 0.14 },
  { nome: 'rocha', glifos: '#%&BHKRX8/|LT7VAD', densidade: [0.45, 0.80], luz: [0.10, 0.75], forma: 1.3, sorteio: 0.14 },
  { nome: 'planta', glifos: '&%8S6G93${}mwYy5gq', densidade: [0.45, 0.78], luz: [0.20, 0.80], forma: 1.3, sorteio: 0.16 },
  { nome: 'objeto', glifos: 'HMNI/\\TLAE', densidade: [0.45, 1.00], luz: [0.25, 0.85], forma: 1.6, sorteio: 0.00 },
  { nome: 'personagem', glifos: 'HMNWB8#&@', densidade: [0.78, 1.00], luz: [0.25, 0.90], forma: 1.6, sorteio: 0.00 },
];

// Um triângulo que cobre a tela inteira.
const SHADER_VERTICES = `#version 300 es
void main() {
  vec2 canto = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  gl_Position = vec4(canto * 4. - 1., 0, 1);
}`;

// Um pixel por célula: RGB = cor do caractere, A = índice do glifo / 255.
const SHADER_GRADE = `#version 300 es
precision highp float;
precision highp int;

const int COLUNAS = 4;
const int LINHAS = 6;
const int AMOSTRAS = COLUNAS * LINHAS;
const int ZONAS = 6;
const int GLIFOS = ${TOTAL_GLIFOS};
const int MATERIAIS = ${MATERIAIS.length};
const int GLIFOS_POR_LISTA = ${GLIFOS_POR_LISTA};
const int PRIMEIRO_PARADO = 5;
const int ESPUMA = 1;
const int OBJETO = 9;

uniform sampler2D cena;
uniform sampler2D forma;
uniform vec2 tamanhoCena;
uniform ivec2 tamanhoGrade;
// Tinta das 6 zonas de cada glifo, em dois vec3 para ocupar menos uniforms.
uniform vec3 zonasGlifoA[GLIFOS];
uniform vec3 zonasGlifoB[GLIFOS];
uniform int materiaisDoGlifo[GLIFOS];
// Glifos de cada material, em ordem crescente: a busca percorre só os do material (água inclui os de espuma).
uniform int glifosDoMaterial[MATERIAIS * GLIFOS_POR_LISTA];
uniform int tamanhoDaLista[MATERIAIS];
uniform vec3 densidadeEForma[MATERIAIS];
uniform vec3 luzESorteio[MATERIAIS];
uniform float saturacao;
out vec4 saida;

float luminosidade(vec3 cor) {
  return dot(cor, vec3(.299, .587, .114));
}

float acaso(vec2 p) {
  p = fract(p * vec2(.1031, .1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x * 7.13);
}

float somar(vec3 a, vec3 b) {
  return dot(a, vec3(1)) + dot(b, vec3(1));
}

float densidadePelaLuz(int material, float luzMedia) {
  vec2 luz = luzESorteio[material].xy;
  vec2 faixa = densidadeEForma[material].xy;
  return mix(faixa.x, faixa.y, clamp((luzMedia - luz.x) / (luz.y - luz.x), 0., 1.));
}

void main() {
  ivec2 celula = ivec2(gl_FragCoord.xy);

  vec3 cores[AMOSTRAS];
  vec3 coresForma[AMOSTRAS];
  int materiais[AMOSTRAS];
  int contagem[MATERIAIS];
  for (int m = 0; m < MATERIAIS; m++) {
    contagem[m] = 0;
  }
  int paradas = 0;
  float somaEspuma = 0.;
  for (int j = 0; j < LINHAS; j++) {
    for (int i = 0; i < COLUNAS; i++) {
      vec2 dentro = (vec2(i, j) + .5) / vec2(COLUNAS, LINHAS);
      vec2 ponto = (vec2(celula) + dentro) / vec2(tamanhoGrade) * tamanhoCena;
      vec4 amostra = texelFetch(forma, ivec2(ponto), 0);
      int material = int(amostra.a * 15. + .5);
      vec4 corAmostra = texelFetch(cena, ivec2(ponto), 0);
      cores[j * COLUNAS + i] = corAmostra.rgb;
      coresForma[j * COLUNAS + i] = amostra.rgb;
      materiais[j * COLUNAS + i] = material;
      if (material <= ESPUMA) {
        // Água e espuma votam juntas, para a célula não alternar entre as duas.
        material = 0;
        somaEspuma += amostra.a * 15.;
      }
      contagem[material]++;
      if (material >= PRIMEIRO_PARADO) {
        paradas++;
      }
    }
  }

  // A célula é parada ou móvel por inteiro, para o que passa ao lado não fazer tremer o que é fixo.
  // Objeto fino (beiral, mastro) vence com 25%, senão some.
  bool celulaParada = paradas * 2 >= AMOSTRAS || (contagem[OBJETO] + contagem[OBJETO + 1]) * 4 >= AMOSTRAS;
  int primeiro = celulaParada ? PRIMEIRO_PARADO : 0;
  int limite = celulaParada ? MATERIAIS : PRIMEIRO_PARADO;
  int material = 0;
  int maisVotos = -1;
  for (int m = primeiro; m < limite; m++) {
    int votos = contagem[m] * (m >= OBJETO ? 3 : 1);
    if (votos > maisVotos) {
      maisVotos = votos;
      material = m;
    }
  }

  vec3 somaCor = vec3(0);
  float somaLuz = 0.;
  float usadas = 0.;
  float luzZona[ZONAS] = float[ZONAS](0., 0., 0., 0., 0., 0.);
  float usadasZona[ZONAS] = float[ZONAS](0., 0., 0., 0., 0., 0.);
  for (int k = 0; k < AMOSTRAS; k++) {
    bool amostraParada = materiais[k] >= PRIMEIRO_PARADO;
    if (amostraParada != celulaParada) {
      continue;
    }
    int zona = (k % COLUNAS) / 2 + (k / COLUNAS) / 2 * 2;
    somaCor += cores[k];
    usadas += 1.;
    float luzAmostra = luminosidade(coresForma[k]);
    somaLuz += luzAmostra;
    luzZona[zona] += luzAmostra;
    usadasZona[zona] += 1.;
  }
  vec3 corMedia = somaCor / usadas;
  float luzMedia = somaLuz / usadas;

  vec3 faixa = densidadeEForma[material];
  vec3 luz = luzESorteio[material];
  float densidade = densidadePelaLuz(material, luzMedia);
  float parteEspuma = 0.;
  if (material == 0) {
    parteEspuma = somaEspuma / float(contagem[0]);
    densidade = mix(densidade, densidadePelaLuz(ESPUMA, luzMedia), parteEspuma);
  }
  vec3 alvoA;
  vec3 alvoB;
  for (int zona = 0; zona < ZONAS; zona++) {
    float desvio = usadasZona[zona] > 0. ? luzZona[zona] / usadasZona[zona] - luzMedia : 0.;
    float tinta = densidade + faixa.z * desvio;
    if (material >= OBJETO) {
      // Zona sem amostra está fora da silhueta: o glifo deve deixá-la vazia.
      tinta *= usadasZona[zona] / float(AMOSTRAS / ZONAS);
    }
    if (zona < 3) {
      alvoA[zona] = tinta;
    } else {
      alvoB[zona - 3] = tinta;
    }
  }
  float mediaAlvo = somar(alvoA, alvoB) / 6.;
  alvoA -= mediaAlvo;
  alvoB -= mediaAlvo;

  // A forma só pesa onde há contorno; em área lisa, o sorteio escolhe.
  float contraste = min(1., (dot(alvoA, alvoA) + dot(alvoB, alvoB)) * 12.);
  int melhorGlifo = 0;
  float menorErro = 1e9;
  for (int k = 0; k < tamanhoDaLista[material]; k++) {
    int g = glifosDoMaterial[material * GLIFOS_POR_LISTA + k];
    float mediaGlifo = somar(zonasGlifoA[g], zonasGlifoB[g]) / 6.;
    float erroDensidade = mediaGlifo - mediaAlvo;
    vec3 erroA = zonasGlifoA[g] - mediaGlifo - alvoA;
    vec3 erroB = zonasGlifoB[g] - mediaGlifo - alvoB;
    float erro = 12. * erroDensidade * erroDensidade;
    erro += contraste * (dot(erroA, erroA) + dot(erroB, erroB));
    erro += luz.z * acaso(vec2(celula) + vec2(g * 7, g * 13));
    if (material == 0) {
      // Cada glifo perde força aos poucos conforme a célula se afasta da lista dele.
      bool glifoDeEspuma = (materiaisDoGlifo[g] >> ESPUMA & 1) == 1;
      erro += .4 * (glifoDeEspuma ? 1. - parteEspuma : parteEspuma);
    }
    if (erro < menorErro) {
      menorErro = erro;
      melhorGlifo = g;
    }
  }

  vec3 corViva = clamp(mix(vec3(luminosidade(corMedia)), corMedia, saturacao), 0., 1.);
  saida = vec4(corViva, float(melhorGlifo) / 255.);
}`;

const SHADER_TELA = `#version 300 es
precision highp float;
precision highp int;

uniform sampler2D grade;
uniform sampler2D atlas;
uniform ivec2 tamanhoGrade;
uniform ivec2 tamanhoCelula;
uniform ivec2 celulaNoAtlas;
uniform ivec2 caixaNaTela;
uniform vec2 origem;
uniform float alturaTela;
uniform float brilhoFundo;
uniform float brilhoFundoEscuro;
uniform bool divisaoExata;
uniform float tintaDoGlifo[${TOTAL_GLIFOS}];
out vec4 saida;

void main() {
  vec2 pontoTela = vec2(gl_FragCoord.x, alturaTela - gl_FragCoord.y);
  ivec2 ponto = ivec2(floor(pontoTela - origem));
  // A divisão em ponto flutuante pode dar 1,9999999 em 12 / 6 e jogar a primeira fileira da célula na célula de cima.
  ivec2 celula = divisaoExata ? ponto / tamanhoCelula : ivec2(floor(vec2(ponto) / vec2(tamanhoCelula)));
  if (any(lessThan(ponto, ivec2(0))) || any(greaterThanEqual(celula, tamanhoGrade))) {
    saida = vec4(.024, .039, .063, 1);
    return;
  }

  vec4 conteudo = texelFetch(grade, celula, 0);
  int glifo = int(conteudo.a * 255. + .5);
  ivec2 dentro = ponto - celula * tamanhoCelula;
  float tinta = texelFetch(atlas, ivec2(glifo * celulaNoAtlas.x, 0) + dentro * celulaNoAtlas / tamanhoCelula, 0).r;

  // Compensa a tinta que falta na célula. O limite divide os três canais, para não mudar o matiz.
  // Célula escura leva fundo mais fundo, senão a letra some nela. Com os dois brilhos iguais, a conta não muda.
  float maisForte = max(conteudo.r, max(conteudo.g, conteudo.b));
  float fundo = brilhoFundo - (brilhoFundo - brilhoFundoEscuro) * (1. - smoothstep(.3, .75, maisForte));
  float cobertura = fundo + (1. - fundo) * tintaDoGlifo[glifo];
  vec3 cor = conteudo.rgb / cobertura;
  cor /= max(1., max(cor.r, max(cor.g, cor.b)));
  // A folga entre letras leva a média da caixa: separa as vizinhas sem abrir fileira escura.
  if (caixaNaTela != tamanhoCelula && any(greaterThanEqual(dentro, caixaNaTela))) {
    saida = vec4(cor * cobertura, 1);
    return;
  }
  saida = vec4(cor * mix(fundo, 1., tinta), 1);
}`;

function criarPrograma(gl, shaderFragmentos) {
  const programa = gl.createProgram();
  const fontes = [
    [gl.VERTEX_SHADER, SHADER_VERTICES],
    [gl.FRAGMENT_SHADER, shaderFragmentos],
  ];
  for (const [tipo, fonte] of fontes) {
    const shader = gl.createShader(tipo);
    gl.shaderSource(shader, fonte);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(shader));
    }
    gl.attachShader(programa, shader);
  }
  gl.linkProgram(programa);
  if (!gl.getProgramParameter(programa, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(programa));
  }

  const locais = {};
  return {
    usar() {
      gl.useProgram(programa);
    },
    local(nome) {
      locais[nome] ??= gl.getUniformLocation(programa, nome);
      return locais[nome];
    },
    ligarTextura(nome, textura, unidade) {
      gl.activeTexture(gl.TEXTURE0 + unidade);
      gl.bindTexture(gl.TEXTURE_2D, textura);
      gl.uniform1i(this.local(nome), unidade);
    },
  };
}

function criarTextura(gl, filtro, repeticaoHorizontal = gl.CLAMP_TO_EDGE) {
  const textura = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, textura);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filtro);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filtro);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeticaoHorizontal);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return textura;
}

// Textura em que se pode desenhar.
function criarAlvo(gl, largura, altura) {
  const textura = criarTextura(gl, gl.NEAREST);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, largura, altura, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  const framebuffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, textura, 0);
  return { textura, framebuffer, largura, altura };
}

// A parte da célula que a letra ocupa. `respiro` é a fração da largura e da altura que sobra à direita e embaixo
// (pelo menos 1 px onde não for zero), para letras vizinhas não encostarem.
function caixaDaLetra(larguraCelula, alturaCelula, respiro) {
  return [larguraCelula, alturaCelula].map((lado, i) => lado - (respiro[i] && Math.max(1, Math.round(lado * respiro[i]))));
}

// Desenha os 95 caracteres lado a lado e devolve a tinta de cada pixel, de 0 a 255.
// Com `esticar`, as maiúsculas vão do topo à base da célula, para as fileiras de letras não deixarem faixas escuras.
function rasterizarGlifos(larguraCelula, alturaCelula, esticar = false, respiro = [0, 0]) {
  const [largura, alto] = caixaDaLetra(larguraCelula, alturaCelula, respiro);
  const canvas = document.createElement('canvas');
  canvas.width = larguraCelula * TOTAL_GLIFOS;
  canvas.height = alturaCelula;
  const contexto = canvas.getContext('2d', { willReadFrequently: true });
  contexto.fillStyle = 'black';
  contexto.fillRect(0, 0, canvas.width, canvas.height);
  contexto.fillStyle = 'white';
  contexto.strokeStyle = 'white';
  contexto.textAlign = 'center';
  // Letra grande, engrossada e estreitada até a largura da célula: é a tinta que dá brilho à imagem.
  const familia = 'Consolas, Menlo, "DejaVu Sans Mono", monospace';
  contexto.font = `bold 100px ${familia}`;
  const alturaDaMaiuscula = contexto.measureText('H').actualBoundingBoxAscent;
  const tamanho = esticar ? alto * 100 / alturaDaMaiuscula : alturaCelula * 1.3;
  contexto.font = `bold ${tamanho}px ${familia}`;
  contexto.lineWidth = alturaCelula * 0.04;
  contexto.lineJoin = 'round';
  const estreitar = Math.min(1, largura / contexto.measureText('M').width);
  const linhaDeBase = alto * (esticar ? 0.97 : 0.84);
  for (let glifo = 0; glifo < TOTAL_GLIFOS; glifo++) {
    const caractere = String.fromCharCode(PRIMEIRO_GLIFO + glifo);
    contexto.save();
    contexto.beginPath();
    contexto.rect(glifo * larguraCelula, 0, largura, alto);
    contexto.clip();
    contexto.translate(glifo * larguraCelula + largura / 2, linhaDeBase);
    contexto.scale(estreitar, 1);
    contexto.fillText(caractere, 0, 0);
    contexto.strokeText(caractere, 0, 0);
    contexto.restore();
  }
  const rgba = contexto.getImageData(0, 0, canvas.width, canvas.height).data;
  return new Uint8Array(canvas.width * canvas.height).map((_, i) => rgba[i * 4]);
}

// Fração de tinta de cada glifo: na célula inteira e em 2 x 3 zonas (zonas relativas ao glifo mais cheio).
function medirTinta(pixels, larguraCelula, alturaCelula) {
  const larguraAtlas = larguraCelula * TOTAL_GLIFOS;
  const areaCelula = larguraCelula * alturaCelula;
  const total = new Float32Array(TOTAL_GLIFOS);
  const zonas = new Float32Array(TOTAL_GLIFOS * 6);
  for (let y = 0; y < alturaCelula; y++) {
    for (let x = 0; x < larguraAtlas; x++) {
      const glifo = Math.floor(x / larguraCelula);
      const coluna = Math.floor((x % larguraCelula) * 2 / larguraCelula);
      const linha = Math.floor(y * 3 / alturaCelula);
      const tinta = pixels[y * larguraAtlas + x] / 255;
      total[glifo] += tinta / areaCelula;
      zonas[glifo * 6 + linha * 2 + coluna] += tinta / (areaCelula / 6);
    }
  }
  const maisCheio = Math.max(...total);
  return { total, zonas: zonas.map(zona => zona / maisCheio) };
}

class Ascii {
  // opcoes: `materiais` (outra tabela, do mesmo tamanho), `brilhoFundo`, `saturacao`, `esticar` (letras que ocupam a altura
  // inteira da célula), `respiro` (ver rasterizarGlifos) e `divisaoExata` (corrige a fileira escura das células cuja altura não é potência de 2).
  constructor(gl, proporcao, opcoes = {}) {
    this.gl = gl;
    this.proporcao = proporcao;
    this.materiais = opcoes.materiais ?? MATERIAIS;
    this.esticar = opcoes.esticar ?? false;
    this.respiro = opcoes.respiro ?? [0, 0];
    this.brilhoFundo = opcoes.brilhoFundo ?? 0.39;
    this.brilhoFundoEscuro = opcoes.brilhoFundoEscuro;
    this.saturacao = opcoes.saturacao ?? 1.15;
    this.divisaoExata = opcoes.divisaoExata ?? false;
    this.zoom = 1;
    this.alturaCelulaFixa = 0;
    this.alturaEscolhida = 0;   // pela pessoa, em pixels CSS; vale mais que a fixa e que o mínimo de colunas
    this.cobrirTela = false;
    this.x = 0;
    this.y = 0;
    this.programaGrade = criarPrograma(gl, SHADER_GRADE);
    this.programaTela = criarPrograma(gl, SHADER_TELA);
    this.atlas = criarTextura(gl, gl.NEAREST);
    this.enviarMateriais();
  }

  enviarMateriais() {
    const gl = this.gl;
    const programa = this.programaGrade;

    // As formas são medidas em um tamanho fixo, para a escolha do glifo não depender da janela.
    const { zonas } = medirTinta(rasterizarGlifos(20, 32, this.esticar, this.respiro), 20, 32);
    const zonasA = zonas.filter((_, i) => i % 6 < 3);
    const zonasB = zonas.filter((_, i) => i % 6 >= 3);

    const materiaisDoGlifo = new Int32Array(TOTAL_GLIFOS);
    this.materiais.forEach((material, numero) => {
      for (const caractere of material.glifos) {
        materiaisDoGlifo[caractere.charCodeAt(0) - PRIMEIRO_GLIFO] |= 1 << numero;
      }
    });
    // Água e espuma dividem a lista do material 0.
    const glifosDoMaterial = new Int32Array(MATERIAIS.length * GLIFOS_POR_LISTA);
    const tamanhoDaLista = new Int32Array(MATERIAIS.length);
    this.materiais.forEach((_, numero) => {
      const mascara = numero === 0 ? 0b11 : 1 << numero;
      for (let g = 0; g < TOTAL_GLIFOS; g++) {
        if (materiaisDoGlifo[g] & mascara) {
          glifosDoMaterial[numero * GLIFOS_POR_LISTA + tamanhoDaLista[numero]++] = g;
        }
      }
    });

    programa.usar();
    gl.uniform3fv(programa.local('zonasGlifoA'), zonasA);
    gl.uniform3fv(programa.local('zonasGlifoB'), zonasB);
    gl.uniform1iv(programa.local('materiaisDoGlifo'), materiaisDoGlifo);
    gl.uniform1iv(programa.local('glifosDoMaterial'), glifosDoMaterial);
    gl.uniform1iv(programa.local('tamanhoDaLista'), tamanhoDaLista);
    gl.uniform3fv(programa.local('densidadeEForma'), this.materiais.flatMap(m => [...m.densidade, m.forma]));
    gl.uniform3fv(programa.local('luzESorteio'), this.materiais.flatMap(m => [...m.luz, m.sorteio]));
  }

  // Usa a maior célula que ainda dê o mínimo de colunas. Larguras e alturas em pixels da tela.
  ajustar(larguraTela, alturaTela, pixelsPorPonto) {
    const gl = this.gl;
    if (this.cobrirTela) {
      this.proporcao = larguraTela / alturaTela;
    }
    const alturaLivre = Math.min(alturaTela, larguraTela / this.proporcao);
    this.alturaLivre = alturaLivre;
    // A escolha da pessoa continua guardada, mas numa tela baixa (celular deitado) vale a maior que ainda cabe.
    let escolhida = Math.round(this.alturaEscolhida * pixelsPorPonto);
    while (escolhida > ALTURA_MINIMA_CELULA && !this.cabe(escolhida)) {
      escolhida--;
    }
    const fixa = escolhida || this.alturaCelulaFixa;
    let alturaCelula = fixa || Math.max(ALTURA_MINIMA_CELULA, Math.round(ALTURA_MAXIMA_CELULA * pixelsPorPonto));
    let grade = this.calcularGrade(alturaLivre, alturaCelula);
    while (!fixa && grade.colunas < COLUNAS_MINIMAS && alturaCelula > ALTURA_MINIMA_CELULA) {
      alturaCelula--;
      grade = this.calcularGrade(alturaLivre, alturaCelula);
    }
    Object.assign(this, grade, { larguraTela, alturaTela, pixelsPorPonto });

    if (this.grade) {
      gl.deleteTexture(this.grade.textura);
      gl.deleteFramebuffer(this.grade.framebuffer);
    }
    this.grade = criarAlvo(gl, this.colunas, this.linhas);
    this.ampliar(this.zoom, larguraTela / 2, alturaTela / 2);
    this.aoAjustar?.();
  }

  // Com menos linhas que isso o desenho vira blocos.
  cabe(alturaCelula) {
    return this.calcularGrade(this.alturaLivre, alturaCelula).linhas >= LINHAS_MINIMAS;
  }

  calcularGrade(alturaLivre, alturaCelula) {
    const larguraCelula = Math.round(alturaCelula * 0.625);
    const linhas = Math.max(1, (this.cobrirTela ? Math.ceil : Math.floor)(alturaLivre / alturaCelula));
    const colunas = (this.cobrirTela ? Math.ceil : Math.round)(linhas * alturaCelula * this.proporcao / larguraCelula);
    return { larguraCelula, alturaCelula, colunas, linhas };
  }

  // Amplia em passos inteiros, mantendo fixo o ponto (x, y) da tela.
  ampliar(zoom, x, y) {
    const gl = this.gl;
    const novoZoom = Math.max(1, Math.min(ZOOM_MAXIMO, zoom));
    const razao = novoZoom / this.zoom;
    this.x = x - (x - this.x) * razao;
    this.y = y - (y - this.y) * razao;
    this.zoom = novoZoom;

    // Redesenhar as letras no tamanho final mantém as bordas nítidas.
    // Letra grande e muito ampliada não cabe em uma textura: o atlas fica menor e o shader o estica.
    const cabe = Math.floor(Math.min(32767, gl.getParameter(gl.MAX_TEXTURE_SIZE)) / (this.larguraCelula * TOTAL_GLIFOS));
    const escala = Math.min(novoZoom, cabe);
    const largura = this.larguraCelula * escala;
    const altura = this.alturaCelula * escala;
    this.celulaNoAtlas = [largura, altura];
    const pixels = rasterizarGlifos(largura, altura, this.esticar, this.respiro);
    // A tinta é medida só dentro da caixa da letra: a folga é pintada à parte, com a cor média.
    const [caixaLargura, caixaAltura] = caixaDaLetra(largura, altura, this.respiro);
    this.tintaDoGlifo = medirTinta(pixels, largura, altura).total.map(tinta => tinta * (largura * altura) / (caixaLargura * caixaAltura));
    this.caixaNaTela = caixaDaLetra(this.larguraCelula, this.alturaCelula, this.respiro).map(lado => lado * novoZoom);
    gl.bindTexture(gl.TEXTURE_2D, this.atlas);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, largura * TOTAL_GLIFOS, altura, 0, gl.RED, gl.UNSIGNED_BYTE, pixels);
    this.mover(0, 0);
  }

  mover(dx, dy) {
    const larguraCena = this.colunas * this.larguraCelula * this.zoom;
    const alturaCena = this.linhas * this.alturaCelula * this.zoom;
    this.x = this.limitar(this.x + dx, larguraCena, this.larguraTela);
    this.y = this.limitar(this.y + dy, alturaCena, this.alturaTela);
  }

  // Centraliza a cena que cabe na tela; a que não cabe nunca descobre a borda.
  limitar(posicao, tamanhoCena, tamanhoTela) {
    if (tamanhoCena <= tamanhoTela) {
      return Math.floor((tamanhoTela - tamanhoCena) / 2);
    }
    return Math.max(tamanhoTela - tamanhoCena, Math.min(0, posicao));
  }

  desenhar(cena, forma) {
    const gl = this.gl;

    const programaGrade = this.programaGrade;
    programaGrade.usar();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.grade.framebuffer);
    gl.viewport(0, 0, this.colunas, this.linhas);
    programaGrade.ligarTextura('cena', cena.textura, 0);
    programaGrade.ligarTextura('forma', forma.textura, 1);
    gl.uniform2f(programaGrade.local('tamanhoCena'), cena.largura, cena.altura);
    gl.uniform2i(programaGrade.local('tamanhoGrade'), this.colunas, this.linhas);
    gl.uniform1f(programaGrade.local('saturacao'), this.saturacao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    const programaTela = this.programaTela;
    programaTela.usar();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.larguraTela, this.alturaTela);
    programaTela.ligarTextura('grade', this.grade.textura, 0);
    programaTela.ligarTextura('atlas', this.atlas, 1);
    gl.uniform2i(programaTela.local('tamanhoGrade'), this.colunas, this.linhas);
    gl.uniform2i(programaTela.local('tamanhoCelula'), this.larguraCelula * this.zoom, this.alturaCelula * this.zoom);
    gl.uniform2iv(programaTela.local('celulaNoAtlas'), this.celulaNoAtlas);
    gl.uniform2iv(programaTela.local('caixaNaTela'), this.caixaNaTela);
    gl.uniform2f(programaTela.local('origem'), Math.round(this.x), Math.round(this.y));
    gl.uniform1f(programaTela.local('alturaTela'), this.alturaTela);
    gl.uniform1f(programaTela.local('brilhoFundo'), this.brilhoFundo);
    gl.uniform1f(programaTela.local('brilhoFundoEscuro'), this.brilhoFundoEscuro ?? this.brilhoFundo);
    gl.uniform1i(programaTela.local('divisaoExata'), this.divisaoExata || this.alturaEscolhida > 0);
    gl.uniform1fv(programaTela.local('tintaDoGlifo'), this.tintaDoGlifo);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

// Teclas [ e ] e botões A− e A+. `refazer` é da página: remonta a grade com `ascii.alturaEscolhida`.
function ligarTamanhoDasLetras(ascii, refazer) {
  const estilo = document.createElement('style');
  estilo.textContent = `
    #letras { position: fixed; top: env(safe-area-inset-top, 0px); right: env(safe-area-inset-right, 0px); z-index: 3;
      display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px; width: 92px; padding: 4px; }
    #letras button { width: 44px; height: 44px; padding: 0; border: 1px solid rgba(255, 255, 255, .35); border-radius: 8px;
      background: rgba(6, 10, 16, .45); color: rgba(255, 255, 255, .85); font: 600 15px sans-serif; cursor: pointer;
      touch-action: manipulation; user-select: none; -webkit-user-select: none; }
    #letras button:disabled { opacity: .35; cursor: default; }
    #letras output { padding: 4px 8px; border-radius: 8px; background: rgba(6, 10, 16, .65); color: white;
      font: 13px sans-serif; white-space: nowrap; }
    #letras output:empty { display: none; }`;
  const grupo = document.createElement('div');
  grupo.id = 'letras';
  const atual = () => Math.round(ascii.alturaCelula / ascii.pixelsPorPonto);
  const vizinha = passo => (passo > 0
    ? ALTURAS_DE_LETRA.find(altura => altura > atual() && ascii.cabe(Math.round(altura * ascii.pixelsPorPonto)))
    : ALTURAS_DE_LETRA.findLast(altura => altura < atual()));

  let relogio;
  const mudar = passo => {
    const altura = vizinha(passo);
    if (!altura) {
      return;
    }
    ascii.alturaEscolhida = altura;
    refazer();
    aviso.textContent = `${altura} px, ${ascii.colunas} x ${ascii.linhas}`;
    clearTimeout(relogio);
    relogio = setTimeout(() => (aviso.textContent = ''), AVISO_MS);
  };

  const botoes = [[-1, 'A−', 'Diminuir as letras', '['], [1, 'A+', 'Aumentar as letras', ']']].map(([passo, texto, nome, tecla]) => {
    const botao = document.createElement('button');
    botao.type = 'button';
    botao.textContent = texto;
    botao.title = `${nome} (tecla ${tecla})`;
    botao.setAttribute('aria-label', nome);
    // Sem foco pelo ponteiro: as teclas de andar continuam com a página.
    botao.addEventListener('pointerdown', evento => evento.preventDefault());
    // O `click` só nasce do primeiro dedo: com outro andando, quem vale é o `pointerup`.
    let dedo = null;
    botao.addEventListener('pointerdown', evento => (dedo = evento.button === 0 ? evento.pointerId : null));
    botao.addEventListener('pointerup', evento => {
      if (evento.pointerId === dedo && document.elementFromPoint(evento.clientX, evento.clientY) === botao) {
        mudar(passo);
      }
      dedo = null;
    });
    botao.addEventListener('click', evento => evento.detail === 0 && mudar(passo));   // teclado (Enter e espaço)
    return { botao, passo };
  });
  const aviso = document.createElement('output');
  grupo.append(...botoes.map(({ botao }) => botao), aviso);
  document.body.append(estilo, grupo);

  addEventListener('keydown', evento => {
    const passo = { '[': -1, ']': 1 }[evento.key];
    // Há teclados em que o colchete sai com AltGr, que o Windows anuncia como Ctrl.
    if (!passo || evento.metaKey || (evento.ctrlKey && !evento.getModifierState('AltGraph'))) {
      return;
    }
    evento.preventDefault();
    mudar(passo);
  });

  ascii.aoAjustar = () => botoes.forEach(({ botao, passo }) => (botao.disabled = !vizinha(passo)));
  ascii.aoAjustar();
}
