// 플레이어 자동 조종

// 엄폐물이 사선을 가로막은 적인지. 세 방식 모두 가려진 적은 뒤로 미루고, 쏠 수 있는 적이 하나도 없을 때만 쏩니다(엄폐물이 닳습니다).
const COVER_PILOT = {
  reach: 200, pull: 1.6,                      // 엄폐하러 가는 최대 거리, 엄폐 자리로 끌리는 세기
  enemy: 1, homing: 3,                        // 가릴 상대의 무게: 총 든 적 한 명, 나를 쫓는 유도 총알 하나
  gain: 0.5,                                  // 지금 자리보다 이만큼은 더 가려 줘야 움직입니다
};
const HIDDEN = 1e4;                           // 가려진 적에게 매기는 벌점. 다른 어떤 차이보다 큽니다
const hidden = e => covers.some(o => segmentDistance(o, player, e) < COVER.radius + BULLET.radius);

/* 최근접 표적 고르기: 가장 가까운 적. 돌격형은 더 가까이 있는 셈 칩니다. */
function nearestTarget() {
  let target = null, least = Infinity;
  for (const e of enemies) {
    const score = dist(player, e) - (e.role === 'rusher' ? 120 : 0) + (hidden(e) ? HIDDEN : 0);
    if (score < least) { least = score; target = e; }
  }
  return { target, scores: null };
}

/* 순회 표적 고르기: 모든 적을 한 번씩 돌아가며 쏩니다. 이번 바퀴에 아직 안 쏜 적 가운데 가장 가까운 적을 고르고,
   모두 쏘았으면 새 바퀴를 시작합니다. 한 바퀴가 경직 시간보다 짧으면(적의 수 × 연사 간격 ≤ 경직) 모두가 멈춰 있습니다. */
function roundTarget() {
  const pick = () => {
    let target = null, least = Infinity;
    for (const e of enemies) {
      const d = dist(player, e) + (hidden(e) ? HIDDEN : 0);
      if (!pilot.shot.has(e) && d < least) { least = d; target = e; }
    }
    return target;
  };
  let target = pick();
  if (!target || hidden(target)) {            // 남은 적이 없거나 모두 가려졌으면 새 바퀴를 시작합니다
    pilot.shot.clear();
    target = pick();
  }
  return { target, scores: null };
}

/* 유틸리티 표적 고르기: 적마다 "지금 한 발을 쏘면 얼마나 이득인가"를 점수로 매겨 가장 높은 적을 쏩니다.
     이득   = 그 한 발이 적에게서 빼앗는 행동 시간. 죽이면 통째로(UTIL.kill), 아니면 경직이 늘어나는 만큼
     급함   = 그 적이 곧 쏘거나 칠수록, 가깝고 위험할수록 큽니다
     관성   = 쏘던 적과 가까운 적에 얹는 값. 화력을 모아야 적의 수가 빨리 줄어듭니다
   이미 날아가고 있는 내 총알도 셉니다. 그 총알로 죽을 적은 더 쏘지 않고,
   곧 경직될 적은 경직이 풀릴 때까지 미뤄 두고 다른 적을 쏩니다. 그래서 여러 적을 번갈아 묶어 둡니다. */
const UTIL = {
  kill: 4,        // 죽이는 한 발의 값 (빼앗는 행동 시간, 초)
  step: 1,        // 죽이지 못해도 죽음에 다가가는 값의 비중
  rusher: 6,      // 돌격형의 위험도. 주먹은 총알과 달리 피하기 어렵습니다
  near: 200,      // 총 든 적은 이 거리보다 멀수록 덜 위험하게 봅니다
  soon: 0.3,      // 급함을 재는 바닥값 (초)
  commit: 2,      // 쏘던 적을 계속 쏘는 값. 화력을 모아야 적의 수가 빨리 줄어듭니다
  close: 3,       // 가까운 적일수록 더하는 값
};
function utilityTarget() {
  const coming = new Map();                   // 적마다, 이미 날아가고 있는 내 총알의 수
  for (const b of bullets) {
    if (b.from === 'enemy') continue;
    let first = null, least = Infinity;
    for (const e of enemies) {
      const rx = e.x - b.x, ry = e.y - b.y, along = (rx * b.vx + ry * b.vy) / b.speed;
      if (along < 0 || along >= least || Math.abs(rx * b.vy - ry * b.vx) / b.speed > ENEMY.radius) continue;
      least = along; first = e;
    }
    if (first) coming.set(first, (coming.get(first) ?? 0) + 1);
  }

  let target = null, best = -Infinity;
  const scores = new Map();
  for (const e of enemies) {
    const role = ROLES[e.role], d = dist(player, e), hits = coming.get(e) ?? 0;
    const hp = e.hp - hits;
    if (hp <= 0) continue;                    // 날아가는 총알로 죽습니다
    const flight = d / BULLET.speed;
    const lands = Math.max(player.fireWait, player.reloading) + flight;   // 지금 쏘기로 하면 맞는 때
    const stun = Math.max(hits ? ENEMY.stagger : e.stun, 0);                   // 그때까지 남아 있을 경직
    const acts = stun + (role.gun ? Math.max(e.cooldown, 0)
      : Math.max(d - ENEMY.strikeReach, 0) / (role.speed * ENEMY.pace || 1) + 0.35);
    let gain;
    if (hp <= 1) gain = UTIL.kill;
    else {
      gain = ENEMY.stagger - Math.max(stun - lands, 0);                        // 경직이 새로 늘어나는 만큼
      if (ENEMY.staggerReset && role.gun) gain += Math.max(role.fireEvery * ENEMY.fireScale - Math.max(e.cooldown, 0), 0);
      gain += UTIL.kill / hp * UTIL.step;                                           // 죽음에 한 걸음 다가가는 값
    }
    const danger = role.gun ? Math.min(1, UTIL.near / d) : UTIL.rusher;
    const score = gain * danger / (UTIL.soon + Math.max(acts - lands, 0))
      + (e === pilot.last ? UTIL.commit : 0) + UTIL.close * 100 / Math.max(d - (role.gun ? 0 : 120), 40);
    scores.set(e, score);
    const open = score - (hidden(e) ? HIDDEN : 0);
    if (open > best) { best = open; target = e; }
  }
  target ??= nearestTarget().target;
  pilot.last = target;
  return { target, scores };
}

/* 자동 조종: 사람 대신 규칙이 플레이어를 움직입니다. 두 실험실 모두 사람이 정해 둔 규칙 기반입니다.
   표적을 골라 겨누고, 적과 날아오는 총알에서 멀어지며(총알 피하기는 패널에서 켜고 끕니다), 탄이 떨어지면 재장전합니다.
   표적 고르는 법만 실험실마다 다릅니다 (최근접: 가장 가까운 적, 유틸리티: 점수가 가장 높은 적, 순회: 이번 바퀴에 아직 안 쏜 적).
   이번 걸음에 무엇을 보고 어떻게 정했는지는 pilot.view에 남겨, 화면에 그려 보일 수 있게 합니다. */
function autopilot(dt) {
  const foes = enemies;
  const { target, scores } = lab.pilot === 'utility' ? utilityTarget() : lab.pilot === 'round' ? roundTarget() : nearestTarget();

  // 이동은 아래 힘들을 더한 방향입니다. 이름은 draw.js의 THINK와 짝을 이룹니다.
  const forces = { foes: [0, 0], bullets: [0, 0], walls: [0, 0], strafe: [0, 0], cover: [0, 0] };
  const push = (name, x, y) => { forces[name][0] += x; forces[name][1] += y; };
  const near = [], threats = [];

  for (const e of foes) {                     // 가까운 적에게서 멀어집니다
    const d = dist(player, e) || 1, reach = e.role === 'rusher' ? 260 : 170;
    if (d >= reach) continue;
    near.push([e, reach]);
    push('foes', (player.x - e.x) / d * (reach - d) / reach * 2, (player.y - e.y) / d * (reach - d) / reach * 2);
  }
  for (const b of bullets) {                  // 날아오는 총알의 진행선에서 옆으로 비킵니다 (패널의 '총알 피하기'를 켰을 때)
    if (b.from !== 'enemy' || !SIM.dodge) continue;
    const rx = player.x - b.x, ry = player.y - b.y;
    const along = (rx * b.vx + ry * b.vy) / b.speed, side = (rx * b.vy - ry * b.vx) / b.speed;
    if (along < 0 || along > 320 || Math.abs(side) > 60) continue;
    threats.push(b);
    const k = (1 - Math.abs(side) / 60) * 2.5 * (side >= 0 ? 1 : -1);
    push('bullets', b.vy / b.speed * k, -b.vx / b.speed * k);
  }
  /* 엄폐: 가까운 엄폐물 뒤의 자리들 가운데, 나를 쏠 수 있는 상대(겨눈 적은 빼고)를 가장 많이 가리는 자리로 갑니다.
     겨눈 적까지 가려지는 자리는 쏠 수 없으니 피하고, 지금 자리보다 더 가려 주지 않으면 움직이지 않습니다. */
  let hide = null;
  if (SIM.useCover && covers.length) {
    const dangers = [];                       // [위치, 무게]: 나를 쫓는 유도 총알, 그리고 겨눈 적이 아닌 총 든 적
    // 총알을 옆걸음으로 피하고 있을 때는 총 든 적에게서 숨지 않습니다. 재 보니 숨느라 멈추는 쪽이 손해였습니다.
    if (!SIM.dodge) for (const e of foes) if (e !== target && ROLES[e.role].gun) dangers.push([e, COVER_PILOT.enemy]);
    for (const b of bullets) if (b.homing && (b.prey ?? player) === player) dangers.push([b, COVER_PILOT.homing]);
    const blocked = (from, to) => covers.some(o => segmentDistance(o, from, to) < COVER.radius + BULLET.radius);
    const shelter = p => dangers.reduce((n, [o, w]) => n + (blocked(o, p) ? w : 0), 0);
    if (dangers.length) {
      let best = shelter(player) + COVER_PILOT.gain, least = 0;
      const gap = COVER.radius + PLAYER.radius + 4, edge = WALL + PLAYER.radius;
      for (const o of covers) {
        if (dist(o, player) > COVER_PILOT.reach) continue;
        for (const [from] of dangers) {       // 그 상대에게서 봤을 때 엄폐물 바로 뒤
          const d = dist(o, from) || 1;
          const spot = { x: o.x + (o.x - from.x) / d * gap, y: o.y + (o.y - from.y) / d * gap };
          if (spot.x < edge || spot.y < edge || spot.x > world.w - edge || spot.y > world.h - edge) continue;
          if (target && blocked(spot, target)) continue;
          const away = dist(player, spot), worth = shelter(spot) - away / COVER_PILOT.reach;
          if (worth > best) { best = worth; hide = spot; least = away; }
        }
      }
      if (hide && least > 4) {
        const k = Math.min(1, least / 40) * COVER_PILOT.pull;
        push('cover', (hide.x - player.x) / least * k, (hide.y - player.y) / least * k);
      }
    }
  }
  const margin = 90;                          // 구석에 몰리지 않게 벽에서 떨어집니다
  push('walls',
    clamp((margin - (player.x - WALL)) / margin, 0, 1) - clamp((margin - (world.w - WALL - player.x)) / margin, 0, 1),
    clamp((margin - (player.y - WALL)) / margin, 0, 1) - clamp((margin - (world.h - WALL - player.y)) / margin, 0, 1));
  if (target) {                               // 겨눈 적 둘레를 옆걸음으로 돕니다
    if ((pilot.swap -= dt) <= 0) { pilot.strafe = rng() < 0.5 ? -1 : 1; pilot.swap = random(0.8, 2); }
    const d = dist(player, target) || 1;
    push('strafe', -(target.y - player.y) / d * pilot.strafe * 0.6, (target.x - player.x) / d * pilot.strafe * 0.6);
  }
  const mx = Object.values(forces).reduce((n, f) => n + f[0], 0), my = Object.values(forces).reduce((n, f) => n + f[1], 0);
  const m = Math.hypot(mx, my);
  pilot.x = m > 0.15 ? mx / m : 0;
  pilot.y = m > 0.15 ? my / m : 0;

  // 방금 한 행동은 잠깐 남겨 두고, 그 뒤에는 지금 하고 있는 일을 적습니다.
  const say = text => { pilot.act = text; pilot.actFor = 0.3; };
  if ((pilot.actFor -= dt) <= 0) pilot.act = player.reloading > 0 ? '재장전' : target ? '조준' : '대기';

  if (target) {
    player.angle = Math.atan2(target.y - player.y, target.x - player.x);   // 마우스로 겨누는 사람처럼 곧바로 돌아봅니다
    if (player.fireWait <= 0 && player.reloading <= 0) {
      if (!limited() || player.ammo) { say('발사'); pilot.shot.add(target); }
      fire();
    }
  }
  if (limited() && (!player.ammo || (!target && player.ammo < PLAYER.magazine))) reload();
  pilot.view = { target, forces, near, threats, scores, hide };
}
