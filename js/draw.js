// 그리기

/* ───────── 그리기 ───────── */
const color = {};
function readColors() {                       // 캔버스에는 CSS 변수를 직접 쓸 수 없어 계산된 값을 읽습니다
  for (const name of ['floor', 'line', 'hero', 'face', 'mark', 'side', 'pale', 'tile', 'gold']) {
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

// 바닥에는 격자와 흔적, 벽 위치를 알려 주는 테두리만 그립니다.
function drawFloor() {
  const { w, h } = world;
  ctx.fillStyle = color.floor;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = color.line;
  if (LOOK.grid) {                            // 가운데에서 바깥으로 GRID 간격의 격자
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let x = w / 2 % GRID; x < w - WALL; x += GRID) if (x > WALL) { ctx.moveTo(x, WALL); ctx.lineTo(x, h - WALL); }
    for (let y = h / 2 % GRID; y < h - WALL; y += GRID) if (y > WALL) { ctx.moveTo(WALL, y); ctx.lineTo(w - WALL, y); }
    ctx.stroke();
  }
  if (LOOK.traces && marks.length) {          // 흔적은 수백 개가 쌓이므로, 색과 진하기가 같은 것끼리 모아 한 번에 칠합니다
    const groups = new Map();
    for (const m of marks) {
      const key = m.tone + m.alpha;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(m);
    }
    for (const group of groups.values()) {
      ctx.beginPath();
      for (const m of group) {
        for (const blob of m.blobs) {
          ctx.moveTo(m.x + blob.x + blob.r, m.y + blob.y);
          ctx.arc(m.x + blob.x, m.y + blob.y, blob.r, 0, TAU);
        }
      }
      ctx.globalAlpha = group[0].alpha;
      ctx.fillStyle = color[group[0].tone];
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  ctx.strokeStyle = color.line;
  ctx.lineWidth = 5;
  ctx.strokeRect(WALL, WALL, w - WALL * 2, h - WALL * 2);
}

function drawTarget(t) {
  if (LOOK.halo) shape(t.x, t.y, t.r + HALO_SIZE, t.sides, t.angle, HALO);
  shape(t.x, t.y, t.r, t.sides, t.angle, color.mark);   // 몸 전체가 한 가지 색이고, 이 모양이 곧 맞는 범위입니다
  rim();
  shape(t.x, t.y, t.r * 0.64, t.sides, t.angle, color.pale);   // 가는 고리 하나
  shape(t.x, t.y, t.r * 0.56, t.sides, t.angle, color.mark);
  shape(t.x, t.y, t.r * 0.14, 0, 0, color.pale);               // 한가운데의 점
}

// 엄폐물: 위에서 본 드럼통. 그려진 원이 곧 막는 범위입니다.
// 짙은 테두리 안의 밝은 뚜껑이 남은 체력만큼만 채워져 있고, 닳은 만큼 시계 방향으로 비어 갑니다.
function drawCover(o) {
  const r = COVER.radius, lid = r * 0.74, left = o.hp / o.full;
  if (LOOK.halo) shape(o.x, o.y, r + HALO_SIZE, 0, 0, HALO);
  shape(o.x, o.y, r, 0, 0, o.hurt > 0.4 ? color.pale : color.tile);   // 맞으면 잠깐 하얗게 번쩍입니다
  rim();
  ctx.globalAlpha = 0.28;                     // 비어 있는 뚜껑 자리
  shape(o.x, o.y, lid, 0, 0, color.floor);
  ctx.globalAlpha = 1;
  ctx.beginPath();                            // 남은 체력만큼의 부채꼴
  ctx.moveTo(o.x, o.y);
  ctx.arc(o.x, o.y, lid, -TAU / 4, -TAU / 4 + TAU * left);
  ctx.closePath();
  ctx.fillStyle = color.line;
  ctx.fill();
  shape(o.x, o.y, r * 0.2, 0, 0, color.tile);   // 가운데 마개
}

function drawBullet(b, fill) {
  const cos = Math.cos(b.angle), sin = Math.sin(b.angle);
  ctx.lineCap = 'round';
  ctx.strokeStyle = fill;
  if (LOOK.traces) {                          // 지나온 길의 옅은 꼬리
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x - cos * 70, b.y - sin * 70);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.lineWidth = BULLET.radius * 2;
  ctx.beginPath();
  ctx.moveTo(b.x, b.y);
  ctx.lineTo(b.x - cos * 14, b.y - sin * 14);
  ctx.stroke();
  if (!b.homing) return;
  ctx.strokeStyle = color.gold;               // 유도 총알: 같은 크기의 몸 안에 금색 심을 넣어, 밝은 바닥에서도 보이게 합니다
  ctx.lineWidth = BULLET.radius * 2 - 5;
  ctx.stroke();
}

// pull은 총을 뒤로 당긴 정도(0~1)입니다. 당겨도 총은 몸의 원 안에 있습니다.
function drawActor(a, r, fill, mark, gun = true, pull = 0) {
  if (LOOK.halo) shape(a.x, a.y, r + HALO_SIZE, 0, 0, HALO);
  shape(a.x, a.y, r, 0, 0, fill);
  rim();
  const cos = Math.cos(a.angle), sin = Math.sin(a.angle);
  ctx.beginPath();
  if (gun) {
    const back = pull * 11;
    ctx.moveTo(a.x + cos * (4 - back), a.y + sin * (4 - back));
    ctx.lineTo(a.x + cos * (r - 1 - back), a.y + sin * (r - 1 - back));
    ctx.lineCap = 'butt';
    ctx.lineWidth = 7;
    ctx.strokeStyle = mark;
    ctx.stroke();
  } else {
    const back = r * 0.15, half = r * 0.55;
    ctx.moveTo(a.x + cos * (r - 3), a.y + sin * (r - 3));
    ctx.lineTo(a.x + cos * back - sin * half, a.y + sin * back + cos * half);
    ctx.lineTo(a.x + cos * back + sin * half, a.y + sin * back - cos * half);
    ctx.closePath();
    ctx.fillStyle = mark;
    ctx.fill();
  }
  if (gun && a.recoil > 0.45 && !calm.matches) {   // 총구 불꽃은 잠깐 번쩍이는 효과라 원 밖에 그립니다
    shape(a.x + cos * (r + 12), a.y + sin * (r + 12), 14 * a.recoil, 4, a.angle, color.pale);
  }
}

// 체력: 머리 위의 점. 남은 만큼 진하고, 잃은 만큼 옅습니다. 열 개가 넘으면 위로 줄을 쌓습니다.
function drawPips(x, y, hp, full) {
  const gap = 9, perRow = 10;
  for (let i = 0; i < full; i++) {
    const row = Math.floor(i / perRow), inRow = Math.min(perRow, full - row * perRow);
    ctx.globalAlpha = i < hp ? 1 : 0.22;
    shape(x + (i % perRow - (inRow - 1) / 2) * gap, y - row * gap, 3, 0, 0, color.hero);
  }
  ctx.globalAlpha = 1;
}

function drawEnemy(e) {
  const body = e.hurt > 0.4 ? color.pale : e.role === 'flanker' ? color.side : color.mark;   // 맞으면 잠깐 하얗게 번쩍입니다
  // 쏘기 직전에는 총을 점점 뒤로 당기고, 쏘는 순간 제자리로 튀어나옵니다
  const pull = ROLES[e.role].gun && e.cooldown < ENEMY.tell ? 1 - Math.max(0, e.cooldown) / ENEMY.tell : 0;
  drawActor(e, ENEMY.radius, body, e.hurt > 0.4 ? color.mark : color.pale, ROLES[e.role].gun, pull);
  if (ROLES[e.role].still) shape(e.x, e.y, 7, 4, TAU / 8, ROLES[e.role].homing ? color.gold : e.hurt > 0.4 ? color.mark : color.pale);   // 고정된 적은 가운데에 네모 표시. 유도고정은 금색
  drawPips(e.x, e.y - ENEMY.radius - 17, e.hp, e.full);
  if (e.stun > 0) {                           // 경직: 남은 시간만큼 줄어드는 고리
    ctx.strokeStyle = color.pale;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(e.x, e.y, ENEMY.radius + 8, -TAU / 4, -TAU / 4 + TAU * Math.min(1, e.stun / ENEMY.stagger));
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function draw() {
  const k = world.scale * world.dpr, alive = over !== 'lost';
  ctx.setTransform(k, 0, 0, k, 0, 0);
  drawFloor();
  if (lab.royale) {                           // 안전 구역 밖을 어둡게 칠하고 경계를 긋습니다
    ctx.beginPath();
    ctx.rect(0, 0, world.w, world.h);
    ctx.arc(zone.x, zone.y, zone.r, 0, TAU, true);
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = color.mark;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color.mark;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(zone.x, zone.y, zone.r, 0, TAU);
    ctx.stroke();
  }
  if (lab.dodge) drawDodgeUnder();
  targets.forEach(drawTarget);
  covers.forEach(drawCover);
  for (const b of bullets) {
    if (b.r) shape(b.x, b.y, b.r, 0, 0, color.mark);   // 투사체 실험실: 충돌하는 원 그대로
    else drawBullet(b, b.homing ? '#17181c' : b.from === 'enemy' ? color.mark : color.hero);   // 유도 총알은 검은 테두리에 금색 심
  }
  enemies.forEach(drawEnemy);
  if (alive) {
    drawActor(player, PLAYER.radius, player.hurt > 0.4 ? color.mark : color.hero, color.face);
    if (!lab.dodge) drawPips(player.x, player.y - PLAYER.radius - 17, player.hp, PLAYER.hp);   // 투사체 실험실에서는 체력이 줄지 않습니다
    ctx.lineCap = 'round';
    if (player.reloading > 0) {               // 재장전: 차오르는 금색 고리
      ctx.strokeStyle = color.gold;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(player.x, player.y, PLAYER.radius + 12, -TAU / 4, -TAU / 4 + TAU * (1 - player.reloading / PLAYER.reload));
      ctx.stroke();
    }
  }
  for (const s of shards) shape(s.x, s.y, s.r * s.life, s.sides, s.angle, color[s.color]);
  if (alive && !over && lab.pilot && SIM.think && pilot.view) drawThinking();
  if (lab.dodge) drawDodgeOver();
  if (lab.brain) kind().draw();
}

/* ───────── 자동 조종의 판단 보기 ─────────
   autopilot이 남긴 pilot.view를 그립니다. 힘마다 이름과 색이 있고, 화살표 길이가 그 힘의 세기입니다. */
const THINK = {
  foes: ['적 피하기', '#a855f7'],
  bullets: ['총알 피하기', '#f97316'],
  walls: ['벽에서 떨어지기', '#3b82f6'],
  strafe: ['옆걸음', '#22a55a'],
  cover: ['엄폐', '#0ea5a4'],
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
  const { target, forces, near, threats, scores, hide } = pilot.view, { x, y } = player;

  if (hide) {                                 // 가려는 엄폐 자리
    ctx.strokeStyle = THINK.cover[1];
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 6]);
    ctx.beginPath();
    ctx.arc(hide.x, hide.y, PLAYER.radius, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (scores) for (const [e, score] of scores)   // 유틸리티: 적마다 매긴 점수
    if (e.hp > 0) label(score.toFixed(1), e.x, e.y + ENEMY.radius + 16, e === target ? color.hero : color.line);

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
