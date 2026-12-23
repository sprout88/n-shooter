// 진화 실험실: 작은 신경망이 플레이어를 조종하고, 유전 알고리즘이 세대마다 더 잘 싸우는 신경망을 골라 냅니다

/* ───────── 신경망 ─────────
   입력(보는 것) → 중간층 → 출력(하는 것)의 3층입니다. 값은 모두 플레이어가 바라보는 방향을 기준으로 합니다.
   유전자는 모든 연결의 세기를 한 줄로 늘어놓은 숫자 배열입니다. */
const BRAIN = {
  hidden: 12,                                 // 중간층 뉴런 수
  population: 40, elite: 4,                   // 한 세대의 개체 수, 그대로 다음 세대로 넘기는 상위 개체 수
  games: 4, seconds: 30,                      // 개체 하나를 평가하는 판 수, 한 판의 제한 시간
  mutateRate: 0.1, mutateSize: 0.35,          // 유전자 하나가 변이할 확률과 변이의 크기
};
const SENSES = [
  ...[1, 2, 3].flatMap(n => [`적${n} 좌우`, `적${n} 앞뒤`, `적${n} 가까움`, `적${n} 돌격형`, `적${n} 고정형`, `적${n} 경직`, `적${n} 가려짐`]),
  ...[1, 2].flatMap(n => [`총알${n} 좌우`, `총알${n} 앞뒤`, `총알${n} 가까움`, `총알${n} 빗나감`, `총알${n} 유도`]),
  ...[1, 2].flatMap(n => [`엄폐물${n} 좌우`, `엄폐물${n} 앞뒤`, `엄폐물${n} 가까움`]),
  '벽 앞', '벽 오른쪽', '벽 뒤', '벽 왼쪽', '체력',
];
const ACTS = ['앞뒤 이동', '좌우 이동', '몸 돌리기', '발사'];
const GENES = (SENSES.length + 1) * BRAIN.hidden + (BRAIN.hidden + 1) * ACTS.length;   // +1은 편향
const BRAIN_KEY = 'n-shooter-lab.brain';

const brain = {
  running: false, demoDone: null,             // 진화 중인지, 시연 한 판이 끝나기를 기다리는 중인지
  view: null,                                 // 방금 계산한 각 뉴런의 값. 그림에 씁니다
};
/* 진화 방식마다 따로 가지는 상태입니다. mind는 지금 실험실의 것을 가리킵니다.
     pop, current   지금 세대의 유전자들, 지금 플레이어를 조종하는 유전자
     generation, history   history는 세대별 { best, mean, wins, … }
   방식이 하는 일(무작위 개체 만들기, 계산, 다음 세대 만들기, 저장)은 KINDS에 모아 둡니다 (fixed는 이 파일, neat는 js/neat.js). */
const newMind = () => ({ pop: [], current: null, generation: 0, history: [] });
const minds = { fixed: newMind(), neat: newMind() };
let mind = minds.fixed;
const KINDS = {};
const kind = () => KINDS[lab.brain] ?? KINDS.fixed;
function useMind(name) {                      // 실험실이 바뀔 때 그 방식의 상태로 갈아탑니다
  mind = minds[name] ?? minds.fixed;
  brain.view = null;
}

// 대략 정규분포를 따르는 난수입니다.
const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 1.2;
const randomGenome = () => Float32Array.from({ length: GENES }, () => gauss() * 0.6);

// 같은 씨앗이면 같은 순서로 나오는 난수입니다. 한 세대의 개체들이 똑같은 판에서 겨루게 합니다.
function seeded(seed) {
  return () => {
    seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// 플레이어가 보는 것을 -1~1 사이의 숫자들로 바꿉니다.
function sense() {
  const input = [];
  const bearing = o => {                      // 바라보는 방향 기준으로 어느 쪽에 있는지
    const a = Math.atan2(o.y - player.y, o.x - player.x) - player.angle;
    return [Math.sin(a), Math.cos(a)];
  };
  const foes = [...enemies].sort((a, b) => dist(a, player) - dist(b, player));
  for (let i = 0; i < 3; i++) {
    const e = foes[i];
    if (e) input.push(...bearing(e), 1 - Math.min(dist(e, player), 600) / 600, e.role === 'rusher' ? 1 : 0,
      ROLES[e.role].still ? 1 : 0, e.stun > 0 ? 1 : 0, hidden(e) ? 1 : 0);   // 가려짐: 엄폐물이 사선을 막고 있음
    else input.push(0, 0, 0, 0, 0, 0, 0);
  }
  const coming = [];                          // 다가오는 적의 총알. 가까운 것부터
  for (const b of bullets) {
    if (b.from !== 'enemy') continue;
    const rx = player.x - b.x, ry = player.y - b.y;
    const along = (rx * b.vx + ry * b.vy) / b.speed, side = (rx * b.vy - ry * b.vx) / b.speed;
    if (along > 0 && along < 400 && Math.abs(side) < 120) coming.push({ b, along, side });
  }
  coming.sort((a, b) => a.along - b.along);
  for (let i = 0; i < 2; i++) {
    const c = coming[i];
    if (c) input.push(...bearing(c.b), 1 - c.along / 400, clamp(c.side / 60, -1, 1), c.b.homing ? 1 : 0);
    else input.push(0, 0, 0, 0, 0);
  }
  const shields = [...covers].sort((a, b) => dist(a, player) - dist(b, player));   // 가까운 엄폐물 둘
  for (let i = 0; i < 2; i++) {
    const o = shields[i];
    if (o) input.push(...bearing(o), 1 - Math.min(dist(o, player), 400) / 400);
    else input.push(0, 0, 0);
  }
  for (let i = 0; i < 4; i++) {               // 앞, 오른쪽, 뒤, 왼쪽으로 벽까지의 거리
    const ux = Math.cos(player.angle + i * TAU / 4), uy = Math.sin(player.angle + i * TAU / 4);
    const tx = ux > 0 ? (world.w - WALL - player.x) / ux : ux < 0 ? (WALL - player.x) / ux : Infinity;
    const ty = uy > 0 ? (world.h - WALL - player.y) / uy : uy < 0 ? (WALL - player.y) / uy : Infinity;
    input.push(1 - Math.min(tx, ty, 300) / 300);
  }
  input.push(player.hp / PLAYER.hp);
  return input;
}

// 유전자에서 연결 하나의 세기를 꺼냅니다. 층마다 뉴런 하나에 (입력 수 + 편향)개가 이어져 있습니다.
const weight1 = (genome, h, i) => genome[h * (SENSES.length + 1) + i];
const weight2 = (genome, o, h) => genome[(SENSES.length + 1) * BRAIN.hidden + o * (BRAIN.hidden + 1) + h];

function forward(genome, input) {
  const hidden = [], out = [];
  for (let h = 0; h < BRAIN.hidden; h++) {
    let sum = weight1(genome, h, SENSES.length);
    for (let i = 0; i < SENSES.length; i++) sum += weight1(genome, h, i) * input[i];
    hidden.push(Math.tanh(sum));
  }
  for (let o = 0; o < ACTS.length; o++) {
    let sum = weight2(genome, o, BRAIN.hidden);
    for (let h = 0; h < BRAIN.hidden; h++) sum += weight2(genome, o, h) * hidden[h];
    out.push(Math.tanh(sum));
  }
  return { input, hidden, out };
}

// 신경망의 출력을 플레이어의 행동으로 옮깁니다. autopilot과 같은 자리에서 불립니다.
function think(dt) {
  const view = brain.view = kind().forward(mind.current, sense());
  const [ahead, right, turn, shoot] = view.out;
  const cos = Math.cos(player.angle), sin = Math.sin(player.angle);
  const mx = cos * ahead - sin * right, my = sin * ahead + cos * right, m = Math.hypot(mx, my);
  pilot.x = m > 0.2 ? mx / Math.max(1, m) : 0;
  pilot.y = m > 0.2 ? my / Math.max(1, m) : 0;
  player.angle += turn * AUTO.turn * dt;
  if (shoot > 0 && player.fireWait <= 0) {
    fire();
  }
}

/* ───────── 진화 ───────── */
// 한 판의 점수입니다. 쓰러뜨린 수가 가장 크고, 살아남기와 정확한 사격, 빠른 승리에 덤을 줍니다.
function fitness() {
  const kills = total - enemies.length;
  return kills * 100 + hits * 10 - shots * 0.5 + Math.max(0, player.hp) * 20
    + (over === 'won' ? 300 + (BRAIN.seconds - clock) * 5 : 0);
}

// 유전자 하나를 정해진 판들에서 화면 없이 돌려 평균 점수를 냅니다.
function evaluate(genome, seeds) {
  let score = 0, wins = 0;
  mind.current = genome;
  for (const seed of seeds) {
    rng = seeded(seed);
    newGame();
    while (!over && clock < BRAIN.seconds) update(1 / 30);
    score += fitness();
    if (over === 'won') wins++;
  }
  return { genome, score: score / seeds.length, wins };
}

// 점수순으로 줄 세운 개체들에서 다음 세대를 만듭니다. 상위는 그대로, 나머지는 두 부모를 섞고 조금 바꿉니다.
function breed(ranked) {
  const pick = () => {                        // 셋을 뽑아 가장 나은 쪽을 부모로
    let best = ranked.length;
    for (let i = 0; i < 3; i++) best = Math.min(best, Math.floor(Math.random() * ranked.length));
    return ranked[best].genome;
  };
  const next = ranked.slice(0, BRAIN.elite).map(r => r.genome);
  while (next.length < BRAIN.population) {
    const a = pick(), b = pick();
    next.push(Float32Array.from(a, (gene, i) => {
      const mixed = Math.random() < 0.5 ? gene : b[i];
      return Math.random() < BRAIN.mutateRate ? mixed + gauss() * BRAIN.mutateSize : mixed;
    }));
  }
  return next;
}

async function evolve() {
  if (brain.running || batching) return;
  if (!count(composition())) { $('evolveStatus').textContent = '적이 없습니다. 오른쪽 패널에서 적의 수를 올린 뒤 시작하세요.'; return; }
  brain.running = true;
  $('evolve').textContent = '멈춤';
  const pause = () => new Promise(done => setTimeout(done));
  while (brain.running) {
    batching = quiet = true;
    clearTimeout(resultTimer);
    const seeds = Array.from({ length: BRAIN.games }, () => Math.floor(Math.random() * 2 ** 31));
    const ranked = [];
    for (const genome of mind.pop) {
      ranked.push(evaluate(genome, seeds));
      $('evolveStatus').textContent = `${mind.generation + 1}세대 평가 중… ${ranked.length}/${mind.pop.length}`;
      await pause();                          // 화면이 멈추지 않게 개체마다 숨을 돌립니다
      if (!brain.running) return;             // 멈추거나 다른 실험실로 갔으면 이번 세대는 버립니다
    }
    ranked.sort((a, b) => b.score - a.score);
    mind.generation++;
    mind.history.push({
      best: Math.round(ranked[0].score), wins: ranked[0].wins,
      mean: Math.round(ranked.reduce((n, r) => n + r.score, 0) / ranked.length),
    });
    const note = kind().note?.(ranked[0].genome) ?? {};
    mind.pop = kind().breed(ranked);
    Object.assign(mind.history.at(-1), note, kind().census?.() ?? {});
    mind.current = mind.pop[0];
    saveBrain();
    showEvolution();
    if ($('demo').checked) {                  // 이번 세대의 1등이 싸우는 모습을 한 판 보여 줍니다
      batching = quiet = false;
      rng = Math.random;
      newGame();
      await new Promise(done => { brain.demoDone = done; });
      clearTimeout(resultTimer);
    }
  }
}

function stopEvolving() {
  if (!brain.running) return;
  brain.running = false;
  batching = quiet = false;
  rng = Math.random;
  mind.current = mind.pop[0];
  brain.demoDone?.();
  brain.demoDone = null;
  $('evolve').textContent = '진화 시작';
  showEvolution();
  newGame();
}

function resetBrain() {
  stopEvolving();
  mind.pop = kind().fresh();
  mind.current = mind.pop[0];
  mind.generation = 0;
  mind.history = [];
  try { localStorage.removeItem(kind().key); } catch {}
  showEvolution();
  if (lab.brain) newGame();
}

// 창을 닫았다 열어도 이어서 진화할 수 있게 브라우저에 저장합니다. 방식마다 저장 이름과 담는 모양이 다릅니다.
function saveBrain() {
  const k = kind();
  try {
    localStorage.setItem(k.key, JSON.stringify({ generation: mind.generation, history: mind.history, ...k.pack(mind.pop) }));
  } catch {}
}

function loadBrain(name) {
  const k = KINDS[name], m = minds[name];
  try {
    const saved = JSON.parse(localStorage.getItem(k.key));
    const pop = saved && k.unpack(saved);     // 구조가 바뀌었으면 쓰지 않습니다
    if (!pop) return false;
    m.pop = pop;
    m.generation = saved.generation;
    m.history = saved.history;
    m.current = m.pop[0];
    return true;
  } catch { return false; }
}

KINDS.fixed = {
  key: BRAIN_KEY,
  fresh: () => Array.from({ length: BRAIN.population }, randomGenome),
  forward, breed,
  pack: pop => ({ genes: GENES, pop: pop.map(g => Array.from(g, v => Math.round(v * 1e4) / 1e4)) }),
  unpack: saved => saved.genes === GENES && saved.pop?.length === BRAIN.population && saved.pop.map(g => Float32Array.from(g)),
  draw: drawNet,
};

function showEvolution() {
  const last = mind.history.at(-1);
  if (!brain.running || last) {
    $('evolveStatus').textContent = last
      ? `${mind.generation}세대 · 최고 ${last.best}점 · 평균 ${last.mean}점 · 1등이 ${BRAIN.games}판 중 ${last.wins}판 승리`
        + (last.species ? `\n종 ${last.species}개 · 1등은 중간 뉴런 ${last.nodes}개, 연결 ${last.conns}개` : '')
      : '아직 진화 전입니다. 지금은 무작위 신경망이 조종합니다.';
  }
  drawChart(-1);
}

/* ───────── 그림 ─────────
   패널은 낮과 밤 모두 어두운 바탕이라 색을 하나로 씁니다.
   양수는 파랑, 음수는 빨강, 0은 회색입니다. 점수 그래프는 최고가 파랑, 평균이 주황입니다. */
const INK = '#f3f3f6', FAINT = '#9c9ca6', ZERO = [120, 121, 132], PLUS = [51, 140, 237], MINUS = [235, 98, 99];
const SERIES = { best: '#338ced', mean: '#e76624' };
const tint = (v, alpha = 1) => {              // -1~1을 빨강~회색~파랑으로
  const pole = v >= 0 ? PLUS : MINUS, k = Math.min(1, Math.abs(v));
  return `rgba(${ZERO.map((z, i) => Math.round(z + (pole[i] - z) * k)).join(',')},${alpha})`;
};

// 캔버스를 화면 크기와 해상도에 맞추고, CSS 픽셀 단위로 그릴 수 있게 돌려줍니다.
function fit(el) {
  const box = el.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.round(box.width * dpr), h = Math.round(box.height * dpr);
  if (el.width !== w || el.height !== h) { el.width = w; el.height = h; }
  const g = el.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, box.width, box.height);
  g.font = '11px "Do Hyeon", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  g.textBaseline = 'middle';
  return { g, w: box.width, h: box.height };
}

// 세대별 최고 점수와 평균 점수의 꺾은선입니다. hover는 마우스가 가리키는 세대(없으면 -1).
function drawChart(hover) {
  const { g, w, h } = fit($('chart')), data = mind.history;
  const left = 34, right = 8, top = 8, bottom = 18;
  const low = Math.min(0, ...data.map(d => d.mean)), high = Math.max(100, ...data.map(d => d.best));
  const px = i => left + (data.length > 1 ? i / (data.length - 1) : 0.5) * (w - left - right);
  const py = v => top + (1 - (v - low) / (high - low)) * (h - top - bottom);
  g.strokeStyle = 'rgba(243,243,246,0.14)';
  g.fillStyle = FAINT;
  g.lineWidth = 1;
  for (const v of [low, (low + high) / 2, high]) {   // 가로 눈금 세 줄
    g.beginPath();
    g.moveTo(left, py(v));
    g.lineTo(w - right, py(v));
    g.stroke();
    g.textAlign = 'right';
    g.fillText(Math.round(v), left - 5, py(v));
  }
  g.textAlign = 'center';
  g.fillText(data.length ? `${data.length}세대` : '세대', w - right - 14, h - 7);
  g.lineWidth = 2;
  g.lineJoin = g.lineCap = 'round';
  for (const key of ['mean', 'best']) {
    g.strokeStyle = g.fillStyle = SERIES[key];
    g.beginPath();
    data.forEach((d, i) => g.lineTo(px(i), py(d[key])));
    g.stroke();
    if (data.length === 1) { g.beginPath(); g.arc(px(0), py(data[0][key]), 4, 0, TAU); g.fill(); }
  }
  const d = data[hover];
  $('chartRead').textContent = d ? `${hover + 1}세대: 최고 ${d.best}점, 평균 ${d.mean}점, 1등 ${d.wins}승` : '';
  if (!d) return;
  g.strokeStyle = 'rgba(243,243,246,0.5)';
  g.lineWidth = 1;
  g.beginPath();
  g.moveTo(px(hover), top);
  g.lineTo(px(hover), h - bottom);
  g.stroke();
  for (const key of ['mean', 'best']) {       // 가리킨 세대의 점. 바탕색 테두리로 선과 떼어 놓습니다
    g.fillStyle = SERIES[key];
    g.strokeStyle = '#2b2c33';
    g.lineWidth = 2;
    g.beginPath();
    g.arc(px(hover), py(d[key]), 4.5, 0, TAU);
    g.fill();
    g.stroke();
  }
}

// 신경망입니다. 동그라미는 뉴런의 지금 값, 선은 연결이고, 지금 신호가 많이 흐르는 선일수록 진합니다.
function drawNet() {
  const { g, w, h } = fit($('net')), view = brain.view, genome = mind.current;
  if (!view || !genome) return;
  const x = [108, w / 2 + 22, w - 76];        // 입력, 중간, 출력 층의 가로 위치
  const rows = (n, i) => 10 + (i + 0.5) * (h - 20) / n;
  const yIn = i => rows(SENSES.length, i);
  const yHid = i => rows(BRAIN.hidden, i) * 0.8 + h * 0.1;
  const yOut = i => rows(ACTS.length, i) * 0.6 + h * 0.2;
  // 연결은 550개 가까이 되므로, 부호와 신호 세기가 비슷한 것끼리 묶어 묶음마다 한 번에 긋습니다
  const LEVELS = 4, bundles = Array.from({ length: LEVELS * 2 }, () => []);
  const link = (x0, y0, x1, y1, weight, signal) => {
    const flow = Math.abs(weight * signal);
    if (flow < 0.06) return;
    const level = Math.min(LEVELS - 1, Math.floor(flow * 0.55 / 0.9 * LEVELS));
    bundles[level + (weight * signal > 0 ? 0 : LEVELS)].push(x0, y0, x1, y1);
  };
  for (let hd = 0; hd < BRAIN.hidden; hd++) {
    for (let i = 0; i < SENSES.length; i++) link(x[0], yIn(i), x[1], yHid(hd), weight1(genome, hd, i), view.input[i]);
    for (let o = 0; o < ACTS.length; o++) link(x[1], yHid(hd), x[2], yOut(o), weight2(genome, o, hd), view.hidden[hd]);
  }
  bundles.forEach((lines, b) => {
    if (!lines.length) return;
    const level = b % LEVELS;
    g.strokeStyle = tint(b < LEVELS ? 1 : -1, 0.9 * (level + 1) / LEVELS);
    g.lineWidth = 0.8 + level * 0.6;          // 신호가 셀수록 진하고 굵게
    g.beginPath();
    for (let i = 0; i < lines.length; i += 4) {
      g.moveTo(lines[i], lines[i + 1]);
      g.lineTo(lines[i + 2], lines[i + 3]);
    }
    g.stroke();
  });
  const node = (cx, cy, value, r) => {
    g.fillStyle = tint(value);
    g.strokeStyle = '#2b2c33';
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(cx, cy, r, 0, TAU);
    g.fill();
    g.stroke();
  };
  g.textAlign = 'right';
  SENSES.forEach((name, i) => {
    node(x[0], yIn(i), view.input[i], 4);
    g.fillStyle = Math.abs(view.input[i]) > 0.05 ? INK : FAINT;   // 글자는 글자색으로, 값은 동그라미 색으로
    g.fillText(name, x[0] - 9, yIn(i));
  });
  view.hidden.forEach((value, i) => node(x[1], yHid(i), value, 5.5));
  g.textAlign = 'left';
  ACTS.forEach((name, i) => {
    const value = view.out[i], on = i < 3 ? Math.abs(value) > 0.2 : value > 0;   // 지금 그 행동을 하는지
    node(x[2], yOut(i), value, 6.5);
    g.fillStyle = on ? INK : FAINT;
    g.fillText(name, x[2] + 11, yOut(i));
  });
}

$('evolve').addEventListener('click', () => brain.running ? stopEvolving() : evolve());
$('reset').addEventListener('click', resetBrain);
$('chart').addEventListener('pointermove', e => {
  const box = $('chart').getBoundingClientRect(), n = mind.history.length;
  const at = (e.clientX - box.left - 34) / (box.width - 42);
  drawChart(n ? clamp(Math.round(at * (n - 1)), 0, n - 1) : -1);
});
$('chart').addEventListener('pointerleave', () => drawChart(-1));

// 저장된 것이 있으면 이어서, 없으면 무작위 개체들로 시작합니다. neat.js가 KINDS.neat를 채운 뒤 main.js가 부릅니다.
function wakeBrains() {
  for (const name of Object.keys(KINDS)) {
    if (loadBrain(name)) continue;
    minds[name].pop = KINDS[name].fresh();
    minds[name].current = minds[name].pop[0];
  }
}
