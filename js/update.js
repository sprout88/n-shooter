// 한 걸음의 진행: 이동, 총알, 피해, 승패

/* ───────── 업데이트 ───────── */
function movePlayer(dt) {
  const [dx, dy] = steer(), speed = PLAYER.speed;
  if (!dx && !dy) return;
  const edge = WALL + PLAYER.radius;
  const next = { x: player.x + dx * speed * dt, y: player.y + dy * speed * dt };
  for (let i = 0; i < 4; i++) {
    for (const t of targets) {                // 더미 표면을 따라 미끄러지도록 바깥으로 밀어냅니다
      const d = surfaceDistance(t, next.x, next.y), depth = PLAYER.radius - d;
      if (depth <= 0) continue;
      const nx = surfaceDistance(t, next.x + 0.01, next.y) - d, ny = surfaceDistance(t, next.x, next.y + 0.01) - d;
      const n = Math.hypot(nx, ny) || 1;
      next.x += nx / n * depth;
      next.y += ny / n * depth;
    }
    for (const e of enemies) {                // 적의 몸은 뚫고 지나갈 수 없습니다
      const sx = next.x - e.x, sy = next.y - e.y, gap = Math.hypot(sx, sy) || 1, need = PLAYER.radius + ENEMY.radius;
      if (gap >= need) continue;
      next.x += sx / gap * (need - gap);
      next.y += sy / gap * (need - gap);
    }
    for (const o of covers) {                 // 엄폐물도 뚫고 지나갈 수 없습니다
      const sx = next.x - o.x, sy = next.y - o.y, gap = Math.hypot(sx, sy) || 1, need = PLAYER.radius + COVER.radius;
      if (gap >= need) continue;
      next.x += sx / gap * (need - gap);
      next.y += sy / gap * (need - gap);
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
  if (lab.dodge) dodgeUpdate(dt);
  if (piloted() && !over) lab.dodge ? dodgePilot() : lab.brain ? think(dt) : autopilot(dt);
  if (over) pilot.x = pilot.y = 0;             // 판이 끝나면 자동 조종은 그 자리에 섭니다
  const fromX = player.x, fromY = player.y;
  if (over !== 'lost') movePlayer(dt);
  walk(gait, player.x - fromX, player.y - fromY, dt, true);
  player.recoil = Math.max(0, player.recoil - dt * 8);
  player.hurt = Math.max(0, player.hurt - dt * 5);
  player.fireWait = Math.max(0, player.fireWait - dt);
  if (player.reloading > 0 && (player.reloading -= dt) <= 0) finishReload();

  for (const e of enemies) moveEnemy(e, dt);
  for (const o of covers) o.hurt = Math.max(0, o.hurt - dt * 5);
  if (lab.royale && !over) shrinkZone(dt);

  for (const b of bullets) {
    // 빠른 총알이 더미을 건너뛰지 않도록 반지름만큼씩 나눠서 움직입니다.
    const radius = b.r ?? BULLET.radius;      // 투사체 실험실의 투사체는 제 반지름을 가집니다
    const steps = Math.ceil(b.speed * dt / Math.min(radius, BULLET.radius));
    for (let i = 0; i < steps && !b.dead; i++) {
      const prey = b.prey ?? player;          // 유도 총알이 쫓는 상대. 배틀로얄에서는 다른 적일 수 있습니다
      if (b.homing && !over && (prey === player || prey.hp > 0)) {   // 걸음마다 상대 쪽으로 방향을 다시 잡습니다
        b.angle = Math.atan2(prey.y - b.y, prey.x - b.x);
        b.vx = Math.cos(b.angle) * b.speed;
        b.vy = Math.sin(b.angle) * b.speed;
      }
      b.x += b.vx * dt / steps;
      b.y += b.vy * dt / steps;
      const near = (o, r) => Math.hypot(b.x - o.x, b.y - o.y) < r;
      const mine = b.from === 'player';
      const target = !b.homing && targets.find(t => surfaceDistance(t, b.x, b.y) < radius);   // 유도 총알은 플레이어 말고는 아무것에도 막히지 않습니다
      // 플레이어의 총알은 붙잡은 적을 지나치고, 적의 총알은 붙잡힌 적(과 아군 사격이 켜져 있으면 다른 적)에 맞습니다
      const enemy = enemies.find(e => (b.homing ? e === prey : mine || (friendly() && e !== b.owner))
        && near(e, ENEMY.radius + radius));   // 총알의 원과 몸의 원이 닿으면 명중입니다
      const cover = !b.homing && covers.find(o => near(o, COVER.radius + radius));   // 유도 총알은 엄폐물도 지나칩니다
      if (cover) {                            // 엄폐물은 누구의 총알이든 막고, 막은 만큼 닳습니다
        b.dead = true;
        cover.hurt = 1;
        sound.wall();
        if (--cover.hp <= 0) {
          covers = covers.filter(o => o !== cover);
          burst(cover.x, cover.y, b.angle, 14, 12, 0, ['tile', 'tile', 'line']);
        } else burst(b.x, b.y, b.angle + Math.PI, 4, 6, 0, ['tile']);
      } else if (hitsWall(b)) {
        b.dead = true;
        sound.wall();
        burst(b.x, b.y, b.angle + Math.PI, 5, 6, 0, [mine ? 'hero' : 'mark']);
        leaveMark(b.x, b.y, 'hero', 0.3, [{ x: 0, y: 0, r: 3.5 }]);   // 총알 자국
      } else if (target) {                    // 적의 총알은 더미에 막히기만 합니다
        b.dead = true;
        if (mine) removeTarget(target, b.angle); else sound.wall();
      } else if (enemy) {
        b.dead = true;
        if (mine) hits++;
        wound(enemy, b.angle);
      } else if (!mine && !over && (!b.homing || prey === player) && near(player, PLAYER.radius + radius)) {
        b.dead = true;
        hurtPlayer(b.angle, b);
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

// 배틀로얄: 안전 구역이 줄어들고, 밖에 있는 쪽은 일정한 간격으로 체력이 깎입니다. 경직은 주지 않습니다.
function shrinkZone(dt) {
  zone.r = Math.max(ROYALE.rest, zone.full - (zone.full - ROYALE.rest) * clock / ROYALE.shrink);
  if ((zone.tick += dt) < ROYALE.hurtEvery) return;
  zone.tick = 0;
  for (const e of [...enemies]) {
    if (!outside(e)) continue;
    const away = Math.atan2(e.y - zone.y, e.x - zone.x);
    e.hurt = 1;
    if (--e.hp <= 0) kill(e, away); else burst(e.x, e.y, away, 4, 7, 0, ['mark']);
  }
  if (outside(player)) hurtPlayer(Math.atan2(player.y - zone.y, player.x - zone.x));
}

// 판이 끝나면 조금 뒤에 결과 창을 띄웁니다. 진화 실험실에서는 결과 창 없이 바로 다음 판으로 넘어갑니다.
function endGame(delay) {
  if (!quiet) resultTimer = setTimeout(lab.brain ? newGame : showResult, delay);
}

// 상대가 있던 판에서 더미과 적이 모두 사라지면 이깁니다.
function checkClear() {
  if (over || !total || targets.length || enemies.length) return;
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

// 적이 한 발 맞습니다. 버티면 잠깐 경직됩니다.
function wound(e, angle) {
  e.hurt = 1;
  if (--e.hp <= 0) { kill(e, angle); return; }
  sound.wound();
  burst(e.x, e.y, angle, 5, 8, 0, ['mark']);
  e.stun = ENEMY.stagger;
}

function kill(e, angle) {
  enemies = enemies.filter(other => other !== e);
  sound.hit();
  burst(e.x, e.y, angle, 16, 13, 0, ['mark', 'mark', 'pale']);
  leaveStain(e.x, e.y, angle, 'mark');
  showScore();
  checkClear();
}

function hurtPlayer(angle, bullet) {
  if (over) return;
  if (lab.dodge) {                            // 투사체 실험실에서는 체력이 줄지 않고, 맞았다는 것만 셉니다
    bullet.volley.hit = true;
    player.hurt = 1;
    sound.hurt();
    burst(player.x, player.y, angle, 6, 8, 0, ['hero']);
    return;
  }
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
