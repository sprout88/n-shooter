// 충돌 판정, 엄폐물, 길 찾기

/* ───────── 벽과 길 찾기 ───────── */
// 점에서 타겟 표면까지의 거리입니다. 안쪽이면 음수입니다.
function surfaceDistance(t, x, y) {
  const d = Math.hypot(x - t.x, y - t.y);
  if (!t.sides) return d - t.r;
  const half = Math.PI / t.sides;
  let a = Math.atan2(y - t.y, x - t.x) - t.angle - half;   // 가장 가까운 변의 수직 방향 기준
  a -= Math.round(a / (2 * half)) * 2 * half;
  return d * Math.cos(a) - t.r * Math.cos(half);
}

const hitsWall = b => b.x < WALL || b.y < WALL || b.x > world.w - WALL || b.y > world.h - WALL;
const inWall = (w, x, y, pad) => Math.abs(x - w.x) < w.w / 2 + pad && Math.abs(y - w.y) < w.h / 2 + pad;

// 가장 깊이 겹친 타겟과의 겹침 깊이입니다. 0이면 겹치지 않습니다.
const overlap = (x, y) => Math.max(0, ...targets.map(t => PLAYER.radius - surfaceDistance(t, x, y)));

// 반지름 r인 몸이 엄폐물에 파묻히지 않게 밀어냅니다.
function pushOutWalls(o, r) {
  for (const w of walls) {
    const nx = clamp(o.x, w.x - w.w / 2, w.x + w.w / 2), ny = clamp(o.y, w.y - w.h / 2, w.y + w.h / 2);
    const dx = o.x - nx, dy = o.y - ny, d = Math.hypot(dx, dy);
    if (d >= r) continue;
    if (d > 0.001) {
      o.x = nx + dx / d * r;
      o.y = ny + dy / d * r;
    } else if (w.w / 2 - Math.abs(o.x - w.x) < w.h / 2 - Math.abs(o.y - w.y)) {   // 속에 들어갔으면 가까운 면으로
      o.x = w.x + (o.x < w.x ? -1 : 1) * (w.w / 2 + r);
    } else {
      o.y = w.y + (o.y < w.y ? -1 : 1) * (w.h / 2 + r);
    }
  }
}

// a에서 b까지의 직선이 엄폐물에 막히지 않는지 봅니다. pad만큼 엄폐물을 부풀려서 몸 너비를 감안합니다.
function clearLine(a, b, pad) {
  const dx = b.x - a.x, dy = b.y - a.y;
  return !walls.some(w => {
    let t0 = 0, t1 = 1;
    for (const [p, d, half] of [[a.x - w.x, dx, w.w / 2 + pad], [a.y - w.y, dy, w.h / 2 + pad]]) {
      if (Math.abs(d) < 1e-9) { if (Math.abs(p) >= half) return false; continue; }
      const near = (-half - p) / d, far = (half - p) / d;
      t0 = Math.max(t0, Math.min(near, far));
      t1 = Math.min(t1, Math.max(near, far));
      if (t0 > t1) return false;
    }
    return true;
  });
}

// 엄폐물 모서리 바깥의 길목들입니다. 길이 막혔을 때 이 점들을 거쳐 돌아갑니다.
// links[a][b]는 길목 a에서 b로 곧장 갈 수 있을 때의 거리입니다.
const PATH_PAD = ENEMY.radius - 2;            // 길을 볼 때 엄폐물을 몸 너비만큼 부풀립니다
let links = [];
function buildNodes() {
  const gap = ENEMY.radius + 6, edge = WALL + ENEMY.radius;
  nodes = walls.flatMap(w => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) =>
    ({ x: w.x + sx * (w.w / 2 + gap), y: w.y + sy * (w.h / 2 + gap) })))
    .filter(n => n.x > edge && n.y > edge && n.x < world.w - edge && n.y < world.h - edge
      && !walls.some(w => inWall(w, n.x, n.y, ENEMY.radius - 2)));
  links = nodes.map(a => nodes.map(b => a !== b && clearLine(a, b, PATH_PAD) ? dist(a, b) : Infinity));
}

// 길을 볼 때는 엄폐물을 네모나게 부풀리므로, 모서리에 바짝 붙은 몸은 그 안에 든 것으로 잡혀 어느 길목도 안 보이게 됩니다.
// 그럴 때는 가장 가까운 바깥 자리에서 본 것으로 칩니다.
function outside(p) {
  let { x, y } = p;
  for (const w of walls) {
    const hx = w.w / 2 + PATH_PAD + 0.5, hy = w.h / 2 + PATH_PAD + 0.5, dx = x - w.x, dy = y - w.y;
    if (Math.abs(dx) >= hx || Math.abs(dy) >= hy) continue;
    if (hx - Math.abs(dx) < hy - Math.abs(dy)) x = w.x + (dx < 0 ? -1 : 1) * hx;
    else y = w.y + (dy < 0 ? -1 : 1) * hy;
  }
  return { x, y };
}

// from에서 goal까지 거쳐 갈 점들입니다. 곧장 갈 수 있으면 goal 하나이고, 막혀 있으면 길목들을 거치는 가장 짧은 길입니다.
// 눈앞의 길목 하나만 보고 고르면 두 길목 사이를 오가며 갇히므로, 끝까지의 길을 따져 봅니다.
function route(from, goal) {
  if (!walls.length || clearLine(from, goal, PATH_PAD)) return [goal];
  const eye = outside(from);
  if (clearLine(eye, goal, PATH_PAD)) return [goal];
  const cost = nodes.map(n => clearLine(eye, n, PATH_PAD) ? dist(from, n) : Infinity);
  const prev = nodes.map(() => -1), done = nodes.map(() => false);
  for (;;) {                                  // 가까운 길목부터 차례로 확정해 나갑니다
    let u = -1;
    for (let i = 0; i < nodes.length; i++) if (!done[i] && cost[i] < Infinity && (u < 0 || cost[i] < cost[u])) u = i;
    if (u < 0) break;
    done[u] = true;
    for (let v = 0; v < nodes.length; v++) {
      if (cost[u] + links[u][v] >= cost[v]) continue;
      cost[v] = cost[u] + links[u][v];
      prev[v] = u;
    }
  }
  let best = -1, least = Infinity;
  nodes.forEach((n, i) => {                   // goal이 보이는 길목을 우선하고, 없으면 가장 가까이 가는 길목으로
    const total = cost[i] + dist(n, goal) + (clearLine(n, goal, PATH_PAD) ? 0 : 5000);
    if (total < least) { least = total; best = i; }
  });
  const path = [goal];
  for (let i = best; i >= 0; i = prev[i]) path.unshift(nodes[i]);   // 마지막 길목에서 거꾸로 되짚습니다
  return path;
}

// 그 길에서 지금 향할 첫 점입니다.
const waypoint = (from, goal) => route(from, goal)[0];

// 점 p에서 선분 ab까지의 거리입니다.
function segmentDistance(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
}
