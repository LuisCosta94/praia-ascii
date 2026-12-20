'use strict';
// Como o mundo é pintado: um passe de GPU escreve duas texturas, a cor (`cena`) e a luz com o material (`forma`),
// que ascii.js transforma em letras. Ordem: céu, chão, sólidos, água.

// Rotação do céu em torno do eixo vertical, em radianos por segundo (0,07 grau por s: cerca de 0,8% da largura da tela em 10 s).
const VENTO_DAS_NUVENS = 0.0011;

// Letras do mundo: só maiúsculas, algarismos e símbolos sem descendente, que ocupam a caixa inteira. Cada material tem
// formas próprias (diagonais no céu, algarismos redondos na areia, barras na água) para se distinguir pela textura, e as
// listas misturam letras pesadas em cima e embaixo, para não abrir fileiras. O sorteio alto varia a letra entre vizinhas.
// Mesma ordem e significado de MATERIAIS em ascii.js; densidade em fração do glifo '@'.
const MATERIAIS_MUNDO = [
  { nome: 'água', glifos: 'ZSNEVW2XKAU5', densidade: [0.66, 0.86], luz: [0.57, 0.74], forma: 0.8, sorteio: 0.5 },
  { nome: 'espuma', glifos: 'OQ08@GCDMW&', densidade: [0.80, 1.00], luz: [0.75, 1.00], forma: 0.8, sorteio: 0.4 },
  { nome: 'céu', glifos: 'VYXKA7LJ4UTC', densidade: [0.55, 0.82], luz: [0.45, 0.85], forma: 0.7, sorteio: 0.6 },
  { nome: 'nuvem', glifos: 'O0QC@G8DU69', densidade: [0.66, 0.96], luz: [0.62, 0.98], forma: 1.0, sorteio: 0.5 },
  { nome: 'areia molhável', glifos: '5S2374AXJ9GZ', densidade: [0.56, 0.80], luz: [0.50, 0.92], forma: 0.9, sorteio: 0.6 },
  { nome: 'areia seca', glifos: '5S2374AXJ9GZ', densidade: [0.56, 0.80], luz: [0.50, 0.92], forma: 0.9, sorteio: 0.6 },
  { nome: 'sombra', glifos: 'ZSVEUXCJA', densidade: [0.55, 0.82], luz: [0.35, 0.60], forma: 0.9, sorteio: 0.4 },
  { nome: 'rocha', glifos: '#%&BHKRPF4DEXA7L', densidade: [0.55, 0.95], luz: [0.10, 0.75], forma: 1.3, sorteio: 0.3 },
  { nome: 'planta', glifos: '&%8S6G9$WM@', densidade: [0.55, 0.95], luz: [0.20, 0.80], forma: 1.3, sorteio: 0.3 },
  { nome: 'objeto', glifos: 'HMNI/\\TLAE', densidade: [0.45, 1.00], luz: [0.25, 0.85], forma: 1.6, sorteio: 0.00 },
  { nome: 'personagem', glifos: 'HMNWB8#&@', densidade: [0.78, 1.00], luz: [0.25, 0.90], forma: 1.6, sorteio: 0.00 },
];

const GLSL_COMUM = `#version 300 es
precision highp float;
precision highp int;
uniform vec3 olho;
uniform vec3 sol;
uniform float tempo;
uniform vec2 celulaTexels;
layout(location = 0) out vec4 oCena;
layout(location = 1) out vec4 oForma;

const float PI = 3.14159265;

float h21(vec2 p) {
  p = fract(p * vec2(.1031, .1030));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x * 7.13);
}

float h31(vec3 p) {
  p = fract(p * vec3(.1031, .1030, .0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

float ruido(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  f = f * f * (3. - 2. * f);
  float cima = mix(h21(i), h21(i + vec2(1, 0)), f.x);
  float baixo = mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x);
  return mix(cima, baixo, f.y);
}

float fbm(vec2 p) {
  float soma = 0.;
  float amplitude = .5;
  for (int i = 0; i < 5; i++) {
    soma += amplitude * ruido(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    amplitude *= .5;
  }
  return soma;
}

float fbm3(vec2 p) {
  float soma = 0.;
  float amplitude = .5;
  for (int i = 0; i < 3; i++) {
    soma += amplitude * ruido(p);
    p = p * 2.03 + vec2(17.1, 9.2);
    amplitude *= .5;
  }
  return soma * 1.14;
}

float luma(vec3 c) {
  return dot(c, vec3(.299, .587, .114));
}

vec3 nevoa(vec3 c, float distancia) {
  return mix(c, vec3(.72, .88, .97), 1. - exp(-distancia * .0011));
}

// Pintura em três tons: sombra azulada, meio-tom e luz quente. suavidade alarga a transição.
vec3 bandas(vec3 albedo, float luz, vec3 corDaSombra, float suavidade) {
  float b = smoothstep(-.10 - suavidade, .02 + suavidade, luz) * .5 + smoothstep(.30 - suavidade, .42 + suavidade, luz) * .5;
  vec3 sombra = albedo * corDaSombra;
  vec3 meio = albedo * vec3(.80, .81, .92);
  vec3 claro = albedo * vec3(1.07, 1.02, .93);
  return b < .5 ? mix(sombra, meio, b * 2.) : mix(meio, claro, b * 2. - 1.);
}

void emitir(vec3 cor, vec3 corDaForma, float material) {
  oCena = vec4(cor, 1);
  oForma = vec4(vec3(luma(corDaForma)), material / 15.);
}
`;

const VS_SOLIDO = `#version 300 es
precision highp float;
layout(location = 0) in vec3 posicao;
layout(location = 1) in vec3 cor;
layout(location = 2) in float material;
uniform mat4 vp;
uniform mat4 modelo;
out vec3 vMundo;
out vec3 vCor;
flat out float vMaterial;
void main() {
  vec4 mundo = modelo * vec4(posicao, 1);
  vMundo = mundo.xyz;
  vCor = cor;
  vMaterial = material;
  gl_Position = vp * mundo;
}`;

const FS_SOLIDO = GLSL_COMUM + `
in vec3 vMundo;
in vec3 vCor;
flat in float vMaterial;
uniform float envolver;
uniform int recortar;             // 0: o personagem; 1: cenário; 2: árvores e moitas
uniform vec3 centroDoPersonagem;

// Quanto do fragmento some (0 a 1): um cone em volta da linha de visão, do olho até pouco antes do personagem, e,
// para a vegetação, também tudo a menos de 6 m do olho (maior que qualquer copa: nunca se vê uma por dentro).
float corte() {
  vec3 d = vMundo - olho;
  vec3 centro = centroDoPersonagem - olho;
  float ate = length(centro);
  vec3 frente = centro / ate;
  float fundo = dot(d, frente);
  float some = 0.;
  if (fundo > 0. && fundo < ate - .35) {
    vec3 lado = normalize(cross(frente, vec3(0, 1, 0)));
    vec3 noPersonagem = d * (ate / fundo);
    vec2 elipse = vec2(dot(noPersonagem, lado) / 1.1, dot(noPersonagem, cross(lado, frente)) / 1.55);
    some = 1. - smoothstep(1., 1.45, length(elipse));
  }
  return recortar == 2 ? max(some, 1. - smoothstep(6., 7., length(d))) : some;
}

// Limiar do pontilhado (Bayer 4 x 4), um por célula de letra.
float pontilhado() {
  ivec2 c = ivec2(gl_FragCoord.xy / celulaTexels) & 3;
  int x = c.x ^ c.y;
  int valor = ((x & 1) << 3) | ((c.y & 1) << 2) | (x & 2) | ((c.y & 2) >> 1);
  return (float(valor) + .5) / 16.;
}

void main() {
  if (recortar > 0 && corte() > pontilhado()) {
    discard;
  }
  vec3 ate = olho - vMundo;
  float distancia = length(ate);
  vec3 normal = normalize(cross(dFdx(vMundo), dFdy(vMundo)));
  if (dot(normal, ate) < 0.) {
    normal = -normal;
  }
  float variacao = vMaterial == 8. ? .07 : vMaterial == 7. ? .10 : vMaterial == 10. ? 0. : .12;
  vec3 albedo = vCor * (1. + variacao * (h31(normal * 17.3) - .5));
  float luz = dot(normal, sol) + envolver;
  // Rocha: planos claros e escuros bem marcados, com a sombra arroxeada. Planta: transição larga.
  vec3 corDaSombra = vMaterial == 7. ? vec3(.46, .42, .56) : vMaterial == 8. ? vec3(.66, .70, .62) : vMaterial == 10. ? vec3(.62, .62, .78) : vec3(.52, .56, .80);
  float suavidade = vMaterial == 8. ? .26 : vMaterial == 7. ? .10 : vMaterial == 10. ? .30 : 0.;
  vec3 cor = bandas(albedo, luz, corDaSombra, suavidade);
  if (vMaterial == 7.) {
    // Veios quase deitados, presos ao mundo, que clareiam as faces na sombra: sem eles viram uma chapa escura.
    float ao_longo = dot(vMundo.xz, vec2(.9, .6));
    float veio = smoothstep(.56, .74, ruido(vec2(ao_longo * .8, vMundo.y * 3.2 + 1.6 * ruido(vMundo.xz * 1.3))));
    cor = mix(cor, cor * 1.4 + vec3(.07, .06, .07), veio * (1. - smoothstep(.0, .5, luz)));
  }
  cor = nevoa(cor, distancia);
  emitir(cor, cor, vMaterial);
}`;

const VS_CHAO = `#version 300 es
precision highp float;
layout(location = 0) in vec3 posicao;
uniform mat4 vp;
out vec3 vMundo;
void main() {
  vMundo = posicao;
  gl_Position = vp * vec4(posicao, 1);
}`;

const GLSL_MAPA = `
uniform highp sampler2D mapa;
uniform vec4 mapaInfo;
uniform vec4 sombras[20];
uniform int quantidadeDeSombras;

float alturaDoMapa(vec2 p) {
  return texture(mapa, (p - mapaInfo.xy) / mapaInfo.z + .5 / mapaInfo.w).r;
}

// Nível da água: avança 35% do ciclo, para 10% e recua 55%. A fase varia ao longo da praia.
float nivelDaAgua(vec2 p, float t) {
  float fase = fract(t / 6.5 + .16 + .10 * sin(p.x / 9.) + .04 * sin(p.x / 3.));
  float avanco = fase < .35 ? smoothstep(0., .35, fase) : 1. - smoothstep(.45, 1., fase);
  return .035 * (avanco * 1.5 - .5);
}
`;

const FS_CHAO = GLSL_COMUM + GLSL_MAPA + `
in vec3 vMundo;
uniform vec4 pegadas[24];

float umidade(vec2 p, float h, float t) {
  float u = (1. - smoothstep(.03, .16, h)) * .85;
  if (h > .06) {
    return u;                                      // a água nunca passa de 4 cm
  }
  for (int i = 0; i < 8; i++) {
    float atraso = float(i) * .4;
    if (h < nivelDaAgua(p, t - atraso) + .004) {
      u = max(u, 1. - atraso / 3.);
    }
  }
  return u;
}

// Pegada: elipse rasa na areia, que some em 6 s. x, y = posição; z = rumo; w = idade.
float marcaDasPegadas(vec2 p) {
  float marca = 0.;
  for (int i = 0; i < 24; i++) {
    vec4 pegada = pegadas[i];
    vec2 d = p - pegada.xy;
    if (pegada.w >= 6. || dot(d, d) > .25) {
      continue;                                    // sumiu, ou está longe (a elipse tem 24 cm)
    }
    float ao_longo = dot(d, vec2(sin(pegada.z), cos(pegada.z)));
    float ao_lado = dot(d, vec2(cos(pegada.z), -sin(pegada.z)));
    float forma = 1. - smoothstep(.7, 1., length(vec2(ao_longo / .24, ao_lado / .10)));
    marca = max(marca, forma * (1. - smoothstep(1.5, 6., pegada.w)));
  }
  return marca;
}

void main() {
  vec2 p = vMundo.xz;
  float h = alturaDoMapa(p);
  float e = 1.2;
  vec3 normal = normalize(vec3(alturaDoMapa(p - vec2(e, 0)) - alturaDoMapa(p + vec2(e, 0)), 2. * e, alturaDoMapa(p - vec2(0, e)) - alturaDoMapa(p + vec2(0, e))));
  float distancia = length(olho - vMundo);
  float perto = exp(-distancia * .02);

  // Areia seca: manchas de dourado, estrias compridas do vento e rugas finas, todas paradas no mundo.
  vec2 vento = vec2(.86, .51);
  vec2 contra = vec2(-.51, .86);
  vec3 areia = mix(vec3(.90, .78, .60), vec3(.96, .85, .67), smoothstep(.30, .70, fbm3(p * .05)));
  areia = mix(areia, vec3(.94, .76, .50), .55 * smoothstep(.55, .80, fbm3(p * .021 + 11.)));
  float estria = ruido(vec2(dot(p, vento) * .045, dot(p, contra) * 1.5 + 4. * ruido(p * .25)));
  float ruga = .5 + .5 * sin(dot(p, contra) * 3.4 + 6. * ruido(p * .3));
  areia *= 1. + (.09 * smoothstep(.62, .88, estria) - .05 * smoothstep(.40, .15, estria) + .05 * smoothstep(.7, .95, ruga)) * perto;
  areia *= 1. + .05 * (ruido(p * 2.1) - .5) * perto;
  areia = mix(areia, vec3(.99, .88, .66), smoothstep(40., 200., distancia) * .5);

  // Grama nas dunas e ao pé do penhasco.
  float q = pow((p.x - 26.) / 40., 2.) + pow((p.y - 118.) / 30., 2.);
  float verde = max(smoothstep(.9, 2.2, h), smoothstep(.40, .16, q)) * smoothstep(.2, .5, h);
  verde *= .55 + .45 * smoothstep(.3, .7, fbm3(p * .15));
  vec3 grama = mix(vec3(.22, .45, .16), vec3(.34, .54, .19), fbm3(p * .3));
  vec3 albedo = mix(areia, grama, verde);

  // Areia molhada onde a espuma passou; a letra usa o tempo em degraus por célula, para não piscar.
  float umidadeAgora = umidade(p, h, tempo);
  float fase = h21(floor(gl_FragCoord.xy / celulaTexels));
  float tempoEmDegraus = (floor(tempo / .5 + fase) - fase) * .5;
  float umidadeDaLetra = umidade(p, h, tempoEmDegraus);
  vec3 molhada = vec3(.60, .52, .50);
  vec3 albedoDaLetra = albedo;
  float pegada = marcaDasPegadas(p) * (1. - verde) * step(.04, h);
  albedo *= mix(vec3(1), molhada, umidadeAgora * (1. - verde)) * (1. - .34 * pegada);
  albedoDaLetra *= mix(vec3(1), molhada, umidadeDaLetra * (1. - verde)) * (1. - .34 * pegada);
  // Logo atrás da espuma, a areia que acabou de ficar descoberta reflete o céu.
  float brilho = smoothstep(.55, .85, umidadeAgora) * (1. - verde) * .34;
  float brilhoDaLetra = smoothstep(.55, .85, umidadeDaLetra) * (1. - verde) * .34;
  albedo = mix(albedo, vec3(.80, .88, .92), brilho);
  albedoDaLetra = mix(albedoDaLetra, vec3(.80, .88, .92), brilhoDaLetra);

  // Sombras projetadas: cápsula do pé até a ponta da sombra.
  vec2 sentido = -normalize(sol.xz);
  float comprimento = length(sol.xz) / sol.y;
  float sombra = 0.;
  for (int i = 0; i < 20; i++) {
    if (i >= quantidadeDeSombras) {
      break;
    }
    vec4 c = sombras[i];
    vec2 eixo = sentido * c.w * comprimento;
    vec2 d = p - c.xy;
    float alcance = c.z + c.w * comprimento + .15;
    if (dot(d, d) > alcance * alcance) {
      continue;
    }
    float t = clamp(dot(d, eixo) / max(dot(eixo, eixo), 1e-4), 0., 1.);
    float raio = c.z * (1. - .35 * t);
    sombra = max(sombra, 1. - smoothstep(raio - .12, raio + .12, length(d - eixo * t)));
  }
  float luz = dot(normal, sol);
  vec3 corDaSombra = vec3(.50, .60, .86);
  vec3 azul = vec3(.21, .44, .60);
  vec3 cor = bandas(albedo, luz, corDaSombra, 0.);
  vec3 corDaLetra = bandas(albedoDaLetra, luz, corDaSombra, 0.);
  cor = mix(cor, azul * (.75 + .5 * luma(cor)), sombra * .88);
  corDaLetra = mix(corDaLetra, azul * (.75 + .5 * luma(corDaLetra)), sombra * .88);
  cor = nevoa(cor, distancia);
  corDaLetra = nevoa(corDaLetra, distancia);
  // A faixa de areia que a água alcança (h < 14 cm) é móvel; o resto da areia é parado.
  float material = sombra > .5 ? 6. : verde > .5 ? 8. : (h < .14 ? 4. : 5.);
  emitir(cor, corDaLetra, material);
}`;

const FS_AGUA = GLSL_COMUM + GLSL_MAPA + `
in vec3 vMundo;
const vec3 ESPUMA = vec3(.96, .995, .99);

// Cor da água e quanto dela é espuma. A espuma da beira é um fio e uma renda fina; as cristas andam para a areia.
vec3 corDaAgua(vec2 p, float t, float h, float nivel, float distancia, out float espuma) {
  float prof = nivel - h;
  float fundoDoMar = max(-h, 0.);
  vec3 areiaDoFundo = vec3(.82, .88, .62);
  vec3 agua = mix(vec3(.50, .93, .78), vec3(.10, .82, .80), smoothstep(.12, 1.3, fundoDoMar));
  agua = mix(agua, vec3(.08, .70, .82), smoothstep(1.3, 5., fundoDoMar));
  vec3 cor = mix(areiaDoFundo, agua, 1. - exp(-prof * 5.));
  float alcance = exp(-distancia * .0035);

  // Faixas de brilho: a fase segue a profundidade, então contornam bancos e pedras.
  float onda = fundoDoMar * 14. + t * .70 + 1.6 * ruido(p * .12);
  float faixa = smoothstep(.15, .85, .5 + .5 * sin(onda));
  cor *= 1. + .11 * (faixa - .5) * smoothstep(.1, .8, fundoDoMar) * alcance;
  float crista = smoothstep(.72, .93, .5 + .5 * sin(onda + 1.2 * ruido(p * .4)));
  float massa = smoothstep(.06, .30, fundoDoMar) * (1. - smoothstep(1.2, 2.6, fundoDoMar)) * (.45 + .55 * smoothstep(.25, .65, ruido(p * .55 + vec2(0., t * .05))));
  float cristas = crista * massa * alcance;

  // Faixa de espuma da beira, de 3 a 5 fileiras: densa na areia, picotada do lado do mar, com buracos de renda.
  float largura = .11 + .16 * ruido(p * vec2(.55, 1.1) + vec2(0., t * .08)) + .03 * ruido(p * 2.3);
  float x = prof / largura;
  float fio = 1. - smoothstep(0., .012, prof);
  float renda = (1. - smoothstep(.55, 1., x)) * mix(1., smoothstep(.30, .60, ruido(p * 5.2 + vec2(t * .15, 0.))), smoothstep(.15, .7, x));
  float aoRedorDasPedras = 0.;
  for (int i = 0; i < 20; i++) {
    if (i >= quantidadeDeSombras) {
      break;
    }
    vec4 c = sombras[i];
    vec2 d = p - c.xy;
    float alcance = c.z + .32;
    if (dot(d, d) > alcance * alcance) {
      continue;
    }
    float dd = length(d) - c.z;
    float anel = 1. - smoothstep(0., .32, dd);
    aoRedorDasPedras = max(aoRedorDasPedras, anel * smoothstep(.55, .72, ruido(p * 3.4 + vec2(t * .25, 0.) + c.xy)) * step(h, -.02));
  }
  espuma = clamp(max(max(fio, renda), max(cristas, aoRedorDasPedras)), 0., 1.);
  cor = mix(cor, ESPUMA, espuma);
  return mix(cor, vec3(.16, .82, .86), 1. - exp(-distancia * .0028));
}

void main() {
  vec2 p = vMundo.xz;
  float h = alturaDoMapa(p);
  float nivel = nivelDaAgua(p, tempo);
  if (nivel - h <= 0.) {
    discard;
  }
  float distancia = length(olho - vMundo);
  float espuma;
  float espumaDaLetra;
  vec3 cor = corDaAgua(p, tempo, h, nivel, distancia, espuma);
  float fase = h21(floor(gl_FragCoord.xy / celulaTexels));
  float tempoEmDegraus = (floor(tempo / .5 + fase) - fase) * .5;
  vec3 corDaLetra = corDaAgua(p, tempoEmDegraus, h, nivelDaAgua(p, tempoEmDegraus), distancia, espumaDaLetra);
  oCena = vec4(cor, 1);
  oForma = vec4(vec3(luma(corDaLetra)), espumaDaLetra / 15.);
}`;

// Cúmulos: cada um é uma união suave de bolotas assentadas numa base arredondada, e a luz sai do gradiente dessa massa,
// sem emendas. Pintar as 17 nuvens por pixel custa caro, e elas só giram em bloco com o céu: o mapa de nuvens é pintado
// uma vez (FS_NUVENS, azimute de 0 a 2 pi por elevação de 0 a ELEVACAO_DAS_NUVENS, RGB pré-multiplicado) e o céu de cada
// quadro só o lê.
const ELEVACAO_DAS_NUVENS = 0.5;

// Cada linha: azimute central, elevação da base, meia-largura e altura, em radianos.
const FS_NUVENS = GLSL_COMUM + `
in vec2 vUV;

const int NUVENS = 17;
const int BOLOTAS = 12;
const vec4 CUMULOS[NUVENS] = vec4[NUVENS](
  vec4(.30, .020, .30, .20),
  vec4(-.62, .150, .20, .11),
  vec4(-.10, .290, .10, .05),
  vec4(.80, .180, .11, .06),
  vec4(-1.05, .030, .16, .09),
  vec4(1.25, .050, .22, .13),
  vec4(1.95, .120, .13, .08),
  vec4(2.50, .040, .25, .15),
  vec4(3.05, .230, .09, .05),
  vec4(3.60, .080, .20, .11),
  vec4(4.20, .300, .11, .06),
  vec4(4.70, .030, .26, .16),
  vec4(5.30, .150, .13, .08),
  vec4(5.80, .060, .15, .09),
  vec4(2.20, .380, .07, .04),
  vec4(.55, .340, .07, .035),
  vec4(-.35, .060, .08, .04)
);

float sorteioDoCumulo(int i, float k) {
  return h21(vec2(float(i) * 3.7 + k, k * 5.3 + 1.3));
}

float uniaoSuave(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.) / k;
  return min(a, b) - h * h * k * .25;
}

// Distância assinada à massa do cúmulo i; q é o ponto em radianos a partir do centro da base. Cada bolota é achatada
// embaixo, então a base é arredondada e quase reta, e o topo é de bolotas de tamanhos diferentes.
float massa(vec2 q, vec4 c, int i) {
  float d = 9.;
  for (int j = 0; j < BOLOTAS; j++) {
    float u = float(j) / float(BOLOTAS - 1) * 2. - 1.;
    float cx = u * c.z * .82 + (sorteioDoCumulo(i, float(j)) - .5) * c.z * .25;
    float perfil = 1. - pow(abs(u), 1.8) * .62;
    float raio = c.w * (.34 + .56 * sorteioDoCumulo(i, float(j) + 9.)) * perfil + c.w * .05;
    vec2 e = q - vec2(cx, raio * .62);
    e.y /= e.y < 0. ? .62 : 1.;
    d = uniaoSuave(d, length(e) - raio, c.w * .16);
  }
  return d;
}

void main() {
  float azimute = vUV.x * PI;
  float elevacao = (.5 - vUV.y * .5) * ${ELEVACAO_DAS_NUVENS};
  float melhor = 9.;
  int quem = 0;
  vec2 ponto = vec2(0);
  for (int i = 0; i < NUVENS; i++) {
    vec4 c = CUMULOS[i];
    float da = mod(azimute - c.x + PI, 2. * PI) - PI;
    vec2 q = vec2(da * cos(c.y + .5 * c.w), elevacao - c.y);
    if (abs(q.x) > c.z * 1.1 + .05 || q.y < -.03 || q.y > c.w * 1.4) {
      continue;
    }
    float d = massa(q, CUMULOS[i], i);
    if (d < melhor) {
      melhor = d;
      quem = i;
      ponto = q;
    }
  }
  if (melhor > .02) {
    oCena = vec4(0);
    return;
  }

  vec4 c = CUMULOS[quem];
  // Borda pouco recortada e larga o bastante para as células do contorno saírem meio nuvem, meio céu.
  float borda = (fbm(ponto * 45.) - .5) * .005;
  float densidade = 1. - smoothstep(-.006, .009, melhor + borda);
  float e = .0025;
  vec2 gradiente = vec2(massa(ponto + vec2(e, 0), c, quem) - massa(ponto - vec2(e, 0), c, quem),
                        massa(ponto + vec2(0, e), c, quem) - massa(ponto - vec2(0, e), c, quem));
  vec2 normal = gradiente / (length(gradiente) + 1e-5);

  // Topo claro e cheio, base azulada, calor do lado do sol.
  vec2 luzDoSol = normalize(vec2(.55, .85));
  float lado = dot(normal, luzDoSol) * .5 + .5;
  float altura = clamp(ponto.y / c.w, 0., 1.);
  float fundo = clamp(-melhor / (.35 * c.w), 0., 1.);
  float claridade = smoothstep(.12, .85, altura * .62 + lado * .42 + fundo * .12);
  vec3 azulDaBase = vec3(.58, .70, .90);
  vec3 sombraMeia = vec3(.80, .87, .98);
  vec3 branco = vec3(.99, .995, 1.);
  vec3 corDaNuvem = claridade < .5 ? mix(azulDaBase, sombraMeia, claridade * 2.) : mix(sombraMeia, branco, claridade * 2. - 1.);
  corDaNuvem = mix(corDaNuvem, vec3(1., 1., .95), smoothstep(.75, 1., lado) * altura * .6);
  corDaNuvem *= 1. - .05 * fbm(ponto * 160.);
  oCena = vec4(corDaNuvem * densidade, densidade);
}`;

const FS_CEU = GLSL_COMUM + `
uniform vec3 direcaoCamera;
uniform vec3 direitaCamera;
uniform vec3 cimaCamera;
uniform vec2 tamanhoCampo;
uniform float vento;
uniform sampler2D nuvens;
in vec2 vUV;

void main() {
  vec3 direcao = normalize(direcaoCamera + vUV.x * tamanhoCampo.x * direitaCamera + vUV.y * tamanhoCampo.y * cimaCamera);
  float giro = vento * tempo;
  direcao.xz = mat2(cos(giro), sin(giro), -sin(giro), cos(giro)) * direcao.xz;
  float elevacao = asin(clamp(direcao.y, -1., 1.));
  float azimute = atan(direcao.x, direcao.z);

  vec3 zenite = vec3(.12, .60, .99);
  vec3 horizonte = vec3(.50, .84, .99);
  vec3 ceu = mix(horizonte, zenite, smoothstep(.0, .42, direcao.y));
  vec4 nuvem = elevacao < ${ELEVACAO_DAS_NUVENS} ? texture(nuvens, vec2(azimute / (2. * PI) + .5, elevacao / ${ELEVACAO_DAS_NUVENS})) : vec4(0);
  vec3 cor = ceu * (1. - nuvem.a) + nuvem.rgb;
  emitir(cor, cor, nuvem.a > .5 ? 3. : 2.);
}`;

const VS_CEU = `#version 300 es
precision highp float;
out vec2 vUV;
void main() {
  vec2 canto = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vUV = canto * 4. - 1.;
  gl_Position = vec4(vUV, 1, 1);
  vUV.y = -vUV.y;
}`;

function compilarPrograma(gl, vertices, fragmentos) {
  const programa = gl.createProgram();
  for (const [tipo, fonte] of [[gl.VERTEX_SHADER, vertices], [gl.FRAGMENT_SHADER, fragmentos]]) {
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
  };
}
