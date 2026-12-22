// 투사체 실험실: 포탑이 쏘는 투사체를 보고 나서 움직여 피할 수 있는지를 이론과 실험으로 따져 봅니다

/* ───────── 설정 ─────────
   핵심은 하나입니다. 투사체가 날아오는 동안 몸을 그 진행선에서 (몸 반지름 + 투사체 반지름)만큼 옆으로 빼야 합니다.
   쓸 수 있는 시간은 (예고 시간 + 날아오는 시간 - 반응 시간)이고, 그 시간에 갈 수 있는 거리는 이동 속도가 정합니다. */
const DODGE = {
  speed: 700, radius: 6,                      // 탄속과 투사체 반지름
  volley: 1, spread: 30,                      // 한 번에 쏘는 수, 여러 발일 때 부채꼴로 퍼지는 전체 각도(도)
  lead: false,                                // 움직이는 방향을 보고 미리 앞을 쏘는 예측 사격
  distance: 300, turrets: 1,                  // 포탑이 가운데에서 떨어진 거리, 포탑 수
  every: 1.6, windup: 0,                      // 발사 간격, 쏘기 전에 방향을 미리 보여 주는 예고 시간
  moveSpeed: 280, react: 0.2,                 // 피하는 쪽의 이동 속도와 반응 시간
  auto: true, think: true,                    // 자동 회피, 판단 보기
  premove: false,                             // 자동 회피가 발사 박자를 읽고 쏘기 전에 미리 움직였다가 꺾기
};
const DODGE_KNOBS = [
  '투사체',
  { label: '탄속', obj: DODGE, key: 'speed', min: 100, max: 2000, step: 20 },
  { label: '투사체 반지름', obj: DODGE, key: 'radius', min: 2, max: 30, step: 1 },
  { label: '한 번에 쏘는 수', obj: DODGE, key: 'volley', min: 1, max: 9, step: 1 },
  { label: '퍼짐 (도)', obj: DODGE, key: 'spread', min: 0, max: 120, step: 5 },
  { label: '예측 사격', obj: DODGE, key: 'lead' },
  '포탑',
  { label: '거리', obj: DODGE, key: 'distance', min: 60, max: 500, step: 10 },
  { label: '포탑 수', obj: DODGE, key: 'turrets', min: 1, max: 6, step: 1 },
  { label: '발사 간격 (초)', obj: DODGE, key: 'every', min: 0.05, max: 4, step: 0.05 },
  { label: '예고 시간 (초)', obj: DODGE, key: 'windup', min: 0, max: 1, step: 0.05 },
  '피하는 쪽',
  { label: '이동 속도', obj: DODGE, key: 'moveSpeed', min: 100, max: 600, step: 10 },
  { label: '반응 시간 (초)', obj: DODGE, key: 'react', min: 0, max: 0.6, step: 0.01 },
  { label: '자동 회피', obj: DODGE, key: 'auto', live: true },
  { label: '미리 움직이기', obj: DODGE, key: 'premove' },
  { label: '판단 보기', obj: DODGE, key: 'think', live: true },
];
const TURRET_RADIUS = 16;
const GRAZE = 70;                             // 몸과의 틈이 이보다 좁게 지나가면 스치는 소리가 납니다

const dodge = {
  turrets: [], volleys: [],                   // 포탑들, 아직 끝나지 않은 사격들
  tries: 0, dodged: 0,                        // 끝난 사격 수와 그중 한 발도 안 맞은 수
  home: { x: 0, y: 0 },                       // 자동 회피가 피한 뒤 돌아가는 자리
  plan: null, rose: null,                     // 지금 따르는 회피 계획, 화면에 그릴 방향별 판단
  px: 0, py: 0, vx: 0, vy: 0,                 // 예측 사격이 쓰는 사수의 직전 위치와 속도
};

buildKnobs($('dodgeKnobs'), DODGE_KNOBS);
$('dodgeDefaults').addEventListener('click', () => {
  for (const t of DODGE_KNOBS) if (typeof t !== 'string') t.value = t.initial;
  showKnobs(DODGE_KNOBS, true);
  newGame();
});

// 포탑을 가운데 둘레에 고르게 놓습니다. 방 밖으로 나가면 벽 안쪽으로 당깁니다.
function placeTurrets() {
  const edge = WALL + TURRET_RADIUS + 4;
  dodge.home = { x: world.w / 2, y: world.h / 2 };
  dodge.turrets.forEach((t, i) => {
    const a = i * TAU / dodge.turrets.length + (world.w >= world.h ? 0 : TAU / 4);   // 첫 포탑은 방의 긴 쪽에
    t.x = clamp(dodge.home.x + Math.cos(a) * DODGE.distance, edge, world.w - edge);
    t.y = clamp(dodge.home.y + Math.sin(a) * DODGE.distance, edge, world.h - edge);
  });
}

function setupDodge() {
  dodge.turrets = Array.from({ length: DODGE.turrets }, (_, i) =>
    ({ x: 0, y: 0, angle: 0, recoil: 0, timer: 0.8 + i * DODGE.every / DODGE.turrets, volley: null }));
  placeTurrets();
  Object.assign(dodge, { volleys: [], tries: 0, dodged: 0, plan: null, rose: null, planAt: -1, stale: false, grazeAt: -1, feint: null, px: player.x, py: player.y, vx: 0, vy: 0 });
  pilot.x = pilot.y = 0;
  showDodge();
}

/* ───────── 이론 ─────────
   한 발을 몸 중심으로 곧장 쏘고, 사수는 반응한 뒤 가장 유리한 방향으로 움직인다고 할 때의 계산입니다.
   반응하는 순간 투사체가 L만큼 떨어져 있으면, 둘 사이가 가장 가까워질 때의 거리는 많아야 L × (이동 속도 ÷ 탄속)입니다.
   (가장 유리한 방향은 정확히 옆이 아니라 조금 뒤로 물러나는 쪽입니다.)
   이 값이 (몸 반지름 + 투사체 반지름)보다 커야 피합니다. 투사체보다 빠르면 닿기 전에 반응하기만 하면 됩니다. */
const muzzleGap = () => TURRET_RADIUS + DODGE.radius + 1;   // 포탑 중심에서 투사체가 나오는 곳까지
const dodgeNeed = () => PLAYER.radius + DODGE.radius;       // 두 중심이 이보다 가까우면 맞습니다
const dodgeWait = () => DODGE.react - DODGE.windup;         // 쏜 뒤 움직이기까지 걸리는 시간. 음수면 쏘기 전에 움직입니다

// 이 거리보다 가까우면 반응해서는 피할 수 없습니다. 언제나 피할 수 있으면 0입니다.
function deadZone(speed = DODGE.speed) {
  return Math.max(0, muzzleGap() + speed * dodgeWait() + dodgeNeed() * Math.max(1, speed / DODGE.moveSpeed));
}

// 거리 d에서 이 탄속을 넘으면 피할 수 없습니다. 어떤 탄속이든 피할 수 있으면 Infinity입니다.
function deadSpeed(d) {
  const s = DODGE.moveSpeed, wait = dodgeWait(), room = d - muzzleGap(), slope = wait + dodgeNeed() / s;
  if (slope <= 0) return Infinity;
  const limit = room / slope;
  if (limit >= s) return limit;
  return wait > 0 ? Math.max(0, (room - dodgeNeed()) / wait) : room > dodgeNeed() ? Infinity : 0;
}

// 읽을거리는 줄 수가 정해진 표로 보여 줍니다. 값이 바뀌어도 줄이 늘지 않아 아래의 조절 칸이 움직이지 않습니다.
const READOUT = Object.fromEntries([
  ['need', '비켜야 할 거리'], ['far', '포탑까지'], ['flight', '날아오는 시간'], ['zone', '한계 거리'],
  ['limit', '못 피하는 탄속'], ['verdict', '이론'], ['tally', '피함'],
].map(([key, name]) => {
  const row = document.createElement('div'), label = document.createElement('span'), value = document.createElement('b');
  label.textContent = name;
  row.append(label, value);
  $('dodgeTheory').append(row);
  return [key, value];
}));

function showDodge() {
  if (quiet) return;
  const d = Math.min(...dodge.turrets.map(t => dist(t, player))), zone = deadZone(), limit = deadSpeed(d);
  const flight = Math.max(0, d - muzzleGap() - dodgeNeed()) / DODGE.speed;
  const text = {
    need: dodgeNeed(), far: Math.round(d), flight: `${flight.toFixed(2)}초`,
    zone: zone ? Math.round(zone) : '없음',
    limit: limit < Infinity ? `${Math.round(limit)}부터` : '없음',
    verdict: d < zone ? '보고 못 피함' : '보고 피할 수 있음',
    tally: dodge.tries ? `${dodge.dodged}/${dodge.tries} (${Math.round(dodge.dodged / dodge.tries * 100)}%)` : '-',
  };
  for (const key in text) if (READOUT[key].textContent !== String(text[key])) READOUT[key].textContent = text[key];
  $('left').textContent = `${dodge.dodged}/${dodge.tries}`;
}

/* ───────── 포탑 ───────── */
// 예측 사격: 사수가 지금 속도로 계속 간다고 보고, 투사체와 만날 지점을 구합니다.
function intercept(t) {
  const px = player.x + dodge.vx * DODGE.windup - t.x, py = player.y + dodge.vy * DODGE.windup - t.y;
  const a = dodge.vx * dodge.vx + dodge.vy * dodge.vy - DODGE.speed * DODGE.speed;
  const b = 2 * (px * dodge.vx + py * dodge.vy), c = px * px + py * py, root = b * b - 4 * a * c;
  const time = a >= 0 || root < 0 ? 0 : (-b - Math.sqrt(root)) / (2 * a);   // 따라잡을 수 없으면 그냥 지금 위치를
  return { x: t.x + px + dodge.vx * time, y: t.y + py + dodge.vy * time };
}

// 방향을 정합니다. 예고 시간이 있으면 그동안 방향을 보여 주고 나서 쏩니다.
function lockAim(t) {
  const at = DODGE.lead ? intercept(t) : player;
  const base = Math.atan2(at.y - t.y, at.x - t.x);
  const n = DODGE.volley, fan = DODGE.spread * Math.PI / 180;
  t.angle = base;
  t.cueAt = clock;
  t.volley = {
    turret: t, cueAt: clock, fireAt: clock + DODGE.windup, fired: false, seen: false, hit: false, bullets: [],
    dirs: n === 1 ? [base] : Array.from({ length: n }, (_, i) => base + fan * (i / (n - 1) - 0.5)),
  };
  dodge.volleys.push(t.volley);
}

function launch(v) {
  const t = v.turret;
  for (const a of v.dirs) {
    const b = {
      x: t.x + Math.cos(a) * muzzleGap(), y: t.y + Math.sin(a) * muzzleGap(),
      vx: Math.cos(a) * DODGE.speed, vy: Math.sin(a) * DODGE.speed, angle: a,
      speed: DODGE.speed, from: 'enemy', r: DODGE.radius, volley: v,
    };
    v.bullets.push(b);
    bullets.push(b);
  }
  v.fired = true;
  t.volley = null;
  t.recoil = 1;
  sound.enemyShot();
}

// update의 맨 앞에서 불립니다.
function dodgeUpdate(dt) {
  dodge.vx = (player.x - dodge.px) / dt;
  dodge.vy = (player.y - dodge.py) / dt;
  dodge.px = player.x;
  dodge.py = player.y;
  for (const t of dodge.turrets) {
    t.recoil = Math.max(0, t.recoil - dt * 8);
    if (t.volley) { if (clock >= t.volley.fireAt) launch(t.volley); continue; }
    const at = DODGE.lead ? intercept(t) : player;   // 예측 사격이면 포탑도 앞쪽을 보고 있습니다
    t.angle = Math.atan2(at.y - t.y, at.x - t.x);
    if ((t.timer -= dt) > 0) continue;
    t.timer = DODGE.every;
    lockAim(t);
    if (!DODGE.windup) launch(t.volley);
  }
  for (const b of bullets) {                  // 맞지 않고 몸 옆을 지나치는 순간에 스치는 소리를 냅니다
    if (!b.volley || b.passed || (b.x - player.x) * b.vx + (b.y - player.y) * b.vy < 0) continue;
    b.passed = true;
    const miss = Math.abs((player.x - b.x) * b.vy - (player.y - b.y) * b.vx) / b.speed - dodgeNeed();   // 몸과 투사체 사이의 틈
    if (miss > GRAZE || clock < dodge.grazeAt + 0.07) continue;   // 멀리 지나간 것은 조용히, 연사에서는 겹치지 않게
    dodge.grazeAt = clock;
    sound.graze(1 - Math.max(0, miss) / GRAZE);
  }
  dodge.volleys = dodge.volleys.filter(v => {  // 투사체가 모두 사라진 사격은 결과를 셉니다
    if (!v.fired || v.bullets.some(b => !b.dead)) return true;
    dodge.tries++;
    if (!v.hit) dodge.dodged++;
    return false;
  });
  showDodge();
}

/* ───────── 자동 회피 ─────────
   사격을 알아챈 순간(신호 + 반응 시간)에 한 번 계획을 세웁니다.
   '이 방향으로 이만큼 가고 멈춘다'는 후보들을 앞으로 돌려 보고, 안 맞는 것 가운데 가장 조금 움직이는 것을 고릅니다.
   그런 후보가 없으면 중간에 방향을 한 번 꺾는 길까지 찾아봅니다.
   연사에서도 느려지지 않게 0.8초 앞까지만 보고, 투사체가 계속 오는 동안에는 0.1초마다 다시 세웁니다. */
const SPOKES = 24, TURNS = 16;
const FEINT = { lead: 0.25, late: 0.04, hold: 0.5 };   // 미리 움직이기: 쏘기 얼마 전에 걷기 시작하고, 쏜 뒤 얼마 만에 꺾고, 꺾은 뒤 얼마나 더 가는지
const FORESIGHT = 0.8, RETHINK = 0.1, PLAN_BUDGET = 1.2e6;   // 내다보는 시간, 다시 세우는 간격, 한 번에 쓸 계산량
const MOVES = [0.1, 0.2, 0.35, 0.55, 0.9];

function planDodge(noticed) {
  dodge.planAt = clock;
  dodge.stale = false;
  let threats = [];                         // 알아챈 투사체들. 아직 안 쏜 것은 delay초 뒤에 나옵니다
  for (const v of dodge.volleys) {
    if (!v.seen) continue;
    if (v.fired) {
      for (const b of v.bullets) if (!b.dead) threats.push({ x: b.x, y: b.y, vx: b.vx, vy: b.vy, delay: 0 });
    } else {
      for (const a of v.dirs) {
        threats.push({
          x: v.turret.x + Math.cos(a) * muzzleGap(), y: v.turret.y + Math.sin(a) * muzzleGap(),
          vx: Math.cos(a) * DODGE.speed, vy: Math.sin(a) * DODGE.speed, delay: v.fireAt - clock,
        });
      }
    }
  }
  const s = DODGE.moveSpeed, need = PLAYER.radius + DODGE.radius + 1.5, edge = WALL + PLAYER.radius;
  const horizon = Math.min(FORESIGHT, Math.max(0, ...threats.map(b => b.delay)) + Math.hypot(world.w, world.h) / DODGE.speed);
  const reach = need + s * horizon;           // 그 시간 안에 어떻게 움직여도 닿을 수 없는 투사체는 뺍니다
  threats = threats.filter(b => {
    const along = ((player.x - b.x) * b.vx + (player.y - b.y) * b.vy) / DODGE.speed;
    const aside = Math.abs((player.x - b.x) * b.vy - (player.y - b.y) * b.vx) / DODGE.speed;
    return aside < reach && along > -reach && along - DODGE.speed * (horizon - b.delay) < reach;
  });
  if (!threats.length) { dodge.plan = null; return; }
  let work = 0;
  const step = Math.min(1 / 60, need * 0.4 / (DODGE.speed + s));   // 빠른 투사체가 몸을 건너뛰지 않을 만큼 잘게

  // 구간들([가로, 세로, 끝나는 시각])을 따라 움직였을 때 처음 맞는 시각. 끝까지 안 맞으면 Infinity
  const firstHit = legs => {
    let x = player.x, y = player.y;
    work += threats.length * horizon / step;
    for (let t = 0; t < horizon; t += step) {
      const leg = legs.find(l => t < l[2]);
      if (leg) {
        x = clamp(x + leg[0] * s * step, edge, world.w - edge);
        y = clamp(y + leg[1] * s * step, edge, world.h - edge);
      }
      for (const b of threats) {
        const age = t + step - b.delay;
        if (age >= 0 && Math.hypot(b.x + b.vx * age - x, b.y + b.vy * age - y) < need) return t;
      }
    }
    return Infinity;
  };

  const spokes = [];                          // 방향마다, 안 맞으려면 최소 얼마나 가야 하는지 (못 피하면 null)
  let best = null;
  if (firstHit([]) === Infinity) best = { legs: [], cost: 0 };
  for (let i = 0; i < SPOKES; i++) {
    const a = i * TAU / SPOKES, dx = Math.cos(a), dy = Math.sin(a);
    const move = [...MOVES.filter(m => m < horizon), horizon].find(m => firstHit([[dx, dy, m]]) === Infinity) ?? null;
    spokes.push({ a, move });
    if (move === null || best?.cost === 0) continue;
    const cost = move + dist({ x: player.x + dx * s * move, y: player.y + dy * s * move }, dodge.home) * 1e-4;   // 같으면 제자리에 가까운 쪽
    if (!best || cost < best.cost) best = { legs: [[dx, dy, move]], cost };
  }
  if (!best) {                                // 한 방향으로는 안 됩니다. 한 번 꺾는 길을 찾습니다
    search: for (const total of [0.5, FORESIGHT]) {
      for (const turn of [0.15, 0.3]) {
        for (let i = 0; i < TURNS; i++) {
          for (let j = 0; j < TURNS; j++) {
            const a = i * TAU / TURNS, b = j * TAU / TURNS;
            const legs = [[Math.cos(a), Math.sin(a), turn], [Math.cos(b), Math.sin(b), total]];
            if (work > PLAN_BUDGET) break search;
            if (i !== j && firstHit(legs) === Infinity) { best = { legs, cost: total }; break search; }
          }
        }
      }
    }
  }
  if (!best) {                                // 그래도 없으면 가장 늦게 맞는 방향으로
    let latest = -1;
    for (const { a } of spokes) {
      const legs = [[Math.cos(a), Math.sin(a), horizon]], hit = firstHit(legs);
      if (hit > latest) { latest = hit; best = { legs: [[legs[0][0], legs[0][1], hit]], cost: Infinity }; }
    }
  }
  dodge.plan = { legs: best.legs.map(([dx, dy, until]) => [dx, dy, clock + until]) };
  if (noticed || best.legs.length) dodge.rose = { x: player.x, y: player.y, at: clock, spokes, legs: best.legs, hopeless: best.cost === Infinity };
}

// steer가 쓸 이동 방향을 정합니다. update에서 autopilot 자리에 불립니다.
function dodgePilot() {
  let fresh = false;
  for (const v of dodge.volleys) {
    if (v.seen || clock < v.cueAt + DODGE.react) continue;
    v.seen = fresh = true;
  }
  for (const t of dodge.turrets) {            // 포탑마다 쏘는 박자를 본 대로 외워 둡니다. 맞고 나서 알아채도 박자는 남습니다
    if (t.cueAt === t.lastCue || clock < t.cueAt + DODGE.react) continue;
    if (t.lastCue !== undefined) t.beat = t.cueAt - t.lastCue;
    t.lastCue = t.cueAt;
  }
  if (fresh) dodge.feint = null;              // 본 뒤에는 속임 동작을 그만두고 보고 피합니다
  dodge.stale ||= fresh;
  const due = clock >= dodge.planAt + RETHINK;
  if (dodge.stale && due) planDodge(true);
  // 알아챈 투사체가 아직 오고 있으면 그 자리에서 기다립니다. 지나간 투사체는 더 빠르니 뒤따라가도 닿지 않습니다
  const past = b => (b.x - player.x) * b.vx + (b.y - player.y) * b.vy > (dodgeNeed() + 4) * b.speed;
  const coming = dodge.volleys.some(v => v.seen && (!v.fired
    || v.bullets.some(b => !b.dead && (DODGE.moveSpeed >= b.speed || !past(b)))));
  let leg = dodge.plan?.legs.find(l => clock < l[2]);
  if (!leg && coming && due && clock > dodge.planAt) {   // 멀리 있던 투사체가 가까워졌는지 다시 따져 봅니다
    planDodge(false);
    leg = dodge.plan?.legs.find(l => clock < l[2]);
  }
  if (leg) { [pilot.x, pilot.y] = leg; return; }
  if (DODGE.premove && !coming && feint()) return;
  const d = dist(player, dodge.home);
  const back = !coming && d > 6;              // 다 지나갔으면 제자리로 돌아갑니다
  pilot.x = back ? (dodge.home.x - player.x) / d : 0;
  pilot.y = back ? (dodge.home.y - player.y) / d : 0;
}

/* 미리 움직이기: 보고 피하는 것이 아니라 포탑을 속입니다.
   외운 박자로 다음 발사를 짐작해, 그 직전에 옆으로 걷기 시작하고 쏘는 순간에 반대로 꺾습니다.
   예측 사격은 걷던 쪽 앞을 쏘고, 정조준은 떠난 자리를 쏩니다. 움직였으면 true를 돌려줍니다. */
function feint() {
  if (dodge.feint && clock >= dodge.feint.until) dodge.feint = null;
  if (!dodge.feint) {
    const due = dodge.turrets.filter(t => t.beat && clock >= t.lastCue + t.beat - FEINT.lead && clock < t.lastCue + t.beat)
      .sort((a, b) => a.lastCue + a.beat - b.lastCue - b.beat)[0];
    if (!due) return false;
    const at = due.lastCue + due.beat, d = dist(due, player) || 1, side = rng() < 0.5 ? -1 : 1;   // 어느 쪽으로 걸을지는 읽히지 않게
    dodge.feint = { x: -(player.y - due.y) / d * side, y: (player.x - due.x) / d * side, flipAt: at + FEINT.late, until: at + FEINT.late + FEINT.hold };
  }
  const way = clock < dodge.feint.flipAt ? 1 : -1;
  pilot.x = dodge.feint.x * way;
  pilot.y = dodge.feint.y * way;
  return true;
}

// 자동 회피로 사격 1000번을 화면 없이 빠르게 돌려 피한 비율을 냅니다.
async function runDodgeBatch(shots) {
  if (batching) return;
  batching = quiet = true;
  newGame();
  for (let steps = 0; dodge.tries < shots && clock < 36000; steps++) {
    update(1 / 60);
    if (steps % 20000 === 19999) {
      $('dodgeBatchResult').textContent = `돌리는 중… ${dodge.tries}/${shots}`;
      await new Promise(done => setTimeout(done));
    }
  }
  const { tries, dodged } = dodge, zone = deadZone(), far = Math.round(dist(dodge.turrets[0], dodge.home));
  batching = quiet = false;
  newGame();
  $('dodgeBatchResult').textContent = `자동 회피로 ${tries}번: ${dodged}번 피함 (${Math.round(dodged / tries * 100)}%)\n`
    + (DODGE.premove ? '미리 움직이기는 포탑을 속이는 것이라 한계 거리와 상관없습니다.'
      : DODGE.volley === 1 && !DODGE.lead && DODGE.turrets === 1
      ? `이론: 거리 ${far}, 한계 거리 ${Math.round(zone)} → ${far < zone ? '못 피함' : '피함'}`
      : '여러 발이거나 예측 사격이면 한 발짜리 이론값과는 맞지 않습니다.');
}
$('dodgeBatch').addEventListener('click', () => runDodgeBatch(1000));

/* ───────── 그리기 ───────── */
// 바닥 바로 위에 깔리는 것들: 한계 거리, 예고선, 맞는 띠
function drawDodgeUnder() {
  const zone = deadZone();
  if (DODGE.think) {
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.strokeStyle = color.mark;
    for (const t of dodge.turrets) {          // 이 원 안에서는 보고 피할 수 없습니다
      if (!zone || zone > 3000) continue;
      ctx.globalAlpha = 0.07;
      shape(t.x, t.y, zone, 0, 0, color.mark);
      ctx.globalAlpha = 0.7;
      ctx.beginPath();
      ctx.arc(t.x, t.y, zone, 0, TAU);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.1;
    ctx.lineCap = 'butt';
    for (const b of bullets) {                // 몸의 중심이 이 띠 안에 있으면 맞습니다
      if (!b.r) continue;
      ctx.lineWidth = (PLAYER.radius + b.r) * 2;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x + b.vx / b.speed * 2000, b.y + b.vy / b.speed * 2000);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  ctx.strokeStyle = color.mark;               // 예고: 쏘기 전에 보여 주는 방향
  ctx.lineWidth = DODGE.radius * 2;
  ctx.lineCap = 'butt';
  for (const v of dodge.volleys) {
    if (v.fired) continue;
    ctx.globalAlpha = 0.15 + 0.35 * (1 - (v.fireAt - clock) / (DODGE.windup || 1));
    for (const a of v.dirs) {
      ctx.beginPath();
      ctx.moveTo(v.turret.x + Math.cos(a) * muzzleGap(), v.turret.y + Math.sin(a) * muzzleGap());
      ctx.lineTo(v.turret.x + Math.cos(a) * 2000, v.turret.y + Math.sin(a) * 2000);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

// 맨 위에 그리는 것들: 포탑, 그리고 자동 회피가 방금 내린 판단
function drawDodgeOver() {
  for (const t of dodge.turrets) drawActor(t, TURRET_RADIUS, color.side, color.pale);
  const zone = deadZone();
  if (DODGE.think && zone && zone < 3000) {
    for (const t of dodge.turrets) label('이 안에서는 보고 못 피함', t.x, clamp(t.y - zone - 12, WALL + 14, world.h - WALL - 14), color.hero);
  }
  if (DODGE.think && DODGE.lead && Math.hypot(dodge.vx, dodge.vy) > 20) {   // 움직이는 동안, 지금 쏜다면 겨눌 자리
    ctx.strokeStyle = color.mark;
    ctx.lineWidth = 2;
    ctx.lineCap = 'butt';
    dodge.turrets.forEach((t, i) => {
      if (t.volley) return;                   // 이미 방향을 정한 포탑은 예고선이 보여 줍니다
      const at = intercept(t), a = Math.atan2(at.y - t.y, at.x - t.x), d = dist(at, t);
      ctx.globalAlpha = 0.35;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.moveTo(t.x + Math.cos(a) * muzzleGap(), t.y + Math.sin(a) * muzzleGap());
      ctx.lineTo(t.x + Math.cos(a) * Math.max(muzzleGap(), d - PLAYER.radius), t.y + Math.sin(a) * Math.max(muzzleGap(), d - PLAYER.radius));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.8;
      ctx.beginPath();                        // 그때 몸이 있을 자리를 몸 크기 그대로
      ctx.arc(at.x, at.y, PLAYER.radius - 1, 0, TAU);
      ctx.stroke();
      if (!i) label('예측', at.x, at.y, color.mark);
    });
    ctx.globalAlpha = 1;
  }
  const rose = dodge.rose;
  if (!DODGE.think || !rose || clock - rose.at > 1.4) return;
  const fade = Math.min(1, (1.4 - (clock - rose.at)) / 0.4), ring = PLAYER.radius + 9, slice = TAU / rose.spokes.length;
  ctx.lineCap = 'butt';
  ctx.lineWidth = 3;
  for (const { a, move } of rose.spokes) {    // 판단한 자리를 두른 얇은 고리: 맞는 방향만 붉게, 나머지는 옅게
    ctx.globalAlpha = fade * (move === null ? 0.85 : 0.22);
    ctx.strokeStyle = move === null ? color.mark : color.hero;
    ctx.beginPath();
    ctx.arc(rose.x, rose.y, ring, a - slice * 0.42, a + slice * 0.42);
    ctx.stroke();
  }
  ctx.globalAlpha = fade * 0.7;               // 고른 길: 가는 선과, 도착할 자리의 몸 윤곽
  ctx.strokeStyle = color.hero;
  ctx.lineWidth = 2;
  let x = rose.x, y = rose.y, since = 0;
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (const [dx, dy, until] of rose.legs) {
    x += dx * (until - since) * DODGE.moveSpeed;
    y += dy * (until - since) * DODGE.moveSpeed;
    since = until;
    ctx.lineTo(x, y);
  }
  ctx.stroke();
  if (rose.legs.length && !rose.hopeless) {
    ctx.beginPath();
    ctx.arc(x, y, PLAYER.radius - 1, 0, TAU);
    ctx.stroke();
  }
  ctx.globalAlpha = fade;
  if (rose.hopeless) label('피할 길 없음', rose.x, rose.y - ring - 16, color.hero);
  ctx.globalAlpha = 1;
}
