'use strict';
// Como o mundo é pintado: um passe de GPU escreve duas texturas, a cor (`cena`) e a luz com o material (`forma`),
// que ascii.js transforma em letras. Ordem: céu, chão, sólidos, água.

// Rotação do céu em torno do eixo vertical, em radianos por segundo (0,07 grau por s: cerca de 0,8% da largura da tela em 10 s).
const VENTO_DAS_NUVENS = 0.0011;

const GLSL_COMUM = `#version 300 es
precision highp float;
precision highp int;
uniform vec3 olho;
uniform vec3 sol;
uniform float tempo;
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
void main() {
  vec3 ate = olho - vMundo;
  float distancia = length(ate);
  vec3 normal = normalize(cross(dFdx(vMundo), dFdy(vMundo)));
  if (dot(normal, ate) < 0.) {
    normal = -normal;
  }
  bool natureza = vMaterial == 7. || vMaterial == 8.;
  // Rocha e planta: tons próximos entre as faces e transição larga, para a letra não pular entre quadros.
  float variacao = natureza ? .07 : vMaterial == 10. ? 0. : .12;
  vec3 albedo = vCor * (1. + variacao * (h31(normal * 17.3) - .5));
  float luz = dot(normal, sol) + envolver;
  vec3 corDaSombra = vMaterial == 7. ? vec3(.66, .60, .64) : vMaterial == 8. ? vec3(.66, .70, .62) : vec3(.52, .56, .80);
  vec3 cor = bandas(albedo, luz, corDaSombra, natureza ? .26 : 0.);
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
uniform vec4 sombras[32];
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
  float u = (1. - smoothstep(.02, .14, h)) * .5;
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

  // Areia: manchas grandes de tom, ondas finas e a ruga do vento.
  float variacao = fbm(p * .06);
  vec3 areia = mix(vec3(.88, .73, .50), vec3(.95, .80, .57), smoothstep(.35, .65, variacao));
  areia = mix(areia, areia * vec3(1.04, .97, .88), smoothstep(.4, .7, fbm(p * .02 + 11.)));
  float ruga = sin(dot(p, vec2(.86, .51)) * 3.1 + 5. * fbm(p * .35));
  areia *= 1. + .045 * smoothstep(.55, .9, ruga) * perto;
  areia *= 1. + .06 * (ruido(p * 1.7) - .5) * perto;
  areia *= 1. + .14 * (fbm(p * .045 + 4.) - .5);
  areia = mix(areia, vec3(.99, .87, .64), smoothstep(40., 200., distancia) * .55);

  // Grama nas dunas e ao pé do penhasco.
  float q = pow((p.x - 26.) / 40., 2.) + pow((p.y - 118.) / 30., 2.);
  float verde = max(smoothstep(.9, 2.2, h), smoothstep(.40, .16, q)) * smoothstep(.2, .5, h);
  verde *= .55 + .45 * smoothstep(.3, .7, fbm(p * .15));
  vec3 grama = mix(vec3(.22, .45, .16), vec3(.34, .54, .19), fbm(p * .3));
  vec3 albedo = mix(areia, grama, verde);

  // Areia molhada onde a espuma passou; a letra usa o tempo em degraus por célula, para não piscar.
  float umidadeAgora = umidade(p, h, tempo);
  float fase = h21(floor(gl_FragCoord.xy / vec2(4., 6.)));
  float tempoEmDegraus = (floor(tempo / .5 + fase) - fase) * .5;
  float umidadeDaLetra = umidade(p, h, tempoEmDegraus);
  vec3 molhada = vec3(.66, .60, .62);
  vec3 albedoDaLetra = albedo;
  float pegada = marcaDasPegadas(p) * (1. - verde) * step(.04, h);
  albedo *= mix(vec3(1), molhada, umidadeAgora * (1. - verde)) * (1. - .34 * pegada);
  albedoDaLetra *= mix(vec3(1), molhada, umidadeDaLetra * (1. - verde)) * (1. - .34 * pegada);

  // Sombras projetadas: cápsula do pé até a ponta da sombra.
  vec2 sentido = -normalize(sol.xz);
  float comprimento = length(sol.xz) / sol.y;
  float sombra = 0.;
  for (int i = 0; i < 32; i++) {
    if (i >= quantidadeDeSombras) {
      break;
    }
    vec4 c = sombras[i];
    vec2 eixo = sentido * c.w * comprimento;
    vec2 d = p - c.xy;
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

  float fio = 1. - smoothstep(0., .02, prof);
  float renda = (1. - smoothstep(.015, .13, prof)) * smoothstep(.58, .74, ruido(p * 3.4 + vec2(0., t * .3)));
  float aoRedorDasPedras = 0.;
  for (int i = 0; i < 32; i++) {
    if (i >= quantidadeDeSombras) {
      break;
    }
    vec4 c = sombras[i];
    float dd = length(p - c.xy) - c.z;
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
  float fase = h21(floor(gl_FragCoord.xy / vec2(4., 6.)));
  float tempoEmDegraus = (floor(tempo / .5 + fase) - fase) * .5;
  vec3 corDaLetra = corDaAgua(p, tempoEmDegraus, h, nivelDaAgua(p, tempoEmDegraus), distancia, espumaDaLetra);
  oCena = vec4(cor, 1);
  oForma = vec4(vec3(luma(corDaLetra)), espumaDaLetra / 15.);
}`;

// Cúmulos desenhados por direção: base reta e topo de domos que se sobrepõem, com muito azul entre eles.
// Cada linha: azimute central, elevação da base, meia-largura e altura, em radianos.
const FS_CEU = GLSL_COMUM + `
uniform vec3 direcaoCamera;
uniform vec3 direitaCamera;
uniform vec3 cimaCamera;
uniform vec2 tamanhoCampo;
uniform float vento;
in vec2 vUV;

const int NUVENS = 17;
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

void main() {
  vec3 direcao = normalize(direcaoCamera + vUV.x * tamanhoCampo.x * direitaCamera + vUV.y * tamanhoCampo.y * cimaCamera);
  float giro = vento * tempo;
  direcao.xz = mat2(cos(giro), sin(giro), -sin(giro), cos(giro)) * direcao.xz;
  float elevacao = asin(clamp(direcao.y, -1., 1.));
  float azimute = atan(direcao.x, direcao.z);

  vec3 zenite = vec3(.14, .62, .99);
  vec3 horizonte = vec3(.50, .82, .99);
  vec3 ceu = mix(horizonte, zenite, smoothstep(.0, .42, direcao.y));

  float melhor = 9.;
  vec2 normal = vec2(0, 1);
  vec4 nuvem = vec4(0);
  float rotulo = 0.;
  for (int i = 0; i < NUVENS; i++) {
    vec4 c = CUMULOS[i];
    float da = mod(azimute - c.x + PI, 2. * PI) - PI;
    float x = da * cos(c.y + .5 * c.w);
    float y = elevacao - c.y;
    if (abs(x) > c.z + .05 || y < -.03 || y > c.w * 1.3) {
      continue;
    }
    for (int j = 0; j < 6; j++) {
      float u = float(j) / 5. * 2. - 1.;
      float cx = u * c.z * .80 + (sorteioDoCumulo(i, float(j)) - .5) * c.z * .22;
      float perfil = 1. - pow(abs(u), 1.7) * .72;
      float raio = c.w * (.58 + .42 * sorteioDoCumulo(i, float(j) + 9.)) * perfil + c.w * .06;
      vec2 d = vec2(x - cx, y);
      float distancia = length(d) - raio;
      if (distancia < melhor) {
        melhor = distancia;
        normal = d / (length(d) + 1e-4);
        nuvem = vec4(x, y, c.w, 1);
      }
    }
  }

  float borda = (fbm(vec2(azimute * 70., elevacao * 70.)) - .5) * .012;
  float densidade = (1. - smoothstep(-.002, .004, melhor + borda)) * nuvem.w;
  densidade *= smoothstep(0., .004, nuvem.y + .003 * (ruido(vec2(nuvem.x * 50., 3.)) - .5));

  // Topo branco, base azulada, brilho quente do lado do sol.
  vec2 luzDoSol = normalize(vec2(.55, .85));
  float lado = clamp(dot(normal, luzDoSol) * .5 + .5, 0., 1.);
  float altura = clamp(nuvem.y / (.55 * max(nuvem.z, .01)), 0., 1.);
  vec3 azulDaBase = vec3(.60, .72, .91);
  vec3 branco = vec3(.97, .985, 1.);
  vec3 quente = vec3(1., 1., .96);
  vec3 corDaNuvem = mix(azulDaBase, branco, smoothstep(0., 1., altura * (.50 + .50 * lado) + .12 * lado));
  corDaNuvem = mix(corDaNuvem, quente, smoothstep(.72, 1., lado) * altura * .7);
  corDaNuvem *= 1. - .05 * fbm(vec2(azimute * 40., elevacao * 40.));

  vec3 cor = mix(ceu, corDaNuvem, densidade);
  emitir(cor, cor, densidade > .5 ? 3. : 2.);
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
