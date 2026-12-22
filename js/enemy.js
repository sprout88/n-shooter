// 적의 행동: 역할별 이동, 사격과 주먹

// 역할에 따라 다가오는 방식이 다르고, 총이 있으면 조준이 맞을 때 쏩니다.
function act(e, dt) {
  const role = ROLES[e.role];
  const dx = player.x - e.x, dy = player.y - e.y, d = Math.hypot(dx, dy) || 1;
  // 아군이 사선을 막고 있으면 쏘지 않고 옆으로 비켜섭니다
  const blocked = role.gun && friendly()
    && enemies.some(o => o !== e && dist(o, e) < d && segmentDistance(o, e, player) < 26);

  let goal = player, want = 1;                // want: 1 다가감, -1 물러남, 0 제자리
  if (role.still) {                           // 제자리에서 쏘기만 합니다
    want = 0;
  } else if (e.role === 'flanker') {          // 플레이어 둘레를 한 방향으로 돕니다
    const a = Math.atan2(-dy, -dx) + e.side * 0.9, edge = WALL + ENEMY.radius;
    goal = {
      x: clamp(player.x + Math.cos(a) * role.range, edge, world.w - edge),
      y: clamp(player.y + Math.sin(a) * role.range, edge, world.h - edge),
    };
    if (dist(e, goal) < 12) want = 0;
  } else if (role.gun) {
    want = d > role.range ? 1 : d < role.range * 0.6 ? -1 : 0;
  } else if (d < ENEMY.radius + PLAYER.radius + 8) {
    want = 0;
  }
  let mx = (goal.x - e.x) * want, my = (goal.y - e.y) * want;
  if (blocked) { mx = -dy * e.side; my = dx * e.side; }
  const m = Math.hypot(mx, my);
  if (m > 0.01) {
    e.x += mx / m * role.speed * ENEMY.pace * dt;
    e.y += my / m * role.speed * ENEMY.pace * dt;
  }

  // 플레이어가 보이면 플레이어를, 안 보이면 가는 쪽을 바라봅니다
  const turn = wrap(Math.atan2(dy, dx) - e.angle);
  e.angle += clamp(turn, -ENEMY.turn * dt, ENEMY.turn * dt);

  if (role.gun) {
    e.cooldown = !blocked ? e.cooldown - dt : Math.max(e.cooldown - dt, ENEMY.tell);   // 쏠 수 없는 동안에는 예고 직전에서 기다립니다
    if (e.cooldown <= 0 && Math.abs(turn) < 0.2) {
      const a = e.angle;                      // 몸이 향한 쪽으로 곧게 나갑니다
      const speed = role.homing ? Math.max(ENEMY.bulletSpeed, PLAYER.speed + ENEMY.homingLead) : ENEMY.bulletSpeed;
      bullets.push({
        x: e.x + Math.cos(e.angle) * muzzle(ENEMY.radius), y: e.y + Math.sin(e.angle) * muzzle(ENEMY.radius),
        vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, angle: a,
        speed, from: 'enemy', owner: e, homing: !!role.homing,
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
  if (e.stun > 0) {                           // 경직: 움직이지도 쏘지도 못하고, 발사 대기도 멈춥니다
    const role = ROLES[e.role];
    if ((e.stun -= dt) <= 0 && ENEMY.staggerReset && role.gun) e.cooldown = role.fireEvery * ENEMY.fireScale * random(0.8, 1.2);
  } else if (!over) act(e, dt);

  const still = ROLES[e.role].still;          // 고정된 적은 같은 고정된 적에게만 밀려납니다
  for (const other of [player, ...enemies]) { // 플레이어나 다른 적과 겹치면 밀려납니다
    if (other === e || (still && (other === player || !ROLES[other.role].still))) continue;
    const sx = e.x - other.x, sy = e.y - other.y, gap = Math.hypot(sx, sy) || 1, need = ENEMY.radius + (other === player ? PLAYER.radius : ENEMY.radius);
    if (gap < need) {
      e.x += sx / gap * (need - gap);
      e.y += sy / gap * (need - gap);
    }
  }
  const edge = WALL + ENEMY.radius;
  e.x = clamp(e.x, edge, world.w - edge);
  e.y = clamp(e.y, edge, world.h - edge);
  walk(e.gait, e.x - fromX, e.y - fromY, dt, false);
}
