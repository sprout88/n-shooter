// 그리기

/* ───────── 그리기 ───────── */
const color = {};
function readColors() {                       // 캔버스에는 CSS 변수를 직접 쓸 수 없어 계산된 값을 읽습니다
  for (const name of ['floor', 'line', 'shade', 'hero', 'face', 'mark', 'side', 'pale', 'tile', 'gold']) {
    canvas.style.color = `var(--${name})`;
    color[name] = getComputedStyle(canvas).color;
  }
}

function shape(x, y, r, sides, angle, fill) {
  ctx.beginPath();
  if (sides) {
    for (let i = 0; i < sides; i++) {
      const a = angle + i * TAU / sides;
      ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    }
  } else {
    ctx.arc(x, y, r, 0, TAU);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

// 빛은 왼쪽 위에서 옵니다. 타겟을 오른쪽 아래로 from에서 to까지 밀 때 지나는 자리를 칠해 옆면과 그림자를 만듭니다.
const SHADOW = { x: 1, y: 1.2 };
function extrude(t, from, to, fill) {
  const near = { x: t.x + SHADOW.x * from, y: t.y + SHADOW.y * from };
  const far = { x: t.x + SHADOW.x * to, y: t.y + SHADOW.y * to };
  ctx.beginPath();
  if (!t.sides) {
    ctx.moveTo(near.x, near.y);
    ctx.lineTo(far.x, far.y);
    ctx.lineCap = 'round';
    ctx.lineWidth = t.r * 2;
    ctx.strokeStyle = fill;
    ctx.stroke();
    return;
  }
  const step = TAU / t.sides;
  for (let i = 0; i < t.sides; i++) {
    const a = t.angle + i * step, facing = a + step / 2;
    const c = Math.cos(facing) * SHADOW.x + Math.sin(facing) * SHADOW.y > 0 ? far : near;
    for (const v of [a, a + step]) ctx.lineTo(c.x + Math.cos(v) * t.r, c.y + Math.sin(v) * t.r);
  }
  ctx.fillStyle = fill;
  ctx.fill();
}

// 바닥에는 벽 위치를 알려 주는 테두리와, 증원이 들어오는 문만 그립니다.
function drawFloor() {
  const { w, h } = world;
  ctx.fillStyle = color.floor;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = color.line;
  ctx.lineWidth = 5;
  ctx.strokeRect(WALL, WALL, w - WALL * 2, h - WALL * 2);
  if (!waveList().length) return;
  ctx.fillStyle = pending.length ? color.gold : color.line;   // 증원이 남아 있는 동안은 금색입니다
  for (const d of doors) {
    const flat = d.y <= WALL + 1 || d.y >= h - WALL - 1;
    ctx.fillRect(d.x - (flat ? 45 : 5), d.y - (flat ? 5 : 45), flat ? 90 : 10, flat ? 10 : 90);
  }
}

function drawWall(w, dx, dy, fill) {
  ctx.fillStyle = fill;
  ctx.fillRect(w.x - w.w / 2 + dx, w.y - w.h / 2 + dy, w.w, w.h);
}

function drawTarget(t) {
  extrude(t, 0, 6, color.side);
  [1, 0.68, 0.36].forEach((k, i) => shape(t.x, t.y, t.r * k, t.sides, t.angle, i % 2 ? color.pale : color.mark));
}

function drawBullet(b, dx, dy, fill) {
  const cos = Math.cos(b.angle), sin = Math.sin(b.angle);
  ctx.lineCap = 'round';
  ctx.lineWidth = BULLET.radius * 2;
  ctx.strokeStyle = fill;
  ctx.beginPath();
  ctx.moveTo(b.x + dx, b.y + dy);
  ctx.lineTo(b.x + dx - cos * 14, b.y + dy - sin * 14);
  ctx.stroke();
}

// 떨어진 총입니다. 금색 고리로 주울 수 있음을 알립니다.
function drawPickup(p) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.strokeStyle = color.gold;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 20, 0, TAU);
  ctx.stroke();
  ctx.rotate(p.angle);
  ctx.fillStyle = color.hero;
  ctx.fillRect(-14, -4, 28, 8);
  ctx.fillRect(-14, -4, 8, 13);
  ctx.restore();
}

// 위에서 본 사람입니다. 어깨는 타원, 총은 사각형, 머리와 손은 원, 발은 작은 타원입니다.
// a는 사수나 적, g는 그 걸음. face를 주면 머리와 손까지 그리고, 없으면 그림자용 윤곽만 그립니다.
// gun이 false면 맨손이고, size로 몸을 줄여 구르는 모습을 냅니다.
function drawActor(a, g, dx, dy, fill, face, gun = true, size = 1) {
  const kick = calm.matches ? 0 : a.recoil * 9;
  if (g.stride > 0.01 && size === 1) {        // 발은 가는 방향으로 번갈아 내딛고, 몸보다 먼저 그려 몸 아래에 깔립니다
    for (const side of [-1, 1]) {
      const along = Math.sin(g.phase) * side * g.stride * 23, across = side * 11;
      ctx.beginPath();
      ctx.ellipse(a.x + dx + g.x * along - g.y * across, a.y + dy + g.y * along + g.x * across,
        10, 6, Math.atan2(g.y, g.x), 0, TAU);
      ctx.fillStyle = fill;
      ctx.fill();
    }
  }
  ctx.save();
  ctx.translate(a.x + dx, a.y + dy);
  ctx.rotate(a.angle);
  ctx.scale(size, size);
  ctx.fillStyle = fill;
  if (gun) {
    ctx.fillRect(8 - kick, -7, MUZZLE - 8, 14);
    ctx.fillRect(MUZZLE - 14 - kick, -10, 14, 20);
  }
  ctx.beginPath();
  ctx.ellipse(0, 0, 22, 33, 0, 0, TAU);
  ctx.fill();
  if (!gun) for (const side of [-1, 1]) shape(22 + kick * 1.6, side * 17, 9, 0, 0, face ?? fill);   // 주먹은 칠 때 앞으로 나갑니다
  if (face) {
    if (gun) {
      shape(37 - kick, -9, 8, 0, 0, face);
      shape(25 - kick, 10, 8, 0, 0, face);
    }
    shape(-2, 0, 15, 0, 0, face);
    ctx.fillStyle = fill;
    ctx.fillRect(4, -8, 5, 16);
    if (gun && kick > 4) shape(MUZZLE + 10, 0, 16 * a.recoil, 4, 0, color.pale);
  }
  ctx.restore();
}

function drawEnemy(e) {
  if (!e.alert) {                             // 경계 전의 시야를 옅게 보여 줍니다
    ctx.globalAlpha = 0.1;
    ctx.beginPath();
    ctx.moveTo(e.x, e.y);
    ctx.arc(e.x, e.y, ENEMY.viewRange, e.angle - ENEMY.viewArc, e.angle + ENEMY.viewArc);
    ctx.fillStyle = color.mark;
    ctx.fill();
  }
  ctx.globalAlpha = e.down > 0 ? 0.5 : 1;     // 넘어진 적은 흐리게
  const body = e.hurt > 0.4 ? color.pale : e.role === 'flanker' ? color.side : color.mark;   // 맞으면 잠깐 하얗게 번쩍입니다
  drawActor(e, e.gait, 0, 0, body, color.pale, ROLES[e.role].gun);
  ctx.globalAlpha = 1;
}

function draw() {
  const k = world.scale * world.dpr, alive = over !== 'lost', size = player.roll > 0 ? 0.78 : 1;
  ctx.setTransform(k, 0, 0, k, 0, 0);
  drawFloor();
  pickups.forEach(drawPickup);
  for (const w of walls) drawWall(w, 10, 12, color.shade);
  for (const t of targets) extrude(t, 6, 16, color.shade);
  for (const e of enemies) if (e.down <= 0) drawActor(e, e.gait, 9, 11, color.shade, null, ROLES[e.role].gun);
  if (alive) drawActor(player, gait, 9, 11, color.shade, null, true, size);
  for (const b of bullets) drawBullet(b, 9, 11, color.shade);
  targets.forEach(drawTarget);
  for (const b of bullets) drawBullet(b, 0, 0, b.from === 'enemy' ? color.mark : color.hero);
  enemies.forEach(drawEnemy);
  if (alive) {
    drawActor(player, gait, 0, 0, player.hurt > 0.4 ? color.mark : color.hero, color.face, true, size);
    ctx.lineCap = 'round';
    if (player.push > 0) {                    // 밀치기: 앞으로 퍼지는 호
      ctx.globalAlpha = player.push * 0.7;
      ctx.strokeStyle = color.pale;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(player.x, player.y, 34 + (1 - player.push) * (PLAYER.shoveReach - 34), player.angle - PLAYER.shoveArc, player.angle + PLAYER.shoveArc);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    if (player.reloading > 0) {               // 재장전: 차오르는 금색 고리
      ctx.strokeStyle = color.gold;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(player.x, player.y, 46, -TAU / 4, -TAU / 4 + TAU * (1 - player.reloading / PLAYER.reload));
      ctx.stroke();
    }
  }
  for (const w of walls) drawWall(w, 0, 0, color.tile);
  for (const s of shards) shape(s.x, s.y, s.r * s.life, s.sides, s.angle, color[s.color]);
  if (alive && !over && lab.panel && AUTO.on && SIM.think && pilot.view) drawThinking();
  if (lab.brain) drawNet();
}

/* ───────── 자동 조종의 판단 보기 ─────────
   autopilot이 남긴 pilot.view를 그립니다. 힘마다 이름과 색이 있고, 화살표 길이가 그 힘의 세기입니다. */
const THINK = {
  foes: ['적 피하기', '#a855f7'],
  bullets: ['총알 피하기', '#f97316'],
  walls: ['벽에서 떨어지기', '#3b82f6'],
  strafe: ['옆걸음', '#22a55a'],
  seek: ['적 찾아가기', '#ec4899'],
  ammo: ['탄 주우러 가기', '#b8860b'],
};

// 바닥색 테두리를 둘러 어디에 놓여도 읽히는 글자입니다.
function label(text, x, y, fill) {
  ctx.font = '15px "Do Hyeon", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 5;
  ctx.strokeStyle = color.floor;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

function arrow(x, y, dx, dy, width, fill) {
  const length = Math.hypot(dx, dy);
  if (length < 4) return;
  const ux = dx / length, uy = dy / length, head = Math.min(12, length * 0.5) + width;
  const tipX = x + dx, tipY = y + dy, baseX = tipX - ux * head, baseY = tipY - uy * head;
  ctx.strokeStyle = ctx.fillStyle = fill;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(baseX, baseY);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(baseX - uy * head * 0.6, baseY + ux * head * 0.6);
  ctx.lineTo(baseX + uy * head * 0.6, baseY - ux * head * 0.6);
  ctx.closePath();
  ctx.fill();
}

function drawThinking() {
  const { target, forces, near, threats } = pilot.view, { x, y } = player;

  ctx.lineWidth = 2;
  ctx.setLineDash([6, 8]);
  ctx.globalAlpha = 0.5;
  ctx.strokeStyle = THINK.foes[1];
  for (const [e, reach] of near) {            // 이 원 안에 들어오면 그 적에게서 멀어지려 합니다
    ctx.beginPath();
    ctx.arc(e.x, e.y, reach, 0, TAU);
    ctx.stroke();
  }
  ctx.globalAlpha = 0.9;
  ctx.strokeStyle = THINK.bullets[1];
  for (const b of threats) {                  // 피하려는 총알과 그 진행선
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x + b.vx / b.speed * 320, b.y + b.vy / b.speed * 320);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  for (const b of threats) {
    ctx.beginPath();
    ctx.arc(b.x, b.y, 11, 0, TAU);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  if (target) {                               // 겨누는 적
    ctx.strokeStyle = color.gold;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(target.x, target.y, ENEMY.radius + 12, 0, TAU);
    ctx.stroke();
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(target.x, target.y);
    ctx.stroke();
    ctx.globalAlpha = 1;
    label('표적', target.x, target.y - ENEMY.radius - 28, color.hero);
  }

  if (pilot.x || pilot.y) arrow(x, y, pilot.x * 66, pilot.y * 66, 9, color.hero);   // 모두 더해 실제로 가는 방향
  for (const [name, [fx, fy]] of Object.entries(forces)) {
    const m = Math.hypot(fx, fy);
    if (m < 0.05) continue;
    const length = Math.min(140, 34 + m * 45), [text, fill] = THINK[name];
    arrow(x, y, fx / m * length, fy / m * length, 4, fill);
    label(text, x + fx / m * (length + 30), y + fy / m * (length + 18), fill);
  }
  label(pilot.act, x, y - 64, color.hero);    // 지금 하는 일
}
