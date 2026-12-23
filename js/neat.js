// NEAT 실험실: 가중치만이 아니라 신경망의 모양까지 진화시킵니다 (NeuroEvolution of Augmenting Topologies)

/* ───────── NEAT ─────────
   js/brain.js의 진화와 같은 입력, 같은 출력, 같은 점수를 쓰고, 유전자와 다음 세대를 만드는 법만 다릅니다.
     1. 작게 시작해서 키웁니다. 처음에는 입력과 출력을 잇는 연결 몇 개뿐이고, 변이로 연결과 뉴런이 하나씩 생깁니다.
     2. 연결마다 번호를 붙입니다. 같은 자리를 잇는 연결은 어느 개체에서 생겼든 번호가 같아서,
        모양이 다른 두 신경망을 섞을 때 번호가 같은 것끼리 맞춥니다.
     3. 종으로 나눠 보호합니다. 모양이 비슷한 것끼리 묶고 점수를 종의 크기로 나눠,
        새 구조가 가중치를 다듬을 시간을 갖게 합니다.
   신호는 입력에서 출력 쪽으로만 흐릅니다(되돌아가는 연결은 만들지 않습니다). */
const NEAT = {
  population: 60,                             // 한 세대의 개체 수. 종으로 나뉘므로 고정 구조보다 많이 둡니다
  start: 6,                                   // 처음에 가지는 연결 수
  addConn: 0.3, addNode: 0.06,                // 자식 하나에 연결이 생길 확률, 뉴런이 생길 확률
  perturb: 0.8, weightSize: 0.35,             // 가중치를 흔들 확률과 그 크기
  crossover: 0.75, survive: 0.3,              // 두 부모를 섞을 확률, 종마다 부모가 될 수 있는 상위 비율
  disjoint: 1, weights: 0.5,                  // 두 개체의 거리를 잴 때 짝 없는 연결과 가중치 차이의 비중
  species: 6,                                 // 이만큼의 종이 유지되도록 종을 가르는 기준을 조금씩 조절합니다
};
const NEAT_KEY = 'n-shooter-lab.neat';
const N_IN = SENSES.length, N_BIAS = N_IN, N_OUT = N_IN + 1, N_HIDDEN = N_OUT + ACTS.length;   // 뉴런 번호: 입력들, 편향, 출력들, 그 뒤가 중간 뉴런

// 모든 개체가 함께 쓰는 장부입니다. 연결 번호, 연결을 쪼개 생긴 뉴런의 번호, 종의 대표들.
const neat = { innov: new Map(), split: new Map(), nextInnov: 0, nextNode: N_HIDDEN, threshold: 1, reps: [], count: 0 };

function innovOf(a, b) {
  const key = a + '>' + b;
  if (!neat.innov.has(key)) neat.innov.set(key, neat.nextInnov++);
  return neat.innov.get(key);
}
const makeConn = (a, b, w, on = true) => ({ a, b, w, on, n: innovOf(a, b) });
const neatGenome = conns => ({ conns, plan: null });
const hiddenOf = g => [...new Set(g.conns.flatMap(c => [c.a, c.b]).filter(id => id >= N_HIDDEN))];
const pickOne = list => list[Math.floor(Math.random() * list.length)];

function neatFresh() {
  Object.assign(neat, { nextInnov: 0, nextNode: N_HIDDEN, threshold: 1, reps: [], count: 0 });
  neat.innov.clear();
  neat.split.clear();
  return Array.from({ length: NEAT.population }, () => {
    const conns = [];
    while (conns.length < Math.min(NEAT.start, (N_IN + 1) * ACTS.length)) {       // 아무 입력(이나 편향)에서 아무 출력으로
      const a = Math.floor(Math.random() * (N_IN + 1)), b = N_OUT + Math.floor(Math.random() * ACTS.length);
      if (!conns.some(c => c.a === a && c.b === b)) conns.push(makeConn(a, b, gauss() * 0.6));
    }
    return neatGenome(conns);
  });
}

// 계산 순서를 미리 짜 둡니다. 들어오는 연결이 모두 계산된 뉴런부터 차례로 놓습니다.
function neatPlan(g) {
  const live = g.conns.filter(c => c.on), incoming = new Map(), waiting = new Map();
  for (const id of [...hiddenOf(g), ...ACTS.map((_, o) => N_OUT + o)]) { incoming.set(id, []); waiting.set(id, 0); }
  for (const c of live) {
    incoming.get(c.b).push(c);
    if (c.a >= N_HIDDEN) waiting.set(c.b, waiting.get(c.b) + 1);
  }
  const order = [], ready = [...waiting].filter(([, n]) => !n).map(([id]) => id);
  while (ready.length) {
    const id = ready.pop();
    order.push(id);
    for (const c of live) if (c.a === id && waiting.set(c.b, waiting.get(c.b) - 1).get(c.b) === 0) ready.push(c.b);
  }
  return g.plan = { order, incoming };
}

function neatForward(g, input) {
  const { order, incoming } = g.plan ?? neatPlan(g), values = new Float32Array(neat.nextNode);
  values.set(input);
  values[N_BIAS] = 1;
  for (const id of order) {
    let sum = 0;
    for (const c of incoming.get(id)) sum += values[c.a] * c.w;
    values[id] = Math.tanh(sum);
  }
  return { input, values, out: ACTS.map((_, o) => values[N_OUT + o]) };
}

// b에서 출발해 a에 닿을 수 있으면, a→b 연결은 고리를 만듭니다. 꺼진 연결도 길로 칩니다(다시 켜질 수 있으므로).
function reaches(g, from, to) {
  const seen = new Set([from]), stack = [from];
  while (stack.length) {
    const id = stack.pop();
    if (id === to) return true;
    for (const c of g.conns) if (c.a === id && !seen.has(c.b)) { seen.add(c.b); stack.push(c.b); }
  }
  return false;
}

function neatMutate(g) {
  if (Math.random() < NEAT.perturb) {
    for (const c of g.conns) c.w = Math.random() < 0.9 ? c.w + gauss() * NEAT.weightSize : gauss() * 0.6;
  }
  if (Math.random() < NEAT.addConn) {         // 연결 추가: 아직 이어지지 않은 두 뉴런을 잇습니다
    const hidden = hiddenOf(g), outs = ACTS.map((_, o) => N_OUT + o);
    for (let tries = 0; tries < 20; tries++) {
      const pickIn = Math.floor(Math.random() * (N_IN + 1 + hidden.length));
      const a = pickIn <= N_IN ? pickIn : hidden[pickIn - N_IN - 1], b = pickOne([...hidden, ...outs]);
      if (a === b || g.conns.some(c => c.a === a && c.b === b) || reaches(g, b, a)) continue;
      g.conns.push(makeConn(a, b, gauss() * 0.6));
      break;
    }
  }
  if (Math.random() < NEAT.addNode) {         // 뉴런 추가: 연결 하나를 끊고 그 사이에 뉴런을 끼웁니다
    const old = pickOne(g.conns.filter(c => c.on));
    if (old) {
      if (!neat.split.has(old.n)) neat.split.set(old.n, neat.nextNode++);
      const id = neat.split.get(old.n);
      if (!g.conns.some(c => c.a === id || c.b === id)) {
        old.on = false;
        g.conns.push(makeConn(old.a, id, 1), makeConn(id, old.b, old.w));   // 앞은 1, 뒤는 원래 값: 처음에는 거의 같은 계산입니다
      }
    }
  }
  return g;
}

// 두 부모를 섞습니다. 번호가 같은 연결은 둘 중 하나를, 한쪽에만 있는 연결은 점수가 높은 쪽(better) 것을 받습니다.
function neatCross(better, other) {
  const theirs = new Map(other.conns.map(c => [c.n, c]));
  return neatGenome(better.conns.map(c => {
    const twin = theirs.get(c.n), from = twin && Math.random() < 0.5 ? twin : c;
    const off = !c.on || (twin && !twin.on);  // 어느 한쪽에서 꺼져 있으면 대개 꺼진 채로 물려줍니다
    return { ...c, w: from.w, on: off ? Math.random() > 0.75 : true };
  }));
}
const neatClone = g => neatGenome(g.conns.map(c => ({ ...c })));

// 두 개체가 얼마나 다른지: 짝 없는 연결의 비율과, 짝이 있는 연결의 가중치 차이.
function neatDistance(a, b) {
  const theirs = new Map(b.conns.map(c => [c.n, c]));
  let same = 0, gap = 0;
  for (const c of a.conns) {
    const twin = theirs.get(c.n);
    if (twin) { same++; gap += Math.abs(c.w - twin.w); }
  }
  const lone = a.conns.length + b.conns.length - same * 2, size = Math.max(a.conns.length, b.conns.length, 1);
  return NEAT.disjoint * lone / size + NEAT.weights * (same ? gap / same : 0);
}

// 점수순으로 줄 세운 개체들을 종으로 나누고, 종마다 점수에 비례해 자식 수를 나눠 줍니다.
function neatBreed(ranked) {
  const species = neat.reps.map(rep => ({ rep, members: [] }));
  for (const r of ranked) {                   // 대표와 충분히 닮은 첫 종에 넣고, 없으면 새 종을 엽니다
    let home = species.find(s => neatDistance(r.genome, s.rep) < neat.threshold);
    if (!home) species.push(home = { rep: r.genome, members: [] });
    home.members.push(r);
  }
  const alive = species.filter(s => s.members.length);
  neat.reps = alive.map(s => pickOne(s.members).genome);
  neat.count = alive.length;
  neat.threshold = Math.max(0.1, neat.threshold + (alive.length > NEAT.species ? 0.1 : alive.length < NEAT.species ? -0.1 : 0));

  // 종의 몫은 구성원 점수의 평균입니다(점수를 종의 크기로 나눠 더한 것). 큰 종이 자리를 독차지하지 못합니다.
  const worth = alive.map(s => s.members.reduce((n, r) => n + Math.max(r.score, 0) + 1, 0) / s.members.length);
  const total = worth.reduce((n, w) => n + w, 0), room = NEAT.population - 1;
  const share = worth.map(w => Math.floor(w / total * room));
  const rest = worth.map((w, i) => [w / total * room - share[i], i]).sort((a, b) => b[0] - a[0]);
  for (let i = 0, left = room - share.reduce((n, k) => n + k, 0); i < left; i++) share[rest[i % rest.length][1]]++;

  const next = [neatClone(ranked[0].genome)];  // 전체 1등은 그대로 넘깁니다
  alive.forEach((s, i) => {
    let seats = share[i];
    if (seats && s.members.length >= 3 && s.members[0] !== ranked[0]) { next.push(neatClone(s.members[0].genome)); seats--; }   // 종의 1등도
    const parents = s.members.slice(0, Math.max(1, Math.ceil(s.members.length * NEAT.survive)));
    while (seats-- > 0) {
      const a = pickOne(parents), b = pickOne(parents);
      const child = a !== b && Math.random() < NEAT.crossover
        ? (a.score >= b.score ? neatCross(a.genome, b.genome) : neatCross(b.genome, a.genome))
        : neatClone(a.genome);
      next.push(neatMutate(child));
    }
  });
  return next;
}

KINDS.neat = {
  key: NEAT_KEY,
  fresh: neatFresh,
  forward: neatForward,
  breed: neatBreed,
  note: g => ({ nodes: hiddenOf(g).length, conns: g.conns.filter(c => c.on).length }),   // 세대 기록에 남기는 1등의 크기
  census: () => ({ species: neat.count }),
  pack: pop => ({
    senses: N_IN, size: NEAT.population,
    pop: pop.map(g => g.conns.map(c => [c.a, c.b, Math.round(c.w * 1e4) / 1e4, c.on ? 1 : 0, c.n])),
    book: { innov: [...neat.innov], split: [...neat.split], nextInnov: neat.nextInnov, nextNode: neat.nextNode, threshold: neat.threshold },
  }),
  unpack(saved) {
    if (saved.senses !== N_IN || saved.size !== NEAT.population || saved.pop?.length !== NEAT.population) return false;
    neat.innov = new Map(saved.book.innov);
    neat.split = new Map(saved.book.split);
    Object.assign(neat, { nextInnov: saved.book.nextInnov, nextNode: saved.book.nextNode, threshold: saved.book.threshold, reps: [], count: 0 });
    return saved.pop.map(g => neatGenome(g.map(([a, b, w, on, n]) => ({ a, b, w, on: !!on, n }))));
  },
  draw: drawNeatNet,
};

/* ───────── 그림 ─────────
   연결이 적으므로 하나하나 따로 긋습니다. 파랑은 양수, 빨강은 음수 가중치이고, 지금 신호가 많이 흐를수록 진합니다.
   이어진 데가 없는 입력은 옅게 둡니다. 중간 뉴런은 입력에서 몇 걸음 떨어져 있는지에 따라 가로 자리가 정해집니다. */
function drawNeatNet() {
  const { g, w, h } = fit($('net')), view = brain.view, genome = mind.current;
  if (!view?.values || !genome?.conns) return;
  const left = 108, right = w - 76, live = genome.conns.filter(c => c.on), hidden = hiddenOf(genome);
  const rows = (n, i) => 10 + (i + 0.5) * (h - 20) / n;
  const depth = new Map();                    // 입력에서 가장 먼 길의 걸음 수
  const depthOf = id => {
    if (id < N_OUT) return 0;
    if (!depth.has(id)) {
      depth.set(id, 1);
      depth.set(id, 1 + Math.max(0, ...live.filter(c => c.b === id).map(c => depthOf(c.a))));
    }
    return depth.get(id);
  };
  const deepest = Math.max(1, ...hidden.map(depthOf));
  const spot = new Map();
  for (let i = 0; i <= N_IN; i++) spot.set(i, [left, rows(N_IN + 1, i)]);
  ACTS.forEach((_, o) => spot.set(N_OUT + o, [right, rows(ACTS.length, o) * 0.6 + h * 0.2]));
  for (let d = 1; d <= deepest; d++) {        // 같은 깊이의 뉴런은 한 세로줄에, 이어진 뉴런들의 높이 근처에 놓습니다
    const column = hidden.filter(id => depthOf(id) === d).map(id => {
      const ys = live.filter(c => (c.a === id || c.b === id) && spot.has(c.a === id ? c.b : c.a)).map(c => spot.get(c.a === id ? c.b : c.a)[1]);
      return [id, ys.length ? ys.reduce((n, y) => n + y, 0) / ys.length : h / 2];
    }).sort((a, b) => a[1] - b[1]);
    column.forEach((item, i) => {             // 겹치지 않게 벌립니다
      if (i && item[1] < column[i - 1][1] + 18) item[1] = column[i - 1][1] + 18;
      spot.set(item[0], [left + (right - left) * d / (deepest + 1), clamp(item[1], 14, h - 14)]);
    });
  }
  g.lineCap = 'round';
  for (const c of live) {
    const from = spot.get(c.a), to = spot.get(c.b);
    if (!from || !to) continue;
    g.strokeStyle = tint(Math.sign(c.w), 0.25 + 0.75 * Math.min(1, Math.abs(c.w * view.values[c.a])));
    g.lineWidth = 1 + Math.min(2.5, Math.abs(c.w));
    g.beginPath();
    g.moveTo(...from);
    g.lineTo(...to);
    g.stroke();
  }
  const node = (id, r, alpha = 1) => {
    const [x, y] = spot.get(id);
    g.globalAlpha = alpha;
    g.fillStyle = tint(view.values[id]);
    g.strokeStyle = '#2b2c33';
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
    g.stroke();
    g.globalAlpha = 1;
  };
  const used = new Set(live.map(c => c.a));
  g.textAlign = 'right';
  [...SENSES, '편향'].forEach((name, i) => {
    node(i, used.has(i) ? 4.5 : 3, used.has(i) ? 1 : 0.35);
    g.fillStyle = used.has(i) ? INK : 'rgba(156,156,166,0.45)';   // 이어진 입력만 또렷하게
    g.fillText(name, left - 9, spot.get(i)[1]);
  });
  hidden.forEach(id => { if (spot.has(id)) node(id, 5.5); });
  g.textAlign = 'left';
  ACTS.forEach((name, o) => {
    const value = view.values[N_OUT + o], on = o < 3 ? Math.abs(value) > 0.2 : value > 0;
    node(N_OUT + o, 6.5);
    g.fillStyle = on ? INK : FAINT;
    g.fillText(name, right + 11, spot.get(N_OUT + o)[1]);
  });
}
