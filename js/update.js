// 한 걸음의 진행: 이동, 총알, 피해, 승패

/* ───────── 업데이트 ───────── */
function movePlayer(dt) {
  let [dx, dy] = steer(), speed = PLAYER.speed * (player.shield ? PLAYER.shieldSpeed : 1);
  if (player.roll > 0) { dx = player.rx; dy = player.ry; speed = PLAYER.rollSpeed; }
  if (!dx && !dy) return;
  const edge = WALL + PLAYER.radius;
  const next = { x: player.x + dx * speed * dt, y: player.y + dy * speed * dt };
  for (let i = 0; i < 4; i++) {
    for (const t of targets) {                // 타겟 표면을 따라 미끄러지도록 바깥으로 밀어냅니다
      const d = surfaceDistance(t, next.x, next.y), depth = PLAYER.radius - d;
      if (depth <= 0) continue;
      const nx = surfaceDistance(t, next.x + 0.01, next.y) - d, ny = surfaceDistance(t, next.x, next.y + 0.01) - d;
      const n = Math.hypot(nx, ny) || 1;
      next.x += nx / n * depth;
      next.y += ny / n * depth;
    }
    pushOutWalls(next, PLAYER.radius);
    if (player.roll <= 0) {                   // 적의 몸은 뚫고 지나갈 수 없습니다. 구를 때만 빠져나갑니다
      for (const e of enemies) {
        const sx = next.x - e.x, sy = next.y - e.y, gap = Math.hypot(sx, sy) || 1, need = PLAYER.radius + ENEMY.radius;
        if (e.held > 0 || gap >= need) continue;
        next.x += sx / gap * (need - gap);
        next.y += sy / gap * (need - gap);
      }
    }
    next.x = clamp(next.x, edge, world.w - edge);
    next.y = clamp(next.y, edge, world.h - edge);
  }
  if (overlap(next.x, next.y) > overlap(player.x, player.y) + 0.01) return;   // 좁은 틈에는 끼어들지 않습니다
  player.x = next.x;
  player.y = next.y;
  aim();
}

// 움직인 거리만큼 걸음을 진행합니다. 멈추면 보폭이 줄어 발이 몸 아래로 들어갑니다.
function walk(g, dx, dy, dt, audible) {
  const d = Math.hypot(dx, dy), moving = d > 0.01;
  if (moving) {
    g.x = dx / d;
    g.y = dy / d;
    const planted = Math.floor(g.phase / Math.PI + 0.5);
    g.phase += d / 26;
    if (audible && Math.floor(g.phase / Math.PI + 0.5) !== planted) sound.step();   // 발이 가장 멀리 나간 순간에 디딥니다
  }
  g.stride += ((moving && !calm.matches ? 1 : 0) - g.stride) * Math.min(1, dt * 8);
}

function update(dt) {
  clock += dt;
  if (piloted() && !over) lab.brain ? think(dt) : autopilot(dt);
  const fromX = player.x, fromY = player.y;
  if (over !== 'lost') movePlayer(dt);
  walk(gait, player.x - fromX, player.y - fromY, dt, true);
  player.recoil = Math.max(0, player.recoil - dt * 8);
  player.hurt = Math.max(0, player.hurt - dt * 5);
  player.push = Math.max(0, player.push - dt * 5);
  for (const timer of ['shove', 'roll', 'rollWait', 'fireWait']) player[timer] = Math.max(0, player[timer] - dt);
  if (player.reloading > 0 && (player.reloading -= dt) <= 0) finishReload();
  const shield = player.shield;
  if (shield && (shield.held -= dt) <= 0) {   // 오래 붙잡고 있으면 뿌리치고 빠져나갑니다
    shield.held = 0;
    shield.stun = 0.3;
    player.shield = null;
  }

  if (!over && pending.length) {              // 증원은 때가 되거나, 방이 비고 조금 뒤에 들어옵니다
    if (!enemies.length) pending[0].at = Math.min(pending[0].at, clock + 1.2);
    if (clock >= pending[0].at) spawnWave(pending.shift());
  }
  for (const e of enemies) moveEnemy(e, dt);

  if (!over) {
    for (const p of pickups) {
      if (dist(p, player) > 38) continue;
      p.taken = true;
      player.reserve += PLAYER.pickup;
      sound.pick();
      showScore();
    }
    pickups = pickups.filter(p => !p.taken);
  }

  for (const b of bullets) {
    // 빠른 총알이 타겟을 건너뛰지 않도록 반지름만큼씩 나눠서 움직입니다.
    const steps = Math.ceil(b.speed * dt / BULLET.radius);
    for (let i = 0; i < steps && !b.dead; i++) {
      b.x += b.vx * dt / steps;
      b.y += b.vy * dt / steps;
      const near = (o, r) => Math.hypot(b.x - o.x, b.y - o.y) < r;
      const mine = b.from === 'player';
      const target = targets.find(t => surfaceDistance(t, b.x, b.y) < BULLET.radius);
      // 사수의 총알은 붙잡은 적을 지나치고, 적의 총알은 붙잡힌 적(과 아군 사격이 켜져 있으면 다른 적)에 맞습니다
      const enemy = enemies.find(e => (mine ? !(e.held > 0) : e !== b.owner && (lab.friendlyFire || e.held > 0))
        && near(e, ENEMY.radius + BULLET.radius));   // 총알의 원과 몸의 원이 닿으면 명중입니다
      if (hitsWall(b) || walls.some(w => inWall(w, b.x, b.y, BULLET.radius))) {
        b.dead = true;
        sound.wall();
        burst(b.x, b.y, b.angle + Math.PI, 5, 6, 0, [mine ? 'hero' : 'mark']);
        leaveMark(b.x, b.y, 'hero', 0.3, [{ x: 0, y: 0, r: 3.5 }]);   // 총알 자국
      } else if (target) {                    // 적의 총알은 타겟에 막히기만 합니다
        b.dead = true;
        if (mine) removeTarget(target, b.angle); else sound.wall();
      } else if (enemy) {
        b.dead = true;
        if (mine) hits++;
        // 총알이 중심을 얼마나 비껴 지나가는지로 머리에 맞았는지 가립니다
        const off = Math.abs((enemy.x - b.x) * Math.sin(b.angle) - (enemy.y - b.y) * Math.cos(b.angle));
        const head = mine && lab.headshots && off < PLAYER.headRadius;
        if (head || (mine && lab.melee && enemy.down > 0)) kill(enemy, b.angle, head);
        else wound(enemy, b.angle);
      } else if (!mine && !over && player.roll <= 0 && near(player, PLAYER.radius + BULLET.radius)) {
        b.dead = true;
        hurtPlayer(b.angle);
      }
    }
  }
  bullets = bullets.filter(b => !b.dead);

  for (const s of shards) {
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.vx *= 1 - 3 * dt;
    s.vy *= 1 - 3 * dt;
    s.angle += s.spin * dt;
    s.life -= dt * 2;
  }
  shards = shards.filter(s => s.life > 0);
}

// 판이 끝나면 조금 뒤에 결과 창을 띄웁니다. 진화 실험실에서는 결과 창 없이 바로 다음 판으로 넘어갑니다.
function endGame(delay) {
  if (!quiet) resultTimer = setTimeout(lab.brain ? newGame : showResult, delay);
}

// 상대가 있던 판에서 타겟과 적, 남은 증원이 모두 사라지면 이깁니다.
function checkClear() {
  if (over || !total || targets.length || enemies.length || pending.length) return;
  over = 'won';
  endGame(600);
}

function removeTarget(t, angle) {
  targets = targets.filter(other => other !== t);
  hits++;
  sound.hit();
  burst(t.x, t.y, angle, 16, t.r * 0.4, t.sides, ['mark', 'mark', 'pale']);
  showScore();
  checkClear();
}

// 적이 한 발 맞습니다. 버티면 비틀거리며 조금 밀려납니다.
function wound(e, angle) {
  e.hurt = 1;
  if (--e.hp <= 0) { kill(e, angle, false); return; }
  sound.wound();
  burst(e.x, e.y, angle, 5, 8, 0, ['mark']);
  rouse(e);
  if (!lab.stagger || e.held > 0) return;
  e.stun = ENEMY.stagger;
  e.kx += Math.cos(angle) * 160;
  e.ky += Math.sin(angle) * 160;
}

function kill(e, angle, head) {
  enemies = enemies.filter(other => other !== e);
  if (player.shield === e) player.shield = null;
  head ? sound.head() : sound.hit();
  burst(e.x, e.y, angle, 16, 13, 0, head ? ['gold', 'mark', 'pale'] : ['mark', 'mark', 'pale']);
  leaveStain(e.x, e.y, angle, 'mark');
  if (lab.pickups && ROLES[e.role].gun) pickups.push({ x: e.x, y: e.y, angle: random(0, TAU) });   // 총을 떨어뜨립니다
  showScore();
  checkClear();
}

function hurtPlayer(angle) {
  if (over) return;
  player.hp--;
  player.hurt = 1;
  sound.hurt();
  burst(player.x, player.y, angle, 6, 8, 0, ['hero']);
  showScore();
  if (player.hp > 0) return;
  over = 'lost';
  leaveStain(player.x, player.y, angle, 'hero');
  sound.fall();
  burst(player.x, player.y, angle, 18, 13, 0, ['hero', 'hero', 'face']);
  endGame(800);
}

function burst(x, y, angle, count, size, sides, colors) {
  if (calm.matches || quiet) return;
  for (let i = 0; i < count; i++) {
    const a = angle + random(-1.2, 1.2), v = random(80, 480);
    shards.push({
      x: x + random(-size, size), y: y + random(-size, size),
      vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      r: random(size * 0.4, size), sides, angle: random(0, TAU), spin: random(-9, 9),
      life: 1, color: colors[i % colors.length],
    });
  }
}
