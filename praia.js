// A cena da praia: junta as camadas de cena.js em uma textura e a entrega ao passo ASCII.

const LARGURA_CENA = 860;
const ALTURA_CENA = 668;
const ROLAGEM_POR_PASSO = 60;
const PIXELS_POR_LINHA = 20;
const CAMADAS = ['fundo', 'mar', 'nuvens', 'mascaras'];

// Coordenadas em pixels da referência, com y para baixo. Tudo é função direta de t, sem estado acumulado.
const SHADER_CENA = `#version 300 es
precision highp float;
precision highp int;

const vec2 TAMANHO = vec2(${LARGURA_CENA}, ${ALTURA_CENA});
const float PI = 3.14159265;

const float AGUA = 0.;
const float ESPUMA = 1.;
const float CEU = 2.;
const float NUVEM = 3.;
const float AREIA_MOLHAVEL = 4.;
const float PRIMEIRO_PARADO = 5.;

const vec2 LADRILHO_NUVENS = vec2(1100, 272);
const float VELOCIDADE_NUVENS = .8;
const float CICLO_ESPUMA = 6.5;
const float CICLO_CRISTAS = 9.;
const float SECAGEM = 3.;
const float HORIZONTE = 262.;
const float ESPESSURA_FIO = 5.;
const float DEGRAU = .5;
const vec3 BRANCO_ESPUMA = vec3(.95, .99, .985);

uniform sampler2D fundo;
uniform sampler2D mar;
uniform sampler2D nuvens;
uniform sampler2D mascaras;   // R = material * 28, G = lado do mar, B = cristas
uniform float agora;
uniform vec2 gradeDosDegraus;   // colunas e linhas; zero = tempo contínuo
out vec4 saida;

float t;

vec4 comMaterial(vec3 cor, float material) {
  return vec4(cor, material / 15.);
}

vec4 ler(sampler2D camada, vec2 ponto) {
  return textureLod(camada, ponto / TAMANHO, 0.);
}

float acaso(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float ruido(vec2 p) {
  vec2 canto = floor(p);
  vec2 f = p - canto;
  f = f * f * (3. - 2. * f);
  float cima = mix(acaso(canto), acaso(canto + vec2(1, 0)), f.x);
  float baixo = mix(acaso(canto + vec2(0, 1)), acaso(canto + vec2(1, 1)), f.x);
  return mix(cima, baixo, f.y);
}

float linhaDaPraia(float x) {
  float u = x / TAMANHO.x;
  return ${CENA.praia};
}

// Deslocamento da borda da espuma, em pixels: avança em 35% do ciclo, para em 10% e recua em 55%.
float deslocamentoEspuma(float x, float instante) {
  // A fase varia ao longo da praia, para a borda não andar como uma régua.
  float fase = fract(instante / CICLO_ESPUMA + .16 + .10 * sin(x / 140.) + .04 * sin(x / 47.));
  float avanco = fase < .35 ? smoothstep(0., .35, fase) : 1. - smoothstep(.45, 1., fase);
  float alcance = mix(11., 7.5, x / TAMANHO.x) * (.93 + .07 * sin(x / 61.));
  return (avanco * 1.5 - .5) * alcance;
}

vec4 pintarCeu(vec2 p, vec3 corFundo) {
  vec2 pontoNuvem = vec2(p.x - t * VELOCIDADE_NUVENS, p.y) / LADRILHO_NUVENS;
  vec4 nuvem = textureLod(nuvens, pontoNuvem, 0.);
  return comMaterial(mix(corFundo, nuvem.rgb, nuvem.a), nuvem.a > .35 ? NUVEM : CEU);
}

// Duas cópias defasadas em meio ciclo. Cada uma nasce, anda para a areia e some, e o desencontro esconde o recomeço.
float intensidadeCristas(vec2 p) {
  float perspectiva = clamp((p.y - 265.) / 170., .15, 1.);
  float intensidade = 0.;
  for (int i = 0; i < 2; i++) {
    float copia = float(i);
    float fase = fract(t / CICLO_CRISTAS + .5 + copia * .5 + .35 * ruido(vec2(p.x / 160., 7.)));
    vec2 origem = p - vec2(0, 26. * perspectiva * (fase - .5)) + vec2(copia * 173., 0);
    if (origem.x > TAMANHO.x) {
      origem.x = 2. * TAMANHO.x - origem.x;
    }
    if (i == 1) {
      origem.y += linhaDaPraia(origem.x) - linhaDaPraia(p.x);
    }
    float visibilidade = smoothstep(0., .5, sin(PI * fase));
    intensidade = max(intensidade, ler(mascaras, origem).b * visibilidade);
  }
  return intensidade;
}

vec3 pintarAgua(vec2 p, vec2 pontoMar, float distanciaPraia) {
  // O logaritmo junta as ondas perto do horizonte.
  float profundidade = log(max(p.y - HORIZONTE, 4.));
  float marAberto = smoothstep(10., 60., distanciaPraia);
  float balanco = 1.5 * sin(profundidade * 17. - t * .9) * marAberto;
  float irregularidade = 2.5 * ruido(vec2(p.x / 70., profundidade * 3.));
  float ondulacao = sin(profundidade * 24. - t * 1.1 + irregularidade + p.x * .012);
  vec3 cor = ler(mar, pontoMar + vec2(balanco, 0)).rgb;
  cor *= 1. + .07 * ondulacao * marAberto;
  return mix(cor, BRANCO_ESPUMA, intensidadeCristas(p) * smoothstep(-5., 10., distanciaPraia));
}

// Procura, nos últimos 3 s, a última vez em que a espuma cobriu o ponto.
float umidadeAreia(vec2 p) {
  float umidade = 0.;
  for (int i = 0; i < 8; i++) {
    float atraso = float(i) * .4;
    float borda = deslocamentoEspuma(p.x, t - atraso) - .5;
    umidade = max(umidade, ler(mascaras, p - vec2(0, borda)).g * (1. - atraso / SECAGEM));
  }
  return umidade;
}

// Cada célula atualiza a letra a cada DEGRAU segundos, em instante próprio: a letra não vai e volta, e a tela não pulsa junta.
float tempoEmDegraus(vec2 p) {
  if (gradeDosDegraus.x == 0.) {
    return agora;
  }
  float atraso = acaso(floor(p / TAMANHO * gradeDosDegraus));
  return (floor(agora / DEGRAU + atraso) - atraso) * DEGRAU;
}

void main() {
  vec2 p = gl_FragCoord.xy;
  t = tempoEmDegraus(p);
  ivec2 pixel = ivec2(p);
  vec3 corFundo = texelFetch(fundo, pixel, 0).rgb;
  float material = floor(texelFetch(mascaras, pixel, 0).r * 255. / 28. + .5);

  if (material == CEU) {
    saida = pintarCeu(p, corFundo);
    return;
  }
  if (material >= PRIMEIRO_PARADO) {
    saida = comMaterial(corFundo, material);
    return;
  }

  float distanciaPraia = linhaDaPraia(p.x) - p.y;
  float pertoDaPraia = 1. - smoothstep(0., 95., distanciaPraia);
  vec2 pontoMar = p - vec2(0, deslocamentoEspuma(p.x, t) * pertoDaPraia);
  vec3 agua = pintarAgua(p, pontoMar, distanciaPraia);
  vec3 areia = corFundo * mix(vec3(1), vec3(.76, .74, .78), umidadeAreia(p));
  float ladoDoMar = ler(mascaras, pontoMar).g;
  // O mar termina em um fio branco, com a altura de uma célula.
  float fio = ladoDoMar - ler(mascaras, pontoMar + vec2(0, ESPESSURA_FIO)).g;
  agua = mix(agua, BRANCO_ESPUMA, fio);
  vec3 cor = mix(areia, agua, ladoDoMar);

  if (ladoDoMar <= .5) {
    saida = comMaterial(cor, AREIA_MOLHAVEL);
    return;
  }
  // Passagem gradual: um corte seco faria a célula alternar entre glifos de água e de espuma.
  saida = comMaterial(cor, mix(AGUA, ESPUMA, smoothstep(.60, .92, min(cor.r, min(cor.g, cor.b)))));
}`;

async function carregarCamada(gl, nome) {
  const imagem = new Image();
  imagem.src = CENA[nome];
  await imagem.decode();
  const textura = criarTextura(gl, gl.LINEAR, nome === 'nuvens' ? gl.REPEAT : gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, imagem);
  return textura;
}

function ajustarTela(tela, ascii) {
  tela.width = Math.round(innerWidth * devicePixelRatio);
  tela.height = Math.round(innerHeight * devicePixelRatio);
  tela.style.width = `${innerWidth}px`;
  tela.style.height = `${innerHeight}px`;
  ascii.ajustar(tela.width, tela.height, devicePixelRatio);
}

function ligarControles(tela, ascii) {
  const ampliar = (passos, x, y) => {
    ascii.ampliar(ascii.zoom + passos, x * devicePixelRatio, y * devicePixelRatio);
  };

  // Um clique da roda passa do limite sozinho; o touchpad manda pedaços pequenos, que se somam.
  let rolagem = 0;
  tela.addEventListener('wheel', evento => {
    evento.preventDefault();
    const emLinhas = evento.deltaMode !== WheelEvent.DOM_DELTA_PIXEL;
    const desvio = emLinhas ? evento.deltaY * PIXELS_POR_LINHA : evento.deltaY;
    rolagem = rolagem * desvio < 0 ? desvio : rolagem + desvio;
    if (Math.abs(rolagem) < ROLAGEM_POR_PASSO) {
      return;
    }
    ampliar(-Math.sign(rolagem), evento.clientX, evento.clientY);
    rolagem = 0;
  }, { passive: false });

  addEventListener('keydown', evento => {
    const passos = { '+': 1, '=': 1, '-': -1 }[evento.key];
    // Ctrl e + continuam sendo o zoom do próprio navegador.
    if (!passos || evento.ctrlKey || evento.metaKey) {
      return;
    }
    evento.preventDefault();
    ampliar(passos, innerWidth / 2, innerHeight / 2);
  });

  let anterior;
  tela.addEventListener('pointerdown', evento => {
    tela.setPointerCapture(evento.pointerId);
    anterior = evento;
  });
  tela.addEventListener('pointermove', evento => {
    if (!tela.hasPointerCapture(evento.pointerId)) {
      return;
    }
    const dx = evento.clientX - anterior.clientX;
    const dy = evento.clientY - anterior.clientY;
    ascii.mover(dx * devicePixelRatio, dy * devicePixelRatio);
    anterior = evento;
  });
}

async function iniciar() {
  const tela = document.getElementById('tela');
  const gl = tela.getContext('webgl2', { antialias: false, alpha: false });
  if (!gl) {
    throw new Error('este navegador não tem WebGL2.');
  }

  const texturas = await Promise.all(CAMADAS.map(nome => carregarCamada(gl, nome)));
  const programa = criarPrograma(gl, SHADER_CENA);
  const cena = criarAlvo(gl, LARGURA_CENA, ALTURA_CENA);
  const forma = criarAlvo(gl, LARGURA_CENA, ALTURA_CENA);
  const ascii = new Ascii(gl, LARGURA_CENA / ALTURA_CENA);

  function desenharQuadro(t) {
    programa.usar();
    gl.viewport(0, 0, cena.largura, cena.altura);
    CAMADAS.forEach((nome, unidade) => programa.ligarTextura(nome, texturas[unidade], unidade));
    gl.uniform1f(programa.local('agora'), t);
    gl.bindFramebuffer(gl.FRAMEBUFFER, cena.framebuffer);
    gl.uniform2f(programa.local('gradeDosDegraus'), 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, forma.framebuffer);
    gl.uniform2f(programa.local('gradeDosDegraus'), ascii.colunas, ascii.linhas);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    ascii.desenhar(cena, forma);
  }

  ajustarTela(tela, ascii);
  addEventListener('resize', () => ajustarTela(tela, ascii));
  ligarControles(tela, ascii);
  ligarTamanhoDasLetras(ascii, () => ascii.ajustar(tela.width, tela.height, devicePixelRatio));

  // Parâmetros de conferência: ?t= congela o tempo, ?z=&x=&y= amplia em um ponto, ?bg= muda o brilho do fundo.
  const parametros = new URLSearchParams(location.search);
  if (parametros.has('bg')) {
    ascii.brilhoFundo = Number(parametros.get('bg'));
  }
  if (parametros.has('z')) {
    ascii.ampliar(Number(parametros.get('z')), Number(parametros.get('x')), Number(parametros.get('y')));
  }

  const inicio = performance.now();
  function animar(agora) {
    const t = parametros.has('t') ? Number(parametros.get('t')) : (agora - inicio) / 1000;
    desenharQuadro(t);
    requestAnimationFrame(animar);
  }
  requestAnimationFrame(animar);

  return { gl, cena, ascii, desenharQuadro };
}

// O teste em ferramentas/testar.mjs espera por esta promessa.
const praiaPronta = iniciar();
praiaPronta.catch(erro => {
  const aviso = document.getElementById('erro');
  aviso.textContent = `Não foi possível desenhar a praia: ${erro.message}`;
  aviso.hidden = false;
  console.error(erro);
});
