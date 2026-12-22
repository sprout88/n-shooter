// 적의 행동: 역할별 이동, 사격과 주먹

// 누구를 노리는가. 보통은 플레이어이고, 배틀로얄에서는 가장 가까운 상대(플레이어든 다른 적이든)입니다.
function preyOf(e) {
  if (!lab.royale) return player;
  let prey = player, least = dist(e, player);
  for (const o of enemies) {
    const d = dist(e, o);
    if (o !== e && o.hp > 0 && d < least) { least = d; prey = o; }
  }
  return prey;
}

// 역할에 따라 다가오는 방식이 다르고, 총이 있으면 조준이 맞을 때 쏩니다.
function act(e, dt) {
  const role = ROLES[e.role], prey = preyOf(e);
  const dx = prey.x - e.x, dy = prey.y - e.y, d = Math.hypot(dx, dy) || 1;
  // 아군이 사선을 막고 있으면 쏘지 않고 옆으로 비켜섭니다 (배틀로얄에는 아군이 없습니다)
  const blocked = role.gun && friendly() && !lab.royale
    && enemies.some(o => o !== e && dist(o, e) < d && segmentDistance(o, e, player) < 26);

  let goal = prey, want = 1;                // want: 1 다가감, -1 물러남, 0 제자리
  if (role.still) {                           // 제자리에서 쏘기만 합니다
    want = 0;
  } else if (e.role === 'flanker') {          // 플레이어 둘레를 한 방향으로 돕니다
    const a = Math.atan2(-dy, -dx) + e.side * 0.9, edge = WALL + ENEMY.radius;
    goal = {
      x: clamp(prey.x + Math.cos(a) * role.range, edge, world.w - edge),
      y: clamp(prey.y + Math.sin(a) * role.range, edge, world.h - edge),
    };
    if (dist(e, goal) < 12) want = 0;
  } else if (role.gun) {
    want = d > role.range ? 1 : d < role.range * 0.6 ? -1 : 0;
  } else if (d < ENEMY.radius + PLAYER.radius + 8) {
    want = 0;
  }
  if (!role.still && dist(e, zone) > zone.r - ENEMY.radius * 2 && lab.royale) { goal = zone; want = 1; }   // 구역 밖으로 밀리면 싸우기보다 안으로 들어옵니다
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
        speed, from: 'enemy', owner: e, homing: !!role.homing, prey,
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
    if (prey === player) hurtPlayer(Math.atan2(dy, dx)); else wound(prey, Math.atan2(dy, dx));
  }
}

function moveEnemy(e, dt) {
  if (e.hp <= 0) return;                      // 이번 걸음에 이미 쓰러졌습니다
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
  if (!still) for (const o of covers) {       // 엄폐물은 뚫고 지나갈 수 없습니다
    const sx = e.x - o.x, sy = e.y - o.y, gap = Math.hypot(sx, sy) || 1, need = ENEMY.radius + COVER.radius;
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
