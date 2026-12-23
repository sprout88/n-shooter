// 판의 상태, 새 판 시작, 실험실 전환, 적 배치, 점수와 결과 표시

/* ───────── 상태 ───────── */
const world = { w: SHORT_SIDE, h: SHORT_SIDE, scale: 1, dpr: 1 };
const player = { x: SHORT_SIDE / 2, y: SHORT_SIDE / 2, angle: -Math.PI / 2 };   // 나머지 값은 newGame이 채웁니다
const gait = { phase: 0, stride: 0, x: 0, y: 1 };   // 걷는 모습: 걸음 위상, 보폭(0~1), 가는 방향
const pilot = { x: 0, y: 0, strafe: 1, swap: 0, act: '', actFor: 0, view: null, last: null, shot: new Set() };   // 자동 조종이 정한 이동 방향, 지금 하는 일, 화면에 그릴 판단 근거
const held = new Set();                       // 지금 누르고 있는 이동 키
let pointer = null;                           // 마지막 마우스 위치(화면 좌표)
let targets = [], enemies = [], covers = [], bullets = [], shards = [];
let marks = [];                               // 바닥에 남은 싸움의 흔적. 그림일 뿐 판에는 영향이 없습니다
let total = 0, shots = 0, hits = 0, clock = 0, resultTimer = 0;
let over = '';                                // 판이 끝났으면 'won' 또는 'lost'
let quiet = false, batching = false;          // 여러 판을 몰아서 돌리는 동안에는 화면과 소리를 끕니다
let lab = LABS[0];                            // 지금 열려 있는 실험실

const count = spawn => Object.values(spawn).reduce((n, k) => n + k, 0);
const combat = () => !!lab.panel;
const friendly = () => !!lab.royale || (!!lab.panel && SIM.friendly);
const zone = { x: 0, y: 0, r: 0, full: 0, tick: 0 };   // 배틀로얄의 안전 구역
const outside = o => !!lab.royale && dist(o, zone) > zone.r;
const limited = () => !PLAYER.endless;        // 탄창을 쓰는지. 왼쪽 패널의 '탄창 무한'이 꺼져 있을 때입니다
const piloted = () => quiet || !!lab.brain || !!lab.pilot || (lab.dodge && DODGE.auto);

// 싸우는 방의 적 구성은 오른쪽 패널의 값을 따릅니다.
const composition = () => lab.panel ? { gunner: SIM.gunner, rusher: SIM.rusher, flanker: SIM.flanker, sentry: SIM.sentry, homer: SIM.homer } : {};

function newGame() {
  clearTimeout(resultTimer);
  pilot.shot.clear();
  pilot.last = null;
  Object.assign(player, {
    x: world.w / 2, y: world.h / 2, hp: PLAYER.hp, hurt: 0, recoil: 0,
    ammo: PLAYER.magazine, reloading: 0,
    fireWait: 0,
  });
  aim();
  targets = scatterTargets();
  enemies = [];
  for (const [role, n] of Object.entries(composition())) for (let i = 0; i < n; i++) scatterEnemy(role);
  covers = [];
  if (lab.panel) for (let i = 0; i < SIM.cover; i++) scatterCover();
  bullets = [];
  shards = [];
  marks = [];
  total = targets.length + enemies.length;
  shots = hits = clock = 0;
  over = '';
  if (lab.royale) {                           // 구역은 방 전체를 덮는 원에서 시작해, 가운데 근처의 한 점으로 줄어듭니다
    zone.x = world.w * random(0.35, 0.65);
    zone.y = world.h * random(0.35, 0.65);
    zone.r = zone.full = Math.hypot(Math.max(zone.x, world.w - zone.x), Math.max(zone.y, world.h - zone.y));   // 가장 먼 구석까지
    zone.tick = 0;
  }
  if (lab.dodge) setupDodge();
  if (quiet) return;
  $('result').hidden = true;
  showScore();
}

// 실험실을 바꾸고 새 판을 시작합니다. 주소 끝에 적어 두어 새로고침해도 같은 실험실이 열립니다.
function openLab(id, fresh = true) {
  stopEvolving();
  lab = LABS.find(l => l.id === (MOVED[id] ?? id)) ?? LABS[0];
  for (const b of $('labs').children) b.setAttribute('aria-pressed', b.dataset.lab === lab.id);
  try { history.replaceState(null, '', '#' + lab.id); } catch {}
  $('note').textContent = lab.note ?? '';
  $('panel').hidden = !lab.panel;
  $('tally').textContent = '';
  $('batchRow').hidden = $('tally').hidden = !lab.pilot && !lab.brain;   // 몰아서 돌리기는 규칙이나 신경망이 조종하는 실험실에서만
  $('brainPanel').hidden = !lab.brain;
  if (lab.brain) { useMind(lab.brain); showEvolution(); }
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

// 플레이어나 다른 더미과 겹치지 않는 자리를 골라 더미을 놓습니다.
function scatterTargets() {
  const placed = [], shapes = SHAPES;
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

function makeEnemy(role, x, y) {
  return {
    role, x, y, angle: Math.atan2(player.y - y, player.x - x),
    hp: ENEMY.hp, full: ENEMY.hp, recoil: 0, hurt: 0,   // full은 처음 체력
    cooldown: random(1, 2.2),                 // 나오자마자 쏘지 않도록 첫 발은 조금 기다립니다
    strike: 0.35, stun: 0,                    // 주먹을 치기까지, 경직이 풀리기까지 남은 시간
    side: rng() < 0.5 ? -1 : 1,       // 도는 방향
    gait: { phase: random(0, TAU), stride: 0, x: 0, y: 1 },
  };
}

// 엄폐물은 플레이어, 적, 다른 엄폐물과 겹치지 않는 무작위 자리에 놓습니다.
// 벽이나 다른 엄폐물과의 사이는 몸 하나가 지나갈 만큼 띄워, 끼이는 틈이 생기지 않게 합니다.
function scatterCover() {
  const pass = ENEMY.radius * 2 + 6, edge = WALL + COVER.radius + pass;
  for (let tries = 0; tries < 400; tries++) {
    const spot = { x: random(edge, world.w - edge), y: random(edge, world.h - edge) };
    if (dist(spot, player) < COVER.radius + PLAYER.radius + 30) continue;
    if (enemies.some(e => dist(spot, e) < COVER.radius + ENEMY.radius + 10)) continue;
    if (covers.some(o => dist(spot, o) < COVER.radius * 2 + pass)) continue;
    covers.push({ ...spot, hp: COVER.hp, full: COVER.hp, hurt: 0 });
    return;
  }
}

// 처음부터 있는 적은 플레이어에게서 떨어진 자리에, 서로 겹치지 않게 놓습니다.
function scatterEnemy(role) {
  const edge = WALL + ENEMY.radius + 6;
  for (let tries = 0; tries < 400; tries++) {
    const spot = { x: random(edge, world.w - edge), y: random(edge, world.h - edge) };
    if (dist(spot, player) < ENEMY.spawnDistance) continue;
    if (enemies.some(e => dist(spot, e) < ENEMY.radius * 2 + 20)) continue;
    if (targets.some(t => dist(spot, t) < t.r + ENEMY.radius + 10)) continue;
    enemies.push(makeEnemy(role, spot.x, spot.y));
    return;
  }
}

function showScore() {
  if (quiet) return;
  $('hpBox').hidden = !combat();
  $('hp').textContent = Math.max(0, player.hp);
  const keys = lab.dodge ? ['WASD 이동'] : ['WASD 이동', '클릭 발사', ...(limited() ? ['R 재장전'] : [])];
  $('keys').textContent = lab.brain ? '신경망이 플레이어를 조종합니다.' : lab.pilot === 'utility' ? '점수가 가장 높은 적을 쏘는 규칙이 플레이어를 조종합니다.' : lab.pilot === 'round' ? '모든 적을 한 번씩 돌아가며 쏘는 규칙이 플레이어를 조종합니다.' : lab.pilot ? '가장 가까운 적을 쏘는 규칙이 플레이어를 조종합니다.' : keys.join(' · ') + '.';
  $('ammoBox').hidden = !limited() || !!lab.dodge;
  $('ammo').textContent = `${player.ammo}/${PLAYER.magazine}`;
  $('leftLabel').textContent = lab.dodge ? '피함' : combat() ? '남은 적' : '남은 더미';
  $('left').textContent = lab.dodge ? `${dodge.dodged}/${dodge.tries}` : targets.length + enemies.length;
  $('shotsBox').hidden = !!lab.dodge;
  $('shots').textContent = shots;
}

function showResult() {
  const accuracy = shots ? Math.round(hits / shots * 100) : 0;
  $('verdict').textContent = over === 'lost' ? '쓰러졌습니다' : combat() ? '모두 쓰러뜨렸습니다' : '모두 맞혔습니다';
  $('summary').textContent = over === 'lost'
    ? `적 ${enemies.length}명 남음, 명중률 ${accuracy}%`
    : `${shots}발 발사, 명중률 ${accuracy}%`;
  $('result').hidden = false;
  if (over === 'won') sound.clear();
}
