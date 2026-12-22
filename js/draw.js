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

// 바닥에는 벽 위치를 알려 주는 테두리와, 증원이 들어오는 문만 그립니다.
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
  if (!waveList().length) return;
  ctx.fillStyle = pending.length ? color.gold : color.line;   // 증원이 남아 있는 동안은 금색입니다
  for (const d of doors) {
    const flat = d.y <= WALL + 1 || d.y >= h - WALL - 1;
    ctx.fillRect(d.x - (flat ? 45 : 5), d.y - (flat ? 5 : 45), flat ? 90 : 10, flat ? 10 : 90);
  }
}

function drawWall(w) {
  if (LOOK.halo) {
    ctx.fillStyle = HALO;
    ctx.fillRect(w.x - w.w / 2 - HALO_SIZE, w.y - w.h / 2 - HALO_SIZE, w.w + HALO_SIZE * 2, w.h + HALO_SIZE * 2);
  }
  ctx.beginPath();
  ctx.rect(w.x - w.w / 2, w.y - w.h / 2, w.w, w.h);
  ctx.fillStyle = color.tile;
  ctx.fill();
  rim();
}

function drawTarget(t) {
  if (LOOK.halo) shape(t.x, t.y, t.r + HALO_SIZE, t.sides, t.angle, HALO);
  shape(t.x, t.y, t.r, t.sides, t.angle, color.mark);   // 몸 전체가 한 가지 색이고, 이 모양이 곧 맞는 범위입니다
  rim();
  shape(t.x, t.y, t.r * 0.64, t.sides, t.angle, color.pale);   // 가는 고리 하나
  shape(t.x, t.y, t.r * 0.56, t.sides, t.angle, color.mark);
  shape(t.x, t.y, t.r * 0.14, 0, 0, color.pale);               // 한가운데의 점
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

// 위에서 본 사람은 충돌 크기와 똑같은 반지름 r의 원입니다. 원 밖으로는 아무것도 나오지 않습니다.
// 안쪽 표시가 바라보는 방향과 무기를 알립니다: 총이 있으면 중심에서 가장자리까지의 막대, 맨손이면 앞을 가리키는 쐐기.
function drawActor(a, r, fill, mark, gun = true) {
  if (LOOK.halo) shape(a.x, a.y, r + HALO_SIZE, 0, 0, HALO);
  shape(a.x, a.y, r, 0, 0, fill);
  rim();
  const cos = Math.cos(a.angle), sin = Math.sin(a.angle);
  ctx.beginPath();
  if (gun) {
    ctx.moveTo(a.x + cos * 4, a.y + sin * 4);
    ctx.lineTo(a.x + cos * (r - 1), a.y + sin * (r - 1));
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

// 적의 길 찾기를 보여 줍니다: 엄폐물 모서리의 길목들과 그 사이의 연결, 그리고 적마다 지금 가려는 길
function drawPaths() {
  ctx.lineCap = 'round';
  ctx.strokeStyle = ctx.fillStyle = color.hero;
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.12;
  ctx.beginPath();
  nodes.forEach((a, i) => nodes.forEach((b, j) => {
    if (j <= i || links[i][j] === Infinity) return;
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  }));
  ctx.stroke();
  ctx.globalAlpha = 0.45;
  for (const n of nodes) shape(n.x, n.y, 3, 0, 0, color.hero);
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 6]);
  for (const e of enemies) {
    if (!e.alert || !e.path) continue;
    const tone = e.role === 'flanker' ? color.side : color.mark;
    ctx.globalAlpha = 0.7;
    ctx.strokeStyle = tone;
    ctx.beginPath();
    ctx.moveTo(e.x, e.y);
    for (const p of e.path) ctx.lineTo(p.x, p.y);
    ctx.stroke();
    for (const p of e.path.slice(0, -1)) shape(p.x, p.y, 4, 0, 0, tone);   // 거쳐 갈 길목
  }
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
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
  const body = e.hurt > 0.4 ? color.pale : e.role === 'flanker' ? color.side : color.mark;   // 맞으면 잠깐 하얗게 번쩍입니다
  drawActor(e, ENEMY.radius, body, e.hurt > 0.4 ? color.mark : color.pale, ROLES[e.role].gun);
  if (ROLES[e.role].still) shape(e.x, e.y, 7, 4, TAU / 8, e.hurt > 0.4 ? color.mark : color.pale);   // 고정된 적은 가운데에 네모 표시
  ctx.globalAlpha = 1;
}

function draw() {
  const k = world.scale * world.dpr, alive = over !== 'lost';
  ctx.setTransform(k, 0, 0, k, 0, 0);
  drawFloor();
  if (lab.dodge) drawDodgeUnder();
  pickups.forEach(drawPickup);
  targets.forEach(drawTarget);
  for (const b of bullets) {
    if (b.r) shape(b.x, b.y, b.r, 0, 0, color.mark);   // 투사체 실험실: 충돌하는 원 그대로
    else drawBullet(b, b.from === 'enemy' ? color.mark : color.hero);
  }
  enemies.forEach(drawEnemy);
  if (alive) {
    drawActor(player, PLAYER.radius, player.hurt > 0.4 ? color.mark : color.hero, color.face);
    ctx.lineCap = 'round';
    if (player.reloading > 0) {               // 재장전: 차오르는 금색 고리
      ctx.strokeStyle = color.gold;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(player.x, player.y, PLAYER.radius + 12, -TAU / 4, -TAU / 4 + TAU * (1 - player.reloading / PLAYER.reload));
      ctx.stroke();
    }
  }
  walls.forEach(drawWall);
  if (LOOK.paths) drawPaths();
  for (const s of shards) shape(s.x, s.y, s.r * s.life, s.sides, s.angle, color[s.color]);
  if (alive && !over && lab.panel && AUTO.on && SIM.think && pilot.view) drawThinking();
  if (lab.dodge) drawDodgeOver();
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
