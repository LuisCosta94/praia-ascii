'use strict';
// O mundo jogável: personagem, câmera, entrada e o laço que entrega cada quadro ao ascii.js.
// Usa mundo-formas.js (dados e malhas) e mundo-luz.js (shaders).

// ---------- estado: personagem, câmera, entrada ----------
const J = { x: 0, z: 0, vx: 0, vz: 0, rumo: 0, fase: 0, anda: 0, corre: 0, tempo: 0, distanciaDoPasso: 0, lado: 1 };
const CAMERA = { yaw: 0, el: 15 * GRAUS, zoom: 1, sobe: 0, restricoes: [], alvoYaw: 0, alvoEl: 15 * GRAUS, alvoZoom: 1, distanciaLivre: 99, campo: 48 * GRAUS };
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
const MAXIMO_DE_SOMBRAS = 20;

// Distância assinada ao espaço livre: negativa onde o personagem não pode estar. Rocha, penhasco, árvore e barco
// entram pela malha que é desenhada (ver SOLIDOS).
function sdfLivre(x, z) {
  let d = Math.min(x - LIMITE.x0, LIMITE.x1 - x, z - LIMITE.z0, LIMITE.z1 - z);
  d = Math.min(d, (altura(x, z) - TORNOZELO) / 0.07);
  return Math.min(d, distanciaAoSolido(x, z) - CORPO.raio);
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
    // Numa quina as correções se somam para lados diferentes: o quadro anda no máximo o que a velocidade permite e 2 cm.
    // Quem já está dentro de um sólido fica livre do limite, para conseguir sair.
    const maximo = sdfLivre(J.x, J.z) >= 0 ? Math.hypot(J.vx, J.vz) * dt + 0.02 : Infinity;
    const proporcao = Math.min(1, maximo / Math.hypot(novoX - J.x, novoZ - J.z));
    novoX = misturar(J.x, novoX, proporcao);
    novoZ = misturar(J.z, novoZ, proporcao);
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
    J.rumo += limitar(diferenca * (1 - Math.exp(-dt * 9)), -0.12, 0.12);   // numa quina o rumo da parede muda de lado: sem chicote
  }
  J.anda += (limitar(v / VELOCIDADE.anda, 0, 1.8) - J.anda) * (1 - Math.exp(-dt * 10));
  J.corre += ((v > VELOCIDADE.anda * 1.25 ? 1 : 0) - J.corre) * (1 - Math.exp(-dt * 8));
  J.fase += dt / misturar(CICLO_DO_PASSO.anda, CICLO_DO_PASSO.corre, J.corre) * (J.anda > 0.05 ? 1 : 0);
  J.tempo += dt;
  deixarPegadas(andou, dt);

  moverCamera(dt);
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
    // Braço um pouco aberto, para se ver o vão entre ele e o corpo.
    const superior = multiplicar(multiplicar(ombro, girarZ(Math.sign(x) * 0.17)), balancar(-sinal * passoDosBracos + folga));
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
    ...braco(-0.32, esquerda),
    ...braco(0.32, direita),
  ];
}

// ---------- câmera ----------
// A câmera só desvia de terreno, rocha, penhasco, barco e água. Árvores, moitas e o que ainda estiver na frente
// enquanto ela se move são recortados pelo shader, então ela nunca precisa saltar.
const DISTANCIA_MINIMA = 3;
// Máximo por quadro de 1/60 s, em metros em relação ao personagem. Os três são perpendiculares: somam menos de 0,5 m.
const PASSO_DA_CAMERA = { giro: 0.4, subida: 0.2, distancia: 0.2 };
// Quando o passo normal poria o olho num sólido: junto do giro cabe um escape curto; sem o giro, um longo.
const ESCAPE = { comGiro: 0.25, semGiro: 0.45 };
// Por quanto tempo um obstáculo continua valendo depois de sair do raio. Sem isso, cada saliência do penhasco que
// passa atrás do personagem encurta a câmera e a solta de novo, como um zoom pulsando.
const MEMORIA_DA_CAMERA = 4;

// Anda do personagem à câmera e devolve a distância livre: a maior em que o raio não cruza um sólido
// e a própria câmera fica a 30 cm dele, nunca menos que DISTANCIA_MINIMA.
function distanciaLivreDaCamera(distancia, elevacao) {
  const alvo = alvoDaCamera();
  const direcao = direcaoDaCamera(elevacao);
  let livre = DISTANCIA_MINIMA;
  for (let t = 0.3; t <= distancia; t += 0.15) {
    const x = alvo[0] + direcao[0] * t;
    const y = alvo[1] + direcao[1] * t;
    const z = alvo[2] + direcao[2] * t;
    if (raioBate(x, y, z)) {
      break;
    }
    if (!cameraBate(x, y, z)) {
      livre = Math.max(livre, t);
    }
  }
  return livre;
}

function raioBate(x, y, z) {
  return y < Math.max(altura(x, z), 0.05) + 0.1 || solidoNaCamera(x, y, z, false);
}

function cameraBate(x, y, z) {
  return y < Math.max(altura(x, z), 0.05) + 0.5 || y < 0.6 || solidoNaCamera(x, y, z, true);
}

// Se algo ficaria entre a câmera e o personagem, a câmera sobe por cima dele em vez de colar nas costas.
function subidaDaCamera(pedida) {
  let melhor = { extra: 0, livre: 0 };
  for (let extra = 0; CAMERA.el + extra <= 85 * GRAUS; extra += 3 * GRAUS) {
    const livre = distanciaLivreDaCamera(pedida, CAMERA.el + extra);
    if (livre >= pedida * 0.85) {
      return extra;
    }
    if (livre > melhor.livre) {
      melhor = { extra, livre };
    }
  }
  return melhor.extra;
}

function alvoDaCamera() {
  return [J.x, Math.max(altura(J.x, J.z), TORNOZELO) + 1.3, J.z];
}

function elevacaoDaCamera() {
  return CAMERA.el + CAMERA.sobe;
}

function direcaoDaCamera(elevacao = elevacaoDaCamera(), yaw = CAMERA.yaw) {
  const sy = Math.sin(yaw);
  const cy = Math.cos(yaw);
  const se = Math.sin(elevacao);
  const ce = Math.cos(elevacao);
  return [-sy * ce, se, -cy * ce];
}

function distanciaDaCamera(campo) {
  return 6.3 / Math.tan(campo / 2) * CAMERA.zoom;      // personagem com cerca de 15% da altura da tela
}

// Onde a câmera quer estar: sobe para escapar do obstáculo e, se não houver saída, encurta. Vale a pior restrição dos
// últimos segundos com a mesma vista.
function destinoDaCamera() {
  const pedida = distanciaDaCamera(CAMERA.campo);
  const agora = { tempo: J.tempo, yaw: CAMERA.yaw, el: CAMERA.el, sobe: subidaDaCamera(pedida), livre: Infinity };
  CAMERA.restricoes = CAMERA.restricoes.filter(r => agora.tempo - r.tempo < MEMORIA_DA_CAMERA && Math.abs(r.yaw - agora.yaw) < 0.2 && Math.abs(r.el - agora.el) < 0.05);
  CAMERA.restricoes.push(agora);
  const sobe = Math.max(...CAMERA.restricoes.map(r => r.sobe));
  const livre = distanciaLivreDaCamera(pedida, CAMERA.el + sobe);
  if (livre < pedida - 0.2) {
    agora.livre = livre;
  }
  return { sobe, distancia: Math.min(pedida, ...CAMERA.restricoes.map(r => r.livre)) };
}

function posicaoDoOlho(yaw, elevacao, distancia) {
  const alvo = alvoDaCamera();
  const direcao = direcaoDaCamera(elevacao, yaw);
  const olho = alvo.map((valor, i) => valor + direcao[i] * distancia);
  olho[1] = Math.max(olho[1], altura(olho[0], olho[2]) + 0.6, 0.65);
  return olho;
}

const olhoBate = (yaw, elevacao, distancia) => raioBate(...posicaoDoOlho(yaw, elevacao, distancia));

// Põe a câmera direto no destino, sem transição: só para o primeiro quadro.
function assentarCamera() {
  CAMERA.restricoes = [];
  const destino = destinoDaCamera();
  let elevacao = CAMERA.el + destino.sobe;
  while (elevacao < 85 * GRAUS && olhoBate(CAMERA.yaw, elevacao, destino.distancia)) {
    elevacao += 3 * GRAUS;
  }
  CAMERA.sobe = elevacao - CAMERA.el;
  CAMERA.distanciaLivre = destino.distancia;
}

// Segue os alvos da entrada e o destino, sempre com velocidade máxima. Se o passo levaria o olho para dentro de um
// sólido, escapa aproximando ou subindo, e em último caso desfaz o giro do quadro.
function moverCamera(dt) {
  const quadros = dt * 60;
  const antes = { yaw: CAMERA.yaw, elevacao: elevacaoDaCamera(), distancia: CAMERA.distanciaLivre };
  const raio = Math.max(antes.distancia, DISTANCIA_MINIMA);
  const ate = (delta, maximo) => limitar(delta, -maximo, maximo);
  const aproximar = (valor, alvo, velocidade) => (alvo - valor) * (1 - Math.exp(-dt * velocidade));
  // A câmera suaviza os alvos; soltar a entrada não deixa deriva, porque os alvos só mudam com entrada.
  CAMERA.yaw += ate(aproximar(CAMERA.yaw, CAMERA.alvoYaw, 12), PASSO_DA_CAMERA.giro * quadros / raio);
  CAMERA.el += aproximar(CAMERA.el, CAMERA.alvoEl, 12);
  CAMERA.zoom += aproximar(CAMERA.zoom, CAMERA.alvoZoom, 12);

  const destino = destinoDaCamera();
  const alvoEl = CAMERA.el + destino.sobe;
  let elevacao = antes.elevacao + ate(aproximar(antes.elevacao, alvoEl, alvoEl > antes.elevacao ? 4 : 1.5), PASSO_DA_CAMERA.subida * quadros / raio);
  let distancia = antes.distancia + ate(aproximar(antes.distancia, destino.distancia, destino.distancia < antes.distancia ? 4 : 2.5), PASSO_DA_CAMERA.distancia * quadros);
  if (olhoBate(CAMERA.yaw, elevacao, distancia)) {
    const saidas = yaw => {
      const escape = (yaw === antes.yaw ? ESCAPE.semGiro : ESCAPE.comGiro) * quadros;
      return [
        [antes.elevacao, Math.max(DISTANCIA_MINIMA, antes.distancia - escape)],
        [Math.min(85 * GRAUS, antes.elevacao + escape / raio), antes.distancia],
        [antes.elevacao, antes.distancia],
      ].map(([e, d]) => [yaw, e, d]);
    };
    const opcoes = [...saidas(CAMERA.yaw), ...saidas(antes.yaw)];
    const saida = opcoes.find(([y, e, d]) => !olhoBate(y, e, d)) ?? opcoes[4];
    [CAMERA.yaw, elevacao, distancia] = saida;
  }
  CAMERA.sobe = elevacao - CAMERA.el;
  CAMERA.distanciaLivre = distancia;
}

function camera(aspecto, campo) {
  const olho = posicaoDoOlho(CAMERA.yaw, elevacaoDaCamera(), CAMERA.distanciaLivre);
  // O olhar fica 10 graus abaixo da elevação da câmera: põe o horizonte em 40% da altura.
  const inclinacao = elevacaoDaCamera() - 10 * GRAUS;
  const frente = [Math.sin(CAMERA.yaw) * Math.cos(inclinacao), -Math.sin(inclinacao), Math.cos(CAMERA.yaw) * Math.cos(inclinacao)];
  const vista = olhar(olho, [olho[0] + frente[0], olho[1] + frente[1], olho[2] + frente[2]]);
  const projecao = perspectiva(campo, aspecto, 0.3, 6000);
  projecao[5] = -projecao[5];                          // a linha 0 da textura é o topo
  return { olho, vista, projecao };
}

// ---------- qualidade conforme o desempenho ----------
// Do melhor ao mais leve: altura da célula em pixels CSS e fração da resolução da cena (a escala 0,5 custa um quarto
// dos pixels e quase não muda o desenho: cada zona de 2 x 3 de uma célula continua lendo um texel).
const NIVEIS_DE_QUALIDADE = [{ altura: 6, escala: 1 }, { altura: 6, escala: 0.5 }, { altura: 8, escala: 0.5 }, { altura: 10, escala: 0.5 }];
const LIMITE_DO_QUADRO_MS = 40;                  // abaixo de 25 quadros por segundo; um aparelho travado em 30 não é lento
const TEMPO_LENTO_MS = 2000;
const PAUSA_MS = 3000;
const QUADROS_IGNORADOS = 2;                     // depois de uma troca, o primeiro quadro paga a realocação

// Se a média dos quadros dos últimos 2 s passar de 40 ms, pede o próximo nível. Aba escondida não é lentidão:
// quem escuta `visibilitychange` chama `recomecar`.
class ControleDeQualidade {
  constructor(nivel = 0) {
    this.nivel = nivel;
    this.recomecar();
  }

  get qualidade() {
    return NIVEIS_DE_QUALIDADE[this.nivel];
  }

  recomecar() {
    this.amostras = [];
    this.inicio = null;
    this.ignorar = QUADROS_IGNORADOS;
  }

  // Devolve o novo nível quando é hora de baixar; senão, null.
  registrar(intervaloMs, agoraMs) {
    if (intervaloMs > PAUSA_MS) {                  // parada de segundos (aba em segundo plano, depurador), não lentidão
      this.recomecar();
      return null;
    }
    if (this.ignorar > 0) {
      this.ignorar--;
      return null;
    }
    this.inicio ??= agoraMs;
    this.amostras.push([agoraMs, intervaloMs]);
    while (agoraMs - this.amostras[0][0] > TEMPO_LENTO_MS) {
      this.amostras.shift();
    }
    const media = this.amostras.reduce((soma, [, intervalo]) => soma + intervalo, 0) / this.amostras.length;
    if (agoraMs - this.inicio < TEMPO_LENTO_MS || media <= LIMITE_DO_QUADRO_MS || this.nivel === NIVEIS_DE_QUALIDADE.length - 1) {
      return null;
    }
    this.nivel++;
    this.recomecar();
    return this.nivel;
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
    nuvens: compilarPrograma(gl, VS_CEU, FS_NUVENS),
  };
  const estatico = ESTATICO.enviar(gl);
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
  const texturaDasNuvens = pintarNuvens(gl, programas.nuvens, vaoVazio);

  const ascii = new Ascii(gl, 1, { materiais: MATERIAIS_MUNDO, esticar: true, respiro: [0.25, 0.14], brilhoFundo: 0.46, brilhoFundoEscuro: 0.14, saturacao: 1.0, divisaoExata: true });
  ascii.cobrirTela = true;
  const nivelInicial = Math.max(0, NIVEIS_DE_QUALIDADE.findIndex(n => n.altura >= Number(parametros.get('celula') ?? 0)));
  const controle = new ControleDeQualidade(nivelInicial);
  let cena;
  let forma;
  let framebuffer;
  let profundidade;
  let larguraDaCena = 0;
  let alturaDaCena = 0;
  let texelsPorCelula = [4, 6];
  let campo = 48 * GRAUS;
  let dpr = 1;

  function ajustar() {
    dpr = Math.min(devicePixelRatio, 3);
    // Escrever o tamanho apaga o canvas, mesmo sem mudança: só quando muda, para não piscar preto.
    const [larguraTela, alturaTela] = [Math.round(innerWidth * dpr), Math.round(innerHeight * dpr)];
    if (tela.width !== larguraTela || tela.height !== alturaTela) {
      tela.width = larguraTela;
      tela.height = alturaTela;
    }
    tela.style.width = `${innerWidth}px`;
    tela.style.height = `${innerHeight}px`;
    ascii.alturaCelulaFixa = Math.round(controle.qualidade.altura * dpr);
    ascii.ajustar(tela.width, tela.height, dpr);
    if (framebuffer) {
      gl.deleteTexture(cena.textura);
      gl.deleteTexture(forma.textura);
      gl.deleteFramebuffer(framebuffer);
      gl.deleteRenderbuffer(profundidade);
    }
    // Uma amostra por texel: 4 x 6 texels por célula (2 x 3 na escala 0,5), sem filtrar.
    texelsPorCelula = [4 * controle.qualidade.escala, 6 * controle.qualidade.escala];
    larguraDaCena = ascii.colunas * texelsPorCelula[0];
    alturaDaCena = ascii.linhas * texelsPorCelula[1];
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
  // A escolha da pessoa vale mais que a célula do controle de qualidade, que passa a mexer só na resolução da cena.
  ligarTamanhoDasLetras(ascii, () => {
    ajustar();
    controle.recomecar();
  });
  assentarCamera();

  const sombras = new Float32Array(MAXIMO_DE_SOMBRAS * 4);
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
    const quantidade = Math.min(MAXIMO_DE_SOMBRAS, lista.length);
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
    // O aspecto é o da grade na tela: a célula nem sempre tem os 2 x 3 dos texels (3 x 4, 5 x 8), e a imagem esticaria.
    const aspecto = (ascii.colunas * ascii.larguraCelula) / (ascii.linhas * ascii.alturaCelula);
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
      gl.uniform2fv(programa.local('celulaTexels'), texelsPorCelula);
    };
    const ligarMapa = programa => {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texturaDoMapa);
      gl.uniform1i(programa.local('mapa'), 0);
      gl.uniform4f(programa.local('mapaInfo'), MAPA.x0, MAPA.z0, MAPA.tamanho, MAPA.texels);
      gl.uniform4fv(programa.local('sombras'), sombras);
      gl.uniform1i(programa.local('quantidadeDeSombras'), quantidadeDeSombras);
    };

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.disable(gl.CULL_FACE);
    let programa;

    // A água vai antes do chão: onde ela cobre, o chão falha no teste de profundidade e o fragmento caro não roda.
    programa = programas.agua;
    programa.usar();
    comuns(programa);
    ligarMapa(programa);
    gl.uniformMatrix4fv(programa.local('vp'), false, vp);
    gl.bindVertexArray(agua.vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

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
    gl.uniform3f(programa.local('centroDoPersonagem'), J.x, Math.max(altura(J.x, J.z), TORNOZELO) + 0.95, J.z);
    gl.bindVertexArray(estatico.vao);
    gl.uniform1i(programa.local('recortar'), 1);
    gl.drawArrays(gl.TRIANGLES, 0, ESTATICO.vegetacao);
    gl.uniform1i(programa.local('recortar'), 2);
    gl.drawArrays(gl.TRIANGLES, ESTATICO.vegetacao, estatico.quantidade - ESTATICO.vegetacao);
    gl.uniform1i(programa.local('recortar'), 0);
    gl.uniform1f(programa.local('envolver'), 0.55);                // o personagem leva luz ao redor, para as costas não ficarem na sombra
    for (const { malha, matriz } of poseDoPersonagem(partes)) {
      gl.uniformMatrix4fv(programa.local('modelo'), false, matriz);
      gl.bindVertexArray(malha.vao);
      gl.drawArrays(gl.TRIANGLES, 0, malha.quantidade);
    }

    // Céu por último, só onde nada foi desenhado (profundidade 1): o fragmento caro não roda sob o chão e o mar.
    gl.depthFunc(gl.LEQUAL);
    programa = programas.ceu;
    programa.usar();
    comuns(programa);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texturaDasNuvens);
    gl.uniform1i(programa.local('nuvens'), 0);
    gl.uniform3fv(programa.local('direcaoCamera'), vista.frente);
    gl.uniform3fv(programa.local('direitaCamera'), vista.lado);
    gl.uniform3fv(programa.local('cimaCamera'), vista.cima);
    gl.uniform2f(programa.local('tamanhoCampo'), Math.tan(campo / 2) * aspecto, Math.tan(campo / 2));
    gl.uniform1f(programa.local('vento'), VENTO_DAS_NUVENS);
    gl.bindVertexArray(vaoVazio);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.disable(gl.DEPTH_TEST);
    ascii.desenhar(cena, forma);
  }

  ligarEntrada(tela);
  const textoDaDica = document.getElementById('dica');
  textoDaDica.textContent = ENTRADA.toque
    ? 'Arraste à esquerda para andar, à direita para girar a câmera. Segure “correr” para correr. A− e A+ mudam as letras.'
    : 'WASD ou setas andam, Shift corre. Arraste com o mouse para girar a câmera. [ e ] mudam o tamanho das letras.';
  textoDaDica.hidden = false;

  // O laço usa passo fixo de 1/60 s e desenha a cada quadro. `pausado` e `relogio` servem aos testes.
  const mundo = { gl, ascii, quadro, passo, controle, pausado: false, relogio: 0, quadros: 0, tempos: [] };
  Object.defineProperties(mundo, {
    cena: { get: () => cena },
    forma: { get: () => forma },
    framebuffer: { get: () => framebuffer },
    largura: { get: () => larguraDaCena },
    altura: { get: () => alturaDaCena },
    campo: { get: () => campo },
    dpr: { get: () => dpr },
    texels: { get: () => texelsPorCelula },
  });
  let ultimo = null;
  let acumulado = 0;
  document.addEventListener('visibilitychange', () => {
    ultimo = null;                                 // a aba escondida não conta como quadro lento
    controle.recomecar();
  });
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
    if (controle.registrar(intervalo, agora)) {
      ajustar();
    }
    requestAnimationFrame(laco);
  }
  requestAnimationFrame(laco);
  return mundo;
}

// Pinta o mapa de nuvens uma vez: azimute de 0 a 2 pi na horizontal, elevação de 0 a ELEVACAO_DAS_NUVENS na vertical.
function pintarNuvens(gl, programa, vaoVazio) {
  const largura = Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE));
  const altura = largura / 8;
  const textura = criarTextura(gl, gl.LINEAR, gl.REPEAT);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, largura, altura, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  const framebuffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, textura, 0);
  gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
  gl.viewport(0, 0, largura, altura);
  gl.disable(gl.DEPTH_TEST);
  programa.usar();
  gl.uniform3fv(programa.local('olho'), [0, 0, 0]);
  gl.uniform3fv(programa.local('sol'), SOL);
  gl.uniform1f(programa.local('tempo'), 0);
  gl.uniform2fv(programa.local('celulaTexels'), [4, 6]);
  gl.bindVertexArray(vaoVazio);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.deleteFramebuffer(framebuffer);
  return textura;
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
