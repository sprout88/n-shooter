// 적의 행동: 경계, 역할별 이동, 사격과 주먹

// 적이 사수를 알아챕니다. 가까운 동료도 조금 뒤에 따라 알아챕니다.
function rouse(e) {
  if (e.alert) return;
  e.alert = true;
  e.cooldown = random(0.5, 1);
  sound.alert();
  for (const other of enemies) if (!other.alert && !other.wake && dist(other, e) < 260) other.wake = random(0.4, 0.8);
}

// 경계 전의 적은 제자리에서 두리번거리다가, 시야에 사수가 들어오면 알아챕니다.
function idle(e, dt) {
  e.angle = e.base + Math.sin(clock * 0.8 + e.sweep) * 0.9;
  const d = dist(e, player);
  const seen = d < 60 || (d < ENEMY.viewRange && clearLine(e, player, 2)
    && Math.abs(wrap(Math.atan2(player.y - e.y, player.x - e.x) - e.angle)) < ENEMY.viewArc);
  if (seen || (e.wake > 0 && (e.wake -= dt) <= 0)) rouse(e);
}

// 경계한 적의 행동입니다. 역할에 따라 다가오는 방식이 다르고, 총이 있으면 조준이 맞을 때 쏩니다.
function act(e, dt) {
  const role = ROLES[e.role];
  const dx = player.x - e.x, dy = player.y - e.y, d = Math.hypot(dx, dy) || 1;
  const sight = clearLine(e, player, 3);
  // 아군이 사선을 막고 있으면 쏘지 않고 옆으로 비켜섭니다
  const blocked = role.gun && lab.friendlyFire && sight
    && enemies.some(o => o !== e && dist(o, e) < d && segmentDistance(o, e, player) < 26);

  let goal = player, want = 1;                // want: 1 다가감, -1 물러남, 0 제자리
  if (role.still) {                           // 제자리에서 쏘기만 합니다
    want = 0;
  } else if (e.role === 'flanker') {          // 사수 둘레를 한 방향으로 돕니다
    const a = Math.atan2(-dy, -dx) + e.side * 0.9, edge = WALL + ENEMY.radius;
    goal = {
      x: clamp(player.x + Math.cos(a) * role.range, edge, world.w - edge),
      y: clamp(player.y + Math.sin(a) * role.range, edge, world.h - edge),
    };
    if (dist(e, goal) < 12) want = 0;
  } else if (role.gun) {
    if (sight) want = d > role.range ? 1 : d < role.range * 0.6 ? -1 : 0;
  } else if (d < ENEMY.radius + PLAYER.radius + 8) {
    want = 0;
  }
  e.path = want > 0 ? route(e, goal) : null;  // 보기 설정의 '경로'가 이것을 그립니다
  const via = e.path ? e.path[0] : goal;
  let mx = (via.x - e.x) * want, my = (via.y - e.y) * want;
  if (blocked) { mx = -dy * e.side; my = dx * e.side; }
  const m = Math.hypot(mx, my);
  if (m > 0.01) {
    e.x += mx / m * role.speed * ENEMY.pace * dt;
    e.y += my / m * role.speed * ENEMY.pace * dt;
  }

  // 사수가 보이면 사수를, 안 보이면 가는 쪽을 바라봅니다
  const turn = wrap((sight || m <= 0.01 ? Math.atan2(dy, dx) : Math.atan2(my, mx)) - e.angle);
  e.angle += clamp(turn, -ENEMY.turn * dt, ENEMY.turn * dt);

  if (role.gun) {
    e.cooldown = sight && !blocked ? e.cooldown - dt : Math.max(e.cooldown - dt, 0.3);
    if (e.cooldown <= 0 && Math.abs(turn) < 0.2) {
      const a = e.angle + random(-ENEMY.spread, ENEMY.spread);
      bullets.push({
        x: e.x + Math.cos(e.angle) * muzzle(ENEMY.radius), y: e.y + Math.sin(e.angle) * muzzle(ENEMY.radius),
        vx: Math.cos(a) * ENEMY.bulletSpeed, vy: Math.sin(a) * ENEMY.bulletSpeed, angle: a,
        speed: ENEMY.bulletSpeed, from: 'enemy', owner: e,
      });
      e.recoil = 1;
      e.cooldown = role.fireEvery * ENEMY.fireScale * random(0.8, 1.2);
      sound.enemyShot();
    }
  } else if (d >= ENEMY.strikeReach) {
    e.strike = 0.35;                          // 닿는 거리에 들어온 뒤 잠깐 준비하고 칩니다
  } else if ((e.strike -= dt) <= 0) {
    e.strike = ENEMY.strikeEvery;
    e.recoil = 1;
    sound.punch();
    hurtPlayer(Math.atan2(dy, dx));
  }
}

function moveEnemy(e, dt) {
  const fromX = e.x, fromY = e.y;
  e.recoil = Math.max(0, e.recoil - dt * 8);
  e.hurt = Math.max(0, e.hurt - dt * 5);
  if (!over) e.alert ? act(e, dt) : idle(e, dt);

  const still = ROLES[e.role].still;          // 고정된 적은 같은 고정된 적에게만 밀려납니다
  for (const other of [player, ...enemies]) { // 사수나 다른 적과 겹치면 밀려납니다
    if (other === e || (still && (other === player || !ROLES[other.role].still))) continue;
    const sx = e.x - other.x, sy = e.y - other.y, gap = Math.hypot(sx, sy) || 1, need = ENEMY.radius + (other === player ? PLAYER.radius : ENEMY.radius);
    if (gap < need) {
      e.x += sx / gap * (need - gap);
      e.y += sy / gap * (need - gap);
    }
  }
  pushOutWalls(e, ENEMY.radius);
  const edge = WALL + ENEMY.radius;
  e.x = clamp(e.x, edge, world.w - edge);
  e.y = clamp(e.y, edge, world.h - edge);
  walk(e.gait, e.x - fromX, e.y - fromY, dt, false);
}
