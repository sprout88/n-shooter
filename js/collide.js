// 충돌 판정

/* ───────── 충돌 판정 ───────── */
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

// 가장 깊이 겹친 타겟과의 겹침 깊이입니다. 0이면 겹치지 않습니다.
const overlap = (x, y) => Math.max(0, ...targets.map(t => PLAYER.radius - surfaceDistance(t, x, y)));

// 점 p에서 선분 ab까지의 거리입니다.
function segmentDistance(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
}
