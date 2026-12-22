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
function buildNodes() {
  const gap = ENEMY.radius + 6, edge = WALL + ENEMY.radius;
  nodes = walls.flatMap(w => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) =>
    ({ x: w.x + sx * (w.w / 2 + gap), y: w.y + sy * (w.h / 2 + gap) })))
    .filter(n => n.x > edge && n.y > edge && n.x < world.w - edge && n.y < world.h - edge
      && !walls.some(w => inWall(w, n.x, n.y, ENEMY.radius - 2)));
}

// goal로 곧장 갈 수 없으면, 거쳐 갈 길목 가운데 가장 덜 돌아가는 곳을 고릅니다.
function waypoint(from, goal) {
  const pad = ENEMY.radius - 2;
  if (!walls.length || clearLine(from, goal, pad)) return goal;
  let best = goal, least = Infinity;
  for (const n of nodes) {
    const near = dist(from, n);
    if (near < 14 || !clearLine(from, n, pad)) continue;
    const cost = near + dist(n, goal) + (clearLine(n, goal, pad) ? 0 : 400);
    if (cost < least) { least = cost; best = n; }
  }
  return best;
}

// 점 p에서 선분 ab까지의 거리입니다.
function segmentDistance(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
}
