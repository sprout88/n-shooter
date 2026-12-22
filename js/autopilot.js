// 사수 자동 조종

/* 자동 조종: 사람 대신 규칙이 사수를 움직입니다.
   가장 위험한 적을 겨누고, 적과 날아오는 총알에서 멀어지며, 탄이 떨어지면 재장전합니다.
   이번 걸음에 무엇을 보고 어떻게 정했는지는 pilot.view에 남겨, 화면에 그려 보일 수 있게 합니다. */
function autopilot(dt) {
  const foes = enemies.filter(e => !(e.held > 0));
  let target = null, least = Infinity;
  for (const e of foes) {                     // 보이는 적 가운데 가깝고 위험한 쪽부터
    if (!clearLine(player, e, 2)) continue;
    const score = dist(player, e) - (e.role === 'rusher' ? 120 : 0) - (e.down > 0 ? 60 : 0);
    if (score < least) { least = score; target = e; }
  }

  // 이동은 아래 힘들을 더한 방향입니다. 이름은 draw.js의 THINK와 짝을 이룹니다.
  const forces = { foes: [0, 0], bullets: [0, 0], walls: [0, 0], strafe: [0, 0], seek: [0, 0], ammo: [0, 0] };
  const push = (name, x, y) => { forces[name][0] += x; forces[name][1] += y; };
  const near = [], threats = [];
  let dodge = false;

  for (const e of foes) {                     // 가까운 적에게서 멀어집니다
    const d = dist(player, e) || 1, reach = e.role === 'rusher' ? 260 : 170;
    if (d >= reach) continue;
    near.push([e, reach]);
    push('foes', (player.x - e.x) / d * (reach - d) / reach * 2, (player.y - e.y) / d * (reach - d) / reach * 2);
  }
  for (const b of bullets) {                  // 날아오는 총알의 진행선에서 옆으로 비킵니다
    if (b.from !== 'enemy') continue;
    const rx = player.x - b.x, ry = player.y - b.y;
    const along = (rx * b.vx + ry * b.vy) / b.speed, side = (rx * b.vy - ry * b.vx) / b.speed;
    if (along < 0 || along > 320 || Math.abs(side) > 60) continue;
    threats.push(b);
    const k = (1 - Math.abs(side) / 60) * 2.5 * (side >= 0 ? 1 : -1);
    push('bullets', b.vy / b.speed * k, -b.vx / b.speed * k);
    if (along < 90 && Math.abs(side) < 26) dodge = true;
  }
  const margin = 90;                          // 구석에 몰리지 않게 벽에서 떨어집니다
  push('walls',
    clamp((margin - (player.x - WALL)) / margin, 0, 1) - clamp((margin - (world.w - WALL - player.x)) / margin, 0, 1),
    clamp((margin - (player.y - WALL)) / margin, 0, 1) - clamp((margin - (world.h - WALL - player.y)) / margin, 0, 1));
  if (target) {                               // 겨눈 적 둘레를 옆걸음으로 돕니다
    if ((pilot.swap -= dt) <= 0) { pilot.strafe = Math.random() < 0.5 ? -1 : 1; pilot.swap = random(0.8, 2); }
    const d = dist(player, target) || 1;
    push('strafe', -(target.y - player.y) / d * pilot.strafe * 0.6, (target.x - player.x) / d * pilot.strafe * 0.6);
  } else if (foes.length) {                   // 보이는 적이 없으면 가장 가까운 적을 찾아갑니다
    const hidden = foes.reduce((a, b) => dist(player, a) < dist(player, b) ? a : b), via = waypoint(player, hidden);
    const d = dist(player, via) || 1;
    push('seek', (via.x - player.x) / d, (via.y - player.y) / d);
  }
  if (pickups.length && player.reserve < PLAYER.magazine) {   // 탄이 모자라면 떨어진 총을 주우러 갑니다
    const gun = pickups.reduce((a, b) => dist(player, a) < dist(player, b) ? a : b), d = dist(player, gun) || 1;
    push('ammo', (gun.x - player.x) / d * 1.2, (gun.y - player.y) / d * 1.2);
  }
  const mx = Object.values(forces).reduce((n, f) => n + f[0], 0), my = Object.values(forces).reduce((n, f) => n + f[1], 0);
  const m = Math.hypot(mx, my);
  pilot.x = m > 0.15 ? mx / m : 0;
  pilot.y = m > 0.15 ? my / m : 0;

  // 방금 한 행동은 잠깐 남겨 두고, 그 뒤에는 지금 하고 있는 일을 적습니다.
  const say = text => { pilot.act = text; pilot.actFor = 0.3; };
  if ((pilot.actFor -= dt) <= 0) pilot.act = player.reloading > 0 ? '재장전' : target ? '조준' : foes.length ? '적 찾는 중' : '대기';

  if (target) {
    const turn = wrap(Math.atan2(target.y - player.y, target.x - player.x) + pilot.jitter - player.angle);
    player.angle += clamp(turn, -AUTO.turn * dt, AUTO.turn * dt);
    const close = lab.melee && target.down <= 0 && dist(player, target) < PLAYER.shoveReach * 0.85;
    if (close && Math.abs(turn) < 0.8 && player.shove <= 0) {
      shove();
      say('밀치기');
    } else if (Math.abs(turn) < 0.05 && player.fireWait <= 0 && player.reloading <= 0) {
      if (!lab.ammo || player.ammo) say('발사');
      fire();
      player.fireWait = AUTO.fireEvery;
      pilot.jitter = random(-AUTO.error, AUTO.error);   // 다음 발의 조준 오차
    }
  }
  if (lab.ammo && (!player.ammo || (!target && player.ammo < PLAYER.magazine))) reload();
  if (dodge && lab.roll && player.roll <= 0 && player.rollWait <= 0 && !player.shield) {
    roll();
    say('구르기');
  }
  pilot.view = { target, forces, near, threats };
}
