'use strict';
// O mundo jogável: personagem, câmera, entrada e o laço que entrega cada quadro ao ascii.js.
// Usa mundo-formas.js (dados e malhas) e mundo-luz.js (shaders).

// ---------- estado: personagem, câmera, entrada ----------
const J = { x: 0, z: 0, vx: 0, vz: 0, rumo: 0, fase: 0, anda: 0, corre: 0, tempo: 0, distanciaDoPasso: 0, lado: 1 };
const CAMERA = { yaw: 0, el: 15 * GRAUS, zoom: 1, alvoYaw: 0, alvoEl: 15 * GRAUS, alvoZoom: 1, distanciaLivre: 99, campo: 48 * GRAUS };
const ENTRADA = { teclas: new Set(), joystick: { x: 0, y: 0 }, correr: false, moveu: false, toque: false, dedoDoJoystick: null, arrasto: null };
const VELOCIDADE = { anda: 1.9, corre: 3.4 };
const CICLO_DO_PASSO = { anda: 0.75, corre: 0.52 };
const TECLAS = {
  KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd',
  ArrowUp: 'arrowup', ArrowDown: 'arrowdown', ArrowLeft: 'arrowleft', ArrowRight: 'arrowright',
};
const PEGADAS = [];
const MAXIMO_DE_PEGADAS = 24;
const VIDA_DA_PEGADA = 6;

// Distância assinada ao espaço livre: negativa onde o personagem não pode estar.
function sdfLivre(x, z) {
  let d = Math.min(x - LIMITE.x0, LIMITE.x1 - x, z - LIMITE.z0, LIMITE.z1 - z);
  d = Math.min(d, (altura(x, z) - TORNOZELO) / 0.07);
  for (const obstaculo of OBSTACULOS) {
    const dx = x - obstaculo.x;
    if (dx > 4 || dx < -4) {
      continue;
    }
    d = Math.min(d, Math.hypot(dx, z - obstaculo.z) - obstaculo.raio);
  }
  const noPenhasco = Math.hypot((x - PENHASCO.x) / (PENHASCO.rx + 1.4), (z - PENHASCO.z) / (PENHASCO.rz + 1.4));
  return Math.min(d, (noPenhasco - 1) * 9);
}

function gradienteDoSdf(x, z) {
  const e = 0.08;
  const gx = sdfLivre(x + e, z) - sdfLivre(x - e, z);
  const gz = sdfLivre(x, z + e) - sdfLivre(x, z - e);
  const comprimento = Math.hypot(gx, gz) || 1;
  return [gx / comprimento, gz / comprimento];
}

// Direção pedida, em relação à câmera, com módulo de 0 a 1.
function direcaoPedida() {
  const teclas = ENTRADA.teclas;
  const aperto = nome => (teclas.has(nome) ? 1 : 0);
  let lateral = aperto('d') + aperto('arrowright') - aperto('a') - aperto('arrowleft') + ENTRADA.joystick.x;
  let frente = aperto('w') + aperto('arrowup') - aperto('s') - aperto('arrowdown') - ENTRADA.joystick.y;
  const modulo = Math.hypot(lateral, frente);
  if (modulo > 1) {
    lateral /= modulo;
    frente /= modulo;
  }
  const cy = Math.cos(CAMERA.yaw);
  const sy = Math.sin(CAMERA.yaw);
  return { x: lateral * cy + frente * sy, z: -lateral * sy + frente * cy, modulo: Math.min(1, modulo) };
}

function passo(dt) {
  const pedido = direcaoPedida();
  const corre = (ENTRADA.teclas.has('shift') || ENTRADA.correr) && pedido.modulo > 0.1;
  const velocidade = pedido.modulo * (corre ? VELOCIDADE.corre : VELOCIDADE.anda);
  const naAgua = altura(J.x, J.z) < -0.03 ? 0.8 : 1;
  const suavizar = 1 - Math.exp(-dt * 9);
  J.vx += (pedido.x * velocidade * naAgua - J.vx) * suavizar;
  J.vz += (pedido.z * velocidade * naAgua - J.vz) * suavizar;
  if (pedido.modulo > 0.1) {
    ENTRADA.moveu = true;
  }

  let novoX = J.x + J.vx * dt;
  let novoZ = J.z + J.vz * dt;
  if (sdfLivre(novoX, novoZ) < 0) {
    // Remove a parte da velocidade que entra na parede e empurra para fora: desliza sem grudar.
    const normal = gradienteDoSdf(novoX, novoZ);
    const entrando = J.vx * normal[0] + J.vz * normal[1];
    if (entrando < 0) {
      J.vx -= entrando * normal[0];
      J.vz -= entrando * normal[1];
    }
    novoX = J.x + J.vx * dt;
    novoZ = J.z + J.vz * dt;
    for (let i = 0; i < 4; i++) {
      const folga = sdfLivre(novoX, novoZ);
      if (folga >= 0) {
        break;
      }
      const para = gradienteDoSdf(novoX, novoZ);
      novoX += para[0] * (-folga + 0.01);
      novoZ += para[1] * (-folga + 0.01);
    }
    if (sdfLivre(novoX, novoZ) < 0) {
      novoX = J.x;
      novoZ = J.z;
    }
  }
  const andou = Math.hypot(novoX - J.x, novoZ - J.z);
  J.x = novoX;
  J.z = novoZ;

  const v = Math.hypot(J.vx, J.vz);
  if (v > 0.15) {
    let diferenca = Math.atan2(J.vx, J.vz) - J.rumo;
    diferenca = Math.atan2(Math.sin(diferenca), Math.cos(diferenca));
    J.rumo += diferenca * (1 - Math.exp(-dt * 9));
  }
  J.anda += (limitar(v / VELOCIDADE.anda, 0, 1.8) - J.anda) * (1 - Math.exp(-dt * 10));
  J.corre += ((v > VELOCIDADE.anda * 1.25 ? 1 : 0) - J.corre) * (1 - Math.exp(-dt * 8));
  J.fase += dt / misturar(CICLO_DO_PASSO.anda, CICLO_DO_PASSO.corre, J.corre) * (J.anda > 0.05 ? 1 : 0);
  J.tempo += dt;
  deixarPegadas(andou, dt);

  // A câmera suaviza os alvos; soltar a entrada não deixa deriva, porque os alvos só mudam com entrada.
  const k = 1 - Math.exp(-dt * 12);
  CAMERA.yaw += (CAMERA.alvoYaw - CAMERA.yaw) * k;
  CAMERA.el += (CAMERA.alvoEl - CAMERA.el) * k;
  CAMERA.zoom += (CAMERA.alvoZoom - CAMERA.zoom) * k;
  encurtarCameraAteObstaculo(dt);
}

// Uma pegada a cada 70 cm, alternando os pés; some em 6 s.
function deixarPegadas(andou, dt) {
  for (const pegada of PEGADAS) {
    pegada.idade += dt;
  }
  while (PEGADAS.length && PEGADAS[0].idade > VIDA_DA_PEGADA) {
    PEGADAS.shift();
  }
  J.distanciaDoPasso += andou;
  if (J.distanciaDoPasso < 0.7) {
    return;
  }
  J.distanciaDoPasso = 0;
  J.lado = -J.lado;
  const x = J.x + Math.cos(J.rumo) * 0.11 * J.lado;
  const z = J.z - Math.sin(J.rumo) * 0.11 * J.lado;
  PEGADAS.push({ x, z, rumo: J.rumo, idade: 0 });
  if (PEGADAS.length > MAXIMO_DE_PEGADAS) {
    PEGADAS.shift();
  }
}

function poseDoPersonagem(partes) {
  const andar = Math.min(J.anda, 1.2);
  const corre = J.corre;
  const fase = J.fase * 2 * Math.PI;
  const passoDasPernas = andar * misturar(0.50, 0.86, corre);
  const passoDosBracos = andar * misturar(0.40, 0.96, corre);
  const joelho = andar * misturar(1.0, 1.4, corre);
  const cotovelo = andar * misturar(0.35, 1.0, corre);
  const respiracao = Math.sin(J.tempo * 2 * Math.PI / 3.6);
  const subida = andar * misturar(0.045, 0.08, corre) * (1 - Math.cos(2 * fase)) / 2;
  const inclinacao = corre * 0.2 * andar;
  const y = Math.max(altura(J.x, J.z), TORNOZELO) + subida;
  const raiz = multiplicar(multiplicar(transladar(J.x, y, J.z), girarY(J.rumo)), girarX(inclinacao));
  const parte = (nome, matriz) => ({ malha: partes[nome], matriz });
  const balancar = angulo => girarX(-angulo);
  const esquerda = Math.sin(fase);
  const direita = -esquerda;

  // O quadril cede para o lado do pé de apoio e o tronco se inclina de volta: o passo se vê de costas.
  const quadril = multiplicar(multiplicar(raiz, transladar(0.045 * esquerda * andar, 0.90, 0)), girarZ(0.05 * esquerda * andar));
  const torso = multiplicar(multiplicar(quadril, girarY(esquerda * 0.10 * andar)), girarZ(-0.08 * esquerda * andar));
  const respirar = escalar(1, 1 + 0.008 * respiracao * (1 - andar * 0.5), 1 + 0.004 * respiracao);
  const tronco = multiplicar(torso, respirar);

  const perna = (x, lado, sinal) => {
    const coxa = multiplicar(quadril, multiplicar(transladar(x, 0, 0), balancar(sinal * passoDasPernas)));
    const fasePerna = fase + (lado === esquerda ? 0 : Math.PI);
    const dobra = joelho * Math.max(0, Math.cos(fasePerna));
    const canela = multiplicar(multiplicar(coxa, transladar(0, -0.44, 0)), balancar(-dobra));
    return [parte('coxa', coxa), parte('canela', canela)];
  };
  const braco = (x, sinal) => {
    const ombro = multiplicar(tronco, transladar(x, 0.57, 0));
    const folga = (x > 0 ? -0.05 : 0.05) * (1 - andar);
    const superior = multiplicar(ombro, balancar(-sinal * passoDosBracos + folga));
    const dobraCotovelo = cotovelo * (0.6 + 0.4 * Math.max(0, -sinal)) + 0.12;
    const antebraco = multiplicar(multiplicar(superior, transladar(0, -0.34, 0)), balancar(dobraCotovelo));
    return [parte('braco', superior), parte('antebraco', antebraco)];
  };
  const cabeca = multiplicar(multiplicar(tronco, transladar(0, 0.64 + 0.002 * respiracao, 0)), girarX(-inclinacao * 0.8));
  return [
    parte('quadril', quadril),
    parte('torso', tronco),
    parte('cabeca', cabeca),
    ...perna(-0.115, esquerda, esquerda),
    ...perna(0.115, direita, direita),
    ...braco(-0.31, esquerda),
    ...braco(0.31, direita),
  ];
}

// ---------- câmera ----------
// Anda do personagem à câmera e devolve a distância livre: para antes do primeiro obstáculo.
function distanciaLivreDaCamera(distancia) {
  const alvo = alvoDaCamera();
  const direcao = direcaoDaCamera();
  for (let t = 0.3; t <= distancia; t += 0.15) {
    const x = alvo[0] + direcao[0] * t;
    const y = alvo[1] + direcao[1] * t;
    const z = alvo[2] + direcao[2] * t;
    if (cameraBate(x, y, z)) {
      return Math.max(0.7, t - 0.4);
    }
  }
  return distancia;
}

function cameraBate(x, y, z) {
  if (y < Math.max(altura(x, z), 0.05) + 0.5 || y < 0.6) {
    return true;
  }
  for (const pedra of PEDRAS) {
    if (Math.abs(pedra.x - x) > pedra.r + 1 || Math.abs(pedra.z - z) > pedra.r + 1) {
      continue;
    }
    const dentro = Math.hypot(pedra.x - x, pedra.z - z) < pedra.r * 0.95 + 0.15;
    if (dentro && y < altura(pedra.x, pedra.z) + pedra.h + 0.4) {
      return true;
    }
  }
  for (const arvore of ARVORES) {
    const e = arvore.escala;
    if (Math.abs(arvore.x - x) > 3 * e + 1 || Math.abs(arvore.z - z) > 3 * e + 1) {
      continue;
    }
    const noChao = altura(arvore.x, arvore.z);
    const copa = arvore.tipo === 'arvore';
    const alcance = (copa ? 2.3 : 1.2) * e + 0.3;
    const baixo = noChao + (copa ? 1.5 * e : 0);
    const alto = noChao + (copa ? 4.9 * e : 1.0 * e) + 0.3;
    if (Math.hypot(arvore.x - x, arvore.z - z) < alcance && y > baixo && y < alto) {
      return true;
    }
  }
  const noPenhasco = Math.hypot((x - PENHASCO.x) / (PENHASCO.rx + 0.8), (z - PENHASCO.z) / (PENHASCO.rz + 0.8));
  return noPenhasco < 1 && y < PENHASCO.altura + 3;
}

function alvoDaCamera() {
  return [J.x, Math.max(altura(J.x, J.z), TORNOZELO) + 1.3, J.z];
}

function direcaoDaCamera() {
  const sy = Math.sin(CAMERA.yaw);
  const cy = Math.cos(CAMERA.yaw);
  const se = Math.sin(CAMERA.el);
  const ce = Math.cos(CAMERA.el);
  return [-sy * ce, se, -cy * ce];
}

function distanciaDaCamera(campo) {
  return 6.3 / Math.tan(campo / 2) * CAMERA.zoom;      // personagem com cerca de 15% da altura da tela
}

// Encurta rápido ao bater e volta devagar (2,5 por s).
function encurtarCameraAteObstaculo(dt) {
  const pedida = distanciaDaCamera(CAMERA.campo);
  const livre = distanciaLivreDaCamera(pedida);
  const velocidade = livre < CAMERA.distanciaLivre ? 40 : 2.5;
  CAMERA.distanciaLivre += (livre - CAMERA.distanciaLivre) * (1 - Math.exp(-dt * velocidade));
  CAMERA.distanciaLivre = Math.min(CAMERA.distanciaLivre, pedida);
}

function camera(aspecto, campo) {
  const alvo = alvoDaCamera();
  const direcao = direcaoDaCamera();
  const olho = alvo.map((valor, i) => valor + direcao[i] * CAMERA.distanciaLivre);
  olho[1] = Math.max(olho[1], altura(olho[0], olho[2]) + 0.6, 0.65);
  // O olhar fica 10 graus abaixo da elevação da câmera: põe o horizonte em 40% da altura.
  const inclinacao = CAMERA.el - 10 * GRAUS;
  const frente = [Math.sin(CAMERA.yaw) * Math.cos(inclinacao), -Math.sin(inclinacao), Math.cos(CAMERA.yaw) * Math.cos(inclinacao)];
  const vista = olhar(olho, [olho[0] + frente[0], olho[1] + frente[1], olho[2] + frente[2]]);
  const projecao = perspectiva(campo, aspecto, 0.3, 6000);
  projecao[5] = -projecao[5];                          // a linha 0 da textura é o topo
  return { olho, vista, projecao };
}

// ---------- tamanho da célula conforme o desempenho ----------
const ALTURAS_DE_CELULA = [6, 8, 10];
const LIMITE_DO_QUADRO_MS = 33;
const JANELA_DE_QUADROS = 90;
const TEMPO_LENTO_MS = 2000;
const PAUSA_MAXIMA_MS = 500;

// Se a média dos últimos 90 quadros passar de 33 ms por 2 s seguidos, pede a próxima altura de célula.
class ControleDeCelula {
  constructor(alturaInicial) {
    this.altura = alturaInicial;
    this.intervalos = [];
    this.lentoDesde = null;
  }

  recomecar() {
    this.intervalos = [];
    this.lentoDesde = null;
  }

  // Devolve a nova altura quando é hora de subir; senão, null.
  registrar(intervaloMs, agoraMs) {
    if (intervaloMs > PAUSA_MAXIMA_MS) {
      // Aba escondida ou página travada: não conta como lentidão do desenho.
      this.recomecar();
      return null;
    }
    this.intervalos.push(intervaloMs);
    if (this.intervalos.length > JANELA_DE_QUADROS) {
      this.intervalos.shift();
    }
    const media = this.intervalos.reduce((soma, valor) => soma + valor, 0) / this.intervalos.length;
    if (this.intervalos.length < JANELA_DE_QUADROS || media <= LIMITE_DO_QUADRO_MS) {
      this.lentoDesde = null;
      return null;
    }
    this.lentoDesde ??= agoraMs;
    if (agoraMs - this.lentoDesde < TEMPO_LENTO_MS) {
      return null;
    }
    this.recomecar();
    const proxima = ALTURAS_DE_CELULA.find(candidata => candidata > this.altura);
    if (!proxima) {
      return null;
    }
    this.altura = proxima;
    return proxima;
  }
}

// ---------- programa principal ----------
async function iniciar() {
  const tela = document.getElementById('tela');
  const gl = tela.getContext('webgl2', { antialias: false, alpha: false });
  if (!gl) {
    throw new Error('este navegador não tem WebGL2.');
  }
  const parametros = new URLSearchParams(location.search);
  const programas = {
    solido: compilarPrograma(gl, VS_SOLIDO, FS_SOLIDO),
    chao: compilarPrograma(gl, VS_CHAO, FS_CHAO),
    agua: compilarPrograma(gl, VS_CHAO, FS_AGUA),
    ceu: compilarPrograma(gl, VS_CEU, FS_CEU),
  };
  const estatico = construirEstatico().enviar(gl);
  const partes = {};
  for (const [nome, malha] of Object.entries(construirPersonagem())) {
    partes[nome] = malha.enviar(gl);
  }

  // Mapa de altura em R16F: a mesma tabela que `altura()` lê em JS.
  const texturaDoMapa = criarTextura(gl, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, MAPA.texels, MAPA.texels, 0, gl.RED, gl.FLOAT, MAPA_DADOS);
  const chao = criarChao(gl);
  const agua = criarAgua(gl);
  const vaoVazio = gl.createVertexArray();

  const ascii = new Ascii(gl, 1);
  ascii.cobrirTela = true;
  const controleDeCelula = new ControleDeCelula(Number(parametros.get('celula') ?? ALTURAS_DE_CELULA[0]));
  let cena;
  let forma;
  let framebuffer;
  let profundidade;
  let larguraDaCena = 0;
  let alturaDaCena = 0;
  let campo = 48 * GRAUS;
  let dpr = 1;

  function ajustar() {
    dpr = Math.min(devicePixelRatio, 3);
    tela.width = Math.round(innerWidth * dpr);
    tela.height = Math.round(innerHeight * dpr);
    tela.style.width = `${innerWidth}px`;
    tela.style.height = `${innerHeight}px`;
    ascii.alturaCelulaFixa = Math.round(controleDeCelula.altura * dpr);
    ascii.ajustar(tela.width, tela.height, dpr);
    if (framebuffer) {
      gl.deleteTexture(cena.textura);
      gl.deleteTexture(forma.textura);
      gl.deleteFramebuffer(framebuffer);
      gl.deleteRenderbuffer(profundidade);
    }
    // Uma amostra por texel: 4 x 6 texels por célula, sem filtrar.
    larguraDaCena = ascii.colunas * 4;
    alturaDaCena = ascii.linhas * 6;
    cena = alvoDeCor(gl, larguraDaCena, alturaDaCena);
    forma = alvoDeCor(gl, larguraDaCena, alturaDaCena);
    profundidade = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, profundidade);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, larguraDaCena, alturaDaCena);
    framebuffer = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, cena.textura, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, forma.textura, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, profundidade);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    // Em pé, abre o campo vertical para manter a largura útil.
    const aspecto = tela.width / tela.height;
    campo = limitar(2 * Math.atan(Math.tan(24 * GRAUS) * 1.287 / aspecto), 48 * GRAUS, 80 * GRAUS);
    CAMERA.campo = campo;
  }
  ajustar();
  addEventListener('resize', ajustar);
  CAMERA.distanciaLivre = distanciaLivreDaCamera(distanciaDaCamera(campo));

  const sombras = new Float32Array(32 * 4);
  const pegadasNaGpu = new Float32Array(MAXIMO_DE_PEGADAS * 4);

  // Quem projeta sombra: o personagem e as rochas e árvores mais próximas.
  function atualizarSombras() {
    const lista = [{ x: J.x, z: J.z, r: 0.34, h: 1.8 }];
    for (const pedra of PEDRAS) {
      lista.push({ x: pedra.x, z: pedra.z, r: pedra.r * 0.85, h: pedra.h * 0.95 });
    }
    for (const arvore of ARVORES) {
      const copa = arvore.tipo === 'arvore';
      lista.push({ x: arvore.x, z: arvore.z, r: (copa ? 0.8 : 0.7) * arvore.escala, h: (copa ? 3.2 : 0.9) * arvore.escala });
    }
    lista.sort((a, b) => Math.hypot(a.x - J.x, a.z - J.z) - Math.hypot(b.x - J.x, b.z - J.z));
    const quantidade = Math.min(32, lista.length);
    for (let i = 0; i < quantidade; i++) {
      sombras.set([lista[i].x, lista[i].z, lista[i].r, lista[i].h], i * 4);
    }
    return quantidade;
  }

  function atualizarPegadas() {
    pegadasNaGpu.fill(0);
    for (let i = 0; i < MAXIMO_DE_PEGADAS; i++) {
      const pegada = PEGADAS[i];
      pegadasNaGpu.set(pegada ? [pegada.x, pegada.z, pegada.rumo, pegada.idade] : [1e5, 1e5, 0, 99], i * 4);
    }
  }

  function quadro(agora) {
    const aspecto = larguraDaCena / alturaDaCena;
    const { olho, vista, projecao } = camera(aspecto, campo);
    const vp = multiplicar(projecao, vista.matriz);
    const quantidadeDeSombras = atualizarSombras();
    atualizarPegadas();
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.viewport(0, 0, larguraDaCena, alturaDaCena);
    gl.clearColor(0, 0, 0, 0);
    gl.clearDepth(1);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const comuns = programa => {
      gl.uniform3fv(programa.local('olho'), olho);
      gl.uniform3fv(programa.local('sol'), SOL);
      gl.uniform1f(programa.local('tempo'), agora);
    };
    const ligarMapa = programa => {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texturaDoMapa);
      gl.uniform1i(programa.local('mapa'), 0);
      gl.uniform4f(programa.local('mapaInfo'), MAPA.x0, MAPA.z0, MAPA.tamanho, MAPA.texels);
      gl.uniform4fv(programa.local('sombras'), sombras);
      gl.uniform1i(programa.local('quantidadeDeSombras'), quantidadeDeSombras);
    };

    // Céu: tela cheia, por direção.
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    let programa = programas.ceu;
    programa.usar();
    comuns(programa);
    gl.uniform3fv(programa.local('direcaoCamera'), vista.frente);
    gl.uniform3fv(programa.local('direitaCamera'), vista.lado);
    gl.uniform3fv(programa.local('cimaCamera'), vista.cima);
    gl.uniform2f(programa.local('tamanhoCampo'), Math.tan(campo / 2) * aspecto, Math.tan(campo / 2));
    gl.uniform1f(programa.local('vento'), VENTO_DAS_NUVENS);
    gl.bindVertexArray(vaoVazio);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);

    programa = programas.chao;
    programa.usar();
    comuns(programa);
    ligarMapa(programa);
    gl.uniformMatrix4fv(programa.local('vp'), false, vp);
    gl.uniform4fv(programa.local('pegadas'), pegadasNaGpu);
    gl.bindVertexArray(chao.vao);
    gl.drawElements(gl.TRIANGLES, chao.indices, gl.UNSIGNED_INT, 0);

    programa = programas.solido;
    programa.usar();
    comuns(programa);
    gl.uniformMatrix4fv(programa.local('vp'), false, vp);
    gl.uniformMatrix4fv(programa.local('modelo'), false, identidade());
    gl.uniform1f(programa.local('envolver'), 0.10);
    gl.bindVertexArray(estatico.vao);
    gl.drawArrays(gl.TRIANGLES, 0, estatico.quantidade);
    gl.uniform1f(programa.local('envolver'), 0.55);                // o personagem leva luz ao redor, para as costas não ficarem na sombra
    for (const { malha, matriz } of poseDoPersonagem(partes)) {
      gl.uniformMatrix4fv(programa.local('modelo'), false, matriz);
      gl.bindVertexArray(malha.vao);
      gl.drawArrays(gl.TRIANGLES, 0, malha.quantidade);
    }

    programa = programas.agua;
    programa.usar();
    comuns(programa);
    ligarMapa(programa);
    gl.uniformMatrix4fv(programa.local('vp'), false, vp);
    gl.bindVertexArray(agua.vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
    gl.disable(gl.DEPTH_TEST);
    ascii.desenhar(cena, forma);
  }

  ligarEntrada(tela);
  const textoDaDica = document.getElementById('dica');
  textoDaDica.textContent = ENTRADA.toque
    ? 'Arraste à esquerda para andar, à direita para girar a câmera. Segure “correr” para correr.'
    : 'WASD ou setas andam, Shift corre. Arraste com o mouse para girar a câmera.';
  textoDaDica.hidden = false;

  // O laço usa passo fixo de 1/60 s e desenha a cada quadro. `pausado` e `relogio` servem aos testes.
  const mundo = { gl, ascii, quadro, passo, controleDeCelula, pausado: false, relogio: 0, quadros: 0, tempos: [] };
  Object.defineProperties(mundo, {
    cena: { get: () => cena },
    forma: { get: () => forma },
    framebuffer: { get: () => framebuffer },
    largura: { get: () => larguraDaCena },
    altura: { get: () => alturaDaCena },
    campo: { get: () => campo },
    dpr: { get: () => dpr },
  });
  let ultimo = null;
  let acumulado = 0;
  function laco(agora) {
    // O primeiro quadro pode ter hora anterior ao fim da preparação: sem isso, o tempo começa negativo e o mundo congela.
    const intervalo = ultimo === null ? 0 : Math.max(0, agora - ultimo);
    ultimo = agora;
    if (!mundo.pausado) {
      acumulado += Math.min(0.1, intervalo / 1000);
      while (acumulado >= 1 / 60) {
        passo(1 / 60);
        acumulado -= 1 / 60;
      }
      mundo.relogio += Math.min(0.1, intervalo / 1000);
    }
    if (ENTRADA.moveu) {
      textoDaDica.hidden = true;
    }
    quadro(mundo.relogio);
    mundo.quadros++;
    mundo.tempos.push(intervalo);
    if (mundo.tempos.length > 240) {
      mundo.tempos.shift();
    }
    if (controleDeCelula.registrar(intervalo, agora)) {
      ajustar();
    }
    requestAnimationFrame(laco);
  }
  requestAnimationFrame(laco);
  return mundo;
}

function alvoDeCor(gl, largura, altura) {
  const textura = criarTextura(gl, gl.NEAREST);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, largura, altura, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  return { textura, largura, altura };
}

// Malha do chão: uma grade de 300 x 300 sobre o mapa, na altura do relevo.
function criarChao(gl) {
  const lado = 300;
  const passo = MAPA.tamanho / lado;
  const vertices = new Float32Array((lado + 1) * (lado + 1) * 3);
  for (let j = 0; j <= lado; j++) {
    for (let i = 0; i <= lado; i++) {
      const x = MAPA.x0 + i * passo;
      const z = MAPA.z0 + j * passo;
      vertices.set([x, altura(x, z), z], (j * (lado + 1) + i) * 3);
    }
  }
  const indices = new Uint32Array(lado * lado * 6);
  let k = 0;
  for (let j = 0; j < lado; j++) {
    for (let i = 0; i < lado; i++) {
      const a = j * (lado + 1) + i;
      const c = a + lado + 1;
      indices.set([a, c, a + 1, a + 1, c, c + 1], k);
      k += 6;
    }
  }
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  return { vao, indices: indices.length };
}

// O mar: um plano enorme, cortado pelo relevo no shader.
function criarAgua(gl) {
  const metade = 9000;
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  const cantos = [-metade, 0.05, -metade + 400, metade, 0.05, -metade + 400, -metade, 0.05, metade + 400, metade, 0.05, metade + 400];
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(cantos), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  return { vao };
}

// ---------- entrada ----------
function soltarTudo() {
  ENTRADA.teclas.clear();
  ENTRADA.joystick.x = 0;
  ENTRADA.joystick.y = 0;
  ENTRADA.correr = false;
  document.getElementById('correr').classList.remove('ativo');
  document.getElementById('pino').style.display = 'none';
  ENTRADA.dedoDoJoystick = null;
  ENTRADA.arrasto = null;
}

function ligarEntrada(tela) {
  const RAIO_DO_JOYSTICK = 54;
  const ZONA_MORTA = 0.14;
  const pino = document.getElementById('pino');
  const botao = document.getElementById('correr');
  ENTRADA.toque = matchMedia('(pointer: coarse)').matches;
  botao.hidden = !ENTRADA.toque;

  // O Shift vem do próprio evento: soltá-lo em qualquer ordem, ou fora da página, nunca deixa o personagem correndo.
  function lerTeclado(evento, apertada) {
    if (evento.shiftKey) {
      ENTRADA.teclas.add('shift');
    } else {
      ENTRADA.teclas.delete('shift');
    }
    const tecla = TECLAS[evento.code];
    if (!tecla) {
      return;
    }
    if (apertada) {
      ENTRADA.teclas.add(tecla);
      evento.preventDefault();
    } else {
      ENTRADA.teclas.delete(tecla);
    }
  }
  addEventListener('keydown', evento => lerTeclado(evento, true));
  addEventListener('keyup', evento => lerTeclado(evento, false));
  addEventListener('blur', soltarTudo);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      soltarTudo();
    }
  });

  tela.addEventListener('wheel', evento => {
    evento.preventDefault();
    CAMERA.alvoZoom = limitar(CAMERA.alvoZoom * Math.exp(evento.deltaY * 0.0008), 0.55, 1.5);
  }, { passive: false });

  const girar = (dx, dy) => {
    CAMERA.alvoYaw -= dx * 0.005;
    CAMERA.alvoEl = limitar(CAMERA.alvoEl + dy * 0.004, 2 * GRAUS, 50 * GRAUS);
    ENTRADA.moveu = true;
  };
  let origemDoJoystick = null;
  tela.addEventListener('pointerdown', evento => {
    tela.setPointerCapture(evento.pointerId);
    if (evento.pointerType === 'touch' && evento.clientX < innerWidth / 2) {
      ENTRADA.dedoDoJoystick = evento.pointerId;
      origemDoJoystick = [evento.clientX, evento.clientY];
      pino.style.display = 'block';
      pino.style.left = `${evento.clientX}px`;
      pino.style.top = `${evento.clientY}px`;
    } else {
      ENTRADA.arrasto = { id: evento.pointerId, x: evento.clientX, y: evento.clientY };
    }
  });
  tela.addEventListener('pointermove', evento => {
    if (evento.pointerId === ENTRADA.dedoDoJoystick) {
      const dx = (evento.clientX - origemDoJoystick[0]) / RAIO_DO_JOYSTICK;
      const dy = (evento.clientY - origemDoJoystick[1]) / RAIO_DO_JOYSTICK;
      const modulo = Math.hypot(dx, dy);
      const forca = modulo < ZONA_MORTA ? 0 : (Math.min(modulo, 1) - ZONA_MORTA) / (1 - ZONA_MORTA);
      ENTRADA.joystick.x = modulo ? dx / modulo * forca : 0;
      ENTRADA.joystick.y = modulo ? dy / modulo * forca : 0;
      const alcance = modulo > 1 ? 1 / modulo : 1;
      pino.firstElementChild.style.transform = `translate(${dx * alcance * 40}px, ${dy * alcance * 40}px)`;
    } else if (ENTRADA.arrasto && evento.pointerId === ENTRADA.arrasto.id) {
      girar(evento.clientX - ENTRADA.arrasto.x, evento.clientY - ENTRADA.arrasto.y);
      ENTRADA.arrasto.x = evento.clientX;
      ENTRADA.arrasto.y = evento.clientY;
    }
  });
  const soltarDedo = evento => {
    if (evento.pointerId === ENTRADA.dedoDoJoystick) {
      ENTRADA.dedoDoJoystick = null;
      ENTRADA.joystick.x = 0;
      ENTRADA.joystick.y = 0;
      pino.style.display = 'none';
    }
    if (ENTRADA.arrasto && evento.pointerId === ENTRADA.arrasto.id) {
      ENTRADA.arrasto = null;
    }
  };
  tela.addEventListener('pointerup', soltarDedo);
  tela.addEventListener('pointercancel', soltarDedo);

  botao.addEventListener('pointerdown', evento => {
    evento.preventDefault();
    botao.setPointerCapture(evento.pointerId);
    ENTRADA.correr = true;
    botao.classList.add('ativo');
  });
  const largarBotao = () => {
    ENTRADA.correr = false;
    botao.classList.remove('ativo');
  };
  botao.addEventListener('pointerup', largarBotao);
  botao.addEventListener('pointercancel', largarBotao);
  botao.addEventListener('lostpointercapture', largarBotao);
  for (const nome of ['gesturestart', 'touchmove']) {
    document.addEventListener(nome, evento => evento.preventDefault(), { passive: false });
  }
}

const mundoPronto = iniciar();
mundoPronto.then(mundo => {
  window.mundo = mundo;
}).catch(erro => {
  const aviso = document.getElementById('erro');
  aviso.textContent = `Não foi possível abrir o mundo: ${erro.message}`;
  aviso.hidden = false;
  console.error(erro);
});
