// 판의 상태, 새 판 시작, 실험실 전환, 적 배치, 점수와 결과 표시

/* ───────── 상태 ───────── */
const world = { w: SHORT_SIDE, h: SHORT_SIDE, scale: 1, dpr: 1 };
const player = { x: SHORT_SIDE / 2, y: SHORT_SIDE / 2, angle: -Math.PI / 2 };   // 나머지 값은 newGame이 채웁니다
const gait = { phase: 0, stride: 0, x: 0, y: 1 };   // 걷는 모습: 걸음 위상, 보폭(0~1), 가는 방향
const pilot = { x: 0, y: 0, jitter: 0, strafe: 1, swap: 0, act: '', actFor: 0, view: null };   // 자동 조종이 정한 이동 방향과 조준 오차, 지금 하는 일, 화면에 그릴 판단 근거
const held = new Set();                       // 지금 누르고 있는 이동 키
let pointer = null;                           // 마지막 마우스 위치(화면 좌표)
let targets = [], enemies = [], bullets = [], shards = [], walls = [], nodes = [], pickups = [], doors = [], pending = [];
let marks = [];                               // 바닥에 남은 싸움의 흔적. 그림일 뿐 판에는 영향이 없습니다
let total = 0, shots = 0, hits = 0, clock = 0, resultTimer = 0;
let over = '';                                // 판이 끝났으면 'won' 또는 'lost'
let quiet = false, batching = false;          // 여러 판을 몰아서 돌리는 동안에는 화면과 소리를 끕니다
let lab = LABS[0];                            // 지금 열려 있는 실험실

const count = spawn => Object.values(spawn).reduce((n, k) => n + k, 0);
const pendingCount = () => pending.reduce((n, w) => n + count(w.spawn), 0);
const combat = () => !!(lab.panel || lab.enemies);
const piloted = () => quiet || !!lab.brain || (lab.panel && AUTO.on) || (lab.dodge && DODGE.auto);

// 시뮬레이션 실험실은 패널 값으로 구성을 정하고, 나머지는 LABS에 적힌 대로입니다.
const composition = () => lab.panel ? { gunner: SIM.gunner, rusher: SIM.rusher, flanker: SIM.flanker, sentry: SIM.sentry } : lab.enemies ?? {};
const wallList = () => lab.panel ? (SIM.cover ? PILLARS : []) : lab.walls ?? [];
function waveList() {
  if (!lab.panel) return lab.waves ?? [];
  const spawn = Object.fromEntries(Object.entries(composition()).filter(([role]) => !ROLES[role].still)   // 고정된 적은 문으로 걸어 들어오지 않습니다
    .map(([role, n]) => [role, Math.ceil(n / 2)]));
  return count(spawn) ? Array.from({ length: SIM.waves }, (_, i) => ({ at: 7 * (i + 1), spawn })) : [];
}

function newGame() {
  clearTimeout(resultTimer);
  Object.assign(player, {
    x: world.w / 2, y: world.h / 2, hp: PLAYER.hp, hurt: 0, recoil: 0,
    ammo: PLAYER.magazine, reserve: lab.reserve ?? Infinity, reloading: 0,
    fireWait: 0,
  });
  aim();
  walls = wallList().map(([fx, fy, w, h]) => ({ x: fx * world.w, y: fy * world.h, w, h }));
  doors = DOORS.map(([fx, fy]) => ({ x: WALL + fx * (world.w - WALL * 2), y: WALL + fy * (world.h - WALL * 2) }));
  buildNodes();
  targets = scatterTargets();
  enemies = [];
  for (const [role, n] of Object.entries(composition())) for (let i = 0; i < n; i++) scatterEnemy(role);
  pending = waveList().map(w => ({ ...w }));
  bullets = [];
  shards = [];
  pickups = [];
  marks = [];
  total = targets.length + enemies.length + pendingCount();
  shots = hits = clock = 0;
  over = '';
  if (lab.dodge) setupDodge();
  if (quiet) return;
  $('result').hidden = true;
  showScore();
}

// 실험실을 바꾸고 새 판을 시작합니다. 주소 끝에 적어 두어 새로고침해도 같은 실험실이 열립니다.
function openLab(id, fresh = true) {
  stopEvolving();
  lab = LABS.find(l => l.id === id) ?? LABS[0];
  for (const b of $('labs').children) b.setAttribute('aria-pressed', b.dataset.lab === lab.id);
  try { history.replaceState(null, '', '#' + lab.id); } catch {}
  const keys = lab.dodge ? ['WASD 이동'] : ['WASD 이동', '클릭 발사'];
  if (lab.ammo) keys.push('R 재장전');
  $('keys').textContent = lab.brain ? '신경망이 사수를 조종합니다.' : keys.join(' · ') + '.';
  $('note').textContent = lab.note ?? '';
  $('panel').hidden = !lab.panel;
  $('brainPanel').hidden = !lab.brain;
  $('dodgePanel').hidden = !lab.dodge;
  applyTuning(!!lab.panel);
  if (fresh) newGame();
}

LABS.forEach((l, i) => {
  const b = document.createElement('button');
  b.dataset.lab = l.id;
  b.innerHTML = `<span class="mouse">${(i + 1) % 10} </span>`;
  b.append(l.name);
  b.addEventListener('click', () => openLab(l.id));
  $('labs').append(b);
});

// 플레이어나 다른 타겟과 겹치지 않는 자리를 골라 타겟을 놓습니다.
function scatterTargets() {
  const placed = [], shapes = lab.shapes ?? SHAPES;
  for (let tries = 0; placed.length < (lab.targets ?? 0) && tries < 3000; tries++) {
    const { sides, r } = shapes[placed.length % shapes.length];
    const edge = WALL + r + 14;
    const x = random(edge, world.w - edge), y = random(edge, world.h - edge);
    if (Math.hypot(x - player.x, y - player.y) < SAFE_DISTANCE + r) continue;
    if (placed.some(t => Math.hypot(x - t.x, y - t.y) < r + t.r + 24)) continue;
    placed.push({ x, y, r, sides, angle: random(0, TAU) });
  }
  return placed;
}

function makeEnemy(role, x, y, alert) {
  const facing = alert ? Math.atan2(player.y - y, player.x - x) : random(0, TAU);
  return {
    role, x, y, angle: facing, base: facing, sweep: random(0, TAU),   // 경계 전에는 base를 중심으로 두리번거립니다
    hp: ROLES[role].hp + ENEMY.toughness, recoil: 0, hurt: 0,
    cooldown: random(1, 2.2),                 // 나오자마자 쏘지 않도록 첫 발은 조금 기다립니다
    strike: 0.35,                             // 주먹을 치기까지 남은 시간
    alert, wake: 0,                           // wake는 동료의 경계를 알아채기까지 남은 시간
    side: rng() < 0.5 ? -1 : 1,       // 도는 방향
    gait: { phase: random(0, TAU), stride: 0, x: 0, y: 1 },
  };
}

// 처음부터 있는 적은 사수에게서 떨어진 자리에, 서로와 엄폐물에 겹치지 않게 놓습니다.
function scatterEnemy(role) {
  const edge = WALL + ENEMY.radius + 6;
  for (let tries = 0; tries < 400; tries++) {
    const spot = { x: random(edge, world.w - edge), y: random(edge, world.h - edge) };
    if (dist(spot, player) < ENEMY.spawnDistance) continue;
    if (enemies.some(e => dist(spot, e) < ENEMY.radius * 2 + 20)) continue;
    if (targets.some(t => dist(spot, t) < t.r + ENEMY.radius + 10)) continue;
    if (walls.some(w => inWall(w, spot.x, spot.y, ENEMY.radius + 4))) continue;
    enemies.push(makeEnemy(role, spot.x, spot.y, !lab.stealth));
    return;
  }
}

// 증원은 문 하나로 몰려 들어옵니다.
function spawnWave(wave) {
  const door = doors[Math.floor(rng() * doors.length)];
  const inward = Math.atan2(world.h / 2 - door.y, world.w / 2 - door.x);
  for (const [role, n] of Object.entries(wave.spawn)) {
    for (let i = 0; i < n; i++) {
      const along = random(-50, 50), deep = ENEMY.radius + 14 + random(0, 40);
      const e = makeEnemy(role,
        door.x + Math.cos(inward) * deep - Math.sin(inward) * along,
        door.y + Math.sin(inward) * deep + Math.cos(inward) * along, true);
      e.cooldown = random(0.8, 1.6);
      enemies.push(e);
    }
  }
  sound.door();
  showScore();
}

function showScore() {
  if (quiet) return;
  $('hpBox').hidden = !combat();
  $('hp').textContent = Math.max(0, player.hp);
  $('ammoBox').hidden = !lab.ammo;
  $('ammo').textContent = `${player.ammo}/${player.reserve === Infinity ? '∞' : player.reserve}`;
  $('leftLabel').textContent = lab.dodge ? '피함' : combat() ? '남은 적' : '남은 타겟';
  $('left').textContent = lab.dodge ? `${dodge.dodged}/${dodge.tries}` : targets.length + enemies.length + pendingCount();
  $('shotsBox').hidden = !!lab.dodge;
  $('shots').textContent = shots;
}

function showResult() {
  const accuracy = shots ? Math.round(hits / shots * 100) : 0;
  $('verdict').textContent = over === 'lost' ? '쓰러졌습니다' : combat() ? '모두 쓰러뜨렸습니다' : '모두 맞혔습니다';
  $('summary').textContent = over === 'lost'
    ? `적 ${enemies.length + pendingCount()}명 남음, 명중률 ${accuracy}%`
    : `${shots}발 발사, 명중률 ${accuracy}%`;
  $('result').hidden = false;
  if (over === 'won') sound.clear();
}
